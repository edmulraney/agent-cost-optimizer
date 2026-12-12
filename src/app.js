;(function app() {
  const E = engine(),
    $ = (id) => document.getElementById(id),
    full = JSON.parse($('snapshot').textContent)
  const esc = (x) =>
    String(x)
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
  const n = (x) =>
      x == null ? '—' : x.toLocaleString('en-GB', { maximumFractionDigits: 0 }),
    usd = (x) =>
      x == null
        ? '—'
        : x.toLocaleString('en-US', { style: 'currency', currency: 'USD' }),
    pct = (x) => (Number.isFinite(x) ? (100 * x).toFixed(1) + '%' : '—')
  const amount = (x) =>
    Math.abs(x) > 0 && Math.abs(x) < 0.01
      ? '$' + Math.abs(x).toFixed(4)
      : usd(Math.abs(x))
  const names = [
    ...new Set([...full.tickets, ...full.runs].map((t) => t.repo)),
  ].sort()
  const pages = ['Profile', 'Simulator', 'Verify', 'Monitor', 'Metrics']
  const nav = $('tabs'),
    root = $('root'),
    scope = $('scope')
  scope.innerHTML =
    '<option value="">All repositories</option>' +
    names.map((x) => `<option>${esc(x)}</option>`).join('')
  let { recovery, generated, hit } = E.defaults
  let view = 0,
    repo = '',
    rule = 'read',
    value = 1500,
    tax = 0,
    budget = 20,
    selected = 0,
    cut = '2026-12-01T19:35:06Z'
  let data, stats, runs
  const choose = (name) =>
    Object.fromEntries(
      Object.keys(full).map((k) => [
        k,
        full[k].filter((t) => !name || name === t.repo),
      ]),
    )
  const heading = (title, desc, badge) =>
    `<div class="row"><div><h1>${title}</h1><p class="desc">${desc}</p></div><span class="badge"><i class="dot"></i>${badge}</span></div>`
  const metrics = (list) =>
    `<div class="metrics">${list.map(([label, val, sub]) => `<div class="metric"><div class="label">${label}</div><div class="num">${val}</div><small>${sub}</small></div>`).join('')}</div>`
  const tbl = (cols, rows, cl = '') =>
    `<div class="scroll"><table class="${cl}"><thead><tr>${cols.map((x) => `<th>${x}</th>`).join('')}</tr></thead><tbody>${rows.map((row) => `<tr>${row.map((x) => `<td>${x}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`
  const link = (title, action, arg = '') =>
    `<button class="inline" data-${action}="${esc(arg)}">${esc(title)} →</button>`
  const button = (title, action, arg = '') =>
    `<button class="primary" data-${action}="${esc(arg)}">${title} →</button>`
  const info = () => E.rules.find((x) => x.id === rule)
  const scenario = () =>
    E.simulate(runs, rule, value, tax, { recovery, generated, hit })
  const result = (x) =>
    `<span class="${x > 0 ? 'gain' : x < 0 ? 'loss' : 'muted'}">${x < 0 ? '+' : x > 0 ? '−' : ''}${amount(x)}</span>`
  function profile() {
    const rows = (repo ? [repo] : names)
      .map((name) => [name, E.stats(choose(name))])
      .sort((a, b) => b[1].ticketCost - a[1].ticketCost)
    const parts = [
      ['start', 'Starting context', '#23644f'],
      ['read', 'File reads', '#66ab88'],
      ['test', 'Test & build logs', '#cbb367'],
      ['search', 'Search results', '#95a9d5'],
      ['history', 'Git & GitHub', '#9388b7'],
      ['other', 'Other tools', '#c68f71'],
      ['residual', 'Generation & remainder', '#dae2df'],
    ].map(([k, label, c]) => [label, c, E.sum(runs, (x) => x.parts[k])])
    const ranked = E.rules
      .map((r) => [r, E.simulate(runs, r.id)])
      .sort((a, b) => b[1].delta - a[1].delta)
    const dates = data.tickets
      .map((t) => t.at?.slice(0, 10))
      .filter(Boolean)
      .sort()
    const span = dates.length
      ? 'Tickets merged ' + dates[0] + ' to ' + dates.at(-1)
      : 'Local transcript export'
    const [best, score] = ranked[0]
    root.innerHTML =
      heading(
        'Compute profile',
        `${span} · ${n(rows.length)} ${rows.length === 1 ? 'repository' : 'repositories'}`,
        'Offline analysis',
      ) +
      (stats.unpricedRequests
        ? '<p class="note">Unpriced exports contain ' +
          n(stats.unpricedRequests) +
          ' additional model requests and ' +
          n(stats.unpricedInput) +
          ' input tokens. Dollar scenarios require a terminal usage record.</p>'
        : '') +
      metrics([
        [
          data.tickets.length && data.tickets.every(t => t.reconciled) ? 'Reconciled ticket' : 'Raw ticket totals',
          data.tickets.length ? usd(stats.ticketCost) : '—',
          n(stats.tickets) + (stats.tickets === 1 ? ' merged ticket' : ' merged tickets'),
        ],
        [
          'Build sample',
          usd(stats.runCost),
          n(stats.runs) + (stats.runs === 1 ? ' eligible session' : ' eligible sessions'),
        ],
        ['Model requests', n(stats.requests), 'Main agent only'],
        [
          'Cached input',
          pct(stats.cached / stats.input),
          n(stats.input) + ' input tokens',
        ],
      ]) +
      `<div class="grid wide"><div class="box"><div class="row"><h2>Where build costs go</h2><span class="label">Estimated split</span></div>
 <div class="stack">${parts.map(([k, c, s]) => `<i style="background:${c};width:${(100 * s) / (stats.runCost || 1)}%" title="${k} ${usd(s)}"></i>`).join('')}</div>
 ${tbl(
   ['Context source', 'Usage', 'Share'],
   parts.map(([k, c, s]) => [
     `<span class="swatch" style="background:${c}"></span>${k}`,
     usd(s),
     pct(s / stats.runCost),
   ]),
   'tight',
 )}
 <p class="note">The build sample overlaps with ticket usage. It excludes reviews and fixes, and can include unmerged work.</p></div>
 <div class="box"><div class="row"><h2>Ticket usage</h2><span class="label">Recorded</span></div>
 ${rows.map(([r, t]) => `<div class="repo"><div class="row"><div>${link(r, 'repo', r)} <small>${n(t.tickets)} tickets</small></div><b>${usd(t.ticketCost)}</b></div><div class="track"><div class="fill" style="width:${(100 * t.ticketCost) / (stats.ticketCost || 1)}%"></div></div></div>`).join('')}
 <div class="line"></div><div class="row"><span>Tickets needing a fix</span><b>${n(stats.fixes)} / ${n(stats.tickets)}</b></div>
 <p class="note">${stats.unread ? `${stats.unread} session records were unreadable in the ticket summaries. ` : ''}${data.tickets.some(t=>t.reconciled) ? 'Monte #598 uses 23 distinct sessions from 26 pre-merge exports.' : 'Historical summaries can count resumed sessions twice.'} Subscription charges may differ.</p>
 ${repo ? `<div class="mt">${link('Show all repositories', 'repo', '')}</div>` : ''}</div></div>
 <div class="box dark mt row"><div><div class="label">Largest modelled reduction · ${esc(best.title)}</div><div class="num">${usd(score.delta)} <small> / ${pct(score.pct)} of the build sample</small></div><small>Assumes ${n(score.value)} ${best.unit} and 10% recovery of shortened blocks.</small></div>${button('Inspect scenario', 'rule', best.id)}</div>
 <div class="box mt"><h2>What to try</h2><p class="desc">Each estimate includes follow-up requests at 10% recovery, 95% cache hits and 150 generated tokens per extra request. Scenarios overlap.</p>
 ${tbl(
   ['Change', 'Assumption', 'Affected builds', 'Cost change'],
   ranked.map(([r, s]) => [
     link(r.title, 'rule', r.id),
     n(r.value) + ' ' + r.unit,
     n(s.affected),
     result(s.delta),
   ]),
 )}</div>`
  }

  function settings() {
    const slider = (id, title, x, min, max, step, suffix = '') =>
      `<label class="field"><div class="row"><b>${title}</b><output id="${id}Out">${n(x)}${suffix}</output></div><input type="range" id="${id}" aria-label="${title}" min="${min}" max="${max}" step="${step}" value="${x}"></label>`
    return `<select id="rule" aria-label="Change to simulate" style="width:100%">${E.rules.map((r) => `<option value="${r.id}" ${rule === r.id ? 'selected' : ''}>${r.title}</option>`).join('')}</select>
<p class="note">${info().desc}</p>
${slider('value', info().unit[0].toUpperCase() + info().unit.slice(1), value, info().min, info().max, info().step)}
${slider('recovery', rule === 'start' ? 'Builds needing removed context' : 'Shortened results needed in full', Math.round(recovery * 100), 0, 100, 1, '%')}
<small>Assumption only. ${['start', 'repeat'].includes(rule) ? 'Restoring a block adds one request.' : 'Each missing page adds a tool call and a model request.'}</small>
<details class="mt"><summary>Prompt, generation and cache assumptions</summary>
${slider('tax', 'Extra prompt tokens per build', tax, 0, 15000, 100)}
${slider('generated', 'Output tokens per extra request', generated, 0, 1500, 25)}
${slider('hit', 'Extra context served from cache', Math.round(hit * 100), 0, 100, 1, '%')}</details>
<div class="row"><button class="inline" data-reset>Reset</button>${link('Define metrics', 'view', 4)}</div>`
  }
  function simulator() {
    root.innerHTML =
      heading(
        'Cost simulator',
        'See how shorter results affect follow-up work, the amount of context read and total usage.',
        'Offline estimates',
      ) +
      `<div class="grid"><div class="box">${settings()}</div><div id="estimate" class="box dark" aria-live="polite"></div></div>
 <div class="box mt" id="flow"></div><div class="box mt" id="impact"></div>
 <div class="box mt"><h2>Builds ranked by net saving</h2><p class="desc">The replay shortlist also requires a linked PR and enough budget.</p><div id="cases"></div></div>`
    $('rule').onchange = (e) => change(e.target.value)
    for (const k of ['tax', 'value', 'recovery', 'generated', 'hit'])
      $(k).oninput = (e) => {
        const v = +e.target.value
        if (k === 'tax') tax = v
        if (k === 'value') value = v
        if (k === 'recovery') recovery = v / 100
        if (k === 'generated') generated = v
        if (k === 'hit') hit = v / 100
        $(k + 'Out').textContent =
          n(v) + (['hit', 'recovery'].includes(k) ? '%' : '')
        estimate()
      }
    estimate()
  }
  const decimal = (x) => x.toLocaleString('en-GB', { maximumFractionDigits: 2 })
  function estimate() {
    const s = scenario(),
      t = s.threshold
    const breakeven =
      t == null
        ? 'No affected results.'
        : t <= 0
          ? 'Prompt overhead uses up the entire saving.'
          : `Break-even when ${pct(t)} of ${rule === 'start' ? 'trimmed prompts' : 'shortened results'} need restoring.`
    $('estimate').innerHTML =
      `<div class="label">Net ${s.delta < 0 ? 'cost increase' : 'saving'} · modelled</div><div class="big ${s.delta < 0 ? 'loss' : 'gain'}">${amount(s.delta)}</div>
 <p class="desc">${usd(s.cost)} recorded → ${usd(s.net)} simulated · ${pct(Math.abs(s.pct))} ${s.delta >= 0 ? 'lower' : 'higher'}</p>
 <div class="line"></div>${[
   ['Gross reduction', '−' + usd(s.gross)],
   ['Additional prompt', '+' + usd(s.tax)],
   ['Retrieved content', '+' + usd(s.restored)],
   ['Context on extra turns', '+' + usd(s.reread)],
   ['Generation and its carry cost', '+' + usd(s.generation + s.history)],
 ]
   .map(([a, b]) => `<div class="row"><span>${a}</span><b>${b}</b></div>`)
   .join('')}
 <p class="note">${breakeven}</p><div class="mt">${button('Inspect replay', 'view', 2)}</div>`
    $('flow').innerHTML =
      `<div class="row"><h2>How the change propagates</h2><span class="label">${s.affected} affected builds</span></div>
 <div class="steps">${[
   ['Shortened blocks', n(s.results)],
   ['Tokens withheld', n(s.omitted)],
   ['Extra tool calls', decimal(s.calls)],
   ['Extra requests', decimal(s.turns)],
   ['Added context', n(s.extraContext)],
 ]
   .map(([a, b]) => `<div><small>${a}</small><h2>${b}</h2></div>`)
   .join('')}</div>
 ${tbl(
   ['Metric', 'Original', 'Scenario', 'Change'],
   [
     ...(!['repeat', 'start'].includes(rule)
       ? [
           [
             rule === 'read'
               ? 'File results'
               : rule === 'test'
                 ? 'Test log results'
                 : 'Search results',
             s.before,
             s.before + s.calls,
           ],
         ]
       : []),
     ['Model requests', stats.requests, stats.requests + s.turns],
     ['Input token exposures', stats.input, s.projectedInput],
     ...(stats.outputCount === stats.runs
       ? [['Output tokens', stats.output, stats.output + s.extraOutput]]
       : []),
     [
       'USD per eligible build',
       stats.runCost / (stats.runs || 1),
       s.net / (stats.runs || 1),
     ],
   ].map(([label, x, y]) => [
     label,
     ...[x, y, y - x].map(
       (v, i) =>
         (v > 0 && i === 2 ? '+' : '') +
         (label.startsWith('USD') ? v.toFixed(4) : decimal(v)),
     ),
   ]),
 )}
 <p class="note">${n(s.allCalls)} extra tool calls if all omitted content is retrieved. The current setting assumes ${pct(recovery)}. Fractional counts are averages across possible outcomes. Quality, retries, fix rounds and latency require measurement.</p>`
    const limits =
      rule === 'start'
        ? [0, 1000, 2500, 5000, 7500, 10000]
        : rule === 'repeat'
          ? [25, 50, 75, 100, 250, 500]
          : [250, 500, 750, 1500, 3000, 6000, 8000]
    const rows = [...new Set([...limits, value])]
      .sort((a, b) => a - b)
      .map((v) =>
        v === value
          ? s
          : E.simulate(runs, rule, v, tax, { recovery, hit, generated }),
      )
    const max = Math.max(0.01, ...rows.map((x) => Math.abs(x.delta)))
    $('impact').innerHTML =
      `<div class="row"><h2>Compare settings</h2><span class="label">Same assumptions</span></div><p class="desc">Select a setting to inspect it. Green saves money. Orange costs more.</p>` +
      tbl(
        [
          info().unit,
          'Extra calls',
          'Gross saving',
          'Net cost change',
          'Impact',
        ],
        rows.map((x) => [
          `<button class="inline ${x.value === value ? 'active' : ''}" data-amount="${x.value}">${n(x.value)} ${x.value === value ? '· selected' : ''}</button>`,
          decimal(x.calls),
          usd(x.gross),
          result(x.delta),
          `<div class="track" style="min-width:80px"><div class="fill" style="background:${x.delta >= 0 ? '#328962' : '#cb6732'};width:${(100 * Math.abs(x.delta)) / max}%"></div></div>`,
        ]),
      )
    $('cases').innerHTML = tbl(
      [
        'Repository',
        'Ticket',
        'Extra calls',
        'Recorded',
        'Simulated',
        'Change',
      ],
      s.rows
        .slice(0, 10)
        .map(({ s: r, delta: d, calls }) => [
          esc(r.repo),
          r.issue ? '#' + r.issue : 'Run ' + esc(r.id),
          decimal(calls),
          usd(r.usd),
          usd(r.usd - d),
          result(d),
        ]),
    )
  }

  function addCheck() {
    const div = document.createElement('div')
    div.className = 'box mt'
    const ex = full.runs.find(
      (r) =>
        r.issue === 598 &&
        r.pr === 753 &&
        r.repo === 'monte' &&
        E.eligible(r),
    )
    div.innerHTML = `<div class="row"><h2>Check a saved plan</h2><span class="badge">Free · offline</span></div>
  <p class="desc">Choose your plan JSON ${ex ? 'or check the Monte example' : ''}. Check the ticket, run ID, budget and arithmetic against this snapshot. This does not run an agent or test the code.</p>
  <div class="row mt"><input aria-label="Upload plan JSON" type="file" accept=".json" id="checkFile">${ex ? '<button class="primary" id="example">Check Monte #598</button>' : ''}</div>
  <div id="checkResult" role="status"></div>`
    root.insertBefore(div, root.querySelector('.grid'))
    const check = (p) => {
      const a = inspectPlan(E, full, p)
      const x =
        full.runs.find((r) => r.id === a.run && r.repo === a.repo) ??
        full.runs.find((r) => r.id === p.run && r.repo === a.repo)
      const alt = E.simulate([x], p.rule, p.value, p.overhead, {
        recovery,
        hit,
        generated,
      })
      $('checkResult').innerHTML =
        `<div class="line"></div><h3 class="gain">Plan matches · ${esc(p.repo)} #${p.issue}, PR #${p.pr}</h3>
      ${tbl(
        ['Assumptions', 'Expected extra calls', 'Cost', 'Net change'],
        [
          [
            'Plan v' + p.version + ' · ' + pct(a.recovery) + ' recovery',
            decimal(a.expectedExtraTurns),
            usd(a.estimated),
            result(a.saving),
          ],
          [
            'Current behaviour · ' + pct(recovery) + ' recovery',
            decimal(alt.calls),
            usd(alt.net),
            result(alt.delta),
          ],
        ],
      )}
      <p class="note">${usd(a.original)} recorded · ${usd(a.budget)} replay budget · ${n(a.affected)} shortened blocks · ${n(a.fullFollowups)} extra calls for full recovery. No compute purchased.</p>
      ${a.repo === 'adverse-media-screen' && a.issue === 27 ? '<p class="note"><b>PR #32 requires a preview with sign-in.</b> Local Playwright tests can return early. A real judge must verify the URL screening assertions ran.</p>' : ''}`
    }
    $('checkFile').onchange = async (e) => {
      try {
        const f = e.target.files[0]
        if (!f || f.size > 50000) throw Error('Choose a small plan JSON')
        check(JSON.parse(await f.text()))
      } catch (e) {
        $('checkResult').textContent = e.message
      }
    }
    if (ex)
      $('example').onclick = () => {
        try {
          const reference = E.simulate([ex], 'read', 1500, 0, E.defaults)
          check({
            version: 2,
            ...E.defaults,
            repo: ex.repo,
            issue: ex.issue,
            pr: ex.pr,
            run: ex.id,
            rule: 'read',
            value: 1500,
            overhead: 0,
            original: ex.usd,
            estimatedSaving: reference.delta,
            budget: 20,
          })
        } catch (e) {
          $('checkResult').textContent = e.message
        }
      }
  }
  function glossary() {
    const groups = [
      [
        'Recorded workload',
        [
          [
            'Merged ticket / PR',
            'One record per repository and pull request in measures.jsonl. The most recent row for a PR wins. A run ID identifies a workflow execution.',
          ],
          [
            'Recorded usage',
            'Ticket estimates include builds, reviews and fixes. Older exports may double-count cumulative sessions. Unpriced records can understate totals. The bundled #598 case reconstructs 23 distinct sessions from 26 pre-merge exports.',
          ],
          [
            'Fix rate',
            'Tickets with at least one fix round divided by all merged tickets. It does not measure the fraction of unmerged or failed attempts.',
          ],
          [
            'Source traces / eligible builds',
            'An engineer trace represents one attempt. The build sample keeps priced runs with requests, excluding failed, compacted or ambiguous runs. Traces without readable requests are counted separately. A build can have no linked PR.',
          ],
          [
            'Build sample / USD per eligible build',
            'Sum of eligible session costs and that sum divided by eligible builds. Includes nested agent costs. Overlaps ticket usage, so never add the two.',
          ],
          [
            'Requests / turns',
            'Distinct main-agent assistant message IDs with usage. Streamed fragments count once. A request can ask for several tools. Here “turn” means one model request, independent of the CLI turn counter.',
          ],
          [
            'Tool results / file reads',
            'Nonempty text results with attributable input cost, matched to tool calls by ID. Read includes the Read tool and commands beginning with cat, head, tail, less or sed -n. Compound commands can be misclassified.',
          ],
          [
            'Input token exposures / cache share',
            'Sum of ordinary input, cache writes and cache hits across main requests. Re-reading a token counts again. Cached input is cache hits divided by that sum.',
          ],
          [
            'Output tokens',
            'Terminal usage.output_tokens across eligible traces. Shown when all runs report a total. The comparison adds assumed generation for each follow-up request.',
          ],
          [
            'Median starting tokens',
            'Median size of the first input including tools, instructions and task. The removable share is unknown.',
          ],
          [
            'Monitor',
            'Groups by transcript save time for sessions and merge time for tickets, before or at/after the UTC timestamp. Median is the middle observation or mean of two central values. Relative change is (after − before) / before. Blank when undefined.',
          ],
        ],
      ],
      [
        'Cost attribution',
        [
          [
            'Attribution and share',
            'Estimates cost of introducing text and carrying it into subsequent requests. Each share divides its cost by the whole build sample. Tool size is characters divided by four, rounded up.',
          ],
          [
            'Input and output prices',
            'Relative weights for input, short write, long write and output are 1, 1.25, 2 and 5. Cache reads use 0.025 on Fable/Mythos 5.1 and 5.2, 0.05 on Opus/Sonnet 5.5 or 0.1 otherwise. Use the main model’s recorded price where available. The fallback blends prices.',
          ],
          [
            'Starting context / file / test / search / Git / other',
            'First input and classified results. A result uses its request’s new-input mix, then cache-hit pricing on later turns. Attribution cannot exceed observed input weight on a request. Unassigned cost includes generation, nested agents and other inputs.',
          ],
          [
            'Repeated result',
            'An identical tool name, full input and output within a session. A reference still runs the tool. The profiler assumes the first answer remains available.',
          ],
        ],
      ],
      [
        'Simulator and linked effects',
        [
          [
            'Limit / shortened blocks / affected builds',
            'For a cap K, each selected result of size N above K is shortened. For starting context, subtract K up to the first request size. An affected build has at least one shortened block.',
          ],
          [
            'Tokens withheld / gross reduction',
            'Initial text removed, counted once per block. Gross reduction scales each block’s attributed cost by the omitted fraction, including its later appearances.',
          ],
          [
            'Recovery rate',
            'Assumed fraction of shortened results whose entire missing text is needed again. The illustrative default is 10%. The transcripts cannot reveal how an agent would respond to a different limit.',
          ],
          [
            'Extra tool calls and requests',
            'For a paged result, full recovery takes ceil(N / K) − 1 calls. Restoring a missing prompt or duplicate takes one lookup. Multiply by the recovery rate for expected calls. Each extra page is requested serially, creating one extra model request.',
          ],
          [
            'Retrieved content',
            'Recovery rate × gross reduction. Restored blocks regain their original cost, including the later cache reads.',
          ],
          [
            'Added context / extra cache share',
            'For each extra turn, use context at the original request less omitted text, plus overhead and any earlier pages from that result. The new context defaults to 95% cache hits and 5% short writes. Other results stay at their original sizes in this calculation.',
          ],
          [
            'Generated output and history',
            'Default 150 additional tokens per follow-up for reasoning and tool instructions. Charge generation, one short cache write, then cache hits on subsequent original requests and later pages of that result.',
          ],
          [
            'Projected input',
            'Original exposures less unrecovered carried text, plus overhead on all requests, extra context, and new tool instruction history. Assumes unchanged unrelated work.',
          ],
          [
            'Prompt overhead',
            'Extra instructions on every build, charged in proportion to starting-context cost. Extra turns also see the overhead.',
          ],
          [
            'Net change / break-even',
            'Gross saving less overhead, recovered content, extra context and generation with its history. Cost change is negative for savings. Break-even recovery = (gross saving − prompt overhead) / full recovery cost. No break-even if the initial change cannot save money.',
          ],
          [
            'Quality and time',
            'The model does not infer pass rate, extra fixes, deployment success or latency. Verify the original tests, then compare those outcomes on future work. A cheaper modelled run may fail.',
          ],
        ],
      ],
      [
        'Verification',
        [
          [
            'Plan / budget',
            'A JSON description of one selected run. Eligibility needs a unique PR link, positive net saving, and recorded session cost within the budget. Sort by absolute saving. A trusted runner enforces the actual cap.',
          ],
          [
            'Replay payback',
            'Ceiling of projected replay cost divided by mean net savings across all eligible builds in scope. Depends on future workload matching the sample.',
          ],
          [
            'Checks and realised saving',
            'Base must fail, reference and candidate must pass the same checks. Realised saving is recorded original cost less replay cost. Divide by original cost for percentage saved, or by estimated savings for the fraction of the prediction realised. A single replay is case-specific.',
          ],
        ],
      ],
    ]
    root.innerHTML =
      heading(
        'Metric definitions',
        'Where each number comes from, how it affects cost and what remains unknown.',
        'Method v2',
      ) +
      groups
        .map(
          ([name, rows]) =>
            `<section class="box mt"><h2>${name}</h2>${rows.map(([k, v]) => `<div class="def"><b>${k}</b><span>${v}</span></div>`).join('')}</section>`,
        )
        .join('')
  }

  function verify() {
    root.innerHTML =
      heading(
        'Verify a change',
        'Pick one past build to rerun. This page only prepares a plan and compares results.',
        'Plan only',
      ) +
      `<div class="grid"><div class="box"><div class="row"><h2>${info().title}</h2>${link('Edit', 'view', 1)}</div><p class="desc">${n(value)} ${info().unit} · ${n(tax)} extra prompt tokens · ${pct(recovery)} recovery · ${generated} tokens per extra turn · ${pct(hit)} cached</p>
 <label class="field"><b>Replay budget in USD</b><input type="number" min="0" step=".50" value="${budget}" id="budget"></label>
 <div id="pick"></div><p class="note">Only positive estimates with a linked PR and a historical session cost within budget are listed. Confirm a valid test commit before running. A historical cost cannot guarantee a spending cap. For the smaller Monte task open ComputeWorks-Demo.html.</p></div>
 <div class="box" id="target"></div></div><div class="box mt"><h2>Check a full-ticket result</h2><p class="desc">Use ComputeWorks-Demo.html for Monte live-result.json. This field accepts a full-ticket adapter receipt. The ticket, run and assumptions must match.</p><input id="receipt" class="mt" type="file" accept=".json"><div id="outcome" class="note" role="status"></div></div>`
    addCheck()
    $('budget').oninput = (e) => {
      budget = Math.max(0, +e.target.value || 0)
      selected = 0
      pick()
    }
    selected = 0
    pick()
  }
  function pick() {
    const sim = scenario(),
      list = sim.delta > 0 ? E.shortlist(sim, budget) : []
    $('receipt').value = ''
    $('receipt').disabled = !list.length
    $('outcome').textContent = ''
    $('pick').innerHTML = list.length
      ? `<label class="field"><b>${list.length} candidates by estimated saving</b><select id="candidate">${list.map(({ s, delta }, i) => `<option value="${i}" ${i === selected ? 'selected' : ''}>${esc(s.repo)} #${s.issue} · ${amount(delta)}</option>`).join('')}</select></label>`
      : 'No candidate. Adjust the budget or choose a scenario with positive net savings.'
    if (!list.length) {
      $('target').innerHTML = '<h2>No replay planned</h2>'
      return
    }
    $('candidate').onchange = (e) => {
      selected = +e.target.value
      pick()
    }
    const { s, delta } = list[selected],
      plan = makePlan(list[selected], sim, budget)
    $('target').innerHTML =
      `<div class="label">Replay target · PR #${s.pr}</div><h2>${esc(s.repo)} · Issue #${s.issue}</h2>
 <div class="num gain">${amount(delta)} <small>predicted saving (${pct(delta / s.usd)})</small></div>
 <div class="row"><span>Original session</span><b>${usd(s.usd)}</b></div><div class="row"><span>Predicted replay cost</span><b>${usd(s.usd - delta)}</b></div>
 <div class="line"></div><p class="note">At the sample’s mean saving of ${amount(sim.delta / sim.rows.length)} per build, the predicted replay cost would take ${n(Math.ceil(((s.usd - delta) * sim.rows.length) / sim.delta))} similar builds to recover.</p>
 <button class="primary mt" id="savePlan">Download replay plan ↓</button><p class="note">A full-ticket replay requires a separate runner. A single replay tests this case only.</p>`
    $('savePlan').onclick = () =>
      save('plan.json', JSON.stringify(plan, null, 2), 'application/json')
    $('receipt').onchange = async (e) => {
      try {
        const f = e.target.files[0]
        if (!f || f.size > 50000) throw Error('Choose a small JSON receipt')
        const x = JSON.parse(await f.text())
        const check = evaluate(plan, x)
        $('outcome').textContent = check.ok
          ? `Checks passed. Observed change in estimated cost ${usd(-check.saved)} (${pct(check.actualFraction)} saved). Realised ${pct(check.ratio)} of the estimate on this build.`
          : 'Rejected. ' + check.reason
      } catch (err) {
        $('outcome').textContent = 'Unable to compare. ' + err.message
      }
    }
  }
  function monitor() {
    const times = data.runs
      .map((r) => r.at)
      .filter(Boolean)
      .sort()
    if (times.length && (cut < times[0] || cut > times.at(-1)))
      cut = times[Math.floor(times.length / 2)]
    root.innerHTML =
      heading(
        'Monitor changes',
        'Compare actual usage before and after a workflow change. Re-profile to include future runs.',
        'Observational',
      ) +
      `<div class="box mt"><div class="row"><label class="field"><b>Change time · UTC</b><input id="cut" type="datetime-local" step="1" value="${cut.slice(0, 19)}"></label>${names.includes('tinyfactory') && full.tickets.some((t) => t.repo === 'tinyfactory' && t.pr === 906) ? '<button id="preset">Inspect Tinyfactory PR #906</button>' : ''}</div><div id="compare"></div></div>`
    $('cut').onchange = (e) => {
      if (e.target.value) {
        cut =
          (e.target.value.length === 16
            ? e.target.value + ':00'
            : e.target.value) + 'Z'
        compare()
      }
    }
    if ($('preset'))
      $('preset').onclick = () => {
        scope.value = 'tinyfactory'
        repo = 'tinyfactory'
        cut = full.tickets.find((t) => t.repo === repo && t.pr === 906).at
        render()
      }
    compare()
  }
  function compare() {
    const [a, b] = E.split(data, cut)
    const historical =
      repo === 'tinyfactory' &&
      cut === '2026-12-01T19:35:06Z' &&
      a.start &&
      b.start
    const rows = [
      ['Eligible builds', 'runs', n],
      ['Median starting tokens', 'start', n],
      ['Median requests', 'medianRequests', n],
      ['Median build cost', 'median', usd],
      ['Merged tickets', 'tickets', n],
      ['Fix rate', null, pct],
    ]
    $('compare').innerHTML =
      (a.start && b.start
        ? `<div class="label">Median starting context</div><div class="num">${n(a.start)} → ${n(b.start)} tokens</div>`
        : '<p>Select a date with eligible builds on both sides.</p>') +
      (historical
        ? `<div class="note"><b>PR #906 limited tools and disabled auto memory.</b> Its author estimated 6,400 fewer tokens for Fred’s fixed instructions and tools. The observed first request fell by ${n(a.start - b.start)} tokens (${pct((a.start - b.start) / a.start)}). The first request also includes the task.</div>`
        : '') +
      tbl(
        ['Metric', 'Before', 'After', 'Relative change'],
        rows.map(([label, key, fmt]) => {
          const [x, y] = [a, b].map((t) => (key ? t[key] : t.fixes / t.tickets))
          return [
            label,
            fmt(x),
            fmt(y),
            x && y != null ? pct((y - x) / x) : '—',
          ]
        }),
      ) +
      `<p class="note">Grouped by transcript save time or PR merge time. Task mix, model, concurrent work and retries can all change. This comparison does not establish causality or equal quality.</p>`
  }
  function render() {
    data = choose(repo)
    stats = E.stats(data)
    runs = data.runs.filter(E.eligible)
    nav.innerHTML = pages
      .map(
        (x, i) =>
          `<button data-view="${i}" class="${view === i ? 'on' : ''}" aria-current="${view === i ? 'page' : 'false'}">${x}</button>`,
      )
      .join('')
    $('coverage').innerHTML =
      `<p>${n(data.runs.length + data.errors.length)} source traces · ${n(runs.length)} eligible · ${n(data.errors.length)} unreadable or without requests · ${n(data.runs.length - runs.length)} excluded due to errors, missing cost, compaction or ambiguous session totals.</p>`
    ;[profile, simulator, verify, monitor, glossary][view]()
  }
  function change(id) {
    rule = id
    value = info().value
    tax = 0
    ;({ recovery, generated, hit } = E.defaults)
    view = 1
    render()
  }
  function save(filename, body, type) {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([body], { type }))
    a.download = filename
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }
  $('download').onclick = () => {
    const rows = scenario().rows.map(
      ({
        s,
        delta,
        affected,
        omitted,
        calls,
        turns,
        extraContext,
        extraOutput,
        projectedInput,
        gross,
        followup,
        tax: charge,
      }) => [
        s.repo,
        s.issue,
        s.pr,
        s.id,
        rule,
        value,
        tax,
        recovery,
        generated,
        hit,
        affected,
        omitted,
        calls,
        turns,
        extraContext,
        extraOutput,
        projectedInput,
        gross,
        followup,
        charge,
        s.usd,
        s.usd - delta,
        delta,
      ],
    )
    const csv = rows
      .map((a) =>
        a
          .map((v) =>
            typeof v === 'number'
              ? v
              : '"' +
                String(v ?? '')
                  .replace(/^[=+@-]/, "'$&")
                  .replaceAll('"', '""') +
                '"',
          )
          .join(','),
      )
      .join('\n')
    save(
      'scenario.csv',
      'repo,issue,pr,run,rule,value,overhead,recovery,generated,hit,shortened,initially_omitted,extra_calls,extra_requests,extra_context,extra_output,projected_input,gross_usd,followup_usd,prompt_usd,recorded_usd,estimated_usd,estimated_saving_usd\n' +
        csv,
      'text/csv',
    )
  }
  scope.onchange = () => {
    repo = scope.value
    render()
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('button')
    if (!b) return
    const d = b.dataset
    if ('amount' in d) {
      value = +d.amount
      $('value').value = value
      $('valueOut').textContent = n(value)
      estimate()
      return
    } else if ('rule' in d || 'reset' in d) change(d.rule || rule)
    else if ('repo' in d) {
      scope.value = repo = d.repo
      render()
    } else if ('view' in d) {
      view = +d.view
      render()
    } else return
    window.scrollTo(0, 0)
  })
  render()
})()
