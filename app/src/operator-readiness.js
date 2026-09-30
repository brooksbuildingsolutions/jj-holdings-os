import { assessProperty } from './lead-evidence.mjs'
import { classifyForeclosureEvidence, evaluateMunicipalDistress } from './nj-distress-rules.js'

const DAY = 86400000
const parse = (value) => value ? Date.parse(value) : NaN

const official = (signal) => signal?.facts?.official_source === true
const fresh = (signal, now) => {
  const checked = parse(signal?.last_seen_at)
  return Number.isFinite(checked) && checked <= now && now - checked <= 7 * DAY
}

function foreclosureEvidence(signals = []) {
  const evidence = {}
  for (const signal of signals) {
    const type = String(signal?.signal_type || '').toLowerCase()
    const facts = signal?.facts || {}
    if (type === 'notice_of_intent' || facts.noi) evidence.noi = true
    if (type === 'foreclosure_complaint' || facts.complaint_filed || facts.case_number || signal?.case_number) evidence.complaintFiled = true
    if (facts.default_entered) evidence.defaultEntered = true
    if (facts.final_judgment) evidence.finalJudgment = true
    if (facts.writ_of_execution) evidence.writOfExecution = true
    if (/sheriff|auction/.test(type) && signal?.event_date) evidence.sheriffSaleDate = signal.event_date
    if (/sold|sale held/.test(String(signal?.event_status || '').toLowerCase())) evidence.saleCompleted = true
    if (/adjourn/.test(String(signal?.event_status || '').toLowerCase())) evidence.saleAdjourned = true
    if (/cancel|withdraw|dismiss/.test(String(signal?.event_status || '').toLowerCase())) evidence.saleCancelled = true
  }
  return evidence
}

export function operatorReadiness(property, signals = [], options = {}, now = Date.now()) {
  const linked = signals.filter((s) => s?.property_id === property?.id)
  const assessed = assessProperty(property, linked, now)
  const officialFresh = linked.filter((s) => official(s) && fresh(s, now))
  const blockers = []
  const unknowns = []

  if (property?.verification_status !== 'Verified') blockers.push('Parcel identity is not verified')
  if (!officialFresh.length) blockers.push('No fresh official distress record')
  if (!assessed.eligible) blockers.push(...assessed.reasons)

  const stage = classifyForeclosureEvidence(foreclosureEvidence(officialFresh))
  const codeSignals = officialFresh.filter((s) => String(s.signal_type || '').toLowerCase() === 'code_violation')
  const municipal = evaluateMunicipalDistress({
    violation: codeSignals.length > 0,
    penalty: codeSignals.some((s) => s?.facts?.penalty === true),
    recordedLien: codeSignals.some((s) => s?.facts?.recorded_lien === true),
    verifiedLien: codeSignals.some((s) => s?.facts?.lien_verified === true),
  })

  if (!options.ownerVerified) unknowns.push('Current owner / mailing identity')
  if (!options.titleScreened) unknowns.push('Title, liens and payoff')
  if (!options.valueScreened) unknowns.push('Current value / ARV range')
  if (!options.rehabScreened) unknowns.push('Rehab range')

  const actionable = blockers.length === 0
  const underwriteReady = actionable && options.ownerVerified && options.titleScreened && options.valueScreened && options.rehabScreened

  return {
    actionable,
    underwriteReady,
    status: underwriteReady ? 'UNDERWRITE / PURSUE' : actionable ? 'REAL LEAD — FINISH DILIGENCE' : 'DO NOT SPEND FIELD TIME',
    foreclosureStage: stage,
    municipal,
    blockers: [...new Set(blockers)],
    unknowns,
    officialEvidenceCount: officialFresh.length,
    nextAction: !actionable
      ? 'Resolve the evidence blockers before driving, contacting an owner, or spending money.'
      : unknowns.length
        ? `Finish: ${unknowns.join(', ')}.`
        : 'Run acquisition ceiling and transaction-structure review, then prepare the next lawful acquisition step.',
  }
}
