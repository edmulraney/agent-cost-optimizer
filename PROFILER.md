# Agent Cost Optimiser · offline walkthrough

Agent Cost Optimiser uses past coding agent runs to predict which changes could reduce costs. It then helps you test the most promising change with a real agent and the same behaviour checks. Tinyfactory supplied the history. The demo uses one Monte engineering task.

**ComputeWorks · Track 1 · Stop Wasting Compute · 12 December 2026**

## Three-minute walkthrough

Open [ComputeWorks-Demo.html](ComputeWorks-Demo.html) locally in a browser. No install or network is required. [Compute-Profiler.html](Compute-Profiler.html) opens the full profiler with the same one-build snapshot.

1. In **Profile**, switch from **Find the rule** to **Read the whole file**. The local read tool retrieved four identical declarations using 6,000 of 14,035 source characters. Returning every page took three calls, with the same total characters as one full read. This is a deterministic tool check. It does not measure model cost.
2. In **Simulate**, switch from 10% recovery to 35% and 40%. At 10%, the forecast moves from $11.01 to $10.38. Around 35% the gain disappears. At 40%, the forecast is $0.13 more expensive. Each capped result can cause extra requests and output. This is the reason to test before adopting a change.
3. In **Verify**, the preflight controls show 7/7 and 2/7. Use the desktop app for two new sessions. Only a completed, comparable pair can demonstrate a change in estimated model cost. A smaller task cannot validate a dollar figure for the entire historical build.

**Status of the supplied materials.** Prepared before the event. The profiler, simulator, test harness, local lookup, cost reconstruction and demo already exist. No completed live pair is bundled. The event contribution and outcome should be recorded separately, including unsuccessful trials. The [organiser's listing](https://luma.com/g8mm8h5v) describes the track and submission format.

## Verify the numbers without a model

Use Node 20+ from this folder. The first three commands need no dependency installation.

```sh
node audit.mjs
node profile.mjs verify plan.json
node profile.mjs simulate --snapshot Compute-Profiler.html --rule read --value 1500 --recovery 0.40
npm ci
npm test
node build.mjs
```

The build command regenerates both HTML files from the saved numerical evidence. The optional command `node profile.mjs verify plan.json --demo` exercises the general replay adapter with a temporary Git fixture. It produces no model result.

| Evidence | Amount | Meaning |
| --- | ---: | --- |
| Recorded Claude Code build usage | $11.0123019 | API-equivalent value for a single engineering session, including side work |
| Reconstructed whole ticket at merge | $24.4177022 | Includes the build, reviews and fixes. Count each continued session once. |
| Shorter reads, before follow-up work | $0.88 | Modelled reduction on the engineering session |
| Retrieving omitted text and extra requests | $0.25 | Modelled cost at 10% full recovery, 95% extra-context cache hits, 150 generated tokens per extra request |
| Net forecast | $0.63 (5.7%) | Seven of 16 reads are shortened, giving 2.6 expected extra requests. No live result follows from this calculation. |

The [session](https://github.com/edmulraney/monte/blob/sessions/issue-598/20261122T125503Z-esme-run45020781775.json) and [PR records](https://github.com/edmulraney/monte/tree/sessions/pr-753) underpin [the numerical audit](examples/audit.json). It holds the terminal per-model counters and 26 cumulative totals in save order, with anonymous session numbers. Post-merge retros are excluded. Three resumptions brought the original sum to $26.86. Deduplicating to 23 sessions corrects the accounting. See [Tinyfactory #839](https://github.com/edmulraney/tinyfactory/pull/839). The adjustment is unrelated to model efficiency. When profiling other repos, the ticket overview uses the raw measures.jsonl summaries. Reconcile older records separately before citing totals. The build simulator conservatively excludes overlapping sessions.

The earlier generic cache multiplier overstated this forecast. [Fable 5.2 prices](https://platform.claude.com/docs/en/models/fable-5-2/whats-new-fable-5-2) per million tokens are $8 for input, $10 and $16 for five-minute and one-hour writes, $0.20 for cache hits and $40 for output. [Haiku 5.5](https://platform.claude.com/docs/en/about-claude/pricing) contributed a further $0.0001303 on this run. Repricing agrees with the reported list-price total. Attribution within a session and future agent behaviour remain estimates. Subscription charges may differ. Regenerate older report snapshots from source before using them for decisions.

## Run a paired agent experiment

Use a current signed-in Claude Code CLI with restricted mode and a local Monte clone. These two local checks need no inference.

```sh
npm ci
node profile.mjs verify plan.json --preflight --repo ../monte
```

Replace ../monte with the clone path. If needed, fetch the pinned history with `git -C ../monte fetch origin pull/753/head`. Alternatively omit the repo flag in both commands to fetch the six pinned inputs through a GitHub CLI account with read access. The loader checks all six hashes. The local judge uses synthetic histories, a fixed clock and seven adapted tests from [Monte #753](https://github.com/edmulraney/monte/pull/753). The known solution must pass all seven and the incomplete control must fail at least one. Replaying the pinned inputs here gave 7/7 and 2/7. The judge uses QuickJS with a stand-in data layer. It does not check deployment, UI or the full TypeScript build.

**The following command uses Claude quota or API credit and shares the task and up to three source files with the configured Claude provider.** Check the account with `claude auth status`. Run `claude auth login` if necessary. Use a provider-side cap if a hard spending ceiling is needed.

```sh
node profile.mjs verify plan.json --live --repo ../monte
```

Two fresh Sonnet sessions at medium effort implement the selected function. The first sees whole files. The second sees at most 6,000 UTF-16 units of file text per read, approximately 1,500 tokens. It can recover later pages. Both runs have the same task and tools. The historical build used Fable and covered the wider feature.

- The $20 plan aims for $8 per run. Claude checks estimated usage between calls, so the actual cost can exceed these targets. To lower the targets use `--budget 5` for $2 per session. The profiler skips the second run if the first solution fails.
- Both answers must pass all seven checks. The cap must have taken effect and model sets must agree. Usage above a session or combined target makes the result inconclusive. A negative savedPercent means higher estimated cost with the cap. Report the number of attempts and use a different filename on any repeat, such as `--out live-result-2.json`.
- A single pair has order, cache and model variability. Compare only the fresh runs and retain negative findings. One real test checks that later data cannot alter an earlier result.
- The optional historical example is [Tinyfactory A908](https://github.com/edmulraney/tinyfactory/blob/main/.tinyfactory/decisions/908.md). It used a different intervention on a planted-defect benchmark, before the event. Keep it separate from this experiment.

Before sharing, review the bundled project identifiers and numerical usage data. Private traces, credentials, actual receipts and the Monte source are excluded. The HTML files run offline. The standalone demo can be used without the Monte repo. Reproducing the real experiment requires access to the pinned code.

## Profiling other projects

Use Node 20 or later and Git. Profiling, simulation and offline arithmetic need no packages or provider key. Run these commands from the extracted project.

```sh
node profile.mjs profile ../tinyfactory ../monte ../adverse-media-screen ../yolobank --out report.html
open report.html
```

On Linux, use your browser or xdg-open. Each project may be a Git clone with origin/sessions or a checked-out sessions directory with measures.jsonl. Fetch the branch first if necessary, for example with `git -C ../tinyfactory fetch origin sessions:refs/remotes/origin/sessions`. No branch switches. Use a fresh output name each time. The CLI refuses to overwrite files.

Use the bundled one-build report to try different policies. The multi-project command above creates a separate report.

```sh
node profile.mjs simulate --snapshot Compute-Profiler.html --rule read --value 1500
node profile.mjs simulate --snapshot Compute-Profiler.html --rule read --value 1500 --overhead 15000
node profile.mjs plan --snapshot Compute-Profiler.html --rule read --budget 20 --out plan-next.json
node profile.mjs monitor ../tinyfactory --since 2026-12-01T19:35:06Z
```

For standalone Claude Code JSON arrays or JSONL exports put one session per file directly inside a directory and use `node profile.mjs profile --traces ./exports --out local.html`. Unpriced transcripts contribute token and request counts in a separate notice. Dollar scenarios require a terminal result with total_cost_usd. Generic exports need PR metadata to plan replays. This prototype has no native Codex or Cursor reader.

## What to try in the report

1. **Profile** splits ticket-level usage by project. Select a repository to filter every tab. Build usage is a separate, overlapping population. A build can have multiple attempts and some attempts never merge.
2. **Simulator** lets you limit file reads, searches or test logs, reference duplicate results or shorten initial context. Drag the overhead slider to charge every build for new instructions. Move the recovery slider to see when follow-up turns erase the saving. The Metrics tab defines the inputs, accounting and quality checks. Export per-run numbers as CSV. Scenarios are independent and should never be summed.
3. **Verify** ranks positive opportunities with a uniquely linked merged PR. The original session must fit the budget. A plan includes the issue, PR, run, price, parameters and estimated saving. Plans have no credentials and cannot launch jobs. Use the optional command below for a trusted replay.
4. **Monitor** uses a chosen UTC change time. Re-profile after new runs to update the comparison. Save times and merge times are separate. Changes in task mix and other simultaneous interventions can affect every result.

## How the estimate works

The repository reader opens measures.jsonl and engineer traces named issue-N/*-fred-runID.json and issue-N/*-esme-runID.json. It processes one file at a time. It coalesces streamed blocks by message ID, excludes nested calls from the main request counts and keeps tool results from the next request onward. Failed, compacted, ambiguous and unpriced sessions are excluded from dollar scenarios. It rejects duplicate project names and skips malformed traces. Repeated session or workflow IDs within a repo are conservatively excluded.

The first request is a proxy for shared context. It also contains task information. Text length divided by four estimates tool tokens. The classifier recognises Read, Glob, Grep and simple command patterns. Compound shell commands may be misclassified. The repeat detector requires the same tool, complete input including any description, and exact output. It intentionally misses near matches.

Each introduced block is weighted using the observed new-input and cache-write mix. Subsequent requests are assumed to carry the block at the cache-hit rate. Relative input, short write, long write and generation weights are 1, 1.25, 2 and 5. Cache reads use 0.025 for Fable and Mythos 5.1 or 5.2, 0.05 for Opus and Sonnet 5.5, and 0.1 otherwise. The resolved main model cost sets the scale where the per-model breakdown reconciles. Unknown or mixed main models use weighted approximations. Attribution is capped by observed input weight per request. Remaining cost includes generation, subagents and unclassified input. Mixed model pricing, summaries, cache invalidations and dropped context can distort the split.

For a cap of K tokens, a result of N tokens contributes its attributed cost times max(0, 1 − K/N) to potential savings. New prompt overhead is estimated from each session’s starting context rate. The linked model is a sensitivity analysis. It cannot infer real agent behaviour from the unmodified histories.

### Modelling follow-up requests

- `--recovery 0.10` assumes that 10% of affected results must be retrieved completely. The remainder need no recovery. The default reflects a hypothetical case. Set it to zero to reproduce v1. A clipped result of N tokens with cap K needs ceil(N / K) minus one extra calls for full recovery. Each added page requires one serial model request. Starting context and duplicate references recover in one lookup. Batching, partial recovery and concurrent changes in other outputs are excluded.
- `--hit 0.95` assumes 95% of the context on each added turn is cached. The remainder is priced as a short write. Use the measured size of the original request, subtract the omitted tail, add prompt overhead and already recovered pages. The recovered text itself regains its old cost separately.
- `--generated 150` assumes 150 output tokens for each added model request. Charge generation plus a short write, then cached reuse on later original turns and subsequent pages of the same result. Use the recorded context at the point of the change. Older snapshots fall back to average context and an inferred cached token price.
- Net saving equals gross reduction less prompt overhead and probability-weighted recovery costs. Break-even is the recovery fraction where net savings reach zero. The comparison table holds these settings fixed as the cap changes. Effects are modelled independently and summed, ignoring interactions across different recovered blocks.
- The simulator does not estimate quality, latency or future defect rates. Validate these separately. A live judge should reject early returns and skipped assertions. Some preview-dependent tests report success locally after checking only that sign-in is unavailable.

The HTML contains repository names, issue, PR and run identifiers, timestamps and numerical summaries including per-result sizes. Keep it private when that metadata is sensitive. It contains no original prompts, commands, file contents or tool responses. The CLI uses the network only if an external tool you choose does so. Keep private reports and raw exports out of source control.

## Custom full-ticket adapters

The replay coordinator is implemented and tested with a temporary Git repository and a deterministic stand-in. It requires your own **trusted, budget-enforcing agent adapter and project-specific judge** for a real coding task. The built-in --live experiment covers only the domain task in Monte #598.

Use a disposable, isolated machine or container with no secrets and a trusted checkout. This CLI itself is not a sandbox. Only use a config you wrote or reviewed. Agent and judge commands run as local executables with inherited permissions. An external runner must separately enforce the API spend cap, isolate untrusted work and keep the original tests and Git history out of agent reach.

1. Download a plan or create one with the CLI. Verify the issue-to-PR link and identify the commit before work, the original failing test commit and a working reference. Use independent behavioural tests that cannot be altered by the agent. Capture the task wording as it was before implementation. Pin the original model, effort and tool policy in your adapter.
2. Copy examples/replay.template.json. Match the plan fields, set absolute paths, replace the three commit IDs, supply the original ticket and supply trusted argv arrays. Confirm the runner has a spend cap before setting runnerEnforcesBudget to true.
3. Run `node profile.mjs verify plan.json --config trusted.json --budget 20 --out receipt.json`. The explicitly passed cap must cover the plan budget. A passing comparison returns exit code 0, a completed rejected comparison 2, and a setup failure 1. Load the receipt into the matching Verify tab.
4. Reject any replay with a failing control or candidate. Inspect elapsed time, extra turns and quality separately. Report the observed saving and its ratio to the prediction for this case only.

The coordinator checks out detached archives using Git and tar. It calls the same judge on the base and reference before starting the runner. The judge gets JSON on stdin with tests (a fresh path to the tests commit) and phase. Its working directory holds the version under test. It must run the same external checks, fail on infrastructure errors and write only JSON like `{"pass":false,"count":3}` to stdout. Check that the base failed for the expected behavioural reason. An equal test count alone cannot ensure the same assertions.

The runner starts in a clean copy of the base with no .git and receives JSON on stdin containing ticket, rule, value, overhead and budget. Implement the exact scenario within your runner, e.g. cap each matching tool response before passing it to the model. Write changes in place and return only JSON with the measured total, e.g. `{"cost":2.16}`. The coordinator then re-runs the judge on the candidate using a fresh checks archive. Budget checks before and after the job cannot stop an external provider mid-request. Receipts are local evidence supplied by the adapter. They are not signed attestations.

