import fs from 'node:fs'
import { engine } from './src/core.mjs'
import { render } from './src/render.mjs'
import { inspectPlan } from './src/plan.mjs'
import { validatePair } from './src/pair.mjs'
import { compare } from './live/run.mjs'
const read = file => fs.readFileSync(new URL(file,import.meta.url),'utf8')
const write = (file,content) => fs.writeFileSync(new URL(file,import.meta.url),content)
const data=JSON.parse(read('./plan.snapshot.json'))
const plan=JSON.parse(read('./plan.json'))
const controls=JSON.parse(read('./examples/controls.json'))
inspectPlan(engine(),data,plan)
const html=read('./src/presenter.html')
  .replace('__DATA__',()=>JSON.stringify({...data,plan,controls}).replaceAll('<','\\u003c'))
  .replace('__CODE__',()=>[engine,compare,validatePair,read('./src/presenter.js')].join('\n;\n'))
write('./ComputeWorks-Demo.html',html)
write('./Compute-Profiler.html',render(data))
