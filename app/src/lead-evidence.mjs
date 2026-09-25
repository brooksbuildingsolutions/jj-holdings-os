const DAY = 86400000
const timestamp = value => value ? Date.parse(value) : NaN
export function safeSourceUrl(value) {
  try { const url = new URL(value); return ['https:', 'http:'].includes(url.protocol) ? url.href : null } catch { return null }
}
export function assessSignal(signal, now = Date.now()) {
  const reasons = []
  const status = String(signal.event_status || '')
  const checked = timestamp(signal.last_seen_at)
  const dated = timestamp(signal.source_published_at || signal.facts?.source_published_at || signal.event_date)
  const event = timestamp(signal.event_date)
  if (['ignored', 'rejected'].includes(String(signal.review_status).toLowerCase())) reasons.push('Record excluded from review')
  if (!safeSourceUrl(signal.source_url)) reasons.push('Source URL missing or invalid')
  if (signal.facts?.official_source !== true) reasons.push('Official-source provenance not established')
  if (!Number.isFinite(checked) || checked > now || now - checked > 7 * DAY) reasons.push('Source check missing or older than 7 days')
  if (!Number.isFinite(dated)) reasons.push('Source/event date missing or invalid')
  if (!status.trim()) reasons.push('Current event status unknown')
  if (/cancel|withdraw|dismiss|on hold|bankrupt|adjourn|redeem|satisf|sold|sale held|closed|completed/i.test(status)) reasons.push('Status requires resolution before owner-acquisition ranking')
  const kind = String(signal.signal_type || '').toLowerCase()
  const stage = signal.acquisition_stage || (/sheriff|auction/.test(kind) ? 'LATE_PRE_SALE' : /foreclosure|lis_pendens/.test(kind) ? 'FIRST_OFFER' : 'SUPPORTING')
  if (!['FIRST_OFFER', 'LATE_PRE_SALE'].includes(stage)) reasons.push('Supporting or post-foreclosure record; not an owner-acquisition lead')
  if (stage === 'FIRST_OFFER' && Number.isFinite(dated) && (dated > now || now - dated > 90 * DAY)) reasons.push('Early-stage evidence is future-dated or older than 90 days')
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
  if (records.some(r => /cancel|withdraw|dismiss|on hold|bankrupt|adjourn|redeem|satisf|sold|sale held|closed|completed/i.test(String(r.signal.event_status || '')) && !['ignored','rejected'].includes(String(r.signal.review_status).toLowerCase()))) reasons.push('Conflicting or resolved status exists in the linked records')
  return { eligible: reasons.length === 0 && eligible.length > 0, reasons, records }
}
