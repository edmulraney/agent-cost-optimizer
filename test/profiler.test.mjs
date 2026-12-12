import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { execFileSync } from 'node:child_process'
import { engine } from '../src/core.mjs'
import { assemble, ticketRows, readInput, join } from '../src/input.mjs'
import { extract } from '../src/extract.mjs'
import { render } from '../src/render.mjs'
import { evaluate, makePlan, inspectPlan } from '../src/plan.mjs'
import { replay } from '../src/replay.mjs'
const E = engine()
function assistant(
  id,
  content = [],
  usage = { cache_read_input_tokens: 2000, cache_creation_input_tokens: 500 },
) {
  return { type: 'assistant', message: { id, usage, content } }
}
function tool(id) {
  return {
    type: 'tool_use',
    name: 'Bash',
    id,
    input: { command: 'cat SECRET.md' },
  }
}
function answer(id) {
  return {
    type: 'user',
    message: {
      content: [
        {
          type: 'tool_result',
          tool_use_id: id,
          content: 'confidential'.repeat(1000),
        },
      ],
    },
  }
}
const events = [
  assistant('a', [tool('1')], { input_tokens: 1000 }),
  assistant('a', [], { input_tokens: 1000 }),
  answer('1'),
  assistant('b', [tool('2')]),
  answer('2'),
  assistant('c'),
  { ...assistant('d'), parent_tool_use_id: 'nested' },
  {
    type: 'result',
    session_id: 'private-id',
    is_error: false,
    total_cost_usd: 5,
    usage: { output_tokens: 1500 },
  },
]
const raw = JSON.stringify(events),
  file = 'issue-41/20261204T093029Z-fred-run123.json'
const data = assemble(
  'sample',
  [{ repo: 'sample', pr: 42, issue: 41, cost: 10 }],
  [[file, extract(raw)]],
)
const run = data.runs[0],
  sim = E.simulate(data.runs, 'read', 500),
  plan = makePlan(sim.rows[0], sim, 6)
test('JSON array and JSONL agree, excludes nested & coalesces stream fragments', () => {
  assert.deepEqual(
    extract(raw),
    extract(events.map((x) => JSON.stringify(x)).join('\n')),
  )
  assert.equal(run.requests, 3)
  assert.equal(run.repeated, 1)
  assert.equal(run.input, 6000)
  assert.equal(run.at, '2026-12-04T09:30:29Z')
  assert.equal(run.pr, 42)
})
test('no commands, transcript text or session keys retained', () => {
  assert.doesNotMatch(render(data), /SECRET.md|confidential|private-id/)
})
test('attributed components reconcile to recorded cost even on oversized results', () => {
  assert.ok(
    Math.abs(Object.values(run.parts).reduce((a, b) => a + b, 0) - run.usd) <
      1e-8,
  )
  assert.ok(run.parts.read > 0)
  assert.ok(E.simulate([run], 'repeat', 100).delta > 0)
})
test('overhead can turn a simulated gain into a loss', () => {
  assert.ok(sim.delta > 0)
  assert.ok(E.simulate(data.runs, 'read', 500, 50000).delta < 0)
  assert.equal(E.simulate(data.runs, 'test', 500).delta, 0)
  assert.throws(() => E.simulate(data.runs, 'test', -10))
})
test('eligibility excludes partial, compacted and overlapping sessions', () => {
  const s = extract(raw)
  for (const bad of [
    { failed: true },
    { compact: true },
    { usd: null },
    { ambiguous: true },
  ])
    assert.equal(E.eligible({ ...s, ...bad }), false)
  assert.equal(
    E.stats(
      assemble(
        'x',
        [],
        [
          [file, { ...s }],
          ['issue-42/a-fred-run200.json', { ...s }],
        ],
      ),
    ).runs,
    0,
  )
  assert.equal(
    E.stats(
      assemble(
        'x',
        [],
        [
          [file, { ...s }],
          ['issue-41/b-fred-run123.json', { ...s, sessionKey: 'abc' }],
        ],
      ),
    ).runs,
    0,
  )
  assert.throws(() => extract('[]'))
  assert.throws(() => join([data, data]))
})
test('the highest saving with eligible tests inside budget is picked', () => {
  const picks = E.shortlist(
    E.simulate(
      [
        run,
        { ...run, usd: 10, pr: 9, issue: 8, blocks: [['read', 5000, 8, 0]] },
        { ...run, issue: 40, pr: null },
      ],
      'read',
      500,
    ),
    6,
  )
  assert.equal(picks.length, 1)
  assert.equal(picks[0].s.issue, 41)
  assert.equal(E.shortlist(sim, 1).length, 0)
})
test('replay rejects different plan, failed checks, budget overrun and zero saving', () => {
  const receipt = {
    plan,
    cost: 3,
    checks: {
      originalFails: true,
      referencePasses: true,
      candidatePasses: true,
    },
  }
  assert.equal(evaluate(plan, receipt).saved, 2)
  assert.equal(evaluate(plan, receipt).ratio, 2 / plan.estimatedSaving)
  for (const change of [{ checks: {} }, { cost: 10 }, { cost: 5 }])
    assert.equal(evaluate(plan, { ...receipt, ...change }).ok, false)
  assert.throws(() =>
    evaluate(plan, { ...receipt, plan: { ...plan, value: 4 } }),
  )
})
test('monitor separates cohorts at a UTC boundary', () => {
  const [a, b] = E.split(
    {
      tickets: [],
      runs: [run, { ...run, at: '2026-11-02T12:00:00Z', base: 9000 }],
    },
    run.at,
  )
  assert.equal(a.start, 9000)
  assert.equal(b.start, 1000)
})
test('duplicate PR summaries replace prior rows and HTML escapes project names', () => {
  const line = JSON.stringify({ pr: 42, issue: 41, cost_usd: 10 })
  assert.equal(ticketRows('sample', line + '\n' + line).length, 1)
  assert.ok(
    !render({ runs: [{ repo: '</script><script>bad()' }] }).includes(
      '<script>bad()',
    ),
  )
})
test('real temporary git branch, frozen test controls and isolated candidate tree', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tf-test-'))
  const dir = path.join(tmp, 'sample')
  fs.mkdirSync(dir)
  const git = (...args) =>
    execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8' }).trim()
  const commit = (name) => {
    git('add', '.')
    git('commit', '-qm', name)
    return git('rev-parse', 'HEAD')
  }
  try {
    git('init', '-q', '-b', 'main')
    git('config', 'user.name', 'Test')
    git('config', 'user.email', 'test@example.org')
    fs.writeFileSync(path.join(dir, 'value'), 'bad')
    const base = commit('start')
    fs.writeFileSync(path.join(dir, 'expected'), 'good')
    const tests = commit('test')
    fs.writeFileSync(path.join(dir, 'value'), 'good')
    const reference = commit('fix')
    git('switch', '-qc', 'sessions')
    fs.mkdirSync(path.join(dir, 'issue-41'))
    fs.writeFileSync(path.join(dir, file), raw)
    fs.writeFileSync(
      path.join(dir, 'measures.jsonl'),
      JSON.stringify({ pr: 42, issue: 41, cost_usd: 10 }),
    )
    commit('usage')
    git('switch', '-q', 'main')
    const source = readInput(dir)
    assert.equal(source.runs[0].pr, 42)
    assert.equal(git('status', '--porcelain'), '')
    assert.equal(git('branch', '--show-current'), 'main')
    const config = {
      ...plan,
      base,
      tests,
      reference,
      gitDir: dir,
      runnerEnforcesBudget: true,
      judge: [
        process.execPath,
        '-e',
        `const fs=require('fs'),{tests}=JSON.parse(fs.readFileSync(0));console.log(JSON.stringify({pass:fs.readFileSync('value','utf8')===fs.readFileSync(tests+'/expected','utf8'),count:1}))`,
      ],
      runner: [
        process.execPath,
        '-e',
        `const fs=require('fs');if(fs.existsSync('expected')||fs.existsSync('.git'))process.exit(1);fs.writeFileSync('value','good');console.log('{"cost":3}')`,
      ],
    }
    assert.throws(() => replay(plan, config, 1))
    assert.throws(
      () => replay(plan, { ...config, reference: base }, 10),
      /Reference fails/,
    )
    assert.equal(replay(plan, config, 10).comparison.ok, true)
    const bad = {
      ...config,
      runner: [process.execPath, '-e', `console.log('{"cost":1}')`],
    }
    assert.equal(replay(plan, bad, 10).comparison.ok, false)
    assert.equal(git('status', '--porcelain'), '')
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
})

test('extra requests are priced only for affected sessions', () => {
  const alt = { ...run, issue: 40, blocks: [] }
  const s = E.simulate([run, alt], 'read', 500)
  assert.equal(s.affected, 1)
  assert.equal(s.calls, sim.calls)
  assert.equal(s.followup, sim.followup)
})
test('two 3000-token blocks, 500-token cap and 25% recovery require 2.5 extra turns', () => {
  const s = E.simulate([run], 'read', 500, 0, { recovery: 0.25 })
  assert.equal(s.calls, 2.5)
  assert.equal(s.turns, 2.5)
  assert.equal(s.results, 2)
  assert.equal(s.omitted, 5000)
  assert.equal(s.extraOutput, 375)
  assert.equal(s.restored, 0.25 * s.gross)
  assert.ok(Math.abs(s.gross - s.followup - s.tax - s.delta) < 1e-9)
})
test('recovery and cache assumptions change the sign and break-even is exact', () => {
  const runSim = (recovery, hit = 0.95) =>
    E.simulate([run], 'read', 500, 0, { recovery, hit })
  const a = runSim(0),
    b = runSim(1)
  assert.equal(a.gross, a.delta)
  assert.equal(a.calls, 0)
  assert.ok(b.delta < 0)
  assert.ok(b.projectedInput > run.input)
  assert.ok(runSim(0.2, 0).net > runSim(0.2, 1).net)
  assert.ok(Math.abs(runSim(a.threshold).delta) < 1e-9)
  assert.throws(() => runSim(1.1))
  assert.throws(() => runSim(-0.1))
})
test('smaller caps increase serial lookups, a non-binding cap changes nothing', () => {
  const small = E.simulate([run], 'read', 250)
  const large = E.simulate([run], 'read', 1500)
  assert.ok(small.calls > large.calls)
  assert.ok(small.gross > large.gross)
  const off = E.simulate([run], 'read', 3000)
  assert.equal(off.calls, 0)
  assert.equal(off.net, run.usd)
  assert.throws(() => E.simulate([run], 'read', 0))
})
test('the plan includes all dependencies and rejects mismatched assumptions', () => {
  const r = inspectPlan(E, data, plan)
  assert.equal(r.expectedExtraTurns, sim.calls)
  assert.throws(() => inspectPlan(E, data, { ...plan, hit: 0.1 }))
  assert.throws(() => inspectPlan(E, data, { ...plan, issue: 99 }))
  const old = { ...plan, version: 1, estimatedSaving: sim.gross }
  assert.equal(inspectPlan(E, data, old).expectedExtraTurns, 0)
})
