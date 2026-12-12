// The tiny throwaway project behind the smoke test and the demo: a two-commit repository,
// the pre-merge code and then the merged change with its tests.
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {fileURLToPath} from 'node:url'
import {execFileSync} from 'node:child_process'

const here=fileURLToPath(new URL('.',import.meta.url))
// The smoke project is one tiny function. The demo project is a small race-planning library with four tickets.
// The live comparison builds the largest, the race summary: one function on top of eight helper modules of mixed sizes,
// so that an ordinary session reads far more than it needs.
export const demoRepo='race-planner'
export const demoPRs=[{pr:12,issue:8,title:'Race summary'},{pr:14,issue:9,title:'Club roster'},{pr:15,issue:11,title:'Short distances to two decimal places'},{pr:17,issue:13,title:'June is hotter than we charge for'}]
export const demoTicket=issue=>fs.readFileSync(path.join(here,'demo','tickets',issue+'.md'),'utf8')
export function smokeProject({demo=false,model}={}){
 const repo=fs.mkdtempSync(path.join(os.tmpdir(),'aco-smoke-'))
 const git=(...a)=>execFileSync('git',['-C',repo,'-c','user.name=Smoke','-c','user.email=smoke@localhost',...a],{encoding:'utf8'}).trim()
 const commit=(from,message)=>{
  fs.cpSync(path.join(here,demo?'demo':'.',from),repo,{recursive:true})
  git('add','-A');git('commit','-qm',message);return git('rev-parse','HEAD')
 }
 git('init','-q','-b','main')
 const base=commit('base','Pre-merge code'),ref=commit('merged',demo?'Implement the race summary':'Implement add'),name=demo?'summary':'add'
 const ticket=demo?demoTicket(8):'#1 Implement add\n\n`add(a, b)` in src/add.js throws. Make it return the sum of its two numbers.\n\n## Acceptance criteria\n\n- add(2, 3) returns 5\n- add(-2, -3) returns -5\n'
 return {
  project:{dir:repo,base,ref,suites:[{kind:'vitest',folder:'.',paths:['src/'+name+'.test.js']}]},
  spec:{ticket,model:model||(demo?'claude-sonnet-5-5':'claude-haiku-5-5'),effort:'low',issue:demo?8:1,acceptance:['e2e/'+name+'.spec.js'],fp:'smoke',run:'0'},
  // A page far smaller than the source files, so that reads are paged in the second session.
  pageTokens:demo?1500:100,budget:demo?3:1,
  cleanup:()=>fs.rmSync(repo,{recursive:true,force:true})
 }
}
