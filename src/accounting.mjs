// Model rates for this specific saved run, USD per million tokens.
// https://platform.claude.com/docs/en/about-claude/pricing
export function audit({models,sessionTotals}) {
  const price = {
    'claude-fable-5-2': [8,10,16,0.20,40],
    'claude-haiku-5-5': [0.1,0.125,0.2,0.01,0.5],
  }
  const modelCosts = models.map(({model,input,write5m,write1h,read,out}) => {
    if (!price[model]) throw Error('Unrecognised model')
    const tokens=[input,write5m,write1h,read,out]
    if (tokens.some(n=>!Number.isSafeInteger(n)||n<0)) throw Error('Invalid token count')
    return tokens.reduce((s,n,i)=>s+n*price[model][i],0)/1e6
  })
  const sessions = new Map()
  let raw=0
  for (const [id,total] of sessionTotals) {
    if (!Number.isSafeInteger(id) || !Number.isFinite(total) || total < (sessions.get(id) ?? 0))
      throw Error('Missing or decreasing cumulative cost')
    sessions.set(id,total)
    raw+=total
  }
  const sum = nums => Array.from(nums).reduce((a,b)=>a+b,0)
  return { build:sum(modelCosts), raw, ticket:sum(sessions.values()), exports:sessionTotals.length, unique:sessions.size }
}
