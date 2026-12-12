;(function start() {
  const $ = id => document.getElementById(id)
  const { runs, controls, plan } = JSON.parse($('snapshot').textContent)
  const { sample, reference, missing } = controls
  const money = (x, places = 2) => '$' + x.toFixed(places)
  const count = x => x.toLocaleString('en-GB')
  const write = (id, text) => { $(id).textContent = text }
  function show(step) {
    ;['lookup','sim','pair'].forEach((id, i) => { $(id).hidden = step !== i })
    document.querySelectorAll('nav button').forEach((btn,i) => btn.setAttribute('aria-current',i === step ? 'page':'false'))
    window.scrollTo(0,0)
  }
  document.querySelectorAll('[data-step]').forEach(b => { b.onclick = () => show(+b.dataset.step) })
  function lookup(all) {
    const a = sample.full, b = all ? sample.complete : sample.lookup
    $('whole').classList.toggle('active', all)
    $('short').classList.toggle('active', !all)
    $('whole').setAttribute('aria-pressed',all)
    $('short').setAttribute('aria-pressed',!all)
    write('allChars',count(a.chars))
    write('partialChars',count(b.chars))
    $('segments').innerHTML = Array.from({length:b.reads},(_,i) => {
      const len = Math.min(sample.limit * 4, b.chars - sample.limit * 4 * i)
      return '<span style="width:'+100*len/a.chars+'%"></span>'
    }).join('')
    write('reduction', (100-100*b.chars/a.chars).toFixed(all ? 0 : 1)+'%')
    write('unit',all ? 'reduction in source text' : 'less source text')
    write('lookupText',all ? 'Putting the whole file back together returns the same text and takes two extra calls.' : 'The function and all three constants fit on page one. Both reads returned identical declarations.')
    write('readCount',a.reads+' → '+b.reads)
    write('match',all ? 'Exact file match' : sample.matched+' / 4 identical')
  }
  $('short').onclick = () => lookup(false)
  $('whole').onclick = () => lookup(true)
  const E = engine()
  function simulate(p) {
    $('recovery').value = p
    document.querySelectorAll('[data-pct]').forEach(b=>b.classList.toggle('active',+b.dataset.pct===p))
    const sim = E.simulate(runs,plan.rule,plan.value,0,{...plan,recovery:p/100})
    const even = Math.abs(sim.delta)<0.005
    write('rec',p+'%')
    write('gross',money(sim.gross))
    write('calls',sim.calls.toFixed(1))
    write('penalty',money(sim.followup))
    write('delta',money(Math.abs(sim.delta)))
    $('delta').className = 'hero '+(even?'soft':sim.delta<0?'bad':'')
    write('direction', even?'roughly break-even':(Math.abs(sim.pct)*100).toFixed(1)+'% '+(sim.delta<0?'more expensive':'cheaper'))
    write('recorded',money(sim.cost))
    write('projected',money(sim.net))
    write('insight',even?'At roughly 35% recovery, extra requests use up the saving.':sim.delta<0?'Full reads look cheaper here. Test a different limit before spending any model time.':'Worth testing. The saving vanishes if about 35% of shortened results are needed in full.')
  }
  $('recovery').oninput = e => simulate(+e.target.value)
  document.querySelectorAll('[data-pct]').forEach(b=>{b.onclick=()=>simulate(+b.dataset.pct)})
  const bar = (title,x) => '<div class="row"><span>'+title+'</span><b>'+x.passed+'/7</b></div><div class="control">'+x.results.map(ok=>'<i class="'+(ok?'pass':'')+'"></i>').join('')+'</div>'
  function empty() {
    $('out').innerHTML='<div class="grid"><div class="panel"><div class="eyebrow badge">Local test controls</div>'+
      bar('Reference solution',reference)+bar('Incomplete solution',missing)+
      '<p class="fine">The checks catch five failures in a deliberately incomplete answer. Neither control is a new agent run.</p></div>'+
      '<div class="panel deep"><div class="eyebrow">Agent comparison</div><div class="hero soft">Pending</div><h2>No live sessions in this example</h2><p>The lookup used less text. The cost and quality of a new coding run still need to be checked.</p></div></div>'
  }
  lookup(false)
  simulate(10)
  empty()
  show(0)
})()
