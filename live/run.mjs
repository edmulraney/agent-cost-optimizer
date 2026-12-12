import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { createJudge, loadSources, task, commit, inputFiles } from './monte.mjs'
import { lookup } from './lookup.mjs'
import { engine } from '../src/core.mjs'
import { inspectPlan } from '../src/plan.mjs'
const tools = fileURLToPath(new URL('tools.mjs', import.meta.url))
export function invoke(files, model, limit, cap, prompt = task, project = false) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'monte-agent-'))
  try {
    const cwd = path.join(root, 'work')
    fs.mkdirSync(cwd)
    fs.writeFileSync(
      path.join(root, 'inputs.json'),
      JSON.stringify({ files, limit, project }),
      { mode: 0o600 },
    )
    const mcp = {
      mcpServers: { monte: { command: process.execPath, args: [tools, root] } },
    }
    const args = [
      '-p',
      '--output-format',
      'json',
      '--no-session-persistence',
      '--restricted',
      '--tools',
      '',
      '--strict-mcp-config',
      '--mcp-config',
      JSON.stringify(mcp),
      '--allowedTools',
      'mcp__monte__read',
      'mcp__monte__submit',
      '--permission-mode',
      'dontAsk',
      '--max-turns',
      '24',
      '--max-budget-usd',
      String(cap),
      '--model',
      model,
      '--effort',
      'medium',
    ]
    const proc = spawnSync('claude', args, {
      cwd,
      input: prompt,
      encoding: 'utf8',
      timeout: 600000,
      maxBuffer: 4 * 1024 ** 2,
      env: {
        ...process.env,
        ENABLE_TOOL_SEARCH: 'false',
        CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
      },
    })
    if (proc.error)
      throw Error('Claude failed to start or timed out: ' + proc.error.message)
    let r
    try {
      r = JSON.parse(proc.stdout)
    } catch {
      throw Error(
        'Claude returned no JSON. Check claude auth status and update Claude Code. ' +
          (proc.stderr || '').slice(0, 280),
      )
    }
    const log = path.join(root, 'reads.jsonl'),
      file = path.join(root, 'answer.ts')
    const reads = fs.existsSync(log)
      ? fs.readFileSync(log, 'utf8').trim().split('\n').map(JSON.parse)
      : []
    if (
      !Number.isFinite(r.total_cost_usd) ||
      r.total_cost_usd <= 0 ||
      proc.status !== 0 ||
      r.is_error ||
      r.subtype !== 'success' ||
      !fs.existsSync(file) ||
      !reads.length
    ) {
      throw Error(
        'Claude did not complete a priced submission (' +
          String(r.subtype) +
          ', ' +
          reads.length +
          ' reads, recorded USD ' +
          String(r.total_cost_usd ?? 'unknown') +
          '). ' +
          (r.is_error
            ? String(r.result || '').slice(0, 180)
            : 'Check model access, MCP permissions and budget.'),
      )
    }
    const u = r.usage || {}
    return {
      code: fs.readFileSync(file, 'utf8'),
      cost: r.total_cost_usd,
      turns: r.num_turns,
      models: Object.keys(r.modelUsage || {}).sort(),
      durationMs: r.duration_ms,
      inputTokens:
        (u.input_tokens || 0) +
        (u.cache_read_input_tokens || 0) +
        (u.cache_creation_input_tokens || 0),
      outputTokens: u.output_tokens,
      cacheHits: u.cache_read_input_tokens,
      readCount: reads.length,
      targeted: reads.filter(x=>x.range).length,
      ...(limit === 'structure' ? {outlines:reads.filter(x=>x.mode==='outline').length,selections:reads.filter(x=>x.mode==='selected').length,fallbacks:reads.filter(x=>x.mode==='full').length}:{}),
      pages: reads.filter((x) => x.page > 1).length,
      shortened: reads.filter((x) => x.more).length,
      readChars: reads.reduce((n, x) => n + x.chars, 0),
    }
  } finally {
    fs.rmSync(root, { force: true, recursive: true })
  }
}
export function compare(a, b, limit) {
  const spend = a.cost + b.cost
  const savings = a.cost - b.cost
  const failures = []
  if (![a.cost, b.cost, limit].every(n => Number.isFinite(n) && n > 0))
    failures.push('Invalid usage or target')
  if (a.passed !== 7 || b.passed !== 7)
    failures.push('One or both solutions failed the checks')
  if (!(b.shortened > 0))
    failures.push('The capped session never encountered the limit')
  if (!a.models.length || JSON.stringify(a.models) !== JSON.stringify(b.models))
    failures.push('Different or unknown model sets')
  if (Math.max(a.cost, b.cost) > Math.floor(limit * 40) / 100)
    failures.push('A session exceeded its target')
  if (spend > limit) failures.push('Combined usage exceeded the target')
  return {
    spend,
    comparable: !failures.length,
    failures,
    savings: failures.length ? null : savings,
    savedPercent: failures.length ? null : (100 * savings) / a.cost,
  }
}
export async function mainLive(plan, opts) {
  if (!opts.out) opts.out = 'live-result.json'
  if (!opts.preflight && fs.existsSync(opts.out))
    throw Error('Choose a new --out path. Existing results will be kept.')
  if (
    plan?.repo !== 'monte' ||
    plan.run !== '45020781775' ||
    plan.rule !== 'read' ||
    plan.overhead !== 0 ||
    plan.value !== 1500 ||
    plan.version !== 2
  )
    throw Error(
      'This live case supports the bundled Monte #598 read plan only.',
    )
  const saved = JSON.parse(
    fs.readFileSync(new URL('../plan.snapshot.json', import.meta.url), 'utf8'),
  )
  inspectPlan(engine(), saved, plan)
  const budget = Number(opts.budget ?? plan.budget)
  if (
    !Number.isFinite(budget) ||
    budget < 1 ||
    budget > 20 ||
    budget > plan.budget
  )
    throw Error('Budget must be $1–$20 and within the plan.')
  const model = opts.model || 'sonnet'
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,80}$/.test(model))
    throw Error('Invalid model name')
  if (!opts.preflight) {
    const check = spawnSync('claude', ['auth', 'status'], { encoding: 'utf8' })
    if (check.error)
      throw Error('Install Claude Code and confirm claude --version works.')
    if (check.status !== 0)
      throw Error(
        'Claude Code is signed out. Run claude auth login in this terminal.',
      )
    const help = spawnSync('claude', ['--help'], { encoding: 'utf8' }).stdout
    if (!help?.includes('--restricted') || !help.includes('--max-budget-usd'))
      throw Error('Update Claude Code first with claude update.')
  }
  console.log(
    'Checking Monte #598 against the pinned synthetic histories before inference…',
  )
  const src = loadSources(opts.repo)
  const { judge, reference, missing } = await createJudge(src)
  const sample = lookup(src, plan.value)
  console.log('Local lookup: ' + sample.matched + ' matching declarations. ' +
    sample.full.chars + ' vs ' + sample.lookup.chars + ' source characters. Entire file takes ' +
    sample.complete.reads + ' capped reads. No agent cost measured by this check.')
  console.log(
    'Original domain checks: reference ' +
      reference.passed +
      '/7, incomplete control ' +
      missing.passed +
      '/7.',
  )
  if (opts.preflight) {
    console.log('Preflight passed. No model calls.')
    return
  }
  const cap = Math.floor(budget * 40) / 100
  console.log(
    'Two Claude Code runs using ' +
      model +
      '. Estimated stop per run $' +
      cap.toFixed(2) +
      '. The CLI can overshoot. The profiler starts each session at most once.',
  )
  const out = {
    kind: 'monte-598-domain-pair',
    source: commit,
    created: new Date().toISOString(),
    model,
    capPerRun: cap,
    budget,
    plan,
    reference,
    missing,
  }
  const write = () =>
    fs.writeFileSync(opts.out, JSON.stringify(out, null, 2) + '\n', {
      mode: 0o600,
    })
  fs.writeFileSync(opts.out, JSON.stringify(out), { flag: 'wx', mode: 0o600 })
  for (const name of ['full', 'capped']) {
    console.log('Running ' + name + '…')
    try {
      const { code, ...metrics } = invoke(
        inputFiles(src),
        model,
        name === 'full' ? 0 : plan.value,
        cap,
      )
      let checks
      try {
        checks = judge(code)
      } catch {
        checks = {
          passed: 0,
          total: 7,
          error: 'Module failed to load or exceeded resource limits.',
        }
      }
      out[name] = { ...metrics, ...checks }
      write()
      console.log(
        name +
          ' $' +
          metrics.cost.toFixed(4) +
          ' · ' +
          metrics.readCount +
          ' reads · ' +
          metrics.turns +
          ' turns · ' +
          checks.passed +
          '/7 passed',
      )
      if (name === 'full' && checks.passed !== 7) {
        out.incomplete = 'capped'
        out.result = {
          comparable: false,
          spend: metrics.cost,
          savings: null,
          savedPercent: null,
          failures: ['Full-read solution failed. Skipped the second session.'],
        }
        write()
        console.log(
          'Inconclusive. Full-read solution failed. Skipping the second session to save compute. Wrote ' +
            opts.out,
        )
        process.exitCode = 2
        return
      }
      if (name === 'full' && metrics.cost > budget - cap)
        throw Error('Insufficient budget remaining to start the second run.')
    } catch (error) {
      out.incomplete = name
      write()
      throw error
    }
  }
  out.result = compare(out.full, out.capped, budget)
  write()
  console.log(
    'Total estimated use $' +
      out.result.spend.toFixed(4) +
      '. Wrote ' +
      opts.out,
  )
  if (out.result.comparable && out.result.savings === 0)
    console.log('Both runs had the same estimated cost.')
  else if (out.result.comparable)
    console.log(
      'Capped run ' +
        Math.abs(out.result.savedPercent).toFixed(1) +
        '% ' +
        (out.result.savings >= 0 ? 'cheaper' : 'more expensive') +
        '. One paired domain experiment only.',
    )
  else {
    console.log('Inconclusive. ' + out.result.failures.join('. '))
    process.exitCode = 2
  }
}
