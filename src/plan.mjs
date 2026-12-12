export function makePlan(row, sim, budget) {
  const { s, delta } = row
  return {
    version: 2,
    recovery: sim.recovery,
    generated: sim.generated,
    hit: sim.hit,
    repo: s.repo,
    issue: s.issue,
    pr: s.pr,
    run: s.id,
    rule: sim.id,
    value: sim.value,
    overhead: sim.overhead,
    original: s.usd,
    estimatedSaving: delta,
    budget,
  }
}
export function evaluate(plan, receipt) {
  if (
    ![1, 2].includes(plan.version) ||
    Object.keys(plan).some((k) => plan[k] !== receipt.plan?.[k])
  )
    throw Error('Wrong plan or replay settings')
  if (!(
    plan.budget > 0 &&
    plan.estimatedSaving > 0 &&
    plan.original > 0 &&
    plan.original >= plan.estimatedSaving
  ))
    throw Error('Invalid plan')
  const { cost, checks } = receipt
  if (typeof cost !== 'number' || !Number.isFinite(cost) || cost < 0)
    throw Error('Missing run cost')
  const saved = plan.original - cost,
    ratio = saved / plan.estimatedSaving
  const reason =
    cost > plan.budget
      ? 'Replay exceeded budget.'
      : !['originalFails', 'referencePasses', 'candidatePasses'].every(
            (k) => checks?.[k] === true,
          )
        ? 'The test controls or candidate failed.'
        : saved <= 0
          ? 'No realised saving.'
          : ''
  return {
    ok: !reason,
    reason,
    saved,
    ratio,
    actualFraction: saved / plan.original,
  }
}
export function inspectPlan(E, data, plan) {
  if (
    ![1, 2].includes(plan.version) ||
    !Number.isFinite(plan.budget) ||
    plan.budget <= 0 ||
    !Number.isInteger(plan.issue) ||
    !Number.isInteger(plan.pr) ||
    !Number.isSafeInteger(plan.value) ||
    !Number.isSafeInteger(plan.overhead) ||
    !Number.isFinite(plan.original) ||
    !Number.isFinite(plan.estimatedSaving)
  )
    throw Error('Invalid plan fields')
  const candidates = data.runs.filter(
    (x) =>
      x.repo === plan.repo &&
      x.id === plan.run &&
      x.issue === plan.issue &&
      x.pr === plan.pr &&
      E.eligible(x),
  )
  if (candidates.length !== 1)
    throw Error('Run, issue or PR does not match an eligible build')
  const options =
    plan.version === 1
      ? { recovery: 0 }
      : { recovery: plan.recovery, hit: plan.hit, generated: plan.generated }
  const result = E.simulate(
    candidates,
    plan.rule,
    plan.value,
    plan.overhead,
    options,
  )
  if (
    Math.abs(result.cost - plan.original) > 1e-7 ||
    Math.abs(result.delta - plan.estimatedSaving) > 1e-7
  )
    throw Error('Recorded cost or estimated saving does not match')
  if (result.delta <= 0 || plan.budget < result.cost)
    throw Error('Check the saving and budget')
  return {
    status: 'Arithmetic matches the saved run. No agent was run.',
    run: plan.run,
    repo: plan.repo,
    issue: plan.issue,
    pr: plan.pr,
    rule: result.id,
    version: plan.version,
    original: result.cost,
    estimated: result.net,
    saving: result.delta,
    affected: result.results,
    fullFollowups: result.allCalls,
    recovery: result.recovery,
    expectedExtraTurns: result.turns,
    budget: plan.budget,
  }
}
