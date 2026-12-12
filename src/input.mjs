import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { extract } from './extract.mjs'

export function ticketRows(repo, raw, onTitle) {
  const unique = new Map()
  for (const line of raw.split(/\r?\n/).filter(Boolean)) {
    const t = JSON.parse(line)
    if (!Number.isInteger(t.pr)) throw Error('Invalid PR record')
    onTitle?.(repo,t.pr,t.title)
    unique.set(t.pr, {
      repo,
      pr: t.pr,
      issue: t.issue,
      at: t.merged_at,
      cost: t.cost_usd ?? null,
      fix: t.fix_rounds,
      unread: t.unread ?? 0,
    })
  }
  return [...unique.values()]
}
export function assemble(repo, tickets, sessions, errors = []) {
  const byIssue = new Map()
  for (const t of tickets) {
    if (t.issue) byIssue.set(t.issue, byIssue.has(t.issue) ? null : t.pr)
  }
  const runs = sessions.map(([file, counters], i) => {
    const issue = Number(file.match(/issue-(\d+)\//)?.[1]) || null
    const time = file.match(/(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z/)
    const at = time
      ? time.slice(1, 4).join('-') + 'T' + time.slice(4).join(':') + 'Z'
      : null
    const role = file.match(/-(fred|esme)-run/)?.[1] || 'agent'
    const id = file.match(/-run([a-z0-9]+)\.json$/)?.[1] || String(i + 1)
    return {
      repo,
      id,
      role,
      issue,
      pr: byIssue.get(issue) || null,
      at,
      ...counters,
    }
  })
  // Never add up cumulative totals from multiple exports of a continued session.
  const keys = new Set(),
    duplicates = new Set(),
    ids = new Set(),
    repeatedIds = new Set()
  for (const s of runs) {
    s.sessionKey ||= 'run:' + s.id
    if (ids.has(s.id)) repeatedIds.add(s.id)
    ids.add(s.id)
    if (keys.has(s.sessionKey)) duplicates.add(s.sessionKey)
    keys.add(s.sessionKey)
  }
  for (const s of runs) {
    if (duplicates.has(s.sessionKey) || repeatedIds.has(s.id))
      s.ambiguous = true
    delete s.sessionKey
  }
  return { tickets, runs, errors }
}
function walk(dir, base = '') {
  const out = []
  for (const d of fs.readdirSync(path.join(dir, base), {
    withFileTypes: true,
  })) {
    const p = path.join(base, d.name)
    if (d.isDirectory() && (!base ? /^issue-\d+$/.test(d.name) : false))
      out.push(...walk(dir, p))
    if (d.isFile()) out.push(p)
  }
  return out
}
export function readInput(dir, { traces = false, ref = null, onTitle } = {}) {
  const repo = path.basename(path.resolve(dir))
  const git = (...args) =>
    execFileSync('git', ['-C', dir, ...args], {
      encoding: 'utf8',
      maxBuffer: 64 * 1024 ** 2,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
  const diskRead = (p) => fs.readFileSync(path.join(dir, p), 'utf8')
  let files, read
  if (traces || (!ref && fs.existsSync(path.join(dir, 'measures.jsonl')))) {
    files = walk(dir)
    read = diskRead
  } else {
    let rev
    for (const candidate of ref
      ? [ref]
      : ['refs/remotes/origin/sessions', 'refs/heads/sessions']) {
      try {
        rev = git(
          'rev-parse',
          '--verify',
          '--end-of-options',
          candidate + '^{commit}',
        ).trim()
        break
      } catch {}
    }
    if (!rev)
      throw Error(
        'No sessions branch in ' +
          dir +
          ' — fetch origin sessions or use --traces for local exports',
      )
    files = git('ls-tree', '-r', '--name-only', rev).trim().split('\n')
    read = (p) => git('show', rev + ':' + p)
  }
  const tickets = files.includes('measures.jsonl')
    ? ticketRows(repo, read('measures.jsonl'), onTitle)
    : []
  const items = [],
    errors = []
  for (const file of files.sort()) {
    if (
      traces
        ? !/^[^/]+\.jsonl?$/.test(file) || file === 'measures.jsonl'
        : !/^issue-\d+\/[^/]+-(fred|esme)-run[a-z0-9]+\.json$/.test(file)
    )
      continue
    try {
      items.push([file, extract(read(file))])
    } catch {
      errors.push({ repo, n: errors.length + 1 })
    }
  }
  return assemble(repo, tickets, items, errors)
}
export function join(sources) {
  const out = { tickets: [], runs: [], errors: [] }
  const repos = new Set()
  for (const src of sources) {
    const names = new Set([...src.runs, ...src.tickets].map((x) => x.repo))
    for (const n of names) {
      if (repos.has(n)) throw Error('Duplicate project ' + n)
      repos.add(n)
    }
    for (const k in out) out[k].push(...src[k])
  }
  if (!out.runs.length && !out.tickets.length)
    throw Error('No compatible exports')
  return out
}
