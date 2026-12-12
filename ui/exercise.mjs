import {getQuickJS} from 'quickjs-emscripten'
import ts from 'typescript'
import fs from 'node:fs'
export const checks=['Cheaper and valid','More expensive','Same cost','Incomplete tests','Unused limit','Different models','Over budget']
export const prompt='Implement a new TypeScript helper. Read run.mjs with the provided read tool and follow the existing compare(a,b,limit) semantics exactly. Submit one standalone TypeScript file containing export function decide(a,b,limit). Return only the string "adopt" for comparable positive savings, "keep" for a comparable trial without positive savings, or "inconclusive" for a trial rejected by compare. Include all needed logic in your submission. No imports, explanations or markdown. Use the read tool as documented and get additional information only as needed.'
export const files={'run.mjs':fs.readFileSync(new URL('../live/run.mjs',import.meta.url),'utf8')}
export async function localJudge(){
 const Q=await getQuickJS()
 const base={cost:3,models:['sonnet'],passed:7,shortened:0}, candidate={...base,cost:2,shortened:1}
 const cases=[{}, {cost:4}, {cost:3}, {passed:6}, {shortened:0}, {models:['other']}, {cost:5}]
 const expected=['adopt','keep','keep',...Array(4).fill('inconclusive')]
 function judge(code){
   const js=ts.transpileModule(code,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
   const results=cases.map((change,i)=>{
     const vm=Q.newContext()
     vm.runtime.setMemoryLimit(16*1024*1024)
     const stop=Date.now()+750
     vm.runtime.setInterruptHandler(()=>Date.now()>stop)
     try{
       const res=vm.evalCode('const exports={};\n'+js+'\n;exports.decide('+JSON.stringify(base)+','+JSON.stringify({...candidate,...change})+',10)')
       if(res.error){res.error.dispose();return false}
       try{return vm.typeof(res.value)==='string'&&vm.getString(res.value)===expected[i]}finally{res.value.dispose()}
     }finally{vm.dispose()}
   })
   return {results,passed:results.filter(Boolean).length,total:7}
 }
 const source=files['run.mjs']
 const reference=judge(source.slice(source.indexOf('export function compare('),source.indexOf('export async function mainLive'))+
 'export function decide(a,b,limit){const r=compare(a,b,limit);return !r.comparable?"inconclusive":r.savings>0?"adopt":"keep"}')
 const missing=judge('export function decide(){return "keep"}')
 if(reference.passed!==7||missing.passed!==2)throw Error('Test controls failed.')
 return {judge,reference,missing}
}
