import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {indexSource} from '../live/structure.mjs'
import {handle} from '../live/tools.mjs'
const code='import {x} from "./lib"\nexport type Value = number\nexport function double(n:Value){ return n*2 }\nconst plus=(n:number)=>n+1'
test('outline keeps names and line numbers, selection restores bodies',()=>{
  const idx=indexSource(code)
  assert.match(idx.outline,/L3–3 export function double/)
  assert.doesNotMatch(idx.outline,/return n|n\+1/)
  assert.equal(idx.read([3,4]),code.split('\n').slice(2).join('\n'))
  assert.throws(()=>idx.read([0]))
})
test('MCP outline, selection and fallback are accessible with no extra file access',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'reader-'))
 try {
 const call=(args)=>handle({files:{'a.ts':code},limit:'structure',dir},{id:1,method:'tools/call',params:{name:'read',arguments:{file:'a.ts',...args}}}).result
 assert.match(call({}).content[0].text,/double/)
 assert.equal(call({ids:[3]}).content[0].text,code.split('\n')[2])
 assert.equal(call({full:true}).content[0].text,code)
 assert.ok(call({ids:[0]}).isError)
 assert.ok(call({file:'b.ts'}).isError)
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
})
