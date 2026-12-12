import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { handle } from '../live/tools.mjs'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
const here = fileURLToPath(new URL('../', import.meta.url))
function fixture(t, limit) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'monte-case-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const source = 'abcdef'.repeat(2110)
  const call = (name, args) =>
    handle(
      { dir, limit, files: { 'model.ts': source } },
      { id: 1, method: 'tools/call', params: { name, arguments: args } },
    ).result
  const read = (page) =>
    call('read', { file: 'model.ts', page }).content[0].text.split('\n')[1]
  return { dir, source, call, read }
}
test('cap allows recovering the complete file by pagination', (t) => {
  const { read, source, dir } = fixture(t, 1500)
  assert.equal(read(1) + read(2) + read(3), source)
  const log = fs
    .readFileSync(path.join(dir, 'reads.jsonl'), 'utf8')
    .trim()
    .split('\n')
    .map(JSON.parse)
  assert.deepEqual(
    log.map((r) => r.chars),
    [6000, 6000, 660],
  )
  assert.deepEqual(
    log.map((r) => r.more),
    [true, true, false],
  )
})
test('full reads, invalid pages, forbidden paths and single submission', (t) => {
  const { read, source, call } = fixture(t, 0)
  assert.equal(read(1), source)
  for (const args of [
    { file: 'model.ts', page: 2 },
    { file: 'model.ts', page: 0 },
    { file: '../test.ts' },
    { file: 'constructor' },
  ])
    assert.equal(call('read', args).isError, true)
  assert.equal(call('submit', { code: 'a' }).isError, false)
  assert.equal(call('submit', { code: 'b' }).isError, true)
})
test('mixed offline and live flags never start inference', () => {
  const r = spawnSync(
    process.execPath,
    ['profile.mjs', 'verify', 'plan.json', '--preflight', '--live'],
    { cwd: here, encoding: 'utf8' },
  )
  assert.equal(r.status, 1)
  assert.match(r.stderr, /Choose either/)
})
test('cost comparison requires equivalent quality, models, spend within target and an actual cap', async (t) => {
  const { compare } = await import('../live/run.mjs').catch((e) => {
    if (e.code === 'ERR_MODULE_NOT_FOUND') return {}
    throw e
  })
  if (!compare) return t.skip('npm ci for live dependencies')
  const a = { cost: 2, models: ['sonnet'], passed: 7 },
    b = { ...a, cost: 1, shortened: 1 }
  assert.equal(compare(a, b, 20).savedPercent, 50)
  assert.equal(compare(a, { ...b, cost: 3 }, 20).savedPercent, -50)
  for (const patch of [
    { cost: 20 },
    { passed: 6 },
    { models: ['other'] },
    { shortened: 0 },
  ]) {
    assert.equal(compare(a, { ...b, ...patch }, 20).savedPercent, null)
  }
})
