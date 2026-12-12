import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import ts from 'typescript'
import { handle } from './tools.mjs'

// One deliberately small deterministic retrieval task. No Claude call.
// Return complete statements only, even if a page ends halfway through one.
function declarations(text) {
  const file = ts.createSourceFile('model.ts', text, ts.ScriptTarget.Latest, true)
  const names = ['ranLongEnough', 'SHORTEST_S', 'SLOWEST_M_PER_S', 'FASTEST_M_PER_S']
  const rows = new Map()
  for (const statement of file.statements) {
    if (!ts.isVariableStatement(statement)) continue
    const key = statement.declarationList.declarations[0]?.name?.getText(file)
    if (names.includes(key) && statement.getText(file).endsWith(';'))
      rows.set(key, statement.getText(file))
  }
  return names.map(name => rows.get(name)).filter(Boolean)
}

export function lookup(src, limit = 1500) {
  const file = 'twin/model.ts'
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lookup-'))
  try {
    const read = (page, cap) => {
      const { result } = handle({ dir, files: { [file]: src[file] }, limit: cap },
        { id: page, method: 'tools/call', params: { name: 'read', arguments: {file, page} } })
      if (result.isError) throw Error('Lookup failed')
      const text = result.content[0].text
      return { body: text.slice(text.indexOf('\n') + 1), more: text.startsWith('Next page ') }
    }
    const whole = read(1, 0).body
    const expected = declarations(whole)
    if (expected.length !== 4) throw Error('Missing original declarations')
    let paged = '', page = 0, more = true, hit
    while (more) {
      const r = read(++page, limit)
      paged += r.body
      more = r.more
      const selected = declarations(paged)
      if (!hit && selected.length === expected.length) {
        if (JSON.stringify(selected) !== JSON.stringify(expected)) throw Error('Lookup mismatch')
        hit = { chars: paged.length, reads: page }
      }
    }
    if (paged !== whole || !hit) throw Error('Pagination mismatch')
    return {limit, full: { chars: whole.length, reads: 1 }, lookup: hit, matched: expected.length,
      complete: { chars: paged.length, reads: page }, exactReassembly: true }
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
}
