import {diagnostic} from './diagnostics.mjs'
// This runs in a fresh container whose only route out is the listed check hosts, with the agent's tree mounted read-only.
// Start from a clean pre-merge or submitted tree, then restore the merged tests.
import fs from 'node:fs'
import path from 'node:path'
import {spawnSync} from 'node:child_process'
const root='/home/node/check', kind=process.argv[2]
fs.mkdirSync(root)
process.chdir(root)
const tests=p=>/(^|\/)(?:tests?|__tests__|e2e|__snapshots__)(?:\/|$)|\.(?:test|spec)\.[cm]?[jt]sx?$|(?:^|\/)(?:vitest|playwright|jest|vite|eslint)\.config\./.test(p)
const manifest=p=>/(?:^|\/)(?:package\.json|pnpm-lock.yaml|pnpm-workspace.yaml|tsconfig[^/]*\.json)$/.test(p)
const ignore=new Set(['.git','node_modules','.next','.turbo','dist','coverage','test-results','playwright-report','.cache','.pnpm-store','.claude-replay'])
function copy(from,include,rel=''){
 for(const e of fs.readdirSync(path.join(from,rel),{withFileTypes:true})){
  if(ignore.has(e.name)||e.name.startsWith('.env')||e.name==='.npmrc'||e.name.endsWith('.tsbuildinfo'))continue
  const f=path.join(rel,e.name)
  if(e.isDirectory())copy(from,include,f)
  else if(e.isFile()&&include(f)){
   fs.mkdirSync(path.dirname(f),{recursive:true})
   fs.copyFileSync(path.join(from,f),f)
  }
 }
}
copy(kind==='reference'?'/merged':kind==='original'?'/base':'/candidate/repo',p=>!tests(p)&&!manifest(p))
copy('/merged',p=>tests(p)||manifest(p))
function run(cmd,args,timeout=900000){
 return spawnSync(cmd,args,{timeout,encoding:'utf8',maxBuffer:32*1024**2,stdio:['ignore','pipe','pipe']})
}
if(run('sh',['-ec','git init -q -b main && git add . && git -c user.name=Replay -c user.email=replay@localhost commit -qm snapshot && cp -R /deps/. .']).status)throw Error('Cannot stage test tree')
const target=JSON.parse(fs.readFileSync('/suite/targets.json'))
const u=run('pnpm',['--dir',target.folder,'exec','vitest','run','--reporter=json','--outputFile=/tmp/units.json',...target.paths])
const report={gates:{},cases:[],acceptance:[]}
function send(){console.log(JSON.stringify(report))}
if(!fs.existsSync('/tmp/units.json')){report.gates['Changed unit tests']=false;report.detail=diagnostic('pnpm exec vitest run',u);send();process.exit(0)}
const vitest=JSON.parse(fs.readFileSync('/tmp/units.json'))
for(const s of vitest.testResults||[])for(const t of s.assertionResults||[]){
 report.cases.push({id:s.name+' '+t.fullName,status:t.status})
}
report.cases.sort((a,b)=>a.id.localeCompare(b.id))
report.gates['Changed unit tests']=u.status===0&&report.cases.length>0&&report.cases.every(x=>x.status==='passed')&&!vitest.numRuntimeErrorTestSuites
if(kind==='original'||!report.gates['Changed unit tests']){if(kind!=='original')report.detail=diagnostic('pnpm exec vitest run',u);send();process.exit(0)}
// The factory's own script tests take many minutes and do not exercise the product code, so only the product tests run.
const ownTest=JSON.parse(fs.readFileSync('package.json','utf8')).scripts?.test||''
const productOnly=/^\s*(?:\.\/)?(?:\.tinyfactory|factory)\/scripts\/test-factory\.sh\s*&&\s*pnpm\s+(?:-r|--recursive)\s+test\s*$/.test(ownTest)
for(const [label,script] of [['Lint','lint'],['Types','typecheck'],['Unit suite','test'],['Build','build'],['Browser suite','test:e2e']]){
 const args=script==='test'&&productOnly?['-r','test']:[script]
 const r=run('pnpm',args)
 report.gates[label]=r.status===0
 if(r.status!==0){report.detail=diagnostic('pnpm '+args.join(' '),r);break}
}
if(report.gates['Browser suite']){
 const files=[]
 function search(dir){
  for(const item of fs.readdirSync(dir,{withFileTypes:true})){
   const name=path.join(dir,item.name)
   if(name.endsWith('test-results/results.json')&&item.isFile())files.push(name)
   if(item.isDirectory()&&(!ignore.has(item.name)||item.name==='test-results'))search(name)
  }
 }
 search('.')
 function walk(s,parents=[]){
  for(const spec of s.specs||[]){
   const f=target.acceptance.find(x=>spec.file&&(x===spec.file||x.endsWith('/'+spec.file)))
   if(f)for(const t of spec.tests||[])report.acceptance.push({file:f,id:[f,...parents,spec.title,t.projectName].join(' '),ok:t.expectedStatus==='passed'&&t.status==='expected'&&t.results?.length>0&&t.results.every(r=>r.status==='passed')})
  }
  for(const child of s.suites||[])walk(child,[...parents,child.title])
 }
 for(const f of files)walk(JSON.parse(fs.readFileSync(f)))
 report.acceptance.sort((a,b)=>a.id.localeCompare(b.id))
 report.gates['Acceptance specs']=target.acceptance.every(f=>report.acceptance.some(t=>t.file===f))&&report.acceptance.every(t=>t.ok)
}
send()
