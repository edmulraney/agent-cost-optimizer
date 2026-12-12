# Agent Cost Optimiser

Open **Three-Readers.html** for the bundled comparison. No installation required.
Open **ComputeWorks-Demo.html** for the earlier two-policy simulator and **Compute-Profiler.html** for the historical profile.

## Run locally

From the extracted agent-cost-optimiser folder, use Node.js 20+.

```sh
npm ci
node compare.mjs
```

Open the resulting **read-report.html**. Each report needs a new filename. To try a different top-level function on the same file, or use your own JS/TS file, run:

```sh
node compare.mjs live/run.mjs mainLive second.html
node compare.mjs path/to/file.ts functionName my-report.html
```

The local benchmark reads source as text. It compares a whole file, sequential 6,000-character pages and a TypeScript syntax tree outline followed by a targeted read. It counts the outline too. The scripted test knows the requested declaration and stops after retrieving it. Counts use JavaScript UTF-16 lengths, exclude tool envelopes and measure neither token usage nor dollars. The outline covers top-level declarations. It can be counterproductive on small files. No model or repo access required.

## Profile existing sessions

```sh
node profile.mjs profile --snapshot Compute-Profiler.html --out example.html
node profile.mjs profile ../tinyfactory ../monte --out factory.html
node profile.mjs profile --traces ./exports --out local.html
```

The first uses the bundled build. The second requires local Git clones with origin/sessions. The third reads one Claude Code JSON or JSONL transcript per file. See [PROFILER.md](PROFILER.md) for the existing five simulations, CLI and two-policy walkthrough. The new structural reader has its own three-way benchmark. Its results do not feed the older simulator.

## Optional three-way Claude experiment

Requires access to the original Monte commit and a recent signed-in Claude Code CLI. Replace ../monte with the path to your local clone, or omit it to use authenticated GitHub CLI. The private source is excluded from this ZIP. Only the last command below sends the task and up to three files to Claude, uses quota and may incur charges. It starts up to three Sonnet sessions. The $5 per session and $15 total targets are soft and may be exceeded.

```sh
npm test
node three-live.mjs --preflight ../monte
claude auth status
node three-live.mjs --live ../monte
```

Compare the same coding task under full, paged and structural reads. The last policy lets the agent ask for numbered declarations or the full file. Seven behaviour checks run against each submission. The script prints the results and writes three-results-*.json in the current directory. Positive savings indicate a lower estimated cost than baseline, negative means higher. A pending entry means the trial did not complete. A single trial cannot establish repeatable savings. No live result is bundled.
