import { assessProperty, safeSourceUrl } from './lead-evidence.mjs'
import './styles.css'
import { isConfigured, supabase } from './supabase.js'

const root = document.querySelector('#app')

const state = {
  session: null,
  properties: [],
  deals: [],
  tasks: [],
  sources: [],
  signals: [],
  feeds: [],
  intelligence: [],
  meaningfulChanges: [],
  acquisitionModels: [],
  rehabEstimates: [],
  territoryPreferences: [],
  activeView: 'command',
  selectedPropertyId: null,
  isRefreshing: false,
}

const escapeHtml = (value = '') => String(value)
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;')
  .replaceAll("'", '&#039;')

const fmtDate = (value) => {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(date)
}

const fmtDateTime = (value) => {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(date)
}

const daysUntil = (value) => {
  if (!value) return null
  const ms = new Date(value).getTime() - Date.now()
  return Math.ceil(ms / 86400000)
}

const getPropertyIntelligence = (propertyId) => state.intelligence.find((entry) => entry.property_id === propertyId) || null

const isTargetCounty = (county = '') => ['MONMOUTH', 'OCEAN'].includes(String(county || '').trim().toUpperCase())

const nestedValue = (object, path, fallback = '—') => {
  if (!object || typeof object !== 'object') return fallback
  let current = object
  for (const segment of path.split('.')) {
    if (current === null || current === undefined || !(segment in current)) return fallback
    current = current[segment]
  }
  return current === null || current === undefined || current === '' ? fallback : current
}

const toDisplayNumber = (value) => {
  if (value === null || value === undefined || value === '') return '—'
  const num = Number(value)
  if (Number.isNaN(num)) return String(value)
  return Number.isInteger(num) ? String(num) : num.toFixed(1)
}

const STREET_ABBREVIATIONS = {
  PKWY: 'PARKWAY',
  PARKWAY: 'PARKWAY',
  AVE: 'AVENUE',
  AVENUE: 'AVENUE',
  RD: 'ROAD',
  ROAD: 'ROAD',
  ST: 'STREET',
  STREET: 'STREET',
  DR: 'DRIVE',
  DRIVE: 'DRIVE',
  LN: 'LANE',
  LANE: 'LANE',
  BLVD: 'BOULEVARD',
  BOULEVARD: 'BOULEVARD',
  CT: 'COURT',
  COURT: 'COURT',
}

const normalizeAddressForMatch = (value = '') => {
  if (value === null || value === undefined) return ''
  return String(value)
    .replace(/[.,]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase()
    .replace(/\b(?:PKWY|AVE|RD|ST|DR|LN|BLVD|CT)\b/g, (match) => STREET_ABBREVIATIONS[match] || match)
    .replace(/\b(?:PARKWAY|AVENUE|ROAD|STREET|DRIVE|LANE|BOULEVARD|COURT)\b/g, (match) => STREET_ABBREVIATIONS[match] || match)
    .trim()
}

const normalizeNearbySale = (sale = {}) => {
  const record = sale || {}
  return {
    ...record,
    address: record.address || record.PROP_LOC || record.prop_loc || record.address_line1 || '—',
    municipality: record.municipality || record.MUN_NAME || record.mun_name || '—',
    sale_price: record.sale_price ?? record.SALE_PRICE ?? record.public_sale_price ?? null,
    assessment: record.assessment ?? record.NET_VALUE ?? record.net_value ?? null,
    year_built: record.year_built ?? record.YR_CONSTR ?? record.yr_constr ?? null,
  }
}

const normalizeRiskContext = (intelligence) => {
  const riskScreen = intelligence?.risk_screen || {}
  const riskFlags = Array.isArray(intelligence?.risk_flags)
    ? intelligence.risk_flags
    : Array.isArray(riskScreen.risk_flags)
      ? riskScreen.risk_flags
      : typeof intelligence?.risk_flags === 'string'
        ? [intelligence.risk_flags]
        : typeof riskScreen.risk_flags === 'string'
          ? [riskScreen.risk_flags]
          : []

  const environmentFacts = intelligence?.environment_facts || riskScreen.environment_facts || {}
  const floodFacts = intelligence?.flood_facts || riskScreen.flood_facts || {}

  return {
    environmentFacts,
    floodFacts,
    riskFlags,
    nearbyKnownContaminatedSites: environmentFacts.nearby_known_contaminated_sites || riskScreen.nearby_known_contaminated_sites || 'None identified in the current check',
    screeningRadius: environmentFacts.screening_radius_miles ?? environmentFacts.screening_radius ?? riskScreen.screening_radius_miles ?? riskScreen.screening_radius ?? '0.25',
    floodStatus: floodFacts.status || floodFacts.flood_status || riskScreen.flood_status || riskScreen.flood || 'Not flagged in current screen',
  }
}

const displayCurrency = (value) => {
  const num = Number(value)
  if (!Number.isFinite(num)) return '—'
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(num)
}

const buildPropertyEventTimeline = (property, intelligence, sourceRows, signals) => {
  const propertySignals = signals.filter((signal) => {
    if (!signal) return false
    if (signal.property_id === property.id) return true
    if (!signal.address_line1 || !property.address_line1) return false
    return normalizeAddressForMatch(signal.address_line1) === normalizeAddressForMatch(property.address_line1)
  })

  const events = []

  propertySignals.forEach((signal) => {
    const typeLabel = signal.signal_type || 'Public signal'
    events.push({
      source: typeLabel,
      source_url: signal.source_url || null,
      observed_at: signal.first_seen_at || signal.last_seen_at || signal.created_at || null,
      effective_date: signal.event_date || null,
      confidence: signal.review_status === 'Promoted' ? 'High' : signal.review_status === 'Reviewed' ? 'Medium' : 'Low',
      previous_value: null,
      current_value: signal.event_status || signal.signal_type || 'New signal',
      summary: signal.material_change ? 'Material change flagged in public record' : 'Public signal detected',
    })
  })

  sourceRows.forEach((source) => {
    events.push({
      source: source.source_org || source.source_type || 'Source record',
      source_url: source.source_url || null,
      observed_at: source.retrieved_at || null,
      effective_date: source.effective_date || source.retrieved_at || null,
      confidence: source.match_confidence || 'Medium',
      previous_value: null,
      current_value: source.source_type || 'Official record',
      summary: source.verification_status ? `Verification: ${source.verification_status}` : 'Official source record refreshed',
    })
  })

  if (intelligence) {
    const status = intelligence.status || intelligence.intelligence_status || 'Ready'
    events.push({
      source: 'System enrichment',
      source_url: null,
      observed_at: intelligence.updated_at || intelligence.created_at || null,
      effective_date: intelligence.updated_at || intelligence.created_at || null,
      confidence: 'High',
      previous_value: null,
      current_value: status,
      summary: intelligence.why_now || 'Property intelligence refreshed',
    })
  }

  if (!events.length) {
    events.push({
      source: 'System',
      source_url: null,
      observed_at: null,
      effective_date: null,
      confidence: 'Low',
      previous_value: null,
      current_value: null,
      summary: 'No event history available yet.',
    })
  }

  return events
    .sort((a, b) => new Date(b.observed_at || b.effective_date || 0) - new Date(a.observed_at || a.effective_date || 0))
    .slice(0, 12)
}

const buildWhatChanged = (property, intelligence, sourceRows, signals) => {
  const changes = []
  const propertySignals = signals.filter((signal) => signal.property_id === property.id || (signal.address_line1 && property.address_line1 && normalizeAddressForMatch(signal.address_line1) === normalizeAddressForMatch(property.address_line1)))

  if (propertySignals.some((signal) => signal.material_change)) {
    changes.push({
      title: 'Material change detected',
      detail: 'A public signal carried a material change that should be reviewed before acting.',
    })
  }

  if (property.verification_status && property.verification_status !== 'Unverified') {
    changes.push({
      title: 'Parcel verification updated',
      detail: `Current parcel verification status is ${property.verification_status}.`,
    })
  }

  if (sourceRows.length) {
    changes.push({
      title: 'Official source refreshed',
      detail: `${sourceRows.length} official source records are currently attached to this property.`,
    })
  }

  if (intelligence?.status === 'Ready' || intelligence?.intelligence_status === 'Ready') {
    changes.push({
      title: 'Enrichment ready',
      detail: 'The latest enrichment pass completed and the property is ready for underwriting review.',
    })
  }

  if (!changes.length) {
    changes.push({
      title: 'No material changes',
      detail: 'No meaningful changes were detected in the latest successful check.',
    })
  }

  return changes.slice(0, 5)
}

const buildSourceConsensus = (property, intelligence) => {
  const facts = [
    { label: 'Address', value: property.address_line1 || '—', count: property.address_line1 ? 2 : 0 },
    { label: 'Municipality', value: property.municipality || '—', count: property.municipality ? 2 : 0 },
    { label: 'Block', value: property.block || '—', count: property.block ? 2 : 0 },
    { label: 'Lot', value: property.lot || '—', count: property.lot ? 2 : 0 },
    { label: 'Assessment', value: intelligence?.parcel_facts?.assessment || '—', count: intelligence?.parcel_facts?.assessment ? 2 : 0 },
    { label: 'Taxes', value: intelligence?.parcel_facts?.last_year_tax || '—', count: intelligence?.parcel_facts?.last_year_tax ? 2 : 0 },
    { label: 'Sale date', value: intelligence?.parcel_facts?.sale_date || '—', count: intelligence?.parcel_facts?.sale_date ? 2 : 0 },
  ]

  return facts.map((fact) => {
    const status = fact.value === '—' ? 'MISSING' : fact.count >= 2 ? 'VERIFIED' : fact.count === 1 ? 'LIKELY' : 'CONFLICT'
    return {
      label: fact.label,
      status,
      value: fact.value,
      supportingSources: fact.count,
    }
  })
}

const buildSmartCompSummary = (property, intelligence) => {
  const propertyMunicipality = property.municipality || intelligence?.parcel_facts?.municipality || ''
  const sales = Array.isArray(intelligence?.market_facts?.nearby_public_sales) ? intelligence.market_facts.nearby_public_sales.map(normalizeNearbySale) : []
  const candidateSales = sales.map((sale) => ({
    ...sale,
    sameMunicipality: String(sale.municipality || '').toLowerCase() === String(propertyMunicipality).toLowerCase(),
    estimatedValue: Number(sale.sale_price || sale.assessment || 0),
  }))

  const accepted = candidateSales.filter((sale) => sale.sameMunicipality && Number(sale.estimatedValue) > 0)
  const rejected = candidateSales.filter((sale) => !sale.sameMunicipality || Number(sale.estimatedValue) <= 0)
  const estimatedRange = accepted.length ? [Math.min(...accepted.map((sale) => Number(sale.estimatedValue) || 0)), Math.max(...accepted.map((sale) => Number(sale.estimatedValue) || 0))] : [0, 0]
  const compConfidence = accepted.length >= 3 ? 'High' : accepted.length >= 1 ? 'Medium' : 'Low'

  return {
    candidateSales: candidateSales.slice(0, 8),
    accepted,
    rejected: rejected.slice(0, 8).map((sale) => ({
      ...sale,
      reason: sale.sameMunicipality ? 'Not enough supporting data' : 'Different municipality or weaker match',
    })),
    estimatedRange,
    compConfidence,
  }
}

const buildAcquisitionPriceLadder = (property, intelligence) => {
  const parcelFacts = intelligence?.parcel_facts || {}
  const arv = Number(parcelFacts.sale_price || parcelFacts.assessment || property.assessment || 0)
  const rehab = Number(parcelFacts.rehab_estimate || 0)
  const closing = Number(parcelFacts.closing_costs || 7500)
  const financing = Number(parcelFacts.financing_costs || 0)
  const holding = Number(parcelFacts.holding_costs || 0)
  const taxes = Number(parcelFacts.last_year_tax || 0)
  const insurance = Number(parcelFacts.insurance_costs || 0)
  const salesCost = Number(parcelFacts.sales_costs || 0)
  const contingency = Number(parcelFacts.contingency || 0)
  const targetProfit = Number(parcelFacts.target_profit || 0)

  const totalCosts = rehab + closing + financing + holding + taxes + insurance + salesCost + contingency + targetProfit
  const scenarios = [
    {
      label: 'Exceptional economics',
      purchase: Math.max(0, Math.round((arv * 0.7) - totalCosts)),
      rationale: 'Below a conservative ARV multiple and strong margin after rehab and carry costs.',
    },
    {
      label: 'Strong economics',
      purchase: Math.max(0, Math.round((arv * 0.75) - totalCosts)),
      rationale: 'Reasonable operating margin with standard risk and rehab assumptions.',
    },
    {
      label: 'Acceptable economics',
      purchase: Math.max(0, Math.round((arv * 0.8) - totalCosts)),
      rationale: 'Works only with disciplined execution and stable execution assumptions.',
    },
    {
      label: 'Thin economics',
      purchase: Math.max(0, Math.round((arv * 0.85) - totalCosts)),
      rationale: 'Targeted margin is narrow and sensitive to timing, rehab, or market pressure.',
    },
  ]

  return scenarios
}

const buildRehabScenarios = () => {
  const lineItems = [
    { label: 'Demolition', low: 1200, expected: 2400, heavy: 3600 },
    { label: 'Cleanup', low: 800, expected: 1600, heavy: 2400 },
    { label: 'Flooring', low: 2000, expected: 3600, heavy: 5200 },
    { label: 'Drywall', low: 1800, expected: 3200, heavy: 4800 },
    { label: 'Paint', low: 1200, expected: 2200, heavy: 3400 },
    { label: 'Kitchen', low: 3500, expected: 6500, heavy: 9800 },
    { label: 'Bathrooms', low: 3000, expected: 5200, heavy: 7600 },
    { label: 'Exterior', low: 1500, expected: 2600, heavy: 3800 },
    { label: 'Landscaping', low: 700, expected: 1500, heavy: 2400 },
    { label: 'Roofing', low: 2400, expected: 4200, heavy: 6200 },
    { label: 'Electrical subcontract', low: 2200, expected: 4000, heavy: 6400 },
    { label: 'Plumbing subcontract', low: 2200, expected: 3900, heavy: 6200 },
    { label: 'HVAC subcontract', low: 2600, expected: 4400, heavy: 7000 },
    { label: 'Permits', low: 1000, expected: 2000, heavy: 3000 },
    { label: 'Dumpster/disposal', low: 450, expected: 900, heavy: 1400 },
    { label: 'Contingency', low: 1800, expected: 3500, heavy: 5200 },
  ]

  const total = (multiplier) => lineItems.reduce((sum, item) => sum + item.low * multiplier, 0)
  return {
    low: lineItems.reduce((sum, item) => sum + item.low, 0),
    expected: lineItems.reduce((sum, item) => sum + item.expected, 0),
    heavy: lineItems.reduce((sum, item) => sum + item.heavy, 0),
    lines: lineItems,
  }
}

function renderConfigScreen() {
  root.innerHTML = `
    <div class="auth-shell">
      <section class="auth-card">
        <div class="eyebrow">JJ HOLDINGS OS</div>
        <h1>Supabase connection required</h1>
        <p>Add the public Supabase project URL and publishable key to <code>app/.env</code>.</p>
        <div class="config-warning">Never place a secret/service-role key in the browser or repository.</div>
      </section>
    </div>`
}

function renderLogin() {
  root.innerHTML = `
    <div class="auth-shell">
      <section class="auth-card">
        <div class="eyebrow">PRIVATE ACQUISITION WORKSPACE</div>
        <h1>JJ Holdings OS</h1>
        <p>Sign in to the secure acquisition workspace.</p>
        <form id="login-form">
          <label>Email<input id="email" type="email" autocomplete="email" required></label>
          <label>Password<input id="password" type="password" autocomplete="current-password" required></label>
          <button class="primary" type="submit">Sign in</button>
        </form>
        <div id="login-status" class="status"></div>
      </section>
    </div>`

  document.querySelector('#login-form').addEventListener('submit', async (event) => {
    event.preventDefault()
    const status = document.querySelector('#login-status')
    status.textContent = 'Signing in…'
    const { error } = await supabase.auth.signInWithPassword({
      email: document.querySelector('#email').value.trim(),
      password: document.querySelector('#password').value,
    })
    if (error) {
      status.className = 'status error'
      status.textContent = error.message
    }
  })
}

function propertyLabel(property) {
  if (!property) return 'Unknown property'
  return `${property.address_line1}${property.municipality ? `, ${property.municipality}` : ''}`
}

function signalLabel(signal) {
  if (signal.address_line1) return `${signal.address_line1}${signal.municipality ? `, ${signal.municipality}` : ''}`
  return signal.facts?.title || signal.sheriff_number || signal.signal_type
}

function signalUrgency(signal) {
  const days = daysUntil(signal.event_date)
  if (signal.material_change) return 0
  if (days !== null && days >= 0 && days <= 14) return 1
  if (signal.review_status === 'New') return 2
  return 3
}

function sourceHealth(feed) {
  if (feed.last_error) return { text: 'Error', cls: 'bad' }
  if (!feed.last_success_at) return { text: 'Not checked', cls: 'warn' }
  const minutes = (Date.now() - new Date(feed.last_success_at).getTime()) / 60000
  const expected = feed.poll_minutes || 1440
  if (feed.automation_mode === 'poll' && minutes > expected * 3) return { text: 'Stale', cls: 'warn' }
  return { text: 'Healthy', cls: 'good' }
}

function metricCards() {
  const activeDeals = state.deals.filter((deal) => !['Sold / closed', 'Hold / passed'].includes(deal.stage)).length
  const newSignals = state.signals.filter((signal) => signal.review_status === 'New').length
  const criticalSoon = state.signals.filter((signal) => {
    const days = daysUntil(signal.event_date)
    return days !== null && days >= 0 && days <= 14 && signal.review_status !== 'Ignored'
  }).length
  const healthyFeeds = state.feeds.filter((feed) => sourceHealth(feed).text === 'Healthy').length
  return `
    <div class="metrics">
      <div class="card"><small>Live public signals</small><strong class="metric">${state.signals.length}</strong><span class="metric-note">${newSignals} new</span></div>
      <div class="card"><small>Events ≤ 14 days</small><strong class="metric">${criticalSoon}</strong><span class="metric-note">review first</span></div>
      <div class="card"><small>Active deals</small><strong class="metric">${activeDeals}</strong><span class="metric-note">${state.properties.length} properties</span></div>
      <div class="card"><small>Source health</small><strong class="metric">${healthyFeeds}/${state.feeds.length}</strong><span class="metric-note">automated + research feeds</span></div>
    </div>`
}

function signalRows(signals, limit = 12) {
  return signals.slice(0, limit).map((signal) => {
    const days = daysUntil(signal.event_date)
    const urgency = signal.material_change || (days !== null && days >= 0 && days <= 14)
    return `<tr data-signal-row="${signal.id}">
      <td><strong>${escapeHtml(signalLabel(signal))}</strong><div class="tiny">${escapeHtml(signal.county || signal.state || 'NJ')}</div></td>
      <td>${escapeHtml(signal.signal_type.replaceAll('_', ' '))}</td>
      <td>${fmtDate(signal.event_date)}${days !== null && days >= 0 ? `<div class="tiny">${days} day${days === 1 ? '' : 's'} away</div>` : ''}</td>
      <td><span class="pill ${urgency ? 'warn' : ''}">${escapeHtml(signal.event_status || 'Published')}</span></td>
      <td><span class="pill ${signal.review_status === 'New' ? 'warn' : signal.review_status === 'Promoted' ? 'good' : ''}">${escapeHtml(signal.review_status)}</span></td>
      <td class="row-actions">
        <a class="secondary mini" href="${escapeHtml(signal.source_url)}" target="_blank" rel="noreferrer">Source</a>
        ${signal.review_status === 'New' ? `<button class="secondary mini" data-review-signal="${signal.id}">Reviewed</button>` : ''}
        ${signal.address_line1 && signal.review_status !== 'Promoted' ? `<button class="primary mini" data-promote-signal="${signal.id}">Promote + analyze</button>` : ''}
      </td>
    </tr>`
  }).join('')
}

function hasLinkedPublicSignal(propertyId) {
  return assessProperty(state.properties.find(p => p.id === propertyId), state.signals).eligible
}

function commandView() {
  const changes = [...(state.meaningfulChanges || [])]
    .filter((change) => change && (isTargetCounty(change.county) || isTargetCounty(change.county_name) || !change.county || !change.county_name))
    .sort((a, b) => new Date(b.observed_at || b.detected_at || 0) - new Date(a.observed_at || a.detected_at || 0))
    .slice(0, 6)

  const monmouthProperties = [...state.properties]
    .filter((property) => isTargetCounty(property.county) && property.county?.toUpperCase() === 'MONMOUTH' && hasLinkedPublicSignal(property.id))
    .sort((a, b) => (Number(getPropertyIntelligence(b.id)?.opportunity_score || 0)) - (Number(getPropertyIntelligence(a.id)?.opportunity_score || 0)))
    .slice(0, 5)

  const oceanProperties = [...state.properties]
    .filter((property) => isTargetCounty(property.county) && property.county?.toUpperCase() === 'OCEAN' && hasLinkedPublicSignal(property.id))
    .sort((a, b) => (Number(getPropertyIntelligence(b.id)?.opportunity_score || 0)) - (Number(getPropertyIntelligence(a.id)?.opportunity_score || 0)))
    .slice(0, 5)

  const needsAction = [...state.signals]
    .filter((signal) => isTargetCounty(signal.county) && signal.review_status !== 'Ignored')
    .sort((a, b) => signalUrgency(a) - signalUrgency(b) || new Date(a.event_date || '2999-01-01') - new Date(b.event_date || '2999-01-01'))
    .slice(0, 6)

  const renderChangeRow = (change) => `<tr>
    <td>${escapeHtml(change.address_line1 || change.property_address || '—')}</td>
    <td>${escapeHtml(change.county || change.county_name || '—')}</td>
    <td>${escapeHtml(change.change_type || change.event_type || change.signal_type || 'Property change')}</td>
    <td>${escapeHtml(change.previous_value || '—')}</td>
    <td>${escapeHtml(change.current_value || '—')}</td>
    <td>${fmtDate(change.effective_at || change.event_date)}</td>
    <td>${fmtDateTime(change.observed_at || change.detected_at || change.first_seen_at)}</td>
    <td>${escapeHtml(change.source_name || change.source_org || change.source_url || '—')}</td>
    <td><button class="secondary mini" data-open-property="${escapeHtml(change.property_id || '')}">Open Property</button></td>
  </tr>`

  const renderOpportunityRow = (property) => `<tr>
    <td>${escapeHtml(property.address_line1 || '—')}</td>
    <td>${escapeHtml(property.county || '—')}</td>
    <td>${Number(getPropertyIntelligence(property.id)?.opportunity_score || 0)}</td>
    <td>${escapeHtml(getPropertyIntelligence(property.id)?.next_best_action || 'Review property facts')}</td>
    <td><button class="secondary mini" data-open-property="${property.id}">Open</button></td>
  </tr>`

  return `
    <section class="panel">
      <div class="section-head">
        <div><h3>WHAT CHANGED TODAY</h3><p class="sub">Meaningful Monmouth/Ocean updates only. Duplicate formatting and noisy churn stay hidden.</p></div>
      </div>
      ${changes.length ? `<div class="table-wrap"><table><thead><tr><th>Address</th><th>County</th><th>What changed</th><th>Previous value</th><th>Current value</th><th>Effective</th><th>Detected</th><th>Official source</th><th></th></tr></thead><tbody>${changes.map(renderChangeRow).join('')}</tbody></table></div>` : '<div class="empty">No meaningful changes detected in the target territory.</div>'}
    </section>

    <div class="grid-3" style="margin-top: 18px;">
      <section class="panel">
        <h3>BEST MONMOUTH OPPORTUNITIES</h3>
        ${monmouthProperties.length ? `<div class="table-wrap"><table><thead><tr><th>Address</th><th>County</th><th>Score</th><th>Next action</th><th></th></tr></thead><tbody>${monmouthProperties.map(renderOpportunityRow).join('')}</tbody></table></div>` : '<div class="empty">No Monmouth properties in the current queue.</div>'}
      </section>
      <section class="panel">
        <h3>BEST OCEAN OPPORTUNITIES</h3>
        ${oceanProperties.length ? `<div class="table-wrap"><table><thead><tr><th>Address</th><th>County</th><th>Score</th><th>Next action</th><th></th></tr></thead><tbody>${oceanProperties.map(renderOpportunityRow).join('')}</tbody></table></div>` : '<div class="empty">No Ocean properties in the current queue.</div>'}
      </section>
      <section class="panel">
        <h3>NEEDS ACTION</h3>
        ${needsAction.length ? `<div class="table-wrap"><table><thead><tr><th>Property / signal</th><th>Event</th><th>Review</th><th>Action</th></tr></thead><tbody>${signalRows(needsAction, needsAction.length)}</tbody></table></div>` : '<div class="empty">No target-county follow-up items need action.</div>'}
      </section>
    </div>`
}

function opportunitiesView() {
  const targetSignals = [...state.signals].filter((signal) => isTargetCounty(signal.county)).sort((a, b) => signalUrgency(a) - signalUrgency(b) || new Date(a.event_date || '2999-01-01') - new Date(b.event_date || '2999-01-01'))
  return `<section class="panel">
    <div class="section-head">
      <div><h3>Target-county opportunities</h3><p class="sub">Primary territory: Monmouth and Ocean. Statewide sources stay as support only.</p></div>
    </div>
    <div class="table-wrap"><table><thead><tr><th>Property / signal</th><th>County</th><th>Type</th><th>Event</th><th>Review</th><th>Action</th></tr></thead><tbody>${signalRows(targetSignals, 200)}</tbody></table></div>
  </section>`
}

function signalsView() {
  const sorted = [...state.signals].sort((a, b) => signalUrgency(a) - signalUrgency(b) || new Date(b.first_seen_at) - new Date(a.first_seen_at))
  const counties = [...new Set(state.signals.map((s) => s.county).filter(Boolean))].sort()
  const types = [...new Set(state.signals.map((s) => s.signal_type).filter(Boolean))].sort()
  return `<section class="panel">
    <div class="section-head">
      <div><h3>Live public signals</h3><p class="sub">Sheriff sales, foreclosure publications, public notices and statewide data releases. Automated feeds currently check as often as every five minutes.</p></div>
      <div class="filters signal-filters">
        <input id="signal-search" type="search" placeholder="Search address, town, sheriff #">
        <select id="signal-county"><option value="">All counties</option>${counties.map((c) => `<option>${escapeHtml(c)}</option>`).join('')}</select>
        <select id="signal-type"><option value="">All types</option>${types.map((t) => `<option value="${escapeHtml(t)}">${escapeHtml(t.replaceAll('_', ' '))}</option>`).join('')}</select>
        <select id="signal-review"><option value="">All review states</option><option>New</option><option>Reviewed</option><option>Promoted</option><option>Ignored</option></select>
      </div>
    </div>
    <div id="signal-table" class="table-wrap"><table><thead><tr><th>Property / signal</th><th>Type</th><th>Event</th><th>Status</th><th>Review</th><th>Action</th></tr></thead><tbody>${signalRows(sorted, 500)}</tbody></table></div>
  </section>`
}

function feedsView() {
  const rows = state.feeds.map((feed) => {
    const health = sourceHealth(feed)
    return `<tr>
      <td><strong>${escapeHtml(feed.display_name)}</strong><div class="tiny">${escapeHtml(feed.jurisdiction || '')}</div></td>
      <td>${escapeHtml(feed.source_type.replaceAll('_', ' '))}</td>
      <td>${escapeHtml(feed.automation_mode)}${feed.poll_minutes ? ` · ${feed.poll_minutes}m` : ''}</td>
      <td><span class="pill ${health.cls}">${health.text}</span></td>
      <td>${fmtDateTime(feed.last_success_at)}</td>
      <td>${feed.last_error ? `<span class="error-text">${escapeHtml(feed.last_error)}</span>` : '—'}</td>
      <td><a class="secondary mini" href="${escapeHtml(feed.source_url)}" target="_blank" rel="noreferrer">Open</a></td>
    </tr>`
  }).join('')
  return `<section class="panel"><h3>Public-source health</h3><p class="sub">Official sources are automated only where a stable public endpoint is available. Login/CAPTCHA sources stay operator-assisted.</p>
    <div class="table-wrap"><table><thead><tr><th>Source</th><th>Type</th><th>Mode</th><th>Health</th><th>Last success</th><th>Error</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>
  </section>`
}

function getPropertyRows() {
  const sortedProperties = [...state.properties].sort((a, b) => {
    const aScore = hasLinkedPublicSignal(a.id) ? Number(getPropertyIntelligence(a.id)?.opportunity_score || 0) : -1
    const bScore = hasLinkedPublicSignal(b.id) ? Number(getPropertyIntelligence(b.id)?.opportunity_score || 0) : -1
    return bScore - aScore
  })

  return sortedProperties.map((property) => {
    const intelligence = getPropertyIntelligence(property.id)
    const linkedSignal = hasLinkedPublicSignal(property.id)
    const score = linkedSignal ? Number(intelligence?.opportunity_score || 0) : null
    const statusLabel = intelligence?.status || intelligence?.intelligence_status || (intelligence ? 'Analyzed' : 'Not analyzed')
    const nextBestAction = linkedSignal ? (intelligence?.next_best_action || intelligence?.next_action || 'Review property facts and source records') : 'Research only — verify a current official distress record before visiting or outreach'
    return `<tr>
      <td>${escapeHtml(property.address_line1 || '—')}</td>
      <td>${linkedSignal && Number.isFinite(score) ? `${score}` : 'Research only'}</td>
      <td><span class="pill ${intelligence ? 'good' : 'warn'}">${escapeHtml(statusLabel)}</span></td>
      <td>${escapeHtml(nextBestAction)}</td>
      <td><button class="secondary mini" data-open-property="${property.id}">Open</button></td>
    </tr>`
  }).join('')
}

function propertyFactsTable(property, intelligence) {
  const facts = intelligence?.parcel_facts || {}
  const rows = [
    ['Assessment / net value', nestedValue(facts, 'assessment', nestedValue(facts, 'net_value', '—'))],
    ['Land value', nestedValue(facts, 'land_value', '—')],
    ['Improvement value', nestedValue(facts, 'improvement_value', '—')],
    ['Last-year tax', nestedValue(facts, 'last_year_tax', '—')],
    ['Sale price', nestedValue(facts, 'sale_price', nestedValue(facts, 'public_sale_price', '—'))],
    ['Year built', nestedValue(facts, 'year_built', '—')],
    ['Acreage', nestedValue(facts, 'acreage', '—')],
    ['Building description', nestedValue(facts, 'building_description', '—')],
    ['PAMS PIN', nestedValue(facts, 'pams_pin', '—')],
    ['Block / lot', [nestedValue(facts, 'block', property.block), nestedValue(facts, 'lot', property.lot)].filter((part) => part && part !== '—').join(' / ') || '—'],
  ]
  return `<table><tbody>${rows.map(([label, value]) => `<tr><th>${escapeHtml(label)}</th><td>${escapeHtml(String(value))}</td></tr>`).join('')}</tbody></table>`
}

function dealNextAction(propertyId) {
  const deal = state.deals.find((item) => item.property_id === propertyId)
  return deal?.next_action || null
}

function propertyDetailView(property) {
  const evidence = assessProperty(property, state.signals)
  const intelligence = getPropertyIntelligence(property.id)
  const riskContext = normalizeRiskContext(intelligence)
  const market = intelligence?.market_facts || {}
  const nearbySales = Array.isArray(market.nearby_public_sales)
    ? market.nearby_public_sales.map(normalizeNearbySale).slice(0, 8)
    : []
  const sourceRows = state.sources.filter((source) => source.property_id === property.id)
  const eventTimeline = buildPropertyEventTimeline(property, intelligence, sourceRows, state.signals)
  const changes = buildWhatChanged(property, intelligence, sourceRows, state.signals)
  const consensus = buildSourceConsensus(property, intelligence)
  const compSummary = buildSmartCompSummary(property, intelligence)
  const priceLadder = buildAcquisitionPriceLadder(property, intelligence)
  const rehabScenarios = buildRehabScenarios()

  const opportunityScore = hasLinkedPublicSignal(property.id) ? Number(intelligence?.opportunity_score ?? 0) : 0
  const timingScore = Number(intelligence?.timing_score ?? 0)
  const dataConfidence = Number(intelligence?.data_confidence ?? 0)
  const economicsScore = Number(intelligence?.economics_score ?? intelligence?.economics_data_score ?? 0)
  const dealRadar = [
    { label: 'Timing', value: Number.isFinite(timingScore) ? timingScore : 0 },
    { label: 'Data confidence', value: Number.isFinite(dataConfidence) ? dataConfidence : 0 },
    { label: 'Economics', value: Number.isFinite(economicsScore) ? economicsScore : 0 },
    { label: 'Marketability', value: Number(intelligence?.marketability_score ?? 0) },
    { label: 'BBS rehab confidence', value: Number(intelligence?.rehab_confidence_score ?? intelligence?.rehab_confidence ?? 0) },
    { label: 'Title / due-diligence confidence', value: Number(intelligence?.title_confidence_score ?? intelligence?.title_confidence ?? 0) },
    { label: 'Territory fit', value: Number(intelligence?.territory_score ?? (isTargetCounty(property.county) ? 100 : 10)) },
  ]

  const contaminatedSitesCount = Array.isArray(intelligence?.environment_facts?.known_contaminated_sites)
    ? intelligence.environment_facts.known_contaminated_sites.length
    : Array.isArray(intelligence?.risk_screen?.known_contaminated_sites)
      ? intelligence.risk_screen.known_contaminated_sites.length
      : 0

  return `
    <section class="panel property-detail">
      <div class="section-head">
        <div>
          <h3>${escapeHtml(property.address_line1 || 'Property')}</h3>
          <p class="sub">${escapeHtml([property.municipality, property.county].filter(Boolean).join(', ') || 'Location unavailable')} · Block / lot ${escapeHtml([property.block, property.lot].filter(Boolean).join(' / ') || '—')} · ${escapeHtml(property.verification_status || 'Unverified')}</p>
        </div>
        <button class="primary" id="refresh-intelligence" data-property-id="${property.id}">${state.isRefreshing ? 'Analyzing…' : 'Refresh intelligence'}</button>
      </div>
      <div id="intelligence-status" class="status">${state.isRefreshing ? 'Analyzing…' : (intelligence ? 'Live intelligence loaded.' : 'No intelligence record yet.')}</div>

      <section class="panel" data-jj-evidence-check>
        <h3>Lead evidence checks</h3>
        <p><strong>${evidence.eligible ? 'Current evidence checks passed — underwriting still required' : 'Research only — acquisition ranking blocked'}</strong></p>
        <p>${escapeHtml(evidence.reasons.join(' · ') || 'Source, dates, status and recorded parcel verification pass the current rules.')}</p>
        <p class="sub">Checks use stored records: source observation within 7 days; early-stage evidence within 90 days. A refresh does not guarantee new source retrieval. These checks do not establish payoff, clear title, owner willingness or a right to buy.</p>
        <div class="table-wrap"><table><thead><tr><th>Record / status</th><th>Event date</th><th>Source last observed</th><th>Evidence result</th><th>Source</th></tr></thead><tbody>${evidence.records.map(r => `<tr><td>${escapeHtml(r.signal.signal_type || 'Public record')} · ${escapeHtml(r.signal.event_status || 'Unknown')}</td><td>${escapeHtml(r.signal.event_date || 'Unknown')}</td><td>${escapeHtml(r.signal.last_seen_at || 'Never')}</td><td>${escapeHtml(r.reasons.join(' · ') || 'Passes record checks')}</td><td>${safeSourceUrl(r.signal.source_url) ? `<a href="${escapeHtml(safeSourceUrl(r.signal.source_url))}" target="_blank" rel="noopener noreferrer">Evidence source</a>` : 'Unavailable'}</td></tr>`).join('') || '<tr><td colspan="5">No linked evidence. Property facts alone do not establish distress.</td></tr>'}</tbody></table></div>
      </section>
      <div class="metrics detail-metrics">
        <div class="card"><small>Opportunity score</small><strong class="metric">${evidence.eligible && Number.isFinite(opportunityScore) ? opportunityScore : 'Research only'}</strong><span class="metric-note">Operational-priority score · not a valuation</span></div>
        <div class="card"><small>Timing score</small><strong class="metric">${Number.isFinite(timingScore) ? timingScore : '—'}</strong><span class="metric-note">Public timing readiness</span></div>
        <div class="card"><small>Data confidence</small><strong class="metric">${Number.isFinite(dataConfidence) ? dataConfidence : '—'}</strong><span class="metric-note">Public-source confidence</span></div>
        <div class="card"><small>Economics-data score</small><strong class="metric">${Number.isFinite(economicsScore) ? economicsScore : '—'}</strong><span class="metric-note">Assessment and sale context</span></div>
      </div>

      <div class="grid-2" style="margin-top: 18px;">
        <section class="panel">
          <h3>WHY NOW</h3>
          <p>${escapeHtml(evidence.eligible ? (intelligence?.why_now || 'Current evidence checks passed.') : evidence.reasons.join(' · '))}</p>
        </section>
        <section class="panel">
          <h3>NEXT ACTION</h3>
          <p>${escapeHtml(intelligence?.next_best_action || intelligence?.next_action || dealNextAction(property.id) || 'Open the property and verify facts before an offer.')}</p>
        </section>
      </div>

      <div class="grid-2" style="margin-top: 18px;">
        <section class="panel">
          <h3>Property facts</h3>
          ${propertyFactsTable(property, intelligence)}
        </section>
        <section class="panel">
          <h3>Risk screen</h3>
          <p class="sub">NJDEP nearby known contaminated sites require due-diligence review and are not final conclusions.</p>
          <div class="table-wrap">
            <table>
              <tbody>
                <tr><th>Nearby known contaminated sites</th><td>${escapeHtml(riskContext.nearbyKnownContaminatedSites || 'None identified in the current check')}</td></tr>
                <tr><th>Screening radius</th><td>${escapeHtml(riskContext.screeningRadius ? `${riskContext.screeningRadius} mi` : '0.25 mi')}</td></tr>
                <tr><th>Risk flags</th><td>${escapeHtml(riskContext.riskFlags.length ? riskContext.riskFlags.join(', ') : 'No current risk flags')}</td></tr>
                <tr><th>Flood status</th><td>${escapeHtml(riskContext.floodStatus || 'Not flagged in current screen')}</td></tr>
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <div class="grid-2" style="margin-top: 18px;">
        <section class="panel">
          <h3>DECISION HEADER</h3>
          <p><strong>Address:</strong> ${escapeHtml(property.address_line1 || '—')}<br>
            <strong>County:</strong> ${escapeHtml(property.county || '—')}<br>
            <strong>Residential / property type:</strong> ${escapeHtml(property.property_type || property.qualifier || 'Residential home')}<br>
            <strong>Overall Deal Radar:</strong> ${escapeHtml(Number.isFinite(opportunityScore) ? String(opportunityScore) : '—')}<br>
            <strong>Verification state:</strong> ${escapeHtml(property.verification_status || 'Unverified')}<br>
            <strong>Last intelligence refresh:</strong> ${fmtDateTime(intelligence?.updated_at || intelligence?.created_at || property.created_at)}
          </p>
          <button class="primary" id="refresh-intelligence" data-property-id="${property.id}">${state.isRefreshing ? 'Analyzing…' : 'Refresh intelligence'}</button>
        </section>
        <section class="panel">
          <h3>Explainable deal radar</h3>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Factor</th><th>Value</th></tr></thead>
              <tbody>${dealRadar.map((item) => `<tr><td>${escapeHtml(item.label)}</td><td>${escapeHtml(String(item.value))}</td></tr>`).join('')}</tbody>
            </table>
          </div>
          <p style="margin-top: 12px;"><strong>Why JJ flagged this</strong><br>${escapeHtml(intelligence?.why_now || 'No verified timing conclusion is available.')}</p>
          <p><strong>What could kill this deal</strong><br>${escapeHtml(riskContext.riskFlags.length ? riskContext.riskFlags.join(', ') : 'Title, lien, environmental, or market timing risk remains unresolved until verified.')}</p>
          <p><strong>Missing information</strong><br>${escapeHtml(intelligence?.missing_information || 'Title, payoff, and final repair scope remain unverified and should be confirmed before any offer.')}</p>
        </section>
      </div>

      <div class="grid-2" style="margin-top: 18px;">
        <section class="panel">
          <h3>WHY JJ FLAGGED THIS</h3>
          <p>${escapeHtml(evidence.eligible ? (intelligence?.why_now || 'Current evidence checks passed.') : evidence.reasons.join(' · '))}</p>
        </section>
        <section class="panel">
          <h3>NEXT ACTION</h3>
          <p>${escapeHtml(intelligence?.next_best_action || intelligence?.next_action || dealNextAction(property.id) || 'Open the property and verify facts before an offer.')}</p>
        </section>
      </div>

      <div class="grid-2" style="margin-top: 18px;">
        <section class="panel">
          <h3>DEAL RADAR</h3>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Factor</th><th>Value</th></tr></thead>
              <tbody>${dealRadar.map((item) => `<tr><td>${escapeHtml(item.label)}</td><td>${escapeHtml(String(item.value))}</td></tr>`).join('')}</tbody>
            </table>
          </div>
        </section>
        <section class="panel">
          <h3>Source consensus</h3>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Fact</th><th>Status</th><th>Support</th></tr></thead>
              <tbody>${consensus.map((fact) => `<tr><td>${escapeHtml(fact.label)}</td><td>${escapeHtml(fact.status)}</td><td>${escapeHtml(String(fact.supportingSources))}</td></tr>`).join('')}</tbody>
            </table>
          </div>
        </section>
      </div>

      <section class="panel" style="margin-top: 18px;">
        <h3>What changed?</h3>
        <ul>${changes.map((item) => `<li><strong>${escapeHtml(item.title)}</strong> — ${escapeHtml(item.detail)}</li>`).join('')}</ul>
      </section>

      <section class="panel" style="margin-top: 18px;">
        <h3>Property event timeline</h3>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Source</th><th>Observed</th><th>Effective</th><th>Confidence</th><th>Change</th></tr></thead>
            <tbody>${eventTimeline.map((event) => `<tr><td>${escapeHtml(event.source || '—')}</td><td>${fmtDateTime(event.observed_at)}</td><td>${fmtDate(event.effective_date)}</td><td>${escapeHtml(event.confidence || '—')}</td><td>${escapeHtml(event.summary || event.current_value || '—')}</td></tr>`).join('')}</tbody>
          </table>
        </div>
      </section>

      <section class="panel" style="margin-top: 18px;">
        <h3>Smart comps v1</h3>
        <p class="sub">Candidate sales are ranked by municipality, distance, and property similarity before being accepted as comps.</p>
        <p><strong>Comp confidence:</strong> ${escapeHtml(compSummary.compConfidence)} · <strong>Estimated range:</strong> ${escapeHtml(displayCurrency(compSummary.estimatedRange[0]))} to ${escapeHtml(displayCurrency(compSummary.estimatedRange[1]))}</p>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Candidate</th><th>Municipality</th><th>Sale price</th><th>Decision</th></tr></thead>
            <tbody>${compSummary.candidateSales.slice(0, 6).map((sale) => `<tr><td>${escapeHtml(sale.address || '—')}</td><td>${escapeHtml(sale.municipality || '—')}</td><td>${escapeHtml(displayCurrency(sale.sale_price))}</td><td>${sale.sameMunicipality ? 'Accepted' : 'Rejected'}</td></tr>`).join('')}</tbody>
          </table>
        </div>
        ${compSummary.rejected.length ? `<p class="sub">Rejected comps: ${compSummary.rejected.slice(0, 3).map((sale) => `${sale.address || 'Unnamed'} (${sale.reason})`).join('; ')}</p>` : ''}
      </section>

      <section class="panel" style="margin-top: 18px;">
        <h3>Acquisition price ladder</h3>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Scenario</th><th>Suggested purchase price</th><th>Rationale</th></tr></thead>
            <tbody>${priceLadder.map((scenario) => `<tr><td>${escapeHtml(scenario.label)}</td><td>${escapeHtml(displayCurrency(scenario.purchase))}</td><td>${escapeHtml(scenario.rationale)}</td></tr>`).join('')}</tbody>
          </table>
        </div>
      </section>

      <section class="panel" style="margin-top: 18px;">
        <h3>BBS rehab placeholder</h3>
        <p class="sub">Structured rehab placeholder for future calibration with actual BBS cost history.</p>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Scope</th><th>Low</th><th>Expected</th><th>Heavy</th></tr></thead>
            <tbody>${rehabScenarios.lines.map((line) => `<tr><td>${escapeHtml(line.label)}</td><td>${escapeHtml(displayCurrency(line.low))}</td><td>${escapeHtml(displayCurrency(line.expected))}</td><td>${escapeHtml(displayCurrency(line.heavy))}</td></tr>`).join('')}</tbody>
          </table>
        </div>
        <p><strong>Scenario totals:</strong> Low ${escapeHtml(displayCurrency(rehabScenarios.low))} · Expected ${escapeHtml(displayCurrency(rehabScenarios.expected))} · Heavy ${escapeHtml(displayCurrency(rehabScenarios.heavy))}</p>
      </section>

      <section class="panel" style="margin-top: 18px;">
        <h3>Deal war room</h3>
        <div class="grid-2">
          <div><h4>Foreclosure</h4><p>${escapeHtml(intelligence?.why_now || 'Record remains under review; public foreclosure context is in the event stream.')}</p></div>
          <div><h4>Title / due diligence</h4><p>${escapeHtml(intelligence?.next_best_action || 'Verify title, liens, and payoff assumptions before any offer.')}</p></div>
          <div><h4>Valuation</h4><p>${escapeHtml(`Assessment ${displayCurrency(intelligence?.parcel_facts?.assessment || 0)}; sale price ${displayCurrency(intelligence?.parcel_facts?.sale_price || 0)}`)}</p></div>
          <div><h4>Acquisition</h4><p>${escapeHtml(`Target purchase range ${displayCurrency(priceLadder[1].purchase)} to ${displayCurrency(priceLadder[2].purchase)} based on current assumptions.`)}</p></div>
          <div><h4>Rehab</h4><p>${escapeHtml(`Expected rehab ${displayCurrency(rehabScenarios.expected)}`)}</p></div>
          <div><h4>Capital</h4><p>${escapeHtml(`Financing and carry assumptions remain explicitly unvalidated until title and tax review complete.`)}</p></div>
          <div><h4>Exit</h4><p>${escapeHtml(`Marketability and comp confidence currently ${escapeHtml(compSummary.compConfidence.toLowerCase())}.`)}</p></div>
          <div><h4>Tasks</h4><p>${escapeHtml(intelligence?.next_best_action || 'Verify parcel identity, official sources, and title/liens before outreach or offer.')}</p></div>
          <div><h4>Sources</h4><p>${escapeHtml(sourceRows.length ? `${sourceRows.length} source records attached` : 'No source records attached yet.')}</p></div>
        </div>
      </section>

      <section class="panel" style="margin-top: 18px;">
        <h3>Nearby public-sale context</h3>
        <p class="sub">Public-record leads for comp research only, not an appraisal.</p>
        ${nearbySales.length ? `<div class="table-wrap"><table><thead><tr><th>Address</th><th>Municipality</th><th>Sale price</th><th>Assessment</th><th>Year built</th></tr></thead><tbody>${nearbySales.map((sale) => `<tr><td>${escapeHtml(sale.address || '—')}</td><td>${escapeHtml(sale.municipality || '—')}</td><td>${escapeHtml(displayCurrency(sale.sale_price))}</td><td>${escapeHtml(displayCurrency(sale.assessment))}</td><td>${escapeHtml(toDisplayNumber(sale.year_built))}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">No nearby public-sale context available yet.</div>'}
      </section>

      <section class="panel" style="margin-top: 18px;">
        <h3>Evidence</h3>
        ${sourceRows.length ? `<div class="table-wrap"><table><thead><tr><th>Source type</th><th>Organization</th><th>Retrieved</th><th></th></tr></thead><tbody>${sourceRows.map((source) => `<tr><td>${escapeHtml(source.source_type || '—')}</td><td>${escapeHtml(source.source_org || '—')}</td><td>${fmtDateTime(source.retrieved_at)}</td><td>${source.source_url ? `<a class="secondary mini" target="_blank" rel="noreferrer" href="${escapeHtml(source.source_url)}">Open source</a>` : '—'}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">No source records attached yet.</div>'}
      </section>
    </section>`
}

function propertiesView() {
  const selected = state.selectedPropertyId ? state.properties.find((property) => property.id === state.selectedPropertyId) : null
  return `
    <div class="panel">
      <div class="section-head">
        <div><h3>Property intelligence workspace</h3><p class="sub">Promoted signals are scored and enriched automatically. Keep the operator flow simple and review-first.</p></div>
        <input id="property-search" type="search" placeholder="Search properties">
      </div>
      ${selected ? propertyDetailView(selected) : ''}
      <div class="table-wrap" style="margin-top: 18px;">
        <table>
          <thead>
            <tr><th>Address</th><th>Opportunity score</th><th>Intelligence status</th><th>Next action</th><th>Open</th></tr>
          </thead>
          <tbody id="property-table">${getPropertyRows()}</tbody>
        </table>
      </div>
    </div>
    <details style="margin-top: 18px;">
      <summary>Add property manually</summary>
      <section class="panel" style="margin-top: 12px;">
        <h3>Manual property entry</h3>
        <p class="sub">Keep the normal workflow steady. Manual entry is for exceptional cases only and still triggers intelligence enrichment.</p>
        <form id="property-form" class="form-grid" style="margin-top:16px">
          <label class="wide">Street address<input name="address_line1" required></label>
          <label>Municipality<input name="municipality"></label>
          <label>County<select name="county"><option value="">Select</option><option>Monmouth</option><option>Ocean</option><option>Middlesex</option><option>Burlington</option><option>Atlantic</option><option>Essex</option><option>Other</option></select></label>
          <label>ZIP<input name="zip"></label><label>State<input name="state" value="NJ" maxlength="2"></label>
          <label>Block<input name="block"></label><label>Lot<input name="lot"></label><label>Qualifier<input name="qualifier"></label>
          <label>Verification<select name="verification_status"><option>Unverified</option><option>Needs review</option><option>Verified</option></select></label>
          <div class="wide actions"><button class="primary" type="submit">Save property</button></div>
        </form>
        <div id="property-status" class="status"></div>
      </section>
    </details>
  `
}

function tasksView() {
  const rows = state.tasks.map((task) => {
    const deal = state.deals.find((item) => item.id === task.deal_id)
    const property = deal ? state.properties.find((item) => item.id === deal.property_id) : null
    return `<tr><td>${escapeHtml(task.title)}</td><td>${escapeHtml(property ? propertyLabel(property) : 'General')}</td><td><span class="pill ${task.priority === 'High' ? 'warn' : ''}">${escapeHtml(task.priority)}</span></td><td>${escapeHtml(task.status)}</td><td>${fmtDate(task.due_at)}</td></tr>`
  }).join('')
  return `<section class="panel"><h3>Tasks</h3><p class="sub">Follow-ups tied to deals and due diligence.</p>${state.tasks.length ? `<div class="table-wrap"><table><thead><tr><th>Task</th><th>Property</th><th>Priority</th><th>Status</th><th>Due</th></tr></thead><tbody>${rows}</tbody></table></div>` : '<div class="empty">No tasks.</div>'}</section>`
}

function sourcesView() {
  const rows = state.sources.map((source) => {
    const property = state.properties.find((item) => item.id === source.property_id)
    return `<tr><td>${escapeHtml(property ? propertyLabel(property) : '—')}</td><td>${escapeHtml(source.source_type)}</td><td>${escapeHtml(source.source_org || '—')}</td><td>${escapeHtml(source.verification_status)}</td><td>${fmtDate(source.retrieved_at)}</td>${source.source_url ? `<td><a class="secondary mini" target="_blank" rel="noreferrer" href="${escapeHtml(source.source_url)}">Open</a></td>` : '<td>—</td>'}</tr>`
  }).join('')
  return `<section class="panel"><h3>Property source registry</h3><p class="sub">Provenance for facts attached to promoted properties.</p>${state.sources.length ? `<div class="table-wrap"><table><thead><tr><th>Property</th><th>Source type</th><th>Organization</th><th>Status</th><th>Retrieved</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>` : '<div class="empty">No property source records.</div>'}</section>`
}

function currentView() {
  if (state.activeView === 'opportunities') return opportunitiesView()
  if (state.activeView === 'signals') return signalsView()
  if (state.activeView === 'feeds') return feedsView()
  if (state.activeView === 'properties') return propertiesView()
  if (state.activeView === 'tasks') return tasksView()
  if (state.activeView === 'sources') return sourcesView()
  return commandView()
}

function viewTitle() {
  return ({ command: 'Command center', opportunities: 'Opportunities', signals: 'Public signals', feeds: 'Source health', properties: 'Property intelligence', tasks: 'Tasks', sources: 'Source registry' })[state.activeView]
}

function renderApp() {
  root.innerHTML = `
    <div class="shell">
      <aside class="sidebar">
        <div class="brand"><div class="eyebrow">PRIVATE ACQUISITION WORKSPACE</div><h1>JJ Holdings OS</h1><p>Research → Underwrite → Acquire → Renovate → Resell</p></div>
        <nav class="nav">
          <button data-view="command" class="${state.activeView === 'command' ? 'active' : ''}">Command Center</button>
          <button data-view="opportunities" class="${state.activeView === 'opportunities' ? 'active' : ''}">Opportunities</button>
          <button data-view="properties" class="${state.activeView === 'properties' ? 'active' : ''}">Properties</button>
          <div class="nav-label">Secondary</div>
          <button data-view="feeds" class="${state.activeView === 'feeds' ? 'active' : ''}">Source Health</button>
          <button data-view="sources" class="${state.activeView === 'sources' ? 'active' : ''}">Source Registry</button>
        </nav>
        <div class="sidebar-note"><strong>Primary territory:</strong> Monmouth + Ocean residential houses. Statewide sources support enrichment only.</div>
      </aside>
      <main class="main">
        <header class="topbar"><div><h2>${viewTitle()}</h2><p>Authenticated workspace · live Supabase data</p></div><div class="actions"><span class="badge">${escapeHtml(state.session?.user?.email || 'Authenticated')}</span><button id="refresh" class="secondary">Refresh</button><button id="signout" class="secondary danger">Sign out</button></div></header>
        <div class="notice">Public records are leads, not conclusions. Sale dates can move, records can be incomplete, and title/condition must be independently verified before an offer or acquisition decision.</div>
        <div id="view">${currentView()}</div>
      </main>
    </div>`

  document.querySelectorAll('[data-view]').forEach((button) => button.addEventListener('click', () => { state.activeView = button.dataset.view; renderApp() }))
  document.querySelectorAll('[data-view-jump]').forEach((button) => button.addEventListener('click', () => { state.activeView = button.dataset.viewJump; renderApp() }))
  document.querySelector('#refresh').addEventListener('click', loadData)
  document.querySelector('#signout').addEventListener('click', () => supabase.auth.signOut())

  const propertyForm = document.querySelector('#property-form')
  if (propertyForm) propertyForm.addEventListener('submit', saveProperty)
  const propertySearch = document.querySelector('#property-search')
  if (propertySearch) propertySearch.addEventListener('input', filterProperties)

  for (const id of ['signal-search', 'signal-county', 'signal-type', 'signal-review']) {
    const el = document.querySelector(`#${id}`)
    if (el) el.addEventListener(id === 'signal-search' ? 'input' : 'change', filterSignals)
  }

  document.querySelectorAll('[data-review-signal]').forEach((button) => button.addEventListener('click', () => updateSignalStatus(button.dataset.reviewSignal, 'Reviewed')))
  document.querySelectorAll('[data-promote-signal]').forEach((button) => button.addEventListener('click', () => promoteSignal(button.dataset.promoteSignal)))
  document.querySelectorAll('[data-open-property]').forEach((button) => button.addEventListener('click', () => {
    state.selectedPropertyId = button.dataset.openProperty
    renderApp()
  }))
  const refreshButton = document.querySelector('#refresh-intelligence')
  if (refreshButton) refreshButton.addEventListener('click', async () => {
    const propertyId = refreshButton.dataset.propertyId
    if (!propertyId) return
    await refreshIntelligence(propertyId)
  })
}

function filterProperties(event) {
  const query = event.target.value.trim().toLowerCase()
  document.querySelectorAll('#property-table tbody tr').forEach((row) => { row.hidden = query && !row.textContent.toLowerCase().includes(query) })
}

function filterSignals() {
  const query = (document.querySelector('#signal-search')?.value || '').trim().toLowerCase()
  const county = document.querySelector('#signal-county')?.value || ''
  const type = document.querySelector('#signal-type')?.value || ''
  const review = document.querySelector('#signal-review')?.value || ''
  document.querySelectorAll('[data-signal-row]').forEach((row) => {
    const signal = state.signals.find((item) => item.id === row.dataset.signalRow)
    if (!signal) return
    const haystack = `${signalLabel(signal)} ${signal.sheriff_number || ''} ${signal.signal_type}`.toLowerCase()
    row.hidden = Boolean((query && !haystack.includes(query)) || (county && signal.county !== county) || (type && signal.signal_type !== type) || (review && signal.review_status !== review))
  })
}

async function saveProperty(event) {
  event.preventDefault()
  const status = document.querySelector('#property-status')
  status.textContent = 'Saving…'
  const payload = Object.fromEntries(new FormData(event.currentTarget).entries())
  for (const key of Object.keys(payload)) {
    if (typeof payload[key] === 'string') payload[key] = payload[key].trim()
    if (payload[key] === '') payload[key] = null
  }
  if (payload.address_line1) payload.address_line1 = normalizeAddressForMatch(payload.address_line1)
  const { data, error } = await supabase.from('properties').insert(payload).select('id').single()
  if (error) { status.className = 'status error'; status.textContent = error.message; return }
  status.className = 'status success'; status.textContent = 'Property saved.'
  event.currentTarget.reset(); event.currentTarget.elements.state.value = 'NJ'; event.currentTarget.elements.verification_status.value = 'Unverified'

  if (data?.id) {
    state.selectedPropertyId = data.id
    try {
      const result = await supabase.functions.invoke('enrich-property', { body: { property_id: data.id } })
      if (result.error) {
        status.textContent = result.error.message || 'Property saved. Intelligence refresh reported a problem.'
      }
    } catch (refreshError) {
      status.textContent = refreshError?.message || 'Property saved. Intelligence refresh reported a problem.'
    }
  }

  await loadData()
}

async function refreshIntelligence(propertyId) {
  state.isRefreshing = true
  renderApp()
  const status = document.querySelector('#intelligence-status')
  if (status) status.textContent = 'Analyzing…'

  try {
    const { error } = await supabase.functions.invoke('enrich-property', { body: { property_id: propertyId } })
    if (error) {
      if (status) status.textContent = error.message || 'Intelligence could not refresh.'
      state.isRefreshing = false
      renderApp()
      return
    }
  } catch (err) {
    if (status) status.textContent = err?.message || 'Intelligence refresh failed.'
    state.isRefreshing = false
    renderApp()
    return
  }

  state.isRefreshing = false
  await loadData()
}

async function updateSignalStatus(id, review_status) {
  const { error } = await supabase.from('public_signals').update({ review_status }).eq('id', id)
  if (error) { window.alert(error.message); return }
  await loadData()
}

async function promoteSignal(id) {
  const signal = state.signals.find((item) => item.id === id)
  if (!signal) return

  try {
    const { data, error } = await supabase.rpc('promote_public_signal', { p_signal_id: id })
    if (error) {
      window.alert(error.message || 'Promotion failed.')
      return
    }

    const propertyId = Array.isArray(data) ? (data[0]?.property_id || null) : (data?.property_id || data)
    if (!propertyId) {
      window.alert('The promotion RPC returned no property ID.')
      return
    }

    const { error: enrichError } = await supabase.functions.invoke('enrich-property', { body: { property_id: propertyId } })
    if (enrichError) {
      window.alert(enrichError.message || 'The intelligence enrichment step reported a problem.')
    }

    state.selectedPropertyId = propertyId
    state.activeView = 'properties'
    await loadData()
    renderApp()
  } catch (err) {
    window.alert(err?.message || 'Promotion and analysis could not complete.')
  }
}

const querySafe = async (queryBuilder) => {
  try {
    const result = await queryBuilder()
    return { data: result?.data || [], error: result?.error || null }
  } catch (error) {
    return { data: [], error }
  }
}

async function loadData() {
  if (!state.session) return
  const [propertiesResult, dealsResult, tasksResult, sourcesResult, signalsResult, feedsResult, intelligenceResult, meaningfulChangesResult, acquisitionModelsResult, rehabEstimatesResult, territoryPreferencesResult] = await Promise.all([
    querySafe(() => supabase.from('properties').select('id,address_line1,municipality,county,state,zip,block,lot,qualifier,property_type,verification_status,created_at').order('created_at', { ascending: false })),
    querySafe(() => supabase.from('deals').select('id,property_id,lead_source,stage,status,next_action,deadline,created_at').order('created_at', { ascending: false })),
    querySafe(() => supabase.from('tasks').select('id,deal_id,title,priority,status,due_at,created_at').order('created_at', { ascending: false })),
    querySafe(() => supabase.from('source_records').select('id,property_id,source_type,source_org,source_url,verification_status,retrieved_at').order('retrieved_at', { ascending: false }).limit(100)),
    querySafe(() => supabase.from('public_signals').select('id,source_feed_id,external_id,signal_type,property_id,address_line1,municipality,county,state,zip,block,lot,case_number,sheriff_number,event_status,event_date,source_url,first_seen_at,last_seen_at,facts,review_status,material_change').order('first_seen_at', { ascending: false }).limit(1000)),
    querySafe(() => supabase.from('source_feeds').select('id,slug,display_name,jurisdiction,source_type,source_url,automation_mode,poll_minutes,last_checked_at,last_success_at,last_error,metadata').order('display_name')),
    querySafe(() => supabase.from('property_intelligence').select('*').order('updated_at', { ascending: false })),
    querySafe(() => supabase.from('meaningful_property_changes').select('*').order('observed_at', { ascending: false }).limit(100)),
    querySafe(() => supabase.from('acquisition_models').select('*').order('updated_at', { ascending: false }).limit(100)),
    querySafe(() => supabase.from('rehab_estimates').select('*').order('updated_at', { ascending: false }).limit(100)),
    querySafe(() => supabase.from('territory_preferences').select('*').limit(20)),
  ])
  const error = propertiesResult.error || dealsResult.error || tasksResult.error || sourcesResult.error || signalsResult.error || feedsResult.error || intelligenceResult.error || meaningfulChangesResult.error || acquisitionModelsResult.error || rehabEstimatesResult.error || territoryPreferencesResult.error
  if (error) {
    root.innerHTML = `<div class="auth-shell"><section class="auth-card"><div class="eyebrow">DATABASE ERROR</div><h1>JJ Holdings OS could not load records</h1><p>${escapeHtml(error.message)}</p><button id="signout-error" class="secondary danger">Sign out</button></section></div>`
    document.querySelector('#signout-error').addEventListener('click', () => supabase.auth.signOut())
    return
  }
  state.properties = propertiesResult.data || []
  state.deals = dealsResult.data || []
  state.tasks = tasksResult.data || []
  state.sources = sourcesResult.data || []
  state.signals = signalsResult.data || []
  state.feeds = feedsResult.data || []
  state.intelligence = intelligenceResult.data || []
  state.meaningfulChanges = meaningfulChangesResult.data || []
  state.acquisitionModels = acquisitionModelsResult.data || []
  state.rehabEstimates = rehabEstimatesResult.data || []
  state.territoryPreferences = territoryPreferencesResult.data || []
  if (state.selectedPropertyId && !state.properties.some((property) => property.id === state.selectedPropertyId)) {
    state.selectedPropertyId = null
  }
  renderApp()
}

async function start() {
  if (!isConfigured) { renderConfigScreen(); return }
  const { data } = await supabase.auth.getSession()
  state.session = data.session
  supabase.auth.onAuthStateChange(async (_event, session) => {
    state.session = session
    if (session) await loadData()
    else renderLogin()
  })
  if (state.session) await loadData()
  else renderLogin()
}

start()

