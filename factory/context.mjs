import fs from 'node:fs'
import path from 'node:path'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'

const git=(dir,...args)=>execFileSync('git',['-C',dir,...args],{encoding:'utf8',maxBuffer:128*1024**2,timeout:30000,stdio:['ignore','pipe','pipe']})
function transcript(dir,issue,run){
 const folder='issue-'+issue, pattern=new RegExp('^[0-9TZ-]+esme-run'+run+'[.]json$')
 const disk=path.join(dir,folder)
 if(fs.existsSync(path.join(dir,'measures.jsonl'))&&fs.existsSync(disk)){
   const name=fs.readdirSync(disk).find(f=>pattern.test(f))
   if(name)return fs.readFileSync(path.join(disk,name),'utf8')
 }
 for(const ref of ['refs/remotes/origin/sessions','refs/heads/sessions']){
  try{
   const sha=git(dir,'rev-parse','--verify',ref+'^{commit}').trim()
   const name=git(dir,'ls-tree','--name-only',sha+':'+folder).split('\n').find(f=>pattern.test(f))
   if(name)return git(dir,'show',sha+':'+folder+'/'+name)
  }catch{}
 }
 throw Error('No recorded Esme build for this run. Choose a product build with its sessions branch in the local clone.')
}
export function recorded(events,issue){
 const init=events.find(e=>e.type==='system'&&e.subtype==='init')
 const uses=new Set()
 let ticket='',skill=''
 for(const e of events){
  if(e.parent_tool_use_id||e.isSidechain)continue
  if(!Array.isArray(e.message?.content))continue
  for(const b of e.message.content){
   if(b.type==='tool_use'&&b.name==='Read'&&b.input?.file_path?.endsWith('/.claude/skills/implement/SKILL.md'))skill=b.id
   if(b.type==='tool_use'&&b.name==='Bash'&&new RegExp('(?:^|/)thread[.]sh\\s+'+issue+'(?:\\s|$)').test(b.input?.command||''))uses.add(b.id)
   if(b.type==='tool_result'&&uses.has(b.tool_use_id)&&!b.is_error&&!ticket){
    const s=typeof b.content==='string'?b.content:(b.content||[]).map(c=>c.text).join('\n')
    if(s.includes('#'+issue)&&!/output too large|<persisted-output>|<truncated>/i.test(s))ticket=s
   }
  }
 }
 if(!skill||!ticket)throw Error('Cannot recover the original Esme skill call and ticket thread. No factory comparison will run.')
 const criteria=ticket.match(/^#{1,5}\s+Acceptance criteria[^\n]*/im)
 // A multiline end anchor would end the section at the first line.
 const ac=criteria?ticket.slice(criteria.index).split('\n').slice(1).join('\n').split(/\n#{1,5}\s/)[0].trim():''
 if(!ac)throw Error('The captured ticket has no acceptance criteria section. Choose another build.')
 if(!/^claude-[\w.-]+$/.test(init?.model||''))throw Error('No recorded model. Choose another build.')
 return {ticket,model:init.model,ac}
}
export function factorySpec(p,issue,run){
 if(!Number.isSafeInteger(issue)||issue<=0||!/^\d+$/.test(run))throw Error('Missing ticket or build ID.')
 const rec=recorded(JSON.parse(transcript(p.dir,issue,run)),issue)
 const get=f=>{try{return git(p.dir,'show',p.base+':'+f)}catch{return ''}}
 const skill=get('.claude/skills/implement/SKILL.md')
 const workflow=get('.github/workflows/implement.yml')||get('.tinyfactory/workflows/implement.yml')||get('factory/workflows/implement.yml')
 if(!skill||!workflow)throw Error('Esme’s skill or implement workflow is missing from the pre-merge code.')
 const effort=workflow.match(/AGENT_EFFORT\s*\|\|\s*['"](low|medium|high|xhigh|max)['"]/)?.[1]||'medium'
 const pkg=JSON.parse(get('package.json')||'{}')
 if(!get('pnpm-lock.yaml')||!['lint','typecheck','test','build','test:e2e'].every(k=>pkg.scripts?.[k]))throw Error('Factory mode requires a pnpm project with lint, typecheck, test, build and test:e2e.')
 const changed=git(p.dir,'diff','--name-only','--diff-filter=AM','-z',p.base,p.ref).split('\0')
 const acceptance=changed.filter(f=>/(?:^|\/)e2e\/.*\.(?:spec|test)\.[cm]?[jt]sx?$/.test(f))
 if(!acceptance.length)throw Error('No changed browser acceptance tests found. Choose a product PR with unit and acceptance tests, or select the limited PR test.')
 const fp=createHash('sha256').update(JSON.stringify([rec.ticket,rec.model,skill,effort,p.base])).digest('hex').slice(0,12)
 return {...rec,issue,effort,fp,acceptance,run}
}
