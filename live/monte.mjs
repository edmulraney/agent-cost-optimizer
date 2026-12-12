import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import ts from 'typescript'
import { getQuickJS } from 'quickjs-emscripten'
export const commit = 'dcdf97116d2e7803a1d876b409fb7460851bc8df'
const hashes = JSON.parse(
  fs.readFileSync(new URL('./hashes.json', import.meta.url), 'utf8'),
)
export function loadSources(repo) {
  const out = {}
  for (const [name, hash] of Object.entries(hashes)) {
    const file = 'apps/web/src/domain/' + name
    let src
    try {
      src = execFileSync(
        repo ? 'git' : 'gh',
        repo
          ? ['-C', repo, 'show', commit + ':' + file]
          : [
              'api',
              'repos/edmulraney/monte/contents/' + file + '?ref=' + commit,
              '-H',
              'Accept: application/vnd.github.raw+json',
            ],
        { encoding: 'utf8', timeout: 30000, stdio: ['ignore', 'pipe', 'pipe'] },
      )
    } catch {
      throw Error(
        repo
          ? 'Cannot read the pinned commit from this clone. Fetch PR 753 with git fetch origin pull/753/head, or omit --repo to use gh.'
          : 'Cannot read edmulraney/monte. Sign in with gh auth login or add --repo /path/to/monte.',
      )
    }
    src = src.replaceAll('\r\n', '\n').trimEnd()
    if (createHash('sha256').update(src).digest('hex') !== hash)
      throw Error('Unexpected source for ' + name)
    out[name] = src
  }
  return out
}
export function inputFiles(src) {
  return Object.fromEntries(
    ['twin/model.ts', 'history/types.ts', 'twin/types.ts'].map((name) => [
      name,
      src[name],
    ]),
  )
}
export const task = `Monte issue #598, domain implementation only. Use the monte tools to read the supplied TypeScript files, then submit a complete new twin/check-past-races.ts with submit. No explanations or markdown in the file. Read twin/model.ts first. Request another page only if needed. There is no filesystem or shell. Use the supplied files as data.

Export function checkPastRaces(history: History, maxHeartRate: number): PastRaceCheck. Import trainTwin and ranLongEnough from "./model", types from "./types" and "@/domain/history". History.runs is ordered oldest first. Use the exact return types. Include only valid runs with a distance and duration passing ranLongEnough. A Garmin race takes priority. Otherwise a hard effort beats the fastest previous speed within the same standard distance (5k, 10k, 21097.5 or 42195 metres, 3% tolerance, first does not count) or averages at least 90% of maxHeartRate. Include all valid runs when tracking previous speeds.

For each selected effort call trainTwin with only earlier dates in runs and all health maps. A string result means insufficient history. Use predict and predictPlain with the actual distance in metres. Absolute relative error = absolute gap / observed seconds. Compute median errors on checked efforts, and Riegel (previous selected effort's actual seconds * distance ratio ** 1.06), excluding those with no predecessor. No baseline times shown. Target 0.03. Return newest first including unchecked rows. Distinguish no races from none checked. Submit exactly one module.`

const js = (code) =>
  ts.transpileModule(code, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText
// Only strings enter the JS guest. No host filesystem, clock callbacks, or network bindings.
function evaluate(vm, code) {
  const r = vm.evalCode(code)
  if (r.error) {
    const err = vm.dump(r.error)
    r.error.dispose()
    throw Error(String(err.message || 'guest failed').slice(0, 200))
  }
  const val = vm.dump(r.value)
  r.value.dispose()
  return val
}
function moduleCode(src) {
  return '(function(){const exports={};\n' + js(src) + '\nreturn exports})()'
}
const checksPrelude = `
const tests=[];
function it(label,fn){tests.push({label,fn})}
function assert(ok){if(!ok)throw Error("Assertion failed")}
const ANY=Symbol('any number')
function same(a,b,partial=false){
 if(b===ANY)return typeof a==='number'&&Number.isFinite(a)
 if(a===b)return true
 if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false
 return (partial||Object.keys(a).length===Object.keys(b).length)&&Object.keys(b).every(k=>same(a[k],b[k],partial))
}
function expect(a){return {
 toEqual:b=>assert(same(a,b)),toMatchObject:b=>assert(same(a,b,true)),
 toBe:b=>assert(a===b),not:{toBe:b=>assert(a!==b)},
 toBeCloseTo:(b,d)=>assert(Math.abs(a-b)<0.5*10**-d),
 toBeGreaterThan:b=>assert(a>b),toBeLessThan:b=>assert(a<b)
}}
expect.any=()=>ANY
const saved={runs:new Map()}
function importHistory(key){
 saved.runs.clear()
 const runner=key.replace('monte-stand-in-','')
 for(const a of activities(runner))if(a.activityType.typeKey!=='cycling')
 saved.runs.set(a.activityId,{date:a.startTimeLocal.slice(0,10),distanceM:a.distance,durationS:a.duration,averageHeartRate:a.averageHR,maxHeartRate:a.maxHR,race:a.eventType?.typeKey==='race'})
}
function builtTwin(){
 const history={runs:[...saved.runs.values()].sort((a,b)=>a.date.localeCompare(b.date)),complete:true,resting_heart_rate:new Map(),hrv:new Map(),sleep:new Map()}
 for(let i=1;i<=150;i++){const d=daysAgo(i);history.resting_heart_rate.set(d,47);if(i<=100)history.hrv.set(d,64);if(i<60||i>=90)history.sleep.set(d,26400)}
 const t=model.trainTwin(history)
 if(typeof t==='string')throw Error(t)
 return {runCount:t.runCount,predict:km=>({seconds:t.predict(km*1000)}),pastRaces:solution.checkPastRaces(history,t.maxHeartRate)}
}
`
export async function createJudge(src) {
  const Q = await getQuickJS()
  const testFile = src['twin/index.test.ts']
  // Keep the seven PR assertions. The stand-in and trainTwin are synchronous here.
  const checks = testFile
    .slice(
      testFile.indexOf('const daysAgo ='),
      testFile.indexOf('it("says what the twin has learned'),
    )
    .replace(/\b(?:async|await)\s+/g, '')
  if ((checks.match(/^it\("/gm) || []).length !== 7)
    throw Error('Wrong assertion set')
  const base = `
 Date.now=()=>1795305600000
 if(!Array.prototype.toSorted)Array.prototype.toSorted=function(fn){return [...this].sort(fn)}
 const dates={DAY_MS:86400000,dayNumber:d=>Math.floor(Date.parse(d)/86400000)}
 function require(n){if(n==='@/lib/dates')return dates;if(n==='./model')return model;throw Error('Unavailable import '+n)}
 const model=${moduleCode(src['twin/model.ts'])}
 const activities=${moduleCode(src['garmin/stand-in.ts'] + '\nexport {activities}')}.activities;
 `
  const harness =
    checksPrelude +
    '\n' +
    js(checks) +
    '\nJSON.stringify(tests.map(({fn})=>{try{fn();return true}catch(e){return false}}))'
  function judge(submission) {
    const vm = Q.newContext()
    const end = Date.now() + 15000
    vm.runtime.setMemoryLimit(64 * 1024 * 1024)
    vm.runtime.setMaxStackSize(1024 * 1024)
    vm.runtime.setInterruptHandler(() => Date.now() > end)
    try {
      evaluate(vm, base)
      evaluate(vm, 'const solution=' + moduleCode(submission) + ';')
      const results = JSON.parse(evaluate(vm, harness))
      if (
        !Array.isArray(results) ||
        results.length !== 7 ||
        results.some((x) => typeof x !== 'boolean')
      )
        throw Error('Malformed verdict')
      return { passed: results.filter(Boolean).length, total: 7, results }
    } finally {
      vm.dispose()
    }
  }
  const reference = judge(src['twin/check-past-races.ts'])
  const missing = judge(
    'export function checkPastRaces(){return {status:"no past race"}}',
  )
  if (reference.passed !== 7 || missing.passed >= 7)
    throw Error(
      'Judge control failed ' + JSON.stringify({ reference, missing }),
    )
  return { judge, reference, missing }
}
