import {factorySpec} from './factory/context.mjs'
import {localKey} from './factory/gateway.mjs'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import http from 'node:http'
import {fileURLToPath} from 'node:url'
import {randomBytes} from 'node:crypto'
import {spawn,execFile,fork} from 'node:child_process'
import {promisify} from 'node:util'
import {prepare,checkHost} from './ui/pr.mjs'
import {engine} from './src/core.mjs'
import {readInput,join} from './src/input.mjs'

const root=fileURLToPath(new URL('.',import.meta.url))
process.chdir(root)
const read=p=>fs.readFileSync(p,'utf8'), mac=process.platform==='darwin'
const key=randomBytes(24).toString('hex')
const expand=s=>path.resolve(String(s).trim().replace(/^~(?=\/|$)/,os.homedir()))
const run=promisify(execFile)
const envKey=()=>localKey(process.env,path.join(root,'.env'))
let job={busy:false},active,origin
// A second copy of the app started with --demo works through the bundled demo project: its recorded sessions, then a live pair
// on its largest PR.
const demo=process.argv.includes('--demo')&&{repo:'race-planner',pr:12,issue:8}
const sample=JSON.parse(read('plan.snapshot.json'))
const discover=()=>{
 const dirs=['~/code','~/Code','~/projects','~/Developer','~/dev','~/repos','~/Documents/GitHub','~','..'].map(expand)
 return ['monte','tinyfactory','adverse-media-screen','yolobank'].map(n=>dirs.map(d=>path.join(d,n)).find(f=>fs.existsSync(path.join(f,'.git')))).filter(Boolean)
}
const names=discover()
let report=sample
let dirsByName=new Map(),titles=new Map(),current=null
function rowFor(a){
 const r=report.runs.find(r=>r.repo===a.repo&&r.pr===a.pr&&r.id===a.run&&engine().eligible(r))
 if(!r)throw Error('Run is no longer in the active profile. Refresh the profile.')
 return r
}
async function api(a){
 if(a.op==='init')return {names,mac,job,demo}
 if(a.op==='job')return job
 if(a.op==='browse'&&mac){
  const command=a.file?'POSIX path of (choose file with prompt "Choose a JavaScript or TypeScript file")':'POSIX path of (choose folder with prompt "Choose a local folder")'
  try{return {path:(await run('osascript',['-e',command],{timeout:90000})).stdout.trim()}}catch{return {path:''}}
 }
 if(['prepare','trial'].includes(a.op)&&(!Number.isSafeInteger(a.limit)||a.limit<250||a.limit>8000))throw Error('Pick a read limit from 250 to 8,000.')
 if(a.op==='prepare'){
  if(active) throw Error('Wait for the current experiment to finish.')
  current=null
  const r=rowFor(a),id=randomBytes(12).toString('hex')
  const pinned=r.pr===753&&r.repo==='monte'&&r.issue===598
  const dir=dirsByName.get(r.repo)||(pinned&&a.clone?.trim()?expand(a.clone):null)
  const meta={id,pr:r.pr,repo:r.repo,issue:r.issue,run:r.id,limit:a.limit,mode:a.mode,forecast:a.forecast}
  if(a.mode==='fixture'&&pinned){
   current={meta,repo:dir,example:false}
   return {...meta,count:7}
  }
  if(!['factory','pr'].includes(a.mode)||!dir)throw Error('Choose the local Git repository for this PR in Profile first.')
  const project=prepare(dir,r.pr)
  const title=titles.get(r.repo+'#'+r.pr)
  const ok=checkHost()
  if(a.mode==='factory'){
    if(!project.suites.some(s=>s.kind==='vitest'))throw Error('Factory verification requires changed Vitest and Playwright tests. Select a product PR or use Restricted for a smaller check.')
    const spec=factorySpec(project,r.issue,r.id)
    current={meta,project,spec,example:false}
    return {...meta,model:spec.model,effort:spec.effort,fp:spec.fp,run:spec.run,hasKey:!!envKey(),base:project.base.slice(0,8),ref:project.ref.slice(0,8),count:project.count,acceptance:spec.acceptance.length,docker:ok}
  }
  current={meta,project,issue:r.issue,title,example:false}
  return {...meta,base:project.base.slice(0,8),ref:project.ref.slice(0,8),count:project.count,targets:project.files.length,kinds:[...new Set(project.suites.map(s=>s.kind))],docker:ok}
 }
 if(a.op==='profile'){
  if(active)throw Error('Wait for the current experiment to finish.')
  current=null;dirsByName.clear();titles.clear()
  if(demo){
   const recorded=path.join(root,'smoke',demo.repo)
   if(!fs.existsSync(path.join(recorded,'measures.jsonl')))throw Error('No recorded sessions of the demo project. Run node smoke/record.mjs first.')
   report=readInput(recorded)
  }
  else if(a.type==='sample')report=sample
  else {
    const dirs=[...new Set(a.paths.split('\n').map(x=>x.trim()).filter(Boolean).map(expand))]
    if(!dirs.length)throw Error('Choose a folder first.')
    for(const d of dirs)if(!fs.statSync(d).isDirectory())throw Error('Choose a directory.')
    if(a.fetch && a.type==='repo')for(const d of dirs){
     await run('git',['-C',d,'fetch','origin','sessions:refs/remotes/origin/sessions'],{timeout:100000,env:{...process.env,GIT_TERMINAL_PROMPT:'0'}}).catch(()=>{throw Error('Could not fetch sessions for '+path.basename(d)+'. Check Git access or use the existing local branch.')})
    }
    report=join(dirs.map(d=>readInput(d,{traces:a.type==='traces',onTitle:(repo,pr,title)=>titles.set(repo+'#'+pr,typeof title==='string'?title:'')})))
    if(a.type==='repo')for(const d of dirs)dirsByName.set(path.basename(d),d)
  }
  return report
 }

 if(a.op==='trial'){
   if(active)throw Error('Another trial is already running.')
   if(a.live!==false&&a.live!=='confirmed')throw Error('Live trial requires confirmation.')
   const live=a.live==='confirmed'
   const choice=a.sample===true?{example:true,meta:{mode:'sample',limit:a.limit}}:current
   if(!choice||(!choice.example&&a.id!==choice.meta.id)||a.limit!==choice.meta.limit)throw Error('Select the PR again to confirm the current settings.')
   if(choice.project&&!checkHost())throw Error('Start Docker Desktop for this PR test suite.')
   if(choice.project&&live&&a.ack!==choice.meta.mode)throw Error('Confirm the selected PR first.')
   const extra={}
   if(choice.spec&&live){
    if(!Number.isInteger(a.budget)||a.budget<1||a.budget>50)throw Error('Choose a target from $1 to $50 per session.')
    const key=String(a.apiKey||'').trim()||envKey()
    if(!/^sk-ant-[a-zA-Z0-9_-]{10,}$/.test(key))throw Error('Factory replay needs an Anthropic API key.')
    extra.apiKey=key;extra.budget=a.budget
   }
   job={busy:true,runs:[],live,limit:a.limit,meta:choice.meta,example:choice.example,message:'Checking the task and test controls…'}
   active=fork('./ui/trial.mjs',[],{silent:true,detached:process.platform!=='win32'})
   const child=active
   watch(child,(choice.meta.repo?choice.meta.repo+' #'+choice.meta.pr:'sample')+' · '+(live?'Claude comparison':'test controls, no model calls'))
   child.send({...choice,...extra,live,limit:a.limit})
   return job
 }
 if(a.op==='demoRun'&&demo){
   if(active)throw Error('Another trial is already running.')
   const apiKey=envKey()
   if(!apiKey)throw Error('The demo needs an Anthropic API key in ANTHROPIC_API_KEY or the .env file.')
   const limit=Number.isInteger(a.limit)&&a.limit>=100&&a.limit<=20000?a.limit:1500
   job={busy:true,runs:[],live:true,limit,meta:{id:'demo',repo:demo.repo,pr:demo.pr,mode:'factory',limit},example:false,message:'Preparing the demo project…'}
   active=fork('./ui/trial.mjs',[],{silent:true,detached:process.platform!=='win32'})
   watch(active,demo.repo+' #'+demo.pr+' · Claude comparison')
   active.send({demo:true,apiKey,limit})
   return job
 }
 if(a.op==='stop'&&active){job.error='Stopped by user. Prior requests may still count towards usage.';stop();return job}
 throw Error('Action unavailable.')
}
function watch(child,label){
 const log=s=>console.log(new Date().toLocaleTimeString()+'  '+s)
 log('Started '+label)
 child.stderr.on('data',d=>process.stderr.write(d))
 child.stdout.on('data',()=>{})
 child.on('message',v=>{
  if(v.error)log('Error: '+v.error)
  else if(v.message&&v.message!==job.message)log(v.message)
  if(v.detail&&v.detail!==job.detail)log('Failed command and output:\n'+v.detail)
  job={...job,...v}
 })
 child.on('error',()=>{job.error='Could not start experiment.';log(job.error)})
 child.on('close',code=>{if(code&&!job.error){job.error='Experiment stopped.';log(job.error)} job.busy=false;active=null;log('Finished')})
}
function stop(){
 if(!active)return
 try{if(process.platform!=='win32')process.kill(-active.pid,'SIGTERM');else active.kill()}catch{}
}
process.on('exit',stop)
process.on('SIGINT',()=>process.exit())
process.on('SIGTERM',()=>process.exit())
const server=http.createServer(async(req,res)=>{
 const send=(v,status=200,type='application/json')=>{res.writeHead(status,{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store','X-Frame-Options':'DENY','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-src 'self' blob:; base-uri 'none'; frame-ancestors 'none'"});res.end(type==='application/json'?JSON.stringify(v):v)}
 try{
 if(req.headers.host!==new URL(origin).host)return send({},403)
 if(req.method==='GET'&&req.url==='/')return send(read('ui/index.html').replace('__KEY__',key),200,'text/html')
 if(req.method==='GET'&&req.url==='/app.js')return send('const engine='+engine.toString()+';\n'+read('ui/app.js'),200,'text/javascript')
 if(req.method!=='POST'||req.url!=='/api'||req.headers.origin!==origin||req.headers['x-app-key']!==key)return send({},403)
 let body=''
 req.setEncoding('utf8')
 for await(const piece of req){body+=piece;if(body.length>20000)throw Error('Input too long.')}
 send(await api(JSON.parse(body)))
 }catch(e){send({error:e.message.slice(0,480)},400)}
})
server.listen(0,'127.0.0.1',()=>{
 origin='http://127.0.0.1:'+server.address().port
 console.log('Agent Cost Optimiser is running at '+origin)
 if(!process.argv.includes('--no-open')){
  const exe=mac?'open':process.platform==='win32'?'explorer.exe':'xdg-open'
  spawn(exe,[origin],{stdio:'ignore'}).on('error',()=>console.log('Open '+origin+' in your browser.'))
 }
})
