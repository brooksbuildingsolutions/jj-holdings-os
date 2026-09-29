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

export function safeSourceUrl(value) {
  try { const url = new URL(value); return ['https:', 'http:'].includes(url.protocol) ? url.href : null } catch { return null }
}

export function assessSignal(signal, now = Date.now()) {
  const reasons = []
  const status = String(signal.event_status || '')
  const checked = timestamp(signal.last_seen_at)
  // For ordinary early-stage records, publication/effective date is the freshness anchor.
  // Municipal tax-sale lists are different: an older publication can still be current when
  // the official page was freshly rechecked and the stated sale date is still ahead.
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

  // A municipal tax-sale list is actionable only while its official sale date is known
  // and still ahead. A freshly rechecked official list may remain valid even when the
  // original publication date is older than 90 days.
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
  // Contrary status must be resolved even if an older positive record still exists.
  if (records.some(r => RESOLVED_STATUS.test(String(r.signal.event_status || '')) && !['ignored','rejected'].includes(String(r.signal.review_status).toLowerCase()))) reasons.push('Conflicting or resolved status exists in the linked records')
  return { eligible: reasons.length === 0 && eligible.length > 0, reasons, records }
}