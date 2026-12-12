import fs from 'node:fs'
import path from 'node:path'
import {indexSource} from './live/structure.mjs'
const [file='live/run.mjs',symbol='compare',target='read-report.html']=process.argv.slice(2)
if(file==='--help'){console.log('node compare.mjs [source.ts] [topLevelName] [output.html]');process.exit()}
const src=fs.readFileSync(file,'utf8')
const idx=indexSource(src,file)
const found=idx.items.filter(t=>t.names.includes(symbol))
if(!found.length){
  console.error('Choose a named top-level declaration. Found:',idx.items.flatMap(t=>t.names).join(', '))
  process.exit(1)
}
const picked=idx.read(found.map(t=>t.id))
const match=body=>found.every(t=>body.includes(t.code))
const pages=Math.ceil(found.at(-1).end/6000)
const paged=src.slice(0,pages*6000)
const rows=[
  ['Whole file',1,src.length,match(src)],
  ['6,000 per page',pages,paged.length,match(paged)],
  ['Outline + selection',2,idx.outline.length+picked.length,match(picked)]
]
console.table(rows.map(([policy,calls,characters,exact])=>({policy,calls,characters,exact})))
const e=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const num=n=>n.toLocaleString('en-US')
const max=Math.max(...rows.map(r=>r[2]))
const diff=100*(1-rows[2][2]/src.length)
const bars=rows.map(([name,calls,n,ok])=>`<div class="row"><b>${name}</b><span>${calls} ${calls===1?'call':'calls'} · ${num(n)} chars</span><div class="bar"><div style="width:${100*n/max}%"></div></div><small>${ok?'✓ Exact match':'Mismatch'}</small></div>`).join('')
const html=`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Agent Cost Optimiser · File reads</title>
<style>*{box-sizing:border-box}body{margin:0;background:#f6f8f2;color:#113b30;font:17px/1.45 system-ui}main,header div{width:min(92%,880px);margin:auto}header{background:#10372d;color:white;padding:20px 0;font-weight:700}header span{float:right;color:#c9fa7c;font:14px monospace;padding-top:5px}h1{font-size:clamp(26px,4vw,41px);line-height:1.15;margin:30px 0 8px;letter-spacing:-.04em;overflow-wrap:anywhere}p{margin:8px 0 20px;color:#426155}section{padding:18px 26px;background:white;border:1px solid #d5dfd3;border-radius:14px}.row{display:grid;grid-template-columns:1fr auto;align-items:center;gap:6px 18px;padding:11px 0}.row span,small{text-align:right;font-variant-numeric:tabular-nums}.bar{height:14px;border-radius:3px;background:#edf0eb}.bar div{height:100%;background:#809d93;border-radius:3px}.row:nth-child(2) .bar div{background:#3c856d}.row:last-child .bar div{background:#05613f}small{color:#106449}aside{background:#10372d;color:#fff;padding:17px 24px;border-radius:12px;margin:14px 0}strong{color:#c9fa7c;font-size:24px;display:block}footer{font-size:14px;padding:8px 2px 22px;color:#426155} @media(max-width:550px){body{font-size:14px}header span{display:none}section{padding:10px}.row{gap:5px}.row span,small{font-size:12px}}</style>
<header><div>Agent Cost Optimiser <span>LOCAL TEST / FILE READS</span></div></header>
<main><h1>Find <code>${e(symbol)}</code> in ${e(path.basename(file))}</h1>
<p>Three ways to retrieve the same declaration. Each result is checked against the original source.</p>
<section>${bars}</section>
<aside><strong>${Math.abs(diff).toFixed(1)}% ${diff>=0?'less':'more'} text than a whole file</strong>The structural reader returns an outline (${num(idx.outline.length)} chars), then the requested declaration (${num(picked.length)} chars).</aside>
<footer>Local, scripted lookup · JavaScript string lengths, excluding tool envelopes. Paging stops at the first complete match. An agent may need additional context. No model calls or dollar savings measured.</footer></main></html>`
if(!target.endsWith('.html'))throw Error('Choose a new .html filename')
fs.writeFileSync(target,html,{flag:'wx',mode:0o600})
console.log('Open '+target+' · local retrieval only, no model calls')
