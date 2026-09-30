const DAY = 86400000
const timestamp = value => value ? Date.parse(value) : NaN
const FIRST_OFFER_KINDS = new Set([
  'foreclosure',
  'foreclosure_complaint',
  'lis_pendens',
  'notice_of_intent',
  'mortgage_default',
  'tax_delinquency',
  'tax_sale_certificate',
  'municipal_tax_sale',
  'municipal_tax_sale_certificate',
  'vacant_property',
  'vacancy_registration',
  'code_violation',
  'utility_delinquency',
  'water_sewer_delinquency',
  'abandoned_property',
])
const RESOLVED_STATUS = /cancel|withdraw|dismiss|on hold|bankrupt|adjourn|redeem|satisf|sold|sale held|closed|completed|date passed|past scheduled sale|historical tax-sale/i
const FORECLOSURE_KINDS = /foreclosure|lis_pendens|notice_of_intent|mortgage_default|sheriff|auction/

export function safeSourceUrl(value) {
  try { const url = new URL(value); return ['https:', 'http:'].includes(url.protocol) ? url.href : null } catch { return null }
}

function njEvidenceIntegrity(signal, reasons) {
  const kind = String(signal.signal_type || '').toLowerCase()
  const facts = signal.facts || {}

  // Research correction: a municipal code violation does not, by itself, establish a lien.
  if (kind === 'code_violation' && (facts.lien === true || facts.has_lien === true) && facts.lien_verified !== true && facts.recorded_lien !== true) {
    reasons.push('Code violation does not establish a lien; recorded/official lien evidence required')
  }

  // Research correction: distress data is evidence about a property/case, not proof of owner intent.
  if (facts.owner_motivated === true && facts.owner_motivation_verified !== true) {
    reasons.push('Owner motivation inferred from distress data rather than directly verified')
  }

  // NJ is judicial. A generic marketing-list foreclosure label is not enough for a verified court stage.
  if (FORECLOSURE_KINDS.test(kind) && facts.official_source === true) {
    const hasStageEvidence = Boolean(
      facts.noi || facts.complaint_filed || facts.case_number || facts.default_entered ||
      facts.final_judgment || facts.writ_of_execution || facts.sheriff_sale_date ||
      signal.event_date || kind === 'notice_of_intent' || kind === 'foreclosure_complaint' ||
      /sheriff|auction/.test(kind)
    )
    if (!hasStageEvidence) reasons.push('NJ foreclosure stage not established from the linked official record')
  }

  // A sheriff listing is late-stage evidence, not “first dibs” or proof of a private purchase right.
  if (/sheriff|auction/.test(kind) && (facts.first_dibs === true || facts.private_purchase_right === true)) {
    reasons.push('Sheriff listing does not create a private purchase right or first-dibs status')
  }
}

export function assessSignal(signal, now = Date.now()) {
  const reasons = []
  const status = String(signal.event_status || '')
  const checked = timestamp(signal.last_seen_at)
  const dated = timestamp(signal.source_published_at || signal.facts?.source_published_at || signal.first_seen_at || signal.event_date)
  const event = timestamp(signal.event_date)
  const kind = String(signal.signal_type || '').toLowerCase()

  if (['ignored', 'rejected'].includes(String(signal.review_status).toLowerCase())) reasons.push('Record excluded from review')
  if (!safeSourceUrl(signal.source_url)) reasons.push('Source URL missing or invalid')
  if (signal.facts?.official_source !== true) reasons.push('Official-source provenance not established')
  if (!Number.isFinite(checked) || checked > now || now - checked > 7 * DAY) reasons.push('Source check missing or older than 7 days')
  if (!Number.isFinite(dated)) reasons.push('Source/event date missing or invalid')
  if (!status.trim()) reasons.push('Current event status unknown')
  if (RESOLVED_STATUS.test(status)) reasons.push('Status requires resolution before owner-acquisition ranking')

  njEvidenceIntegrity(signal, reasons)

  if (kind === 'municipal_tax_sale') {
    if (!Number.isFinite(event)) reasons.push('Municipal tax-sale date not established')
    else if (event < now) reasons.push('Municipal tax-sale date has passed; current redemption/status must be re-verified')
  }

  const lateKind = /sheriff|auction/.test(kind) || kind === 'foreclosure_listing_publication'
  const stage = signal.acquisition_stage || (lateKind ? 'LATE_PRE_SALE' : (FIRST_OFFER_KINDS.has(kind) || /foreclosure|lis_pendens/.test(kind)) ? 'FIRST_OFFER' : 'SUPPORTING')
  if (!['FIRST_OFFER', 'LATE_PRE_SALE'].includes(stage)) reasons.push('Supporting or post-foreclosure record; not an owner-acquisition lead')
  if (stage === 'FIRST_OFFER' && kind !== 'municipal_tax_sale' && Number.isFinite(dated) && (dated > now || now - dated > 90 * DAY)) reasons.push('Early-stage evidence is future-dated or older than 90 days')
  if (stage === 'LATE_PRE_SALE' && (!Number.isFinite(event) || event < now)) reasons.push('Upcoming sale date not established')
  return { eligible: reasons.length === 0, reasons, stage, signal }
}

export function assessProperty(property, signals, now = Date.now()) {
  const records = signals.filter(s => s.property_id === property?.id).map(s => assessSignal(s, now))
  const reasons = []
  if (property?.verification_status !== 'Verified') reasons.push('Parcel match not explicitly verified')
  if (!records.length) reasons.push('No linked public distress evidence')
  const eligible = records.filter(r => r.eligible)
  if (records.length && !eligible.length) reasons.push('No linked record passes current evidence checks')
  if (records.some(r => RESOLVED_STATUS.test(String(r.signal.event_status || '')) && !['ignored','rejected'].includes(String(r.signal.review_status).toLowerCase()))) reasons.push('Conflicting or resolved status exists in the linked records')
  return { eligible: reasons.length === 0 && eligible.length > 0, reasons, records }
}