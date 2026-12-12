const $=id=>document.getElementById(id), E=engine(), key=document.querySelector('meta[name=key]').content
const money=x=>'$'+x.toFixed(x>0&&x<.01?4:2), num=x=>x.toLocaleString('en-US')
let factoryBudget=20,data,ranking=[],ready=null,chosen=null,inputKey=0,readLimit=1500,repos='',traces='',busy=false,source='sample',timer,demo=false
const text=(id,t)=>$(id).textContent=t
const msg=(s,err=false)=>{text('status',s);$('status').className=err?'error':''}
async function send(op,params={}){
 const r=await fetch('/api',{method:'POST',headers:{'Content-Type':'application/json','X-App-Key':key},body:JSON.stringify({op,...params})})
 const body=await r.json()
 if(!r.ok)throw Error(body.error||'The app could not complete this action.')
 return body
}
function on(id,fn){
 $(id).onclick=async()=>{
  msg('')
  try{await fn()}catch(e){msg(e.message,true)}
 }
}
function tag(el,name,value,cls){
 const n=document.createElement(name);if(cls)n.className=cls
 if(value!==undefined)n.textContent=value
 el.append(n);return n
}
const tab=id=>{
 msg('')
 if(id!=='profile'&&!data&&!busy){msg('Run a profile first.',true);return}
 if(id==='trial'&&!busy&&!chosen){if(ranking[0]?.count){pick(ranking[0]);return}else{msg('No replayable PR. Choose a Git repository with linked builds.',true);return}}
 document.querySelectorAll('section').forEach(s=>s.hidden=s.id!==id)
 document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('active',id===b.dataset.tab))
 scrollTo(0,0)

}
document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>tab(b.dataset.tab))
document.querySelectorAll('[data-pick]').forEach(b=>b.onclick=async()=>{
 try{
 const id=b.dataset.pick,f=await send('browse',{file:id==='file'})
 if(!f.path)return
 $(id).value=id==='paths'?[...new Set([...$(id).value.split('\n').filter(Boolean),f.path])].join('\n'):f.path
 $(id).dispatchEvent(new Event('change'))
 }catch(e){msg(e.message,true)}
})
function bar(parent,name,summary,pct){
 const wrap=tag(parent,'div',undefined,'bars')
 const r=tag(wrap,'div',undefined,'row');tag(r,'span',name);tag(r,'b',summary)
 tag(tag(wrap,'div',undefined,'track'),'i').style.width=(Math.max(0,Math.min(100,pct))||0)+'%'
}
$('source').onchange=()=>{
 if(source==='repo')repos=$('paths').value
 if(source==='traces')traces=$('paths').value
 source=$('source').value
 $('dirs').hidden=source==='sample'
 $('paths').value=source==='repo'?repos:traces
 $('fetchlabel').hidden=source!=='repo'
 text('tips',source==='repo'?'Use trusted clones with a sessions branch. Fetch is optional and leaves your working branch alone.':'Choose a folder containing one Claude JSON or JSONL file per session.')
 data=null;chosen=ready=null;ranking=[];$('result').hidden=$('empty').hidden=true
 msg('')
}
$('paths').oninput=$('paths').onchange=()=>{data=null;chosen=ready=null;ranking=[];$('result').hidden=$('empty').hidden=true}
async function profile(){
 data=null;ranking=[];ready=chosen=null;
 $('run').disabled=$('source').disabled=true
 $('result').hidden=$('empty').hidden=true
 msg('Reading sessions and calculating costs…')
 try{
 data=await send('profile',{type:source,paths:$('paths').value,fetch:$('fetch').checked})
 const stats=E.stats(data),runs=data.runs.filter(E.eligible)
 msg('')
 const excluded=data.runs.length-runs.length+data.errors.length
 if(!runs.length){
  $('empty').hidden=false
  text('empty',num(data.runs.length)+' sessions parsed. '+num(stats.unpricedRequests)+' requests and '+num(stats.unpricedInput)+' input tokens in unpriced sessions. No eligible runs for dollar simulation. Check for a final total_cost_usd, failures, compacted context or overlapping exports.')
  data=null;return
 }
 $('stats').replaceChildren()
 for(const [label,v] of [['Eligible builds',num(runs.length)],['Estimated cost',money(stats.runCost)],['Model requests',num(stats.requests)],['File reads',num(stats.readCount)]]){
  const cell=tag($('stats'),'div');tag(cell,'div',label,'tag');tag(cell,'div',v,'metric')
 }
 text('excluded',excluded?num(excluded)+' excluded · '+num(stats.unpricedRequests)+' requests in unpriced sessions':'')
 $('costs').replaceChildren()
 for(const [k,label] of Object.entries({read:'File reads',start:'Starting context',test:'Test and build logs',search:'Search results',history:'Git and GitHub',other:'Other tools',residual:'Generation and remainder'})){
  const value=runs.reduce((s,x)=>s+x.parts[k],0)
  bar($('costs'),label,money(value),100*value/stats.runCost)
 }
 simulate();$('result').hidden=false
 }finally{$('run').disabled=$('source').disabled=false}
}
on('run',profile)
function simulate(){
 if(!data)return
 ready=chosen=null;inputKey++
 readLimit=+$('limit').value
 const recovery=+$('recover').value/100,generated=+$('generated').value,hit=+$('hit').value/100
 const s=E.simulate(data.runs,'read',readLimit,0,{recovery,generated,hit})
 text('amt',num(readLimit));text('recovery',Math.round(recovery*100)+'%')
 text('gen',num(generated));text('hitlabel',Math.round(hit*100)+'%')
 text('gain',s.delta>=0?money(s.delta):money(-s.delta)+' more')
 text('clue',num(s.results)+' of '+num(s.before)+' read results exceed '+num(readLimit)+' tokens. The forecast assumes '+Math.round(recovery*100)+'% need the remaining pages.')
 text('delta',(s.delta<0?'+':s.delta>0?'−':'')+money(Math.abs(s.delta)))
 $('delta').classList.toggle('negative',s.delta<0)
 text('percent',Math.abs(s.pct*100).toFixed(1)+'% '+(s.delta<0?'more':s.delta>0?'less':'change'))
 text('forecast',money(s.cost)+' → '+money(s.net)+'  ·  '+num(s.results)+' affected reads')
 text('simInfo',money(s.gross)+' gross reduction less '+money(s.followup)+' in recovery and follow-up costs.')
 text('extra',s.calls.toFixed(1)+' expected extra requests · '+num(Math.round(s.extraContext))+' retained input tokens across those requests · '+num(Math.round(s.extraOutput))+' generated tokens.')
 const grouped=new Map()
 for(const row of s.rows){
  const r=row.s
  if(!r.pr)continue
  const k=JSON.stringify([r.repo,r.pr])
  if(!grouped.has(k))grouped.set(k,{repo:r.repo,pr:r.pr,issue:r.issue,role:r.role,run:r.id,delta:0,cost:0,count:0,affected:0})
  const g=grouped.get(k)
  g.count++;g.delta+=row.delta;g.cost+=r.usd;g.affected+=row.affected
 }
 ranking=[...grouped.values()].sort((a,b)=>b.delta-a.delta)
 for(const t of data.tickets)if(!grouped.has(JSON.stringify([t.repo,t.pr])))ranking.push({repo:t.repo,pr:t.pr,issue:t.issue,count:0})
 text('coverage',grouped.size+' linked PR'+(grouped.size===1?'':'s')+' with eligible builds. Totals combine eligible implementation attempts only. Unlinked runs stay in the overall forecast.')
 drawRows()
}
function drawRows(){
 const q=$('filter').value.toLowerCase().trim()
 const visible=ranking.filter(x=>(x.repo+' #'+x.pr).toLowerCase().includes(q))
 const table=$('ranked');table.replaceChildren()
 const best=visible.find(r=>r.delta>0)
 $('best').disabled=!best||busy
 text('best',best?'Verify top PR #'+best.pr+' →':'No positive estimates')
 $('best').onclick=()=>{if(best)pick(best)}
 if(!visible.length){tag(table,'p',ranking.length?'No matching PRs.':'No linked PRs. Profile a local repository with sessions and ticket records.');return}
 const t=tag(table,'table'),head=tag(t,'tr')
 for(const name of ['Repository / PR','Builds','Large reads','Recorded','Forecast','Est. saving','Action'])tag(head,'th',name)
 for(const x of visible){
  const r=tag(t,'tr')
  tag(r,'td',x.repo+' #'+x.pr)
  tag(r,'td',x.count)
  if(!x.count){tag(r,'td','No eligible build').colSpan=5;continue}
  tag(r,'td',x.affected)
  tag(r,'td',money(x.cost));tag(r,'td',money(x.cost-x.delta))
  tag(r,'td',(x.delta<0?'−':'')+money(Math.abs(x.delta))+(x.cost>0?' · '+Math.abs(x.delta/x.cost*100).toFixed(1)+'%':''),x.delta<0?'loss':'good')
  const b=tag(tag(r,'td'),'button','Verify →');b.disabled=busy;b.onclick=()=>pick(x)
 }
}
$('filter').oninput=drawRows
for(const k of ['recover','limit','hit','generated'])$(k).oninput=simulate
on('reset',()=>{for(const [k,v] of Object.entries({limit:1500,hit:95,recover:10,generated:150}))$(k).value=v;simulate()})
function pick(x){
 if(busy){tab('trial');return}
 chosen=x;ready=null
 const pinned=x.repo==='monte'&&x.pr===753&&x.issue===598
 $('mode').options[2].disabled=!pinned
 $('mode').hidden=false
 $('mode').value=x.role==='esme'?'factory':'pr'
 text('prTitle',x.repo+' · PR #'+x.pr+' · issue #'+x.issue)
 text('plan',num(readLimit)+' tokens per page · historical forecast '+money(x.cost)+' → '+money(x.cost-x.delta)+' across '+x.count+' build'+(x.count===1?'':'s')+'.')
 tab('trial')
 prepare()
}
function lock(disabled){
 for(const id of ['check','live'])$(id).disabled=disabled
}
async function prepare(){
 if(!chosen)return
 if(demo){
  // The demo copy verifies the largest PR of the bundled demo project with two short live sessions.
  const live=chosen.pr===demo.pr
  $('mode').hidden=$('check').hidden=true;$('factoryPanel').hidden=$('clonearea').hidden=true
  text('task','Run the engineer twice on the same ticket, from the same starting code. Only the second session shortens long source reads. Both results face the same seven checks.')
  text('scopeNote',live?'A constructed project: a race-planning library. This ticket adds one function on top of eight helper modules of mixed sizes · claude-sonnet-5-5 · low effort':'This demo copy runs the live comparison for PR #'+demo.pr+' only, the one with the largest estimated saving. Choose it under Simulate.');$('scopeNote').className=live?'':'notice'
  text('policy','A PostToolUse hook shortens long text from Read and simple single-file cat commands to a whole line near '+num(readLimit*4)+' characters. It tells the engineer which line to request next. If no paged result reaches the model, the comparison is inconclusive.')
  text('billing','Two short live sessions at API rates, under a dollar in total.')
  $('progress').hidden=true;ready=live?{mode:'demo'}:null;lock(!live);return
 }
 const turn=++inputKey
 const fixture=$('mode').value==='fixture',factory=$('mode').value==='factory'
 $('factoryPanel').hidden=!factory
 const title=fixture?'Test one function from the selected PR against seven fixed checks. This does not replay the entire change.':'Two restricted Claude sessions start from the pre-merge code and use the current issue text or a title. An external runner checks both submissions against the same changed tests. This excludes the full factory workflow and browser tests.'
 text('task',factory?'Run the product engineer twice. Only the second session shortens long source reads. Bash, search, edits and local tests remain available.':title)
 text('policy','Both sessions use the same custom read tool. Built-in Read and Bash are off, so cat cannot bypass the limit. Baseline returns the requested text. Paged returns up to '+num(readLimit*4)+' characters and offers the next page.'+(fixture?'':' Both agents can search or request specific lines.')+' Your factory settings stay unchanged.')
 if(factory)text('policy','A PostToolUse hook shortens long text from Read and simple single-file cat commands to a whole line near '+num(readLimit*4)+' characters. It tells Esme which line to request next. Other commands can still return long output. If no paged result reaches the model, the comparison is inconclusive.')
 $('clonearea').hidden=!(chosen.repo==='monte'&&source==='sample')
 $('progress').hidden=true
 lock(true);ready=null;msg('')
 text('scopeNote','Finding the commit and tests…');$('scopeNote').className=''
 text('check',fixture?'Run test controls':'Check original and merged code')
 text('billing',fixture?'Controls run without inference. Claude requires a signed-in account.':'Docker runs the tests in temporary copies. The first run may pull a Node image and install dependencies. No model calls until you confirm.')
 try{
 if(!fixture&&source==='sample'&&!$('clone').value.trim()){text('scopeNote','Choose your local clone with the merged PR and sessions branch, then check the repository.');return}
 const meta=await send('prepare',{mode:$('mode').value,limit:readLimit,pr:chosen.pr,repo:chosen.repo,run:chosen.run,forecast:chosen.delta,clone:$('clone').value})
 if(inputKey!==turn)return
 if(factory)text('scopeNote','Build '+meta.run+' · '+meta.model+' · '+meta.effort+' effort (workflow default) · input ID '+meta.fp+'\n'+meta.base+' → '+meta.ref+' · '+meta.acceptance+' changed browser spec file(s)'+(meta.docker?'':'\nStart Docker Desktop before checking.'))
 else if(fixture)text('scopeNote','Requires the pinned repository. Leave the path blank to use authenticated GitHub CLI.')
 else text('scopeNote',meta.base+' → '+meta.ref+' · '+meta.count+' test file'+(meta.count===1?'':'s')+' · '+meta.targets+' implementation file'+(meta.targets===1?'':'s')+' · '+meta.kinds.join(', ')+(meta.docker?'':'\nStart Docker Desktop, then click Check original and merged code.'))
 ready=meta;lock(false)
 }catch(e){if(inputKey===turn){text('scopeNote','This PR cannot run in this mode. '+e.message);$('scopeNote').className='notice error'}}
}
$('mode').onchange=prepare
$('clone').onchange=prepare
on('retry',prepare)
function progress(j){
 busy=!!j.busy
 for(const id of ['budget','run','source','mode','clone','retry','limit','recover','hit','generated','reset'])$(id).disabled=busy
 lock(busy||!ready)
 $('stop').hidden=!busy
 $('progress').hidden=false
 const meta=j.meta||ready
 const factory=meta?.mode==='factory',isPR=factory||meta?.mode==='pr'
 text('progressTitle',(meta?.repo||'')+' #'+meta?.pr+' · '+(j.live?'Claude comparison · '+num(j.limit||readLimit)+' tokens per page':'Test controls · no model calls'))
 let info=j.error||j.message||''
 if(isPR){
  const score=t=>t.passed+'/'+t.total
  if(j.reference&&!factory)info+=' Merged '+score(j.reference)+'.'
  if(j.original)info+=(factory?' Original unit tests ':' Original ')+score(j.original)+'.'
 }else if(j.reference)info+=' Reference '+j.reference+'/7, incomplete solution '+j.missing+'/7.'
 if(j.spent)info+=' Recorded '+money(j.spent)+'.'
 $('failure').hidden=!j.detail
 text('failureLog',j.detail||'')
 text('progressInfo',info)
 $('progressInfo').className=j.error?'notice error':''
 $('outcome').replaceChildren();$('checklist').replaceChildren()
 if(j.runs?.length){
  if(Number.isFinite(j.delta)&&!j.error){
    const target=tag($('outcome'),'div',money(Math.abs(j.delta))+(j.delta>0?' saved':j.delta<0?' more':' change')+' · '+(Math.abs(j.delta/j.runs[0].cost)*100).toFixed(1)+'%','metric')
    target.classList.add(j.delta>=0?'good':'loss')
    tag($('outcome'),'small','One comparable trial at API rates. The historical forecast covers a different run.')
  }
  if(factory)tag($('outcome'),'small',j.runs.map(a=>a.name+' model · '+(a.primary?.join(', ')||'unconfirmed')).join('   /   '))
  const t=tag($('outcome'),'table'),r=tag(t,'tr')
  for(const v of ['Policy','Checks','Est. USD','Reads',...(factory?['Bash','Paged results']:['Extra pages']),'Input','Cached','Output','Time','Verdict'])tag(r,'th',v)
  for(const a of j.runs){const row=tag(t,'tr');for(const v of [a.name,a.passed+'/'+a.total,a.cost.toFixed(4),a.readCount,...(factory?[a.bash,a.shortened]:[a.pages]),num(a.inputTokens),num(a.cacheHits||0),num(a.outputTokens||0),(a.durationMs/1000).toFixed(1)+'s',a.verdict])tag(row,'td',v)}
 }
 if(j.labels){
 tag($('checklist'),'div',undefined,'line')
 j.labels.forEach((l,i)=>{
 const r=tag($('checklist'),'div',undefined,'row');tag(r,'span',(i+1)+'. '+(factory&&i===0?'Unit tests added or updated in the PR':l))
 const ref=factory?'Merged PR '+(j.controls?.[l]===undefined?(j.reference?'· skipped':'· pending'):j.controls[l]?'✓':'✗'):'Reference ✓'
 tag(r,'small',[ref,...(j.runs||[]).map(x=>x.name+' '+(x.results?.[i]==null?'—':x.results[i]?'✓':'✗'))].join('   ·   '))
 })
 }
 if(data)drawRows()
 clearTimeout(timer)
 if(busy)timer=setTimeout(async()=>{try{progress(await send('job'))}catch(e){msg('Connection lost. Reopen this local page to check progress before retrying.',true)}},750)
}
async function trial(live,apiKey=''){
 if(busy||!ready)return
 progress({busy:true,live,meta:ready,message:'Starting…'})
 try{progress(await send('trial',{limit:readLimit,live:live?'confirmed':false,id:ready.id,ack:ready.mode,apiKey,budget:factoryBudget}))}
 catch(e){progress({error:e.message,meta:ready,live})}
}
on('check',()=>trial(false))
on('stop',async()=>progress(await send('stop')))
on('live',async()=>{
 if(demo){
  if(!ready)return
  const meta={repo:demo.repo,pr:demo.pr,mode:'factory'}
  progress({busy:true,live:true,limit:readLimit,meta,message:'Starting…'})
  try{progress(await send('demoRun',{limit:readLimit}))}catch(e){progress({error:e.message,meta,live:true})}
  return
 }
 if(!ready)return
 const pr=ready.mode==='pr',factory=ready.mode==='factory'
 $('authBox').hidden=!factory
 text('keyProblem','')
 if(factory){
  factoryBudget=+$('budget').value
  if(!Number.isInteger(factoryBudget)||factoryBudget<1||factoryBudget>50)throw Error('Choose a target from $1 to $50 per session.')
  text('consent','Esme will use Bash, edit files and run tests inside two disposable containers. Claude receives the historical ticket and requested code. Only use trusted projects you can share with Anthropic.')
  text('cap','Target $'+factoryBudget+' per session · $'+(2*factoryBudget)+' combined. Usage can exceed the target. The app runs the controls first. This uses API billing, separate from your subscription.')
  $('apiKey').hidden=$('apiKey').labels[0].hidden=!!ready.hasKey
  text('authHelp',(ready.hasKey?'Using ANTHROPIC_API_KEY from your environment or .env file. ':'')+'The local app forwards model requests to Anthropic and keeps your key out of the agent containers.'+(ready.hasKey?'':' It does not save the key.'))
  $('confirm').showModal();return
 }
 text('consent',ready.repo+' #'+ready.pr+' · Claude receives '+(pr?'the issue text or ticket title, file paths and requested source from the original repository.':'the fixed coding task and requested portions of three pinned files.')+' Only use a repository you may share with your provider. The paged agent receives up to '+num(readLimit*4)+' characters per read.')
 text('cap','Each run targets $'+(pr?8:5)+', $'+(pr?16:10)+' total. Actual usage can exceed these targets. The comparison uses your signed-in Claude account.')
 $('confirm').showModal()
})
on('no',()=>$('confirm').close())
$('confirm').onclose=()=>{$('apiKey').value=''}
on('yes',()=>{
 const key=ready.mode==='factory'?$('apiKey').value.trim():''
 if(ready.mode==='factory'&&!ready.hasKey&&!key){text('keyProblem','Enter your API key to continue.');return}
 $('confirm').close();return trial(true,key)
})
send('init').then(x=>{
 document.body.classList.toggle('isMac',x.mac)
 repos=x.names.join('\n');$('clone').value=x.names.find(n=>n.endsWith('/monte'))||''
 if(x.demo){
  demo=x.demo
  $('source').options.length=1;$('source').options[0].textContent='race-planner · recorded factory builds'
  // The profile waits for the button, unless a comparison is already running and the page was reloaded.
  if(x.job.busy)profile().then(()=>{const row=ranking.find(r=>r.pr===demo.pr);if(row){pick(row);progress(x.job)}})
  return
 }
 if(x.job.message&&x.job.busy){text('prTitle','Comparison in progress');$('mode').hidden=true;progress(x.job);tab('trial')}
 else $('run').click()
}).catch(e=>msg(e.message,true))
