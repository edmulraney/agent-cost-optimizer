#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'
import { readInput, join } from './src/input.mjs'
import { engine } from './src/core.mjs'
import { render } from './src/render.mjs'
import { demo } from './src/demo.mjs'
import { makePlan, inspectPlan } from './src/plan.mjs'
import { replay } from './src/replay.mjs'

const help = `Compute Profiler • Node 20+
  node profile.mjs profile ../tinyfactory ../monte --out report.html
  node profile.mjs profile --traces ./export --out report.html
  node profile.mjs simulate ../monte --rule read --value 1500 --overhead 0
  node profile.mjs plan ../monte --rule read --budget 10 --out plan.json
  node profile.mjs monitor ../tinyfactory --since 2026-12-01T19:35:06Z
  node profile.mjs verify plan.json --preflight [--repo ../monte]
  node profile.mjs verify plan.json --live [--repo ../monte] [--model sonnet] [--budget 20] [--out live-result.json]
  node profile.mjs verify plan.json [--snapshot report.html] [--demo]
  node profile.mjs verify plan.json --config trusted.json --budget 20 --out receipt.json
Use --ref <git-ref> on local clones or --snapshot <report.html> in place of repos.
Assumptions: --recovery 0.10 --generated 150 --hit 0.95
Rules: start, read, search, test, repeat. Only verify runs external adapters.`
const json = (file) => JSON.parse(fs.readFileSync(file, 'utf8'))
async function main([command, ...args]) {
  if (!command || command === '--help') return console.log(help)
  let opts = {},
    paths = []
  while (args.length) {
    const k = args.shift()
    if (k === '--live' || k === '--preflight') {
      opts[k.slice(2)] = true
      continue
    }
    if (k === '--demo') {
      opts.demo = true
      continue
    }
    if (k === '--traces') {
      opts.traces = true
      continue
    }
    if (k.startsWith('--')) {
      if (
        !/^--(out|config|budget|value|overhead|rule|since|ref|snapshot|recovery|generated|hit|repo|model)$/.test(
          k,
        ) ||
        !args.length ||
        args[0].startsWith('--')
      )
        throw Error('Unknown or incomplete option ' + k)
      opts[k.slice(2)] = args.shift()
    } else paths.push(k)
  }
  function write(data, file = opts.out) {
    if (!file) throw Error('Provide --out')
    fs.writeFileSync(
      file,
      typeof data === 'string' ? data : JSON.stringify(data, null, 2) + '\n',
      { flag: 'wx', mode: 0o600 },
    )
    console.log('Wrote ' + file)
  }
  if (command === 'verify') {
    if (paths.length !== 1)
      throw Error('Provide one plan. Try node profile.mjs verify plan.json')
    if (opts.live || opts.preflight) {
      if (
        (opts.live && opts.preflight) ||
        Object.keys(opts).some(
          (k) =>
            !['live', 'preflight', 'repo', 'model', 'budget', 'out'].includes(
              k,
            ),
        )
      )
        throw Error(
          'Choose either --live or --preflight without --demo or --config.',
        )
      const { mainLive } = await import('./live/run.mjs').catch((e) => {
        if (e.code === 'ERR_MODULE_NOT_FOUND')
          throw Error('Run npm ci in the profiler folder first.')
        throw e
      })
      return mainLive(json(paths[0]), opts)
    }
    if (!opts.config) {
      if (Object.keys(opts).some((k) => !['demo', 'snapshot'].includes(k)))
        throw Error(
          'Offline verification takes --snapshot and --demo only. Use --live for the Monte case or --config, --budget and --out for a custom runner.',
        )
      const plan = json(paths[0])
      const root = path.dirname(paths[0])
      const filename =
        opts.snapshot ||
        [
          paths[0].replace(/\.json$/i, '') + '.snapshot.json',
          path.join(root, 'report.html'),
          path.join(root, 'Compute-Profiler.html'),
        ].find((f) => fs.existsSync(f))
      if (filename) {
        const raw = fs.readFileSync(filename, 'utf8')
        const snapshot = filename.endsWith('.json')
          ? JSON.parse(raw)
          : JSON.parse(
              raw.match(
                /<script id="snapshot" type="application\/json">([^<]*)<\/script>/,
              )?.[1] || 'null',
            )
        if (!Array.isArray(snapshot?.runs))
          throw Error('Choose a profiler HTML report or a counters snapshot.')
        const v = inspectPlan(engine(), snapshot, plan)
        const money = (n) => '$' + n.toFixed(2)
        console.log(
          'Offline check passed for ' +
            v.repo +
            ' #' +
            v.issue +
            ' (PR #' +
            v.pr +
            ', run ' +
            v.run +
            ')',
        )
        console.log(
          'Recorded ' +
            money(v.original) +
            ' | Simulated ' +
            money(v.estimated) +
            ' | Estimated saving ' +
            money(v.saving) +
            ' (' +
            ((100 * v.saving) / v.original).toFixed(1) +
            '%)',
        )
        console.log(
          v.affected +
            ' affected blocks | ' +
            Number(v.expectedExtraTurns.toFixed(2)) +
            ' expected extra turns',
        )
        console.log(
          'The arithmetic matches. No live replay, model spend or measured saving.',
        )
      } else if (!opts.demo)
        throw Error(
          'No saved counters beside the plan. Add --snapshot ~/Downloads/Compute-Profiler.html to check the numbers, or --demo to test the workflow on a temporary Git project.',
        )
      if (opts.demo) console.log(demo(plan))
      return
    }
    if (
      Object.keys(opts).some((k) => !['config', 'budget', 'out'].includes(k)) ||
      !opts.out ||
      !opts.budget
    )
      throw Error(
        'Live replay requires --config, --budget and --out together. Omit all three for an offline check.',
      )
    if (fs.existsSync(opts.out)) throw Error('Receipt path already exists')
    const receipt = replay(
      json(paths[0]),
      json(opts.config),
      Number(opts.budget),
    )
    write(receipt)
    console.log(receipt.comparison)
    if (!receipt.comparison.ok) process.exitCode = 2
    return
  }
  if (!paths.length && !opts.snapshot) throw Error(help)
  if (paths.length && opts.snapshot)
    throw Error('Choose either a report or repositories')
  const data = opts.snapshot
    ? JSON.parse(
        fs
          .readFileSync(opts.snapshot, 'utf8')
          .match(
            /<script id="snapshot" type="application\/json">([^<]*)<\/script>/,
          )[1],
      )
    : join(paths.map((p) => readInput(p, opts)))
  const E = engine(),
    stats = E.stats(data)
  if (command === 'profile') {
    write(render(data), opts.out || 'report.html')
    console.log(
      stats,
      'Excluded traces:',
      data.runs.length + data.errors.length - stats.runs,
    )
  } else if (command === 'monitor') {
    if (!Number.isFinite(Date.parse(opts.since)))
      throw Error('Provide --since as an ISO date')
    const [before, after] = E.split(
      data,
      new Date(opts.since).toISOString().replace('.000Z', 'Z'),
    )
    console.table({ before, after })
  } else if (command === 'simulate' || command === 'plan') {
    const s = E.simulate(
      data.runs,
      opts.rule || 'read',
      opts.value == null ? undefined : Number(opts.value),
      Number(opts.overhead ?? 0),
      {
        recovery: Number(opts.recovery ?? E.defaults.recovery),
        generated: Number(opts.generated ?? E.defaults.generated),
        hit: Number(opts.hit ?? E.defaults.hit),
      },
    )
    const { rows, ...summary } = s
    if (command === 'simulate')
      return opts.out ? write(summary) : console.log(summary)
    const budget = Number(opts.budget)
    if (!Number.isFinite(budget) || budget <= 0)
      throw Error('Set --budget to a positive USD amount')
    const best = E.shortlist(s, budget)[0]
    if (!best || s.delta <= 0)
      throw Error('No positive, linked candidate within budget')
    write(makePlan(best, s, budget))
  } else throw Error(help)
}
try {
  await main(process.argv.slice(2))
} catch (e) {
  console.error(e.message)
  process.exitCode = 1
}
