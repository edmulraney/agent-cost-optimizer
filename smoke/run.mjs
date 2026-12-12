#!/usr/bin/env node
// Fast end-to-end check of the factory pipeline on a tiny throwaway project.
//   node smoke/run.mjs          free: image, install, the seven checks, the pre-merge control
//   node smoke/run.mjs --live   also two short Claude sessions and the comparison (API billing, a few cents)
//   node smoke/run.mjs --demo   the live run on the demo project at 1,500 tokens a page, with a before and after table
//                               (a constructed case: eight helper modules of mixed sizes whose functions sit at the top; --model=claude-… changes
//                               the model, --free runs only the checks)
import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {smokeProject} from './project.mjs'
import {runFactory} from '../factory/run.mjs'
import {localKey} from '../factory/gateway.mjs'

const here=fileURLToPath(new URL('.',import.meta.url))
const demo=process.argv.includes('--demo'),live=process.argv.includes('--live')||(demo&&!process.argv.includes('--free'))
const key=live?localKey(process.env,path.join(here,'..','.env')):''
if(live&&!key){console.error('--live needs ANTHROPIC_API_KEY in the environment or in .env');process.exit(1)}

const {project,spec,pageTokens,budget,cleanup}=smokeProject({demo,model:(process.argv.find(a=>a.startsWith('--model='))||'').slice(8)})
const model=spec.model

const started=Date.now()
let last='',state={}
const say=s=>console.log(String(((Date.now()-started)/1000).toFixed(1)).padStart(6)+'s  '+s)
let failure
try{
 await runFactory(project,spec,pageTokens,live,key,budget,s=>{state=s;if(s.message!==last){last=s.message;say(s.message)}})
}catch(e){failure=e.message}
finally{cleanup()}

const controls=state.controls||{},tick=v=>v===true?'pass':v===false?'FAIL':'not run'
console.log('\nSteps')
const steps=[['Image, dependencies and snapshots',!!state.reference]]
for(const k of state.labels||[])steps.push(['Merged code · '+k,controls[k]])
steps.push(['Pre-merge code fails the new unit tests',state.original?state.original.passed<state.original.total:undefined])
if(live){
 for(const name of ['Baseline','Paged']){
  const r=(state.runs||[]).find(x=>x.name===name)
  steps.push([name+' session ran on '+(r?.primary?.join(', ')||'no model')+(r?' · $'+(r.cost||0).toFixed(4)+' · '+Math.round((r.durationMs||0)/1000)+'s':''),r?r.verdict==='Passed':undefined])
 }
 steps.push(['Paged results reached the model in the second session',state.runs?.[1]?state.runs[1].shortened>0:undefined])
 steps.push(['Comparison produced a cost difference',Number.isFinite(state.delta)?true:state.runs?.length===2?false:undefined])
}
for(const [name,v] of steps)console.log('  '+tick(v).padEnd(8)+name)
if(live&&state.runs?.length){
 const n=v=>Number.isFinite(v)?Math.round(v).toLocaleString('en-US'):'—',cols=[['Session',r=>r.name],['Cost USD',r=>'$'+(r.cost||0).toFixed(4)],['Input tokens',r=>n(r.inputTokens)],['of which cached',r=>n(r.cacheHits)],['Output tokens',r=>n(r.outputTokens)],['Reads',r=>n(r.readCount)],['Paged results',r=>n(r.shortened)],['Requests',r=>n(r.turns)],['Time',r=>((r.durationMs||0)/1000).toFixed(1)+'s'],['Checks',r=>r.passed+'/'+r.total]]
 const rows=[cols.map(c=>c[0]),...state.runs.map(r=>cols.map(c=>String(c[1](r))))],w=cols.map((_,i)=>Math.max(...rows.map(r=>r[i].length)))
 console.log('\nBefore and after · '+model+' · '+pageTokens.toLocaleString('en-US')+' tokens per page')
 for(const r of rows)console.log('  '+r.map((v,i)=>i?v.padStart(w[i]):v.padEnd(w[i])).join('   '))
 if(Number.isFinite(state.delta)){const pct=Math.abs(state.delta/state.runs[0].cost*100).toFixed(1);console.log('\n  '+(state.delta>0?'SAVED $'+state.delta.toFixed(4)+' · '+pct+'% cheaper with paging':state.delta<0?'COST $'+(-state.delta).toFixed(4)+' MORE · '+pct+'% dearer with paging':'No difference in cost')+' · one pair of sessions')}
}
if(state.detail)console.log('\nFailed command and output\n'+state.detail)
if(failure)console.log('\nError: '+failure)
const ok=!failure&&steps.every(([,v])=>v===true)
console.log('\n'+(ok?'SMOKE TEST PASSED':'SMOKE TEST FAILED')+' in '+((Date.now()-started)/1000).toFixed(0)+'s'+(live?' · spent $'+(state.spent||0).toFixed(4):' · no model calls'))
process.exit(ok?0:1)
