// A live domain experiment is not a full-ticket replay. Never compare it to the
// original build price, or take the supplied comparison as an attestation.
export function validatePair(r, plan, controls, compare) {
  if (!r || r.kind !== 'monte-598-domain-pair' || r.source !== controls.commit ||
      !r.plan || Object.keys(plan).some(k => r.plan[k] !== plan[k]))
    throw Error('Choose a Monte #598 pair from the corrected plan and pinned commit.')
  if (r.incomplete || !r.full || !r.capped)
    throw Error('A session failed or was skipped. There is no complete pair.')
  const check = x => x && x.total === 7 && Array.isArray(x.results) &&
    x.results.length === 7 && x.results.every(b => typeof b === 'boolean') &&
    x.results.filter(Boolean).length === x.passed
  if (!check(r.reference) || !check(r.missing) ||
      !['reference','missing'].every(k => r[k].results.every((v,i) => v === controls[k].results[i])))
    throw Error('The two judge controls do not match.')
  if (!Number.isFinite(r.budget) || r.budget < 1 || r.budget > plan.budget ||
      r.capPerRun !== Math.floor(r.budget * 40) / 100)
    throw Error('Invalid budget settings.')
  for (const m of [r.full,r.capped]) {
    if (!check(m) || !Array.isArray(m.models) || !m.models.every(s => typeof s === 'string' && s.length) ||
        !Number.isFinite(m.cost) || m.cost <= 0 ||
        !['turns','pages','readCount','inputTokens','outputTokens','durationMs','shortened','readChars']
          .every(k => Number.isSafeInteger(m[k]) && m[k] >= 0) ||
        m.turns < 1 || m.readCount < 1 || m.readChars < 1 ||
        m.pages >= m.readCount || m.shortened > m.readCount)
      throw Error('A run lacks complete, valid metrics or check results.')
  }
  if (r.full.shortened || r.full.pages || r.capped.readChars > r.capped.readCount * 4 * plan.value)
    throw Error('The full and capped read policies do not match.')
  return {a:r.full,b:r.capped,result:compare(r.full,r.capped,r.budget)}
}
