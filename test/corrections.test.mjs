import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { audit } from '../src/accounting.mjs'
import { engine } from '../src/core.mjs'
import { extract } from '../src/extract.mjs'
import { inspectPlan } from '../src/plan.mjs'
import { validatePair } from '../src/pair.mjs'
const read = f => JSON.parse(fs.readFileSync(new URL('../'+f,import.meta.url),'utf8'))
const plan = read('plan.json'), snapshot=read('plan.snapshot.json'), controls=read('examples/controls.json')
const E=engine()
const close = (x,y) => assert.ok(Math.abs(x-y)<1e-7)
test('price by model and count cumulative session totals once', () => {
  const raw=read('examples/audit.json')
  const a = audit(raw)
  close(a.raw,26.8595345)
  close(a.ticket,24.4177022)
  close(a.ticket,snapshot.tickets[0].cost)
  close(a.build,11.0123019)
  assert.deepEqual([a.exports,a.unique],[26,23])
  assert.throws(()=>audit({...raw,sessionTotals:[[1,2],[1,1]]}))
})
test('Fable cache reads and main model attribution use reconciled rates',()=>{
  const fable='claude-fable-5-2'
  const events=[
    {type:'assistant',message:{model:fable,id:'1',content:[],usage:{input_tokens:100,cache_read_input_tokens:1000}}},
    {type:'result',total_cost_usd:0.0011,modelUsage:{
      [fable]:{inputTokens:100,cacheReadInputTokens:1000,costUSD:0.001},
      'claude-haiku-5-5':{inputTokens:1000,costUSD:0.0001}}}]
  const t=extract(JSON.stringify(events))
  assert.equal(t.hitWeight,0.025)
  close(t.parts.start,0.001)
  close(t.parts.residual,0.0001)
  close(t.price,8/1e6)
  for(const [model,w] of [['claude-opus-5-5',.05],['claude-sonnet-5-5',.05],['other',.1]]){
    events[0].message.model=model
    assert.equal(extract(JSON.stringify(events)).hitWeight,w)
  }
})
test('corrected saved plan, trade-off and break-even reproduce from counters',()=>{
  const x=inspectPlan(E,snapshot,plan)
  assert.equal(x.saving.toFixed(2),'0.63')
  assert.equal(x.estimated.toFixed(2),'10.38')
  assert.equal(x.affected,7)
  assert.equal(x.expectedExtraTurns,2.6)
  const sim=E.simulate(snapshot.runs,'read',1500,0,{recovery:0.4})
  assert.equal(sim.threshold.toFixed(2),'0.35')
  assert.equal(sim.delta.toFixed(2),'-0.13')
  assert.throws(()=>inspectPlan(E,snapshot,{...plan,estimatedSaving:0.8963337976749508}))
})
test('read tool returns the same declarations and can reassemble a file',async(t)=>{
  const mod=await import('../live/lookup.mjs').catch(e=>{if(e.code!=='ERR_MODULE_NOT_FOUND')throw e})
  if(!mod)return t.skip('npm ci for TypeScript')
  const src=['const SHORTEST_S = 3;', 'const SLOWEST_M_PER_S=1;', 'const FASTEST_M_PER_S=8;', 'export const ranLongEnough = (x:number) => x>SHORTEST_S;', '//'+'.'.repeat(7200)].join('\n')
  const r=mod.lookup({'twin/model.ts':src},250)
  assert.equal(r.matched,4)
  assert.equal(r.lookup.chars,1000)
  assert.equal(r.complete.chars,src.length)
  assert.equal(r.exactReassembly,true)
})
test('the presenter compares two valid sessions and ignores supplied savings',async(t)=>{
  const mod=await import('../live/run.mjs').catch(e=>{if(e.code!=='ERR_MODULE_NOT_FOUND')throw e})
  if(!mod)return t.skip('npm ci for live dependencies')
  const full={...controls.reference,cost:2,readCount:2,readChars:15421,turns:4,shortened:0,pages:0,models:['test'],inputTokens:30000,outputTokens:421,durationMs:1000}
  const r={kind:'monte-598-domain-pair',plan,source:controls.commit,reference:controls.reference,missing:controls.missing,full,capped:{...full,cost:1,shortened:1,readChars:11200},budget:20,capPerRun:8,result:{savedPercent:98}}
  const run=(props={})=>validatePair({...r,...props},plan,controls,mod.compare).result
  assert.equal(run().savedPercent,50)
  for (const patch of [{cost:8.01},{models:['A']},{shortened:0},{...controls.missing}])
    assert.equal(run({capped:{...r.capped,...patch}}).savedPercent,null)
  for(const patch of [{plan:{...plan,value:2000}},{source:'unknown'},{incomplete:'capped'},{missing:r.reference},{capped:{...r.capped,readChars:15000}}])
    assert.throws(()=>run(patch))
})
