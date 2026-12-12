#!/usr/bin/env node
// Records one ordinary (unpaged) session for each ticket of the demo project, as the history that Profile and Simulate read.
// Writes smoke/race-planner/: measures.jsonl and the session transcripts, in the layout of a sessions branch.
//   node smoke/record.mjs             (API billing, well under a dollar)
//   node smoke/record.mjs --only=8    one ticket, printed and not saved
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {fileURLToPath} from 'node:url'
import {randomBytes} from 'node:crypto'
import {spawnSync} from 'node:child_process'
import {smokeProject,demoRepo,demoPRs,demoTicket} from './project.mjs'
import {dockerfile} from '../factory/run.mjs'
import {gateway,localKey} from '../factory/gateway.mjs'
import {copyGit} from '../ui/pr.mjs'

const here=fileURLToPath(new URL('.',import.meta.url)),factory=path.join(here,'..','factory')
const key=localKey(process.env,path.join(here,'..','.env'))
if(!key){console.error('Needs ANTHROPIC_API_KEY in the environment or in .env');process.exit(1)}
const id='aco-'+randomBytes(8).toString('hex'),image=id+':local',deps=id+'-deps',container=id+'-job'
const only=+(process.argv.find(a=>a.startsWith('--only='))||'').slice(7),homes=[]
const root=fs.mkdtempSync(path.join(os.tmpdir(),'aco-record-'))
const dir=n=>{const d=path.join(root,n);fs.mkdirSync(d,{recursive:true});return d}
const docker=(args,input)=>{const p=spawnSync('docker',args,{input,encoding:'utf8',maxBuffer:64*1024**2});if(p.status!==0)throw Error('docker '+args[0]+' failed: '+p.stderr.slice(-400));return p.stdout}
const f=smokeProject({demo:true})
try{
 const base=dir('base'),input=dir('input'),record=dir('record')
 copyGit(f.project,f.project.base,base)
 const pkg=JSON.parse(fs.readFileSync(path.join(base,'package.json'))),lock=fs.readFileSync(path.join(base,'pnpm-lock.yaml'),'utf8')
 docker(['build','-q','-t',image,'-'],dockerfile(pkg.packageManager.match(/^pnpm@(\d+\.\d+\.\d+)/)[1],lock.match(/(?:@playwright\/test|playwright)@(\d+\.\d+\.\d+)/)[1]))
 const manifests=dir('manifests')
 for(const n of ['package.json','pnpm-lock.yaml'])fs.copyFileSync(path.join(base,n),path.join(manifests,n))
 docker(['run','--rm','-v',manifests+':/manifests:ro','-v',deps+':/target',image,'sh','-ec','cp -R /manifests/. /target/ && cd /target && pnpm install --frozen-lockfile --ignore-scripts'])
 // The session process is factory/inside.mjs, with one added line that keeps the raw stream.
 const source=fs.readFileSync(path.join(factory,'inside.mjs'),'utf8'),mark="  try{e=JSON.parse(line)}catch{return}\n"
 if(!source.includes(mark))throw Error('factory/inside.mjs changed shape, so the recorder cannot keep its stream.')
 fs.writeFileSync(path.join(record,'inside.mjs'),source.replace(mark,mark+"  fs.appendFileSync('/home/node/transcript.jsonl',line+'\\n')\n"))
 const out=path.join(here,demoRepo),rows=[]
 if(!only)fs.rmSync(out,{recursive:true,force:true})
 for(const [i,t] of demoPRs.entries()){
  if(only&&t.issue!==only)continue
  const home=id+'-home'+t.issue;homes.push(home)
  fs.writeFileSync(path.join(input,'ticket.txt'),demoTicket(t.issue))
  fs.writeFileSync(path.join(input,'session.json'),JSON.stringify({model:f.spec.model,effort:f.spec.effort,issue:t.issue,limit:0,budget:f.budget}))
  const script='mkdir /home/node/repo && cd /home/node/repo && cp -R /base/. . && git init -q -b main && git config user.name Esme && git config user.email replay@localhost && git add . && git commit -qm snapshot && cp -R /deps/. . && exec node /opt/record/inside.mjs'
  const start=['run','--rm','--name',container,'--cap-drop=ALL','--security-opt=no-new-privileges','--pids-limit=768','--memory=6g','--cpus=2','-i','--network=none','--user=1000:1000','-e','HOME=/home/node','-e','CI=1','-v',factory+':/opt/replay:ro','-v',record+':/opt/record:ro','-v',deps+':/deps:ro','-v',base+':/base:ro','-v',home+':/home/node','-v',input+':/input:ro',image,'sh','-ec',script]
  console.log('Recording #'+t.issue+' '+t.title+' on '+f.spec.model+'…')
  const metrics=await gateway(start,key,()=>{})
  if(!metrics.ok)throw Error('The session for #'+t.issue+' did not finish cleanly.')
  const events=docker(['run','--rm','-v',home+':/home/node:ro',image,'cat','/home/node/transcript.jsonl']).split('\n').filter(Boolean).map(l=>JSON.parse(l))
  console.log('  '+events.length+' events · $'+metrics.cost.toFixed(4)+' · '+metrics.readCount+' reads')
  if(only){
   for(const e of events)for(const c of e.message?.content||[])if(c.type==='tool_use')console.log('  '+c.name+' '+JSON.stringify(c.input).slice(0,300))
   continue
  }
  // Merge times a day apart, oldest first, ending today.
  const at=new Date(Date.now()-(demoPRs.length-1-i)*864e5).toISOString()
  fs.mkdirSync(path.join(out,'issue-'+t.issue),{recursive:true})
  fs.writeFileSync(path.join(out,'issue-'+t.issue,at.replace(/[-:]|\.\d+/g,'')+'-esme-run'+t.issue+'.json'),JSON.stringify(events))
  rows.push(JSON.stringify({pr:t.pr,issue:t.issue,title:t.title,merged_at:at,cost_usd:metrics.cost,fix_rounds:0}))
 }
 if(!only){fs.writeFileSync(path.join(out,'measures.jsonl'),rows.join('\n')+'\n');console.log('Saved to smoke/'+demoRepo)}
}finally{
 f.cleanup()
 spawnSync('docker',['rm','-f',container],{stdio:'ignore'});spawnSync('docker',['volume','rm',deps,...homes],{stdio:'ignore'});spawnSync('docker',['image','rm',image],{stdio:'ignore'})
 fs.rmSync(root,{recursive:true,force:true})
}
