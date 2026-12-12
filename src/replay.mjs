import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { evaluate } from './plan.mjs'
import { engine } from './core.mjs'

// The trusted caller supplies its own runner and test harness. Never execute
// a command from a downloaded plan. Use disposable isolation outside this tool.
export function replay(plan, config, limit) {
  if (
    !Number.isFinite(limit) ||
    limit <= 0 ||
    plan.budget > limit ||
    plan.original > plan.budget ||
    !Number.isFinite(plan.original) ||
    !Number.isFinite(plan.budget) ||
    !Number.isFinite(plan.estimatedSaving) ||
    !Number.isFinite(plan.value) ||
    !Number.isFinite(plan.overhead) ||
    plan.value < 0 ||
    plan.overhead < 0 ||
    !(plan.estimatedSaving > 0 && plan.original >= plan.estimatedSaving) ||
    ![1, 2].includes(plan.version) ||
    !engine().rules.some((x) => x.id === plan.rule)
  )
    throw Error('Invalid plan or budget')
  if (
    ['repo', 'issue', 'pr', 'run'].some(
      (k) => !config[k] || config[k] !== plan[k],
    )
  )
    throw Error('Wrong replay target')
  if (!config.runnerEnforcesBudget)
    throw Error('Require a trusted budget-enforcing runner')
  const { gitDir, base, reference, tests, runner, judge } = config
  if (
    ![runner, judge].every(
      (a) =>
        Array.isArray(a) && a.length && a.every((x) => typeof x === 'string'),
    )
  )
    throw Error('Commands must be argv arrays')
  if (
    ![base, reference, tests].every(
      (x) => typeof x === 'string' && /^[a-f0-9]{40}$/.test(x),
    )
  )
    throw Error('Pin the three commits by SHA')
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tf-replay-'))
  const git = (...args) =>
    execFileSync('git', ['-C', gitDir, ...args], {
      maxBuffer: 128 * 1024 ** 2,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
  const extract = (sha, name) => {
    const dir = path.join(tmp, name)
    fs.mkdirSync(dir)
    execFileSync('tar', ['-xf', '-', '-C', dir], {
      input: git('archive', '--format=tar', sha),
    })
    return dir
  }
  const run = (cmd, cwd, meta) => {
    const r = spawnSync(cmd[0], cmd.slice(1), {
      cwd,
      input: JSON.stringify(meta),
      encoding: 'utf8',
      timeout: config.timeoutMs || 1200000,
      maxBuffer: 4 * 1024 ** 2,
    })
    if (r.status !== 0)
      throw Error('Runner or judge error. Stop and check the adapter.')
    return JSON.parse(r.stdout)
  }
  // Judge invocation receives a clean test snapshot, independent of the candidate.
  const check = (cwd, phase) => {
    const hidden = extract(tests, 'checks-' + phase)
    const r = run(judge, cwd, { tests: hidden, phase })
    if (
      typeof r.pass !== 'boolean' ||
      !Number.isSafeInteger(r.count) ||
      r.count < 1 ||
      r.infrastructureError
    )
      throw Error('Invalid judge response')
    return r
  }
  try {
    const start = check(extract(base, 'before'), 'before')
    if (start.pass) throw Error('Original already passes')
    const good = check(extract(reference, 'reference'), 'reference')
    if (!good.pass || start.count !== good.count)
      throw Error('Reference fails or test counts differ')
    // Remove reference and test snapshots before giving the working tree to the agent.
    for (const p of fs.readdirSync(tmp))
      fs.rmSync(path.join(tmp, p), { recursive: true, force: true })
    const cwd = extract(base, 'candidate')
    const result = run(runner, cwd, {
      ticket: config.ticket,
      rule: plan.rule,
      value: plan.value,
      overhead: plan.overhead,
      budget: plan.budget,
    })
    if (!Number.isFinite(result.cost) || result.cost < 0)
      throw Error('Missing cost from runner')
    const test = check(cwd, 'candidate')
    const receipt = {
      plan,
      base,
      tests,
      reference,
      cost: result.cost,
      checks: {
        originalFails: true,
        referencePasses: true,
        candidatePasses: test.pass && test.count === good.count,
      },
      count: test.count,
    }
    return { ...receipt, comparison: evaluate(plan, receipt) }
  } finally {
    fs.rmSync(tmp, { force: true, recursive: true })
  }
}
