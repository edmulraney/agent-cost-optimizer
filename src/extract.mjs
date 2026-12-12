// Claude Code stream-json (array) and local JSONL. Only counters leave this function.
function extract(raw) {
  const text = raw.trim()
  const events = text.startsWith('[')
    ? JSON.parse(text)
    : text
        .split(/\r?\n/)
        .filter(Boolean)
        .map((line) => JSON.parse(line))
  const requests = new Map(),
    uses = new Map(),
    seen = new Set(),
    outputs = []
  let end = null,
    compact = false,
    repeated = 0
  for (const e of events) {
    if (e.type === 'result') end = e
    if (e.subtype === 'compact_boundary') compact = true
    if (e.parent_tool_use_id || e.isSidechain) continue
    const m = e.message
    if (!m) continue
    const blocks = Array.isArray(m.content) ? m.content : []
    if (e.type === 'assistant' && m.usage && m.model !== '<synthetic>') {
      const id = m.id || e.request_id || e.uuid || requests.size
      if (!requests.has(id))
        requests.set(id, { index: requests.size, usage: m.usage })
      const req = requests.get(id)
      req.usage = m.usage
      for (const b of blocks)
        if (b.type === 'tool_use') {
          const cmd = b.input?.command || ''
          let cat = 'other'
          if (
            b.name === 'Read' ||
            /^\s*(cat|head|tail|less|sed -n)\s/.test(cmd)
          )
            cat = 'read'
          else if (
            ['Grep', 'Glob'].includes(b.name) ||
            /^\s*(rg|grep|ls|find|git grep|git ls-files)\b/.test(cmd)
          )
            cat = 'search'
          else if (
            /\b(pnpm|npm|npx|yarn|vitest|jest|pytest|playwright|cargo test|go test|make test)\b|\.test\.sh\b/.test(
              cmd,
            )
          )
            cat = 'test'
          else if (/^\s*(gh |git |\.tinyfactory\/scripts\/thread)/.test(cmd))
            cat = 'history'
          const key = JSON.stringify([b.name, b.input])
          uses.set(b.id, { key, cat })
        }
    }
    for (const b of blocks)
      if (b.type === 'tool_result' && uses.has(b.tool_use_id)) {
        const { key, cat } = uses.get(b.tool_use_id)
        uses.delete(b.tool_use_id)
        const value =
          typeof b.content === 'string'
            ? b.content
            : Array.isArray(b.content)
              ? b.content.map((c) => c.text || '').join('\n')
              : ''
        const sig = JSON.stringify([key, value])
        const dup = value.length > 0 && seen.has(sig)
        seen.add(sig)
        if (dup) repeated++
        if (value.length)
          outputs.push([requests.size, cat, Math.ceil(value.length / 4), +dup])
      }
  }
  // Only model family names and numeric weights survive extraction.
  // Source: https://platform.claude.com/docs/en/about-claude/pricing
  const rates = (name) => {
    if (/^claude-(fable|mythos)-5-[12](?:-|$)/.test(name)) return 0.025
    if (/^claude-(opus|sonnet)-5-5(?:-|$)/.test(name)) return 0.05
    return 0.1
  }
  const names = [...new Set(events.filter(e => e.type === 'assistant' &&
    !e.parent_tool_use_id && !e.isSidechain && e.message?.usage &&
    e.message.model && e.message.model !== '<synthetic>').map(e => e.message.model))]
  const primary = names.length === 1 ? names[0] : null
  const hitWeight = rates(primary)
  const weight = (u, readWeight = hitWeight) =>
    (u.input_tokens || 0) +
    (u.cache_read_input_tokens || 0) * readWeight +
    1.25 * (u.cache_creation_input_tokens || 0) +
    0.75 * (u.cache_creation?.ephemeral_1h_input_tokens || 0)
  const rows = [...requests.values()].map(({ usage: u }) => [
    u.input_tokens || 0,
    u.cache_creation_input_tokens || 0,
    u.cache_read_input_tokens || 0,
    weight(u),
  ])
  if (!rows.length) throw Error('No recorded model requests')
  const models = Object.entries(end?.modelUsage || {})
  const counterWeight = ([name, u]) => weight({
    input_tokens: u.inputTokens,
    cache_read_input_tokens: u.cacheReadInputTokens,
    cache_creation_input_tokens: u.cacheCreationInputTokens,
    cache_creation: {ephemeral_1h_input_tokens: u.cacheCreationEphemeral1hInputTokens},
  }, rates(name)) + 5 * (u.outputTokens || 0)
  const sum = (a, f) => a.reduce((n, x) => n + f(x), 0)
  const usd = Number.isFinite(end?.total_cost_usd) ? end.total_cost_usd : null
  // Divide the recorded cost over request types using relative price weights.
  const total = sum(models, counterWeight)
  const observed = sum(rows, (x) => x[3])
  const denom = Math.max(
    observed,
    total ||
      weight(end?.usage || {}) +
        5 *
          (end?.usage?.output_tokens ||
            sum([...requests.values()], (x) => x.usage.output_tokens || 0)),
  )
  // Do not distribute a low-priced side model's tokens over the main model.
  // Pick its actual price scale when the model breakdown reconciles.
  const main = models.find(([name]) => name === primary)
  const priced = usd !== null && main && counterWeight(main) > 0 &&
    models.every(([, u]) => Number.isFinite(u.costUSD) && u.costUSD >= 0) &&
    Math.abs(sum(models, ([, u]) => u.costUSD) - usd) < 1e-6
  const scale = usd === null || !denom ? 0 :
    priced ? Math.min(main[1].costUSD / counterWeight(main), usd / observed) : usd / denom
  const input = sum(rows, (r) => r[0] + r[1] + r[2])
  const cached = sum(rows, (r) => r[2])
  const base = rows[0][0] + rows[0][1] + rows[0][2]
  // Price each block when introduced and then as cached context on later turns.
  // Bound total attribution to observed input in every request.
  let first = 0,
    baseWeight = 0
  const tokens = new Array(outputs.length).fill(0),
    weights = tokens.slice()
  const parts = {
    start: 0,
    read: 0,
    search: 0,
    test: 0,
    history: 0,
    other: 0,
    residual: 0,
  }
  let excess = 0
  for (let i = 0; i < rows.length; i++) {
    const [plain, write, read, w] = rows[i]
    const rate = plain + write ? (w - hitWeight * read) / (plain + write) : hitWeight
    let cost = i === 0 ? w : Math.min(base, plain + write + read) * hitWeight
    const context = cost
    for (const [at, , n] of outputs)
      if (at <= i) cost += n * (i === at ? rate : hitWeight)
    const factor = cost > w ? w / cost : 1
    if (cost > w) excess++
    if (i === 0) first = scale * context * factor
    baseWeight += context * factor
    for (let k = 0; k < outputs.length; k++) {
      const [at, , n] = outputs[k]
      if (at > i) continue
      weights[k] += (i === at ? rate : hitWeight) * factor
      tokens[k] += factor
    }
  }
  parts.start = baseWeight * scale
  const blocks = []
  for (let k = 0; k < outputs.length; k++) {
    const [at, cat, n, dup] = outputs[k]
    const c = weights[k] * scale * n
    parts[cat] += c
    if (c > 0)
      blocks.push([
        cat,
        n,
        +c.toPrecision(7),
        dup,
        Math.round(tokens[k] * n),
        at,
      ])
  }
  parts.residual = Math.max(0, (usd || 0) - sum(Object.values(parts), (x) => x))
  return {
    sessionKey: end?.session_id ?? events.find((e) => e.subtype === 'init')?.session_id ??
      events.find((e) => e.sessionId)?.sessionId,
    usd,
    requests: rows.length,
    context: rows.map(([plain, write, read]) => plain + write + read),
    price: scale,
    hitWeight,
    modelSpecific: !!priced,
    output: end?.usage?.output_tokens ?? null,
    input,
    cached,
    base,
    first,
    parts,
    blocks,
    repeated,
    compact,
    excess,
    failed: end ? !!end.is_error : null,
    duration: end?.duration_ms ?? null,
  }
}

export { extract }
