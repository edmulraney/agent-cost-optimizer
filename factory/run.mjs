import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {fileURLToPath} from 'node:url'
import {randomBytes} from 'node:crypto'
import {spawnSync} from 'node:child_process'
import {copyGit} from '../ui/pr.mjs'
import {gateway,localSetting} from './gateway.mjs'
const scripts=fileURLToPath(new URL('.',import.meta.url))
// The check containers reach these hosts through a proxy and nothing else. next/font/google downloads fonts during next build.
// ACO_CHECK_HOSTS, in the environment or the app's .env, adds public services that a project's browser tests read.
export const checkHosts=(extra=localSetting('ACO_CHECK_HOSTS',process.env,path.join(scripts,'..','.env')))=>[...new Set(['fonts.googleapis.com','fonts.gstatic.com',...extra.toLowerCase().split(/[\s,]+/)].filter(h=>/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(h)))]
const gates=['Changed unit tests','Lint','Types','Unit suite','Build','Browser suite','Acceptance specs']
const equalIDs=(a,b)=>a.length>0&&a.length===b.length&&a.every((x,i)=>x.id===b[i].id)
export function assess(report,reference){
 const failures=gates.filter(k=>report.gates[k]!==true)
 if(!report.cases.length||report.cases.some(t=>t.status!=='passed')||!report.acceptance.length||report.acceptance.some(t=>!t.ok))failures.push('Missing or failed tests')
 if(reference&&(!equalIDs(report.cases,reference.cases)||!equalIDs(report.acceptance,reference.acceptance)))failures.push('Test identities changed')
 return {passed:gates.filter(k=>report.gates[k]===true).length,total:gates.length,failures}
}
export function discriminates(original,reference){
 return equalIDs(original.cases,reference.cases)&&original.cases.some(t=>t.status==='failed')&&original.cases.every(t=>['passed','failed'].includes(t.status))
}
export function comparable(runs,budget){
 if(runs.length!==2||runs.some(x=>!x.ok||x.failures.length||!x.models.length||!Number.isFinite(x.cost)||x.cost<=0||x.cost>budget||!(x.inputTokens>0&&x.outputTokens>0)))return false
 return runs[0].primary?.length===1&&runs[1].primary?.length===1&&runs[0].primary[0]===runs[1].primary[0]&&runs[0].shortened===0&&runs[1].shortened>0&&JSON.stringify(runs[0].models)===JSON.stringify(runs[1].models)
}
export const dockerfile=(pm,pw)=>[
 // Debian 13: the factory scripts need git 2.41 or newer, as on the CI runner. Debian 12 has 2.39.
 'FROM node:24-trixie',
 'ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright',
 'RUN npm install -g --force pnpm@'+pm+' @anthropic-ai/claude-code@latest && npx -y playwright@'+pw+' install --with-deps chromium && chmod -R a+rX /ms-playwright && claude --version',
 // Pinned jq 1.7.1, as on the CI runner. In jq 1.6, jq -e on empty input exits 0 and the factory scripts break.
 'RUN arch=$(dpkg --print-architecture) && case $arch in amd64) sum=5942c9b0934e510ee61eb3e30273f1b3fe2590df93933a93d7c58b81d19c8ff5;; arm64) sum=4dd2d8a0661df0b22f1bb9a1f9830f06b6f3b8f7d91211a1ef5d7c4f06a8b4a5;; *) echo "No pinned jq for $arch" >&2; exit 1;; esac && curl -fsSL -o /usr/local/bin/jq https://github.com/jqlang/jq/releases/download/jq-1.7.1/jq-linux-$arch && echo "$sum  /usr/local/bin/jq" | sha256sum -c - && chmod 755 /usr/local/bin/jq && jq --version'
].join('\n')+'\n'
function docker(args,input,timeout=1200000){
 const p=spawnSync('docker',args,{input,timeout,encoding:'utf8',maxBuffer:16*1024**2})
 if(p.status!==0)throw Error('Docker could not complete '+args[0]+'. Check available memory, Node image, package access and Docker Desktop. No saving claimed.')
 return p.stdout
}
function mkdir(folder){fs.mkdirSync(folder,{recursive:true});return folder}
export async function runFactory(p,spec,limit,live,key,budget,emit){
 const id='aco-'+randomBytes(8).toString('hex')
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'aco-factory-'))
 const dir=n=>mkdir(path.join(root,n)), base=dir('base'), merged=dir('merged'), suite=dir('suite')
 const volume=id+'-deps',container=id+'-job',image=id+':local',proxy=id+'-proxy',net=id+'-net'
 const state={spent:0,runs:[],labels:gates}
 const update=message=>emit({...state,message})
 const rm=(...args)=>spawnSync('docker',args,{timeout:12000,stdio:'ignore'})
 const cleanup=()=>{
  rm('rm','-f',container,proxy)
  rm('network','rm',net)
  rm('volume','rm',volume,id+'-baseline',id+'-paged')
  rm('image','rm',image)
  fs.rmSync(root,{recursive:true,force:true})
 }
 const stop=()=>{cleanup();process.exit(1)}
 process.once('SIGTERM',stop)
 const common=['run','--rm','--name',container,'--cap-drop=ALL','--security-opt=no-new-privileges','--pids-limit=768','--memory=6g','--cpus=2','--shm-size=1g']
 const env=['--user=1000:1000','-e','HOME=/home/node','-e','CI=1','-e','NEXT_TELEMETRY_DISABLED=1','-e','PLAYWRIGHT_BROWSERS_PATH=/ms-playwright','-v',scripts+':/opt/replay:ro','-v',volume+':/deps:ro','-v',base+':/base:ro']
 function judge(kind,candidate){
  const mounts=['-v',merged+':/merged:ro','-v',suite+':/suite:ro']
  if(candidate)mounts.push('-v',candidate+':/candidate:ro')
  const route=['--network='+net,'-e','HTTPS_PROXY=http://'+proxy+':8080','-e','HTTP_PROXY=http://'+proxy+':8080','-e','NO_PROXY=localhost,127.0.0.1,::1','-e','NODE_USE_ENV_PROXY=1']
  const raw=docker([...common,...route,...env,...mounts,image,'node','/opt/replay/judge.mjs',kind],undefined,2700000)
  try{return JSON.parse(raw.trim().split('\n').at(-1))}catch{throw Error('Missing independent test report.')}
 }
 try{
  update('Preparing clean Git snapshots and frozen test files…')
  copyGit(p,p.base,base);copyGit(p,p.ref,merged)
  const tests=p.suites.find(x=>x.kind==='vitest')
  if(!tests||spec.acceptance.some(f=>!fs.existsSync(path.join(merged,f))))throw Error('Requires changed Vitest and Playwright tests.')
  fs.writeFileSync(path.join(suite,'targets.json'),JSON.stringify({folder:tests.folder,paths:tests.paths.map(f=>path.posix.relative(tests.folder,f)),acceptance:spec.acceptance}))
  const lock=fs.readFileSync(path.join(merged,'pnpm-lock.yaml'),'utf8')
  if(!fs.existsSync(path.join(base,'pnpm-lock.yaml'))||lock!==fs.readFileSync(path.join(base,'pnpm-lock.yaml'),'utf8'))throw Error('The PR changes the dependency lock. Select a PR with the same dependency set.')
  const pw=lock.match(/(?:@playwright\/test|playwright)@(\d+\.\d+\.\d+)/)?.[1]
  const pm=JSON.parse(fs.readFileSync(path.join(merged,'package.json'))).packageManager?.match(/^pnpm@(\d+\.\d+\.\d+)/)?.[1]
  if(!pm||!pw)throw Error('Cannot pin pnpm and Playwright from this PR.')
  update('Preparing Node, Chromium, pnpm and Claude Code in Docker. First use may take a few minutes…')
  docker(['build','-q','-t',image,'-'],dockerfile(pm,pw))
  const manifests=dir('manifests')
  for(const f of fs.readdirSync(merged,{recursive:true})){
   if(!/(^|[/\\])(package.json|pnpm-workspace.yaml|pnpm-lock.yaml)$/.test(f))continue
   mkdir(path.dirname(path.join(manifests,f)))
   fs.copyFileSync(path.join(merged,f),path.join(manifests,f))
  }
  update('Installing the pinned dependencies without repository lifecycle scripts…')
  docker([...common,'-v',manifests+':/manifests:ro','-v',volume+':/target',image,'sh','-ec','cp -R /manifests/. /target/ && cd /target && pnpm install --frozen-lockfile --ignore-scripts'])
  docker(['network','create','--internal',net])
  docker(['run','-d','--rm','--name',proxy,'--cap-drop=ALL','--security-opt=no-new-privileges','--user=1000:1000','--memory=256m','-e','ALLOWED_HOSTS='+checkHosts().join(','),'-v',scripts+':/opt/replay:ro',image,'node','/opt/replay/egress-proxy.mjs'])
  docker(['network','connect',net,proxy])
  update('Checking the merged implementation against the full quality gates…')
  const ref=judge('reference')
  const check=assess(ref)
  state.reference={passed:check.passed,total:check.total}
  state.controls=ref.gates
  if(check.failures.length){
   state.detail=ref.detail
   const skipped=gates.filter(k=>ref.gates[k]===undefined).length
   update('The merged PR failed '+check.failures[0]+'. '+check.passed+' passed, '+skipped+' skipped. Stopped before the pre-PR check. No model calls.')
   return
  }
  update('Checking that the merged unit tests detect the missing implementation…')
  const old=judge('original')
  state.original={total:old.cases.length,passed:old.cases.filter(t=>t.status==='passed').length}
  if(!discriminates(old,ref)){update('Inconclusive. The original code must fail at least one matching unit test. No model calls.');return}
  if(!live){update('Controls passed. The original fails a frozen unit test and the merged code passes all gates. No model calls.');return}
  for(const [name,chars] of [['Baseline',0],['Paged',limit*4]]){
   const input=dir(name),vol=id+'-'+name.toLowerCase()
   fs.writeFileSync(path.join(input,'ticket.txt'),spec.ticket)
   fs.writeFileSync(path.join(input,'session.json'),JSON.stringify({model:spec.model,effort:spec.effort,issue:spec.issue,limit:chars,budget}))
   const script='mkdir /home/node/repo && cd /home/node/repo && cp -R /base/. . && git init -q -b main && git config user.name Esme && git config user.email replay@localhost && git add . && git commit -qm snapshot && cp -R /deps/. . && exec node /opt/replay/inside.mjs'
   const start=[...common,'-i','--network=none',...env,'-v',vol+':/home/node','-v',input+':/input:ro',image,'sh','-ec',script]
   update('Starting Esme · '+name+'…')
   const metrics=await gateway(start,key,(requests,seen)=>update(name+' · '+requests+' model requests · '+seen+' paged results seen in context'))
   const row={...metrics,name,passed:0,total:gates.length,results:[],failures:['Incomplete'],verdict:'Checking'}
   state.runs.push(row);state.spent+=metrics.cost
   if(metrics.primary?.length!==1||state.runs[0].primary[0]!==metrics.primary[0]){
    row.verdict='Model mismatch'
    update('Inconclusive. Both runs must report one identical primary model ID.')
    return
   }
   if(!metrics.skillRead||!metrics.ticketRead){row.verdict='Missing input';update('Inconclusive. Could not confirm the engineer read both the ticket and skill.');return}
   if(!metrics.ok||metrics.cost>budget){row.verdict='Incomplete';update('Incomplete or over target. No saving claimed.');return}
   update('Running the frozen checks independently · '+name+'…')
   const report=judge('candidate',vol)
   Object.assign(row,assess(report,ref),{results:gates.map(k=>report.gates[k]??null)})
   row.verdict=row.failures[0]||'Passed'
   if(row.failures.length){state.detail=report.detail;update('Inconclusive. '+name+' did not clear '+row.verdict+'.');return}
  }
  state.delta=comparable(state.runs,budget)?state.runs[0].cost-state.runs[1].cost:null
  update(state.delta===null?'Inconclusive. Check model sets, usage and whether paging reached the model.':'Both passed the automated gates. This pair covers the selected ticket only. Unautomated criteria remain unverified.')
 }finally{process.removeListener('SIGTERM',stop);cleanup()}
}
