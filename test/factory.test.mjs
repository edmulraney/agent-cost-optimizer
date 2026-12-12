import {test} from 'node:test'
import assert from 'node:assert/strict'
import {page} from '../factory/page.cjs'
import {recorded} from '../factory/context.mjs'
import {route,evidence,localKey} from '../factory/gateway.mjs'
import {writeFileSync,mkdtempSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join as joinPath} from 'node:path'
import {assess,discriminates,comparable,checkHosts} from '../factory/run.mjs'
import {diagnostic} from '../factory/diagnostics.mjs'
const content='line 1\nline 2\nline 3\nline 4'
const read={tool_name:'Read',tool_input:{file_path:'src/a.ts'},tool_response:{type:'text',file:{content,startLine:7,numLines:4,totalLines:100}}}
const bash=command=>({tool_name:'Bash',tool_input:{command},tool_response:{stdout:content,stderr:'',interrupted:false}})
test('baseline is unchanged, Read uses complete lines and reports continuation',()=>{
 assert.equal(page(read,0),undefined)
 assert.equal(page(read,1000),undefined)
 const f=page(read,14).hookSpecificOutput.updatedToolOutput.file
 assert.equal(f.numLines,2)
 assert.equal(f.totalLines,100)
 assert.match(f.content,/^line 1\nline 2\n.*offset 9 /)
 assert.equal(read.tool_response.file.content,content)
})
test('simple cat participates, edit, shell pipelines, tests and error output are left alone',()=>{
 assert.match(page(bash('cat src/main.ts'),14).hookSpecificOutput.updatedToolOutput.stdout,/offset 3 /)
 for(const command of ['pnpm test','git diff','cat a.ts | grep x','cat a.ts && pnpm test','cat a.ts b.ts','sed -n 1,200p x.ts','cat ticket.txt'])assert.equal(page(bash(command),14),undefined)
 assert.equal(page({...read,tool_name:'Edit'},14),undefined)
 const error=bash('cat a.ts');error.tool_response.stderr='warning'
 assert.equal(page(error,14),undefined)
})
test('ticket recovery requires historical tool pair, skill and actual criteria',()=>{
 const frame=content=>({message:{content}})
 const events=[{type:'system',subtype:'init',model:'claude-test'},frame([{type:'tool_use',id:'r',name:'Read',input:{file_path:'/code/.claude/skills/implement/SKILL.md'}},{type:'tool_use',name:'Bash',id:'a',input:{command:'factory/scripts/thread.sh 123'}}]),frame([{type:'tool_result',tool_use_id:'a',content:'# Ticket #123\n## Acceptance criteria\n- add\n- subtract\n## Docs\nNotes'}])]
 assert.equal(recorded(events,123).ac,'- add\n- subtract')
 assert.throws(()=>recorded(events,12))
 assert.throws(()=>recorded(events.slice(0,2),123))
})
test('only Messages API requests, no untrusted auth, and only actual model input counts',()=>{
 const m={method:'POST',url:'/v1/messages?beta=true',headers:{authorization:'untrusted','x-api-key':'other',host:'other'}}
 assert.deepEqual(route(m),{'content-type':'application/json'})
 for(const url of ['https://other.site','/v1/files','/v1/messages/../files','/v1/messages?q=test'])assert.equal(route({...m,url}),null)
 const body=page(read,14).hookSpecificOutput.updatedToolOutput.file.content
 const req=type=>JSON.stringify({messages:[{role:'user',content:[{type,content:body}]}]})
 assert.equal(evidence(req('tool_result')),1)
 assert.equal(evidence(req('text')),0)
})
test('failed controls, missing acceptance, changed test identities or unused paging block savings',()=>{
 const reference={cases:[{id:'unit',status:'passed'}],acceptance:[{id:'browser',ok:true}],gates:Object.fromEntries(['Changed unit tests','Lint','Types','Unit suite','Build','Browser suite','Acceptance specs'].map(k=>[k,true]))}
 assert.equal(assess(reference).failures.length,0)
 assert.equal(discriminates(reference,reference),false)
 assert.ok(discriminates({cases:[{id:'unit',status:'failed'}]},reference))
 assert.ok(assess({...reference,acceptance:[]},reference).failures.length)
 assert.ok(assess({...reference,cases:[{id:'other',status:'passed'}]},reference).failures.length)
 const a={ok:true,failures:[],primary:['m'],models:['m'],cost:2,shortened:0,inputTokens:1,outputTokens:1}
 const b={...a,shortened:1,cost:3}
 assert.ok(comparable([a,b],4))
 for(const patch of [{primary:['different']},{primary:[]},{primary:['m','other']},{cost:5},{ok:false},{shortened:0},{models:['other']},{failures:['Build']}])assert.equal(comparable([a,{...b,...patch}],4),false)
})
test('API key comes from the environment, then a local .env, and must look like a key',()=>{
 const k='sk-ant-api03-abcdefghij',f=joinPath(mkdtempSync(joinPath(tmpdir(),'aco-')),'.env')
 assert.equal(localKey({},f),'')
 writeFileSync(f,'OTHER=1\nexport ANTHROPIC_API_KEY="'+k+'"\r\nMORE=2\n')
 assert.equal(localKey({},f),k)
 assert.equal(localKey({ANTHROPIC_API_KEY:'sk-ant-env-0123456789'},f),'sk-ant-env-0123456789')
 writeFileSync(f,'ANTHROPIC_API_KEY=not-a-key\n')
 assert.equal(localKey({},f),'')
})
test('lint output shows the failed command, strips terminal escapes and limits excerpts',()=>{
 const report=diagnostic('pnpm lint',{status:1,stdout:'\x1b[31mMissing command\x1b[0m\n'+'x'.repeat(4000),stderr:'jq: command not found\nTOKEN=exampleSecret'})
 assert.match(report,/pnpm lint · exit 1\nMissing command/)
 assert.match(report,/jq: command not found/)
 assert.doesNotMatch(report,/exampleSecret/)
 assert.ok(report.length<3300)
})
test('check containers reach Google Fonts plus listed hosts, and malformed entries are dropped',()=>{
 assert.deepEqual(checkHosts(''),['fonts.googleapis.com','fonts.gstatic.com'])
 assert.deepEqual(checkHosts('RunDida.com, fonts.gstatic.com  *.evil.com http://x.y localhost'),['fonts.googleapis.com','fonts.gstatic.com','rundida.com'])
})
