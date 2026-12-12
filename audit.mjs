import fs from 'node:fs'
import {audit} from './src/accounting.mjs'
const read = f => JSON.parse(fs.readFileSync(new URL(f, import.meta.url),'utf8'))
const a = audit(read('./examples/audit.json'))
const {runs,tickets} = read('./plan.snapshot.json')
if (Math.abs(a.build-runs[0].usd)>1e-7 || Math.abs(a.ticket-tickets[0].cost)>1e-7)
  throw Error('The price reconstruction disagrees with the snapshot')
console.log('Build #598 at list prices: $'+a.build.toFixed(7))
console.log('At merge: '+a.exports+' exports, '+a.unique+' sessions. $'+a.raw.toFixed(2)+' raw, $'+a.ticket.toFixed(2)+' after deduplication.')
console.log('The ticket includes this build. The adjustment is an accounting correction.')
