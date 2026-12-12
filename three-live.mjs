import fs from 'node:fs'
import {spawnSync} from 'node:child_process'
import {invoke} from './live/run.mjs'
import {commit,loadSources,createJudge,inputFiles,task} from './live/monte.mjs'
const args=process.argv.slice(2)
const live=args[0]==='--live'
if(!live && args[0]!=='--preflight') {
  console.log('node three-live.mjs --preflight [path-to-monte]\nnode three-live.mjs --live [path-to-monte]\nLive sends source to Claude. Soft targets: $5 each, $15 total. Omit path to use gh.')
  process.exit()
}
if(args.length>2||args[1]?.startsWith('-'))throw Error('Expected an optional repository path.')
const src=loadSources(args[1])
const {reference,missing,judge}=await createJudge(src)
console.log('Reference:',reference.passed+'/7. Incomplete:',missing.passed+'/7.')
if(!live)process.exit()
if(spawnSync('claude',['auth','status']).status!==0)throw Error('Install Claude Code and run claude auth login')
const help=spawnSync('claude',['--help'],{encoding:'utf8'}).stdout
if(!help.includes('--restricted')||!help.includes('--max-budget-usd'))throw Error('Update Claude Code.')
const filename='three-results-'+Date.now()+'.json'
const out={commit,model:'sonnet',capPerRun:5,budget:15,started:new Date().toISOString(),runs:{},verdicts:{}}
const save=()=>fs.writeFileSync(filename,JSON.stringify(out,null,2)+'\n',{mode:0o600})
fs.writeFileSync(filename,'{}',{flag:'wx',mode:0o600})
const prompt=task.replace('Request another page only if needed.','Use the read tool as documented. Request extra information only when needed.')
let spent=0
console.log('Saving trial metrics to '+filename+'. Estimated stop $5 per run. Actual use can exceed this.')
for(const [key,policy] of [['full',0],['paged',1500],['structure','structure']]){
  out.pending=key
  save()
  console.log('Running',key)
  const {code,...metrics}=invoke(inputFiles(src),out.model,policy,out.capPerRun,prompt)
  spent+=metrics.cost
  let tests
  try{tests=judge(code)} catch{tests={passed:0,total:7,error:'Invalid solution or evaluation failed'}}
  const run={...metrics,...tests}
  out.runs[key]=run
  delete out.pending
  out.recordedCost=spent
  console.log(key,run.passed+'/7','$'+metrics.cost.toFixed(4),metrics.readCount+' reads')
  if(key!=='full'){
    const base=out.runs.full
    const used=key==='paged'?run.shortened:run.outlines
    const failures=[]
    if(base.passed!==7||run.passed!==7)failures.push('Checks failed')
    if(!base.models.length||JSON.stringify(base.models)!==JSON.stringify(run.models))failures.push('Model sets differ or unknown')
    if(Math.max(base.cost,run.cost)>out.capPerRun)failures.push('Session over target')
    if(!used)failures.push('Read policy had no effect')
    if(spent>out.budget)failures.push('Exceeded total budget')
    const savings=failures.length?null:base.cost-run.cost
    out.verdicts[key]={failures,savings}
    console.log(failures.length?failures.join(', '):'Estimated USD saved vs full: '+savings.toFixed(4))
  }
  save()
  if((key==='full'&&tests.passed!==7)||run.cost>out.capPerRun||!run.models.length){
    console.error('Stopped. Failed baseline, unknown model or cost above target.')
    process.exitCode=2
    break
  }
}
