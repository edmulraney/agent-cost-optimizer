import fs from 'node:fs'
import { engine } from './core.mjs'
import { makePlan, evaluate, inspectPlan } from './plan.mjs'
export function render(data) {
  const source = (name) =>
    fs.readFileSync(new URL(name, import.meta.url), 'utf8')
  const scripts = [
    engine,
    makePlan,
    evaluate,
    inspectPlan,
    source('app.js'),
  ].join('\n;\n')
  return source('view.html')
    .replace('__SCRIPT__', () => scripts)
    .replace('__DATA__', () => JSON.stringify(data).replaceAll('<', '\\u003c'))
}
