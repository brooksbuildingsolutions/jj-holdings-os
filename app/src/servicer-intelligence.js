import { supabase } from './supabase.js'

const esc = (value = '') => String(value)
  .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;').replaceAll("'", '&#039;')

const asNumber = (value) => {
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

const firstFinite = (...values) => {
  for (const value of values) {
    const n = asNumber(value)
    if (n !== null) return n
  }
  return null
}

const firstDate = (...values) => {
  for (const value of values) {
    if (!value) continue
    const d = new Date(value)
    if (!Number.isNaN(d.getTime())) return d
  }
  return null
}

const yearsSince = (date) => date ? Math.max(0, (Date.now() - date.getTime()) / 31557600000) : null

const clamp = (n, min, max) => Math.max(min, Math.min(max, n))

function getCurrentPropertyId() {
  return document.querySelector('#refresh-intelligence[data-property-id]')?.dataset.propertyId || null
}

function equityPercent(intel = {}) {
  const pf = intel.parcel_facts || {}
  const financial = intel.financial_facts || intel.equity_facts || intel.underwriting_facts || {}
  const direct = firstFinite(
    financial.estimated_equity_pct,
    financial.equity_pct,
    intel.estimated_equity_pct,
    intel.equity_pct,
    pf.estimated_equity_pct,
  )
  return direct === null ? null : clamp(direct, -100, 100)
}

function ownershipYears(intel = {}, property = {}) {
  const pf = intel.parcel_facts || {}
  const date = firstDate(
    pf.last_sale_date,
    pf.deed_date,
    pf.purchase_date,
    pf.sale_date,
    intel.last_sale_date,
    property.last_sale_date,
    property.purchase_date,
  )
  return yearsSince(date)
}

function scoreSignals(signals = []) {
  const normalized = signals.map((s) => `${s.signal_type || ''} ${s.event_status || ''}`.toLowerCase())
  let score = 0
  if (normalized.some((x) => /lis pendens|foreclosure|sheriff/.test(x))) score += 12
  if (normalized.some((x) => /tax sale|tax delin|municipal lien/.test(x))) score += 6
  if (normalized.some((x) => /vacan|occupancy|abandon/.test(x))) score += 5
  if (normalized.some((x) => /code|violation|utility|water|sewer/.test(x))) score += 4
  return clamp(score, 0, 20)
}

function recencyScore(signals = []) {
  const dates = signals
    .map((s) => firstDate(s.event_date, s.source_published_at, s.first_seen_at))
    .filter(Boolean)
    .sort((a, b) => b - a)
  if (!dates.length) return 0
  const days = (Date.now() - dates[0].getTime()) / 86400000
  if (days <= 7) return 10
  if (days <= 30) return 8
  if (days <= 90) return 5
  if (days <= 180) return 3
  return 1
}

function ownershipScore(years) {
  if (years === null) return 0
  if (years >= 25) return 20
  if (years >= 15) return 17
  if (years >= 10) return 13
  if (years >= 5) return 7
  return 2
}

function equityScore(pct) {
  if (pct === null) return 0
  if (pct >= 60) return 35
  if (pct >= 45) return 30
  if (pct >= 30) return 22
  if (pct >= 15) return 12
  if (pct > 0) return 5
  return 0
}

function evidenceScore(sources = []) {
  const verified = sources.filter((s) => String(s.verification_status || '').toLowerCase().includes('verif')).length
  return clamp(verified, 0, 5)
}

function repairScore(intel = {}) {
  const risk = [
    ...(Array.isArray(intel.risk_flags) ? intel.risk_flags : []),
    ...Object.values(intel.risk_screen || {}).filter((x) => typeof x === 'string'),
  ].join(' ').toLowerCase()
  if (/major|structural|fire|mold|water damage|unsafe|rehab/.test(risk)) return 10
  if (/repair|deferred|condition|violation/.test(risk)) return 6
  return 0
}

function classify(score, equity, years, signalScore) {
  if (equity === null) return 'VERIFY EQUITY FIRST'
  if (score >= 75 && signalScore >= 8) return 'PRIORITY RESEARCH'
  if (score >= 55) return 'STRONG WATCH'
  if (score >= 35) return 'WATCH'
  return 'LOW CURRENT PRIORITY'
}

async function loadBundle(propertyId) {
  const [propertyR, intelR, signalsR, sourcesR] = await Promise.all([
    supabase.from('properties').select('*').eq('id', propertyId).single(),
    supabase.from('property_intelligence').select('*').eq('property_id', propertyId).maybeSingle(),
    supabase.from('public_signals').select('signal_type,event_status,event_date,source_published_at,first_seen_at').eq('property_id', propertyId),
    supabase.from('source_records').select('verification_status,source_type,source_org,retrieved_at').eq('property_id', propertyId),
  ])
  return {
    property: propertyR.data || {},
    intel: intelR.data || {},
    signals: signalsR.data || [],
    sources: sourcesR.data || [],
  }
}

function injectStyles() {
  if (document.querySelector('[data-jj-servicer-styles]')) return
  const style = document.createElement('style')
  style.dataset.jjServicerStyles = 'true'
  style.textContent = `
    .jj-servicer-layer{margin:16px 0;padding:16px;border:1px solid rgba(99,179,237,.5);border-radius:12px;background:linear-gradient(180deg,rgba(24,72,112,.27),rgba(10,24,40,.25))}
    .jj-servicer-grid{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:10px;margin:12px 0}
    .jj-servicer-card{padding:11px;border:1px solid rgba(255,255,255,.09);border-radius:9px;background:rgba(255,255,255,.035)}
    .jj-servicer-card small{display:block;opacity:.68;margin-bottom:4px}.jj-servicer-card strong{font-size:1.08rem}
    .jj-servicer-tag{display:inline-block;padding:5px 8px;border-radius:999px;background:rgba(99,179,237,.13);border:1px solid rgba(99,179,237,.35);font-weight:700;font-size:.78rem}
    .jj-servicer-warning{padding:10px 12px;border-left:3px solid #ffbd45;background:rgba(255,189,69,.08);margin-top:10px}
    @media(max-width:900px){.jj-servicer-grid{grid-template-columns:1fr 1fr}}
  `
  document.head.appendChild(style)
}

function render(container, bundle) {
  const equity = equityPercent(bundle.intel)
  const years = ownershipYears(bundle.intel, bundle.property)
  const distress = scoreSignals(bundle.signals)
  const score = clamp(
    equityScore(equity) +
    ownershipScore(years) +
    distress +
    recencyScore(bundle.signals) +
    repairScore(bundle.intel) +
    evidenceScore(bundle.sources),
    0,
    100,
  )
  const status = classify(score, equity, years, distress)
  const equityText = equity === null ? 'Unverified' : `${equity.toFixed(0)}%`
  const ownershipText = years === null ? 'Unknown' : `${years.toFixed(1)} yr`

  container.innerHTML = `
    <div class="jj-servicer-layer" data-jj-servicer-layer>
      <div style="display:flex;justify-content:space-between;gap:12px;align-items:center;flex-wrap:wrap">
        <div><h3 style="margin:0">HEAD START — SERVICER-STYLE INTELLIGENCE</h3><p class="sub" style="margin:5px 0 0">Public-record early warning for JJ Holdings. Equity is weighted highest; long ownership is a supporting signal, not proof of equity.</p></div>
        <span class="jj-servicer-tag">${esc(status)}</span>
      </div>
      <div class="jj-servicer-grid">
        <div class="jj-servicer-card"><small>Head Start score</small><strong>${score}/100</strong></div>
        <div class="jj-servicer-card"><small>Estimated equity</small><strong>${esc(equityText)}</strong></div>
        <div class="jj-servicer-card"><small>Ownership length</small><strong>${esc(ownershipText)}</strong></div>
        <div class="jj-servicer-card"><small>Distress evidence</small><strong>${distress}/20</strong></div>
        <div class="jj-servicer-card"><small>Verified sources</small><strong>${bundle.sources.filter((s) => String(s.verification_status || '').toLowerCase().includes('verif')).length}</strong></div>
      </div>
      ${equity === null ? '<div class="jj-servicer-warning"><strong>Do not assume equity from an old purchase price.</strong> Pull current mortgage/refinance/liens/payoff evidence before acquisition outreach or underwriting.</div>' : ''}
      <div class="jj-servicer-warning"><strong>Separation rule:</strong> BBS/First Allegiance work-order information is not an acquisition lead source. JJ Holdings scoring here must be supported by independently obtained public or authorized data.</div>
    </div>`
}

let lastPropertyId = null
let inFlight = false

async function refresh() {
  const id = getCurrentPropertyId()
  if (!id || inFlight) return
  const host = document.querySelector('.property-detail')
  if (!host) return
  if (id === lastPropertyId && host.querySelector('[data-jj-servicer-layer]')) return
  inFlight = true
  try {
    const bundle = await loadBundle(id)
    let mount = host.querySelector('[data-jj-servicer-mount]')
    if (!mount) {
      mount = document.createElement('section')
      mount.dataset.jjServicerMount = 'true'
      const firstPanel = host.querySelector('.panel')
      if (firstPanel) firstPanel.insertAdjacentElement('afterend', mount)
      else host.prepend(mount)
    }
    render(mount, bundle)
    lastPropertyId = id
  } catch (error) {
    console.warn('JJ servicer intelligence layer:', error)
  } finally {
    inFlight = false
  }
}

injectStyles()
const observer = new MutationObserver(() => queueMicrotask(refresh))
observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-property-id'] })
refresh()
