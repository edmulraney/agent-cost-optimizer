// Kept dependency-free so the report runs as a single HTML file offline.
export function engine() {
  const sum = (xs, fn) => xs.reduce((a, x) => a + fn(x), 0)
  const median = (xs) => {
    const a = xs.slice().sort((x, y) => x - y)
    return a.length
      ? (a[Math.floor(a.length / 2)] + a[Math.floor((a.length - 1) / 2)]) / 2
      : null
  }
  const rules = [
    {
      id: 'start',
      title: 'Trim starting context',
      unit: 'tokens removed',
      min: 0,
      max: 10000,
      step: 250,
      value: 2500,
      desc: 'Remove unused tools or instructions. The first request also includes the task, so removable space needs checking.',
    },
    {
      id: 'read',
      title: 'Shorten file reads',
      unit: 'tokens per result',
      min: 250,
      max: 8000,
      step: 250,
      value: 1500,
      desc: 'Return the relevant range of a large file first. The model may need a second read.',
    },
    {
      id: 'test',
      title: 'Condense test logs',
      unit: 'tokens per result',
      min: 250,
      max: 8000,
      step: 250,
      value: 750,
      desc: 'Keep failures and a summary in context. Keep the full log available outside the prompt.',
    },
    {
      id: 'search',
      title: 'Limit search results',
      unit: 'tokens per result',
      min: 250,
      max: 8000,
      step: 250,
      value: 750,
      desc: 'Show the most relevant matches first. Check that the agent can still locate the right code.',
    },
    {
      id: 'repeat',
      title: 'Reference repeated results',
      unit: 'tokens per reference',
      min: 25,
      max: 500,
      step: 25,
      value: 75,
      desc: 'When a tool returns identical text for the same input, reference its earlier result. The command still runs.',
    },
  ]
  const defaults = { recovery: 0.1, generated: 150, hit: 0.95 }
  // Re-fetch is a conditional event. First compute what would happen if each
  // shortened result were needed in full, then probability-weight those paths.
  function effect(s, rule, value, overhead = 0, settings = defaults) {
    const { recovery, generated, hit } = { ...defaults, ...settings }
    const hitWeight = s.hitWeight ?? 0.1
    const tokenPrice =
      s.price ??
      (s.requests > 1
        ? (s.parts.start - (s.first ?? 0)) / (s.base * (s.requests - 1) * hitWeight)
        : s.parts.start / s.base)
    const tax = (overhead * s.parts.start) / s.base
    const contextRate = hit * hitWeight + (1 - hit) * 1.25
    let gross = 0,
      affected = 0,
      omitted = 0,
      carried = 0,
      allCalls = 0,
      allContext = 0,
      allFuture = 0
    const handle = (size, cap, cost, exposure, at, paginate) => {
      const d = size - cap
      if (d <= 0) return
      affected++
      omitted += d
      gross += (cost * d) / size
      carried += (exposure * d) / size
      const k = paginate ? Math.ceil(d / cap) : 1
      allCalls += k
      // If we need all k pages, the added requests see 0 .. k-1 earlier
      // pages. The restored bytes are separately put back in the original bill.
      const prefix = Math.max(
        0,
        (s.context?.[at] ?? s.input / s.requests) - d + overhead,
      )
      allContext += prefix * k + (paginate ? (cap * k * (k - 1)) / 2 : 0)
      // The new tool instructions are written once and carried forward.
      allFuture +=
        generated * (k * Math.max(0, s.requests - at - 1) + (k * (k - 1)) / 2)
    }
    if (rule === 'start')
      handle(
        s.base,
        Math.max(0, s.base - value),
        s.parts.start,
        s.base * s.requests,
        0,
        false,
      )
    else
      for (const [kind, size, cost, dup, times, position] of s.blocks) {
        if (rule === 'repeat' ? !dup : kind !== rule) continue
        const at =
          position ??
          Math.max(0, s.requests - Math.round((times ?? size) / size))
        handle(size, value, cost, times ?? size, at, rule !== 'repeat')
      }
    gross = Math.min(gross, s.usd)
    carried = Math.min(carried, s.input)
    const calls = allCalls * recovery,
      turns = calls,
      extraOutput = turns * generated
    const extraContext = allContext * recovery
    const futureInput = allFuture * recovery
    const reread = extraContext * contextRate * tokenPrice
    const generation = extraOutput * 5 * tokenPrice
    const history = (extraOutput * 1.25 + futureInput * hitWeight) * tokenPrice
    const allPenalty =
      gross +
      tokenPrice *
        (allContext * contextRate +
          allCalls * generated * 6.25 +
          allFuture * hitWeight)
    const restored = gross * recovery
    const followup = restored + reread + generation + history
    const projectedInput =
      s.input -
      carried * (1 - recovery) +
      overhead * s.requests +
      extraContext +
      futureInput +
      extraOutput
    return {
      delta: gross - tax - followup,
      gross,
      affected,
      tax,
      omitted,
      carried,
      calls,
      turns,
      allCalls,
      restored,
      followup,
      extraContext,
      extraOutput,
      reread,
      generation,
      history,
      projectedInput,
      allPenalty,
    }
  }
  const eligible = (s) =>
    Number.isFinite(s.usd) &&
    s.usd > 0 &&
    !s.failed &&
    !s.compact &&
    s.base > 0 &&
    !s.ambiguous
  function simulate(input, id, value, overhead = 0, assumptions = {}) {
    const rule = rules.find((x) => x.id === id)
    if (!rule) throw Error('Unknown scenario')
    value = value ?? rule.value
    const { recovery, generated, hit } = { ...defaults, ...assumptions }
    if (
      ![value, overhead, generated].every(
        (v) => Number.isSafeInteger(v) && v >= 0 && v <= 1e7,
      ) ||
      (!value && id !== 'start')
    )
      throw Error('Invalid token count')
    if (![recovery, hit].every((v) => Number.isFinite(v) && v >= 0 && v <= 1))
      throw Error('Use fractions between 0 and 1')
    const rows = input
      .filter(eligible)
      .map((s) => ({
        s,
        ...effect(s, id, value, overhead, { recovery, generated, hit }),
      }))
      .sort((a, b) => b.delta - a.delta)
    const cost = sum(rows, (x) => x.s.usd),
      delta = sum(rows, (x) => x.delta)
    const keys = [
      'tax',
      'gross',
      'omitted',
      'carried',
      'calls',
      'turns',
      'allCalls',
      'restored',
      'followup',
      'extraContext',
      'extraOutput',
      'reread',
      'generation',
      'history',
      'projectedInput',
      'allPenalty',
    ]
    const totals = Object.fromEntries(
      keys.map((k) => [k, sum(rows, (x) => x[k])]),
    )
    const results = sum(rows, (x) => x.affected)
    const before = sum(
      rows,
      (x) =>
        x.s.blocks.filter((b) => (id === 'repeat' ? b[3] : b[0] === id)).length,
    )
    const threshold =
      totals.allPenalty > 0
        ? (totals.gross - totals.tax) / totals.allPenalty
        : null
    return {
      id,
      value,
      overhead,
      recovery,
      generated,
      hit,
      rows,
      cost,
      delta,
      net: cost - delta,
      pct: cost ? delta / cost : 0,
      ...totals,
      threshold,
      results,
      before,
      affected: rows.filter((x) => x.affected > 0).length,
      win: rows.filter((x) => x.delta > 1e-10).length,
    }
  }

  function shortlist(sim, budget = Infinity) {
    if (!(budget >= 0)) throw Error('Invalid budget')
    const picked = new Set()
    return sim.rows.filter(({ s, delta }) => {
      const key = s.repo + '/' + s.issue
      if (!s.pr || !s.issue || picked.has(key) || delta <= 0 || s.usd > budget)
        return false
      picked.add(key)
      return true
    })
  }
  function stats(data) {
    const tickets = data.tickets,
      runs = data.runs.filter(eligible)
    const ticketCost = sum(tickets, (t) => t.cost || 0)
    const unpriced = data.runs.filter((r) => r.usd === null)
    return {
      unpricedRequests: sum(unpriced, (r) => r.requests),
      unpricedInput: sum(unpriced, (r) => r.input),
      tickets: tickets.length,
      ticketCost,
      runs: runs.length,
      runCost: sum(runs, (r) => r.usd),
      requests: sum(runs, (r) => r.requests),
      input: sum(runs, (r) => r.input),
      cached: sum(runs, (r) => r.cached),
      duration: sum(runs, (r) => r.duration ?? 0),
      output: sum(runs, (r) => r.output ?? 0),
      outputCount: runs.filter((r) => Number.isFinite(r.output)).length,
      readCount: sum(
        runs,
        (r) => r.blocks.filter((x) => x[0] === 'read').length,
      ),
      fixes: tickets.filter((t) => t.fix > 0).length,
      start: median(runs.map((r) => r.base)),
      median: median(runs.map((r) => r.usd)),
      medianRequests: median(runs.map((r) => r.requests)),
      unread: sum(tickets, (t) => t.unread || 0),
    }
  }
  function split(data, cut) {
    return [false, true].map((after) =>
      stats(
        Object.fromEntries(
          ['tickets', 'runs'].map((k) => [
            k,
            data[k].filter((t) => t.at && t.at >= cut === after),
          ]),
        ),
      ),
    )
  }
  return {
    sum,
    median,
    rules,
    defaults,
    effect,
    eligible,
    simulate,
    shortlist,
    stats,
    split,
  }
}
