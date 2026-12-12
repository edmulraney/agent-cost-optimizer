# Agent Cost Optimiser

Coding agents pay for every file they open, then pay for it again on every later step, because each step re-sends everything read so far. Agent Cost Optimiser finds that spend in recorded agent sessions, forecasts what paging file reads would save, and then measures it: it runs the same ticket twice, with and without paging, and judges both results with the same tests.

## Run it

Needs Node.js 20+, Docker Desktop running, and an Anthropic API key for the live step.

```sh
npm install
echo "ANTHROPIC_API_KEY=your-key" > .env
npm start
```

The app opens in your browser on a bundled demo project.

1. **Profile**: press **Run profile**. It reads four recorded Claude Code sessions and shows what they cost and how many file reads they made.
2. **Simulate**: ranks the four PRs by estimated saving. The sliders are the forecast's assumptions.
3. **Verify**: press **Verify top PR**, then **Run with Claude**. Two live sessions build the same ticket, about 45 seconds and $0.35 in total. The first run also builds a Docker image, which takes a few minutes.

Without an API key, `npm run smoke` proves every step except the model calls, for free. `npm test` runs the unit tests.

## How it works

- **Profile** parses Claude Code session transcripts and prices every request, including cache writes and cache reads.
- **Simulate** replays the recorded file reads against a page size (1,500 tokens by default). It subtracts the cost of the follow-up requests an agent needs when the first page is not enough.
- **Verify** starts two Claude Code sessions from the same pre-merge code, with the same ticket, model and tools.
  - The second session has one change: a PostToolUse hook ([factory/page.cjs](factory/page.cjs)) cuts long source-file reads at a line boundary and tells the agent which line to continue from.
  - Each result is then checked in a separate container against the merged PR's tests: changed unit tests, lint, types, unit suite, build, browser suite and acceptance specs.
  - A saving is reported only if both sessions pass all seven checks, used the same model, and paged results reached the model. Anything else is reported as inconclusive.
- **Isolation**: agent containers have no network. Model calls go through a local relay that adds the API key outside the container.

## What the demo shows, and what it does not

- The demo project, `race-planner`, is constructed: a small library whose helper modules are mostly reference data, with the functions at the top. Its engineer instructions tell the agent to open files with the Read tool. Both choices favour paging.
- The recorded sessions and the live comparison are real Claude sessions. No figure in the app is canned.
- On the demo's largest PR, live runs measured 55–59% lower cost with all seven checks passing in both sessions.
- That is one pair of sessions on a favourable project. It is not evidence of the saving on other code, and the forecast in Simulate has not been validated against measured results.
- The live comparison is wired up for the largest PR only. The other three have recorded sessions but no merged tests to judge against.

## Your own repository

`node server.mjs` starts the app without the demo. Profile works on any folder of Claude Code session transcripts. The PR ranking needs sessions that are linked to PRs. Verify needs more, and was built around one agent workflow: a pnpm project with Vitest and Playwright tests, a merged PR that changed both, and the recorded session that built it.
