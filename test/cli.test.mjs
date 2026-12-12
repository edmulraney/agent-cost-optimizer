import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const cli = fileURLToPath(new URL('../profile.mjs', import.meta.url))
test('offline verification does not require a runner or start a live job', () => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'tf-check-'))
  const call = (...args) =>
    spawnSync(process.execPath, [cli, 'verify', 'plan.json', ...args], {
      cwd,
      encoding: 'utf8',
    })
  try {
    const plan = {
      version: 2,
      repo: 'sample',
      issue: 1,
      pr: 2,
      run: '99',
      rule: 'read',
      value: 100,
      overhead: 0,
      original: 5,
      estimatedSaving: 1,
      budget: 10,
      recovery: 0,
      generated: 100,
      hit: 0.9,
    }
    const put = () =>
      fs.writeFileSync(path.join(cwd, 'plan.json'), JSON.stringify(plan))
    put()
    assert.match(call().stderr, /No saved counters/)
    fs.writeFileSync(
      path.join(cwd, 'plan.snapshot.json'),
      JSON.stringify({
        runs: [
          {
            repo: 'sample',
            id: '99',
            issue: 1,
            pr: 2,
            usd: 5,
            base: 100,
            input: 600,
            requests: 2,
            price: 0.001,
            parts: { start: 1 },
            blocks: [['read', 200, 2, 0, 200, 1]],
          },
        ],
      }),
    )
    assert.match(call().stdout, /Offline check passed/)
    assert.equal(call('--budget', '10').status, 1)
    plan.estimatedSaving = 2
    put()
    assert.match(call().stderr, /does not match/)
  } finally {
    fs.rmSync(cwd, { recursive: true, force: true })
  }
})
