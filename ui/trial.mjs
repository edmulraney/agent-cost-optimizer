import {runFactory} from '../factory/run.mjs'
import {runPR} from './pr.mjs'
import {spawnSync} from 'node:child_process'
import {invoke} from '../live/run.mjs'
import {loadSources,createJudge,inputFiles,task} from '../live/monte.mjs'
import {localJudge,checks,prompt,files} from './exercise.mjs'
process.once('message',async ({repo,example,live,limit,project,issue,title,spec,apiKey,budget,demo})=>{
 try{
 if(demo){
  const {smokeProject}=await import('../smoke/project.mjs'),f=smokeProject({demo:true})
  try{await runFactory(f.project,f.spec,limit||f.pageTokens,true,apiKey,f.budget,v=>process.send(v))}finally{f.cleanup()}
  return
 }
 if(spec){await runFactory(project,spec,limit,live,apiKey,budget,v=>process.send(v));return}
 if(project){
  if(live&&spawnSync('claude',['auth','status'],{encoding:'utf8',timeout:12000}).status!==0)throw Error('Open Claude Code and sign in before starting a live comparison.')
  await runPR(project,issue,title,limit,live,data=>process.send(data))
  return
 }
 const src=example?null:loadSources(repo||undefined)
 const {reference,missing,judge}=example?await localJudge():await createJudge(src)
 const labels=example?checks:['Ordering and calculations','No future data','Classification rules','Empty dataset','Aggregate statistics','Missing baseline','Insufficient history']
 const testPrompt=example?prompt:task.replace('Request another page only if needed.','Use the read tool as documented. Request extra information only when needed.')
 const input=example?files:inputFiles(src)
 const out={labels,reference:reference.passed,missing:missing.passed,runs:[],spent:0}
 const push=(message)=>process.send({...out,message})
 push('Test controls checked')
 if(live){
  const auth=spawnSync('claude',['auth','status'],{encoding:'utf8',timeout:12000})
  if(auth.error||auth.status!==0)throw Error('A signed-in Claude Code installation is required. Open Claude Code, sign in and retry.')
  const help=spawnSync('claude',['--help'],{encoding:'utf8'}).stdout
  if(!help?.includes('--restricted')||!help.includes('--max-budget-usd'))throw Error('This experiment requires a current version of Claude Code with restricted mode and budget support.')
  for (const [name,method] of [['Baseline',0],['Paged',limit]]){
    push('Testing '+name.toLowerCase()+' with Claude…')
    const {code,...usage}=invoke(input,'sonnet',method,5,testPrompt)
    let test
    try{test=judge(code)}catch{test={passed:0,total:7,results:Array(7).fill(false)}}
    const baseline=out.runs[0]
    const valid=usage.models.length>0&&usage.cost<=5
    const active=method===0||!!(method==='structure'?usage.outlines:usage.shortened)
    let verdict='Baseline'
    if(!valid)verdict='Inconclusive'
    else if(test.passed!==7)verdict='Failed checks'
    else if(!active)verdict='Policy unused'
    else if(baseline)verdict=JSON.stringify(usage.models)!==JSON.stringify(baseline.models)?'Model mismatch':usage.cost<baseline.cost?'Cheaper on this trial':'Keep baseline'
    out.runs.push({...usage,...test,name,verdict})
    out.spent+=usage.cost
    if(!valid||(!baseline&&test.passed!==7)){push('Stopped early. Check the recorded results.');return}
  }
 }
 if(live&&['Cheaper on this trial','Keep baseline'].includes(out.runs[1]?.verdict))out.delta=out.runs[0].cost-out.runs[1].cost
 push(live?'Trial complete. Costs are estimates at API rates.':'Checks complete. No model calls.')
 }catch(err){process.send({error:err.message.slice(0,440)})}
})
