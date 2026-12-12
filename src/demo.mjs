import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { replay } from './replay.mjs'

// A local smoke test. Never hand fake usage to the receipt importer.
export function demo(plan) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tf-demo-'))
  const git = (...args) =>
    execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8' }).trim()
  const put = (name, data) => fs.writeFileSync(path.join(dir, name), data)
  const commit = (msg) => {
    git('add', '.')
    git('-c', 'commit.gpgSign=false', 'commit', '-qm', msg)
    return git('rev-parse', 'HEAD')
  }
  try {
    git('init', '-q')
    git('config', 'user.name', 'Demo')
    git('config', 'user.email', 'demo@example.invalid')
    put('word', 'red')
    const base = commit('original')
    put('expected', 'green')
    const tests = commit('test')
    put('word', 'green')
    const reference = commit('reference')
    const judge = [
      process.execPath,
      '-e',
      `const fs=require('node:fs');const {tests}=JSON.parse(fs.readFileSync(0));console.log(JSON.stringify({pass:fs.readFileSync('word','utf8')===fs.readFileSync(tests+'/expected','utf8'),count:1}))`,
    ]
    const run = (ok) =>
      replay(
        plan,
        {
          repo: plan.repo,
          issue: plan.issue,
          pr: plan.pr,
          run: plan.run,
          gitDir: dir,
          base,
          reference,
          tests,
          runnerEnforcesBudget: true,
          judge,
          runner: [
            process.execPath,
            '-e',
            `const fs=require('node:fs');if(fs.existsSync('expected'))process.exit(1); if(${ok})fs.writeFileSync('word','green');console.log('{"cost":0}')`,
          ],
        },
        plan.budget,
      )
    const pass = run(true),
      fail = run(false)
    if (!pass.comparison.ok || fail.comparison.ok)
      throw Error('Unexpected demo verdict')
    return {
      demo: 'Temporary Git fixture only. No model calls, actual spending or measured PR savings.',
      originalFails: pass.checks.originalFails,
      referencePasses: pass.checks.referencePasses,
      goodCandidateAccepted: pass.comparison.ok,
      badCandidateRejected: !fail.comparison.ok,
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}
