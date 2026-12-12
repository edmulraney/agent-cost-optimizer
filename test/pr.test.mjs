import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {patch,grade,verdict} from '../ui/pr.mjs'
import {handle} from '../live/tools.mjs'

function temporary(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'aco-test-'))
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 return dir
}
test('PR controls require a failing original and a passing reference with the same test identities',()=>{
 const good=[{id:'add',pass:true}], bad=[{id:'add',pass:false}]
 grade(bad,good)
 for(const [a,b] of [[good,good],[good,bad],[[],[]],[[{id:'sub',pass:false}],good]])assert.throws(()=>grade(a,b))
})
test('PR comparisons need a binding limit, matching models and complete tests',()=>{
 const a={models:['m'],cost:3,total:3,passed:3,shortened:0}
 const b={...a,cost:2,shortened:1}
 assert.equal(verdict(a,b),1)
 assert.equal(verdict(a,{...b,cost:4}),-1)
 for(const x of [{cost:9},{shortened:0},{models:['d']},{passed:1},{total:2}])assert.equal(verdict(a,{...b,...x}),null)
})
test('only allowed source changes can be applied and edits must be unambiguous',t=>{
 const dir=temporary(t),f='lib.ts',file=path.join(dir,f)
 fs.writeFileSync(file,'x x y')
 const edit=(target,find)=>patch({files:[f]},dir,JSON.stringify({changes:[{path:target,find,replace:'z'}]}))
 for(const target of ['../lib.ts','lib.test.ts','other.ts'])assert.throws(()=>edit(target,'y'))
 assert.throws(()=>edit(f,'x'))
 edit(f,'y')
 assert.equal(fs.readFileSync(file,'utf8'),'x x z')
})
test('both policies allow targeted lines and literal search while only paged clips a large read',t=>{
 const dir=temporary(t),file='lib.ts',source='x'.repeat(6100)+'\nfunction add(){}'
 const read=(limit,args)=>handle({files:{[file]:source},project:true,dir,limit},{id:1,method:'tools/call',params:{name:'read',arguments:args}}).result.content[0].text
 for(const limit of [0,1500]){
   assert.match(read(limit,{search:'add'}),/lib.ts:2 function add/)
   assert.equal(read(limit,{file,start:2,end:2}),'End of selection\nfunction add(){}')
 }
 assert.match(read(0,{file}),/function add/)
 assert.equal(read(1500,{file}),'Next page 2\n'+'x'.repeat(6000))
 assert.match(read(1500,{file,page:2}),/function add/)
})
