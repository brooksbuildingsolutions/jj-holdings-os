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

function commandView() {
  const urgent = [...state.signals]
    .filter((signal) => signal.review_status !== 'Ignored')
    .sort((a, b) => signalUrgency(a) - signalUrgency(b) || new Date(a.event_date || '2999-01-01') - new Date(b.event_date || '2999-01-01'))

  const upcomingTasks = [...state.tasks]
    .filter((task) => task.status !== 'Done')
    .sort((a, b) => new Date(a.due_at || '2999-01-01') - new Date(b.due_at || '2999-01-01'))
    .slice(0, 6)

  return `
    ${metricCards()}
    <section class="panel">
      <div class="section-head">
        <div><h3>Public-data opportunity queue</h3><p class="sub">New and time-sensitive public records appear here automatically. Verify material facts before acting.</p></div>
        <button class="secondary" data-view-jump="signals">Open all signals</button>
      </div>
      ${urgent.length ? `<div class="table-wrap"><table><thead><tr><th>Property / signal</th><th>Type</th><th>Event</th><th>Status</th><th>Review</th><th>Action</th></tr></thead><tbody>${signalRows(urgent, 10)}</tbody></table></div>` : '<div class="empty">No signals yet.</div>'}
    </section>
    <div class="grid-2">
      <section class="panel">
        <h3>Acquisition pipeline</h3>
        <p class="sub">Promoted opportunities and active research.</p>
        ${state.deals.length ? `<div class="table-wrap"><table><thead><tr><th>Property</th><th>Stage</th><th>Next action</th><th>Deadline</th></tr></thead><tbody>${state.deals.slice(0, 8).map((deal) => {
          const property = state.properties.find((item) => item.id === deal.property_id)
          return `<tr><td>${escapeHtml(propertyLabel(property))}</td><td><span class="pill">${escapeHtml(deal.stage)}</span></td><td>${escapeHtml(deal.next_action || '—')}</td><td>${fmtDate(deal.deadline)}</td></tr>`
        }).join('')}</tbody></table></div>` : '<div class="empty">No active deals yet.</div>'}
      </section>
      <section class="panel">
        <h3>Priority tasks</h3><p class="sub">Operational work due next.</p>
        ${upcomingTasks.length ? `<div class="table-wrap"><table><thead><tr><th>Task</th><th>Priority</th><th>Due</th></tr></thead><tbody>${upcomingTasks.map((task) => `<tr><td>${escapeHtml(task.title)}</td><td><span class="pill ${task.priority === 'High' ? 'warn' : ''}">${escapeHtml(task.priority)}</span></td><td>${fmtDate(task.due_at)}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">No open tasks.</div>'}
      </section>
    </div>`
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
    const aScore = Number(getPropertyIntelligence(a.id)?.opportunity_score || 0)
    const bScore = Number(getPropertyIntelligence(b.id)?.opportunity_score || 0)
    return bScore - aScore
  })

  return sortedProperties.map((property) => {
    const intelligence = getPropertyIntelligence(property.id)
    const score = Number(intelligence?.opportunity_score || 0)
    const statusLabel = intelligence?.status || intelligence?.intelligence_status || (intelligence ? 'Analyzed' : 'Not analyzed')
    const nextBestAction = intelligence?.next_best_action || intelligence?.next_action || 'Review property facts and source records'
    return `<tr>
      <td>${escapeHtml(property.address_line1 || '—')}</td>
      <td>${Number.isFinite(score) ? `${score}` : '—'}</td>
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
  const intelligence = getPropertyIntelligence(property.id)
  const riskContext = normalizeRiskContext(intelligence)
  const market = intelligence?.market_facts || {}
  const nearbySales = Array.isArray(market.nearby_public_sales)
    ? market.nearby_public_sales.map(normalizeNearbySale).slice(0, 8)
    : []
  const sourceRows = state.sources.filter((source) => source.property_id === property.id)

  const opportunityScore = Number(intelligence?.opportunity_score ?? 0)
  const timingScore = Number(intelligence?.timing_score ?? 0)
  const dataConfidence = Number(intelligence?.data_confidence ?? 0)
  const economicsScore = Number(intelligence?.economics_score ?? intelligence?.economics_data_score ?? 0)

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

      <div class="metrics detail-metrics">
        <div class="card"><small>Opportunity score</small><strong class="metric">${Number.isFinite(opportunityScore) ? opportunityScore : '—'}</strong><span class="metric-note">Operational-priority score · not a valuation</span></div>
        <div class="card"><small>Timing score</small><strong class="metric">${Number.isFinite(timingScore) ? timingScore : '—'}</strong><span class="metric-note">Public timing readiness</span></div>
        <div class="card"><small>Data confidence</small><strong class="metric">${Number.isFinite(dataConfidence) ? dataConfidence : '—'}</strong><span class="metric-note">Public-source confidence</span></div>
        <div class="card"><small>Economics-data score</small><strong class="metric">${Number.isFinite(economicsScore) ? economicsScore : '—'}</strong><span class="metric-note">Assessment and sale context</span></div>
      </div>

      <div class="grid-2" style="margin-top: 18px;">
        <section class="panel">
          <h3>WHY NOW</h3>
          <p>${escapeHtml(intelligence?.why_now || intelligence?.summary || 'No why-now summary yet. Refresh intelligence when the property record is ready.')}</p>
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

      <section class="panel" style="margin-top: 18px;">
        <h3>Nearby public-sale context</h3>
        <p class="sub">Public-record leads for comp research only, not an appraisal.</p>
        ${nearbySales.length ? `<div class="table-wrap"><table><thead><tr><th>Address</th><th>Municipality</th><th>Sale price</th><th>Assessment</th><th>Year built</th></tr></thead><tbody>${nearbySales.map((sale) => `<tr><td>${escapeHtml(sale.address || '—')}</td><td>${escapeHtml(sale.municipality || '—')}</td><td>${escapeHtml(toDisplayNumber(sale.sale_price))}</td><td>${escapeHtml(toDisplayNumber(sale.assessment))}</td><td>${escapeHtml(toDisplayNumber(sale.year_built))}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">No nearby public-sale context available yet.</div>'}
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
  if (state.activeView === 'signals') return signalsView()
  if (state.activeView === 'feeds') return feedsView()
  if (state.activeView === 'properties') return propertiesView()
  if (state.activeView === 'tasks') return tasksView()
  if (state.activeView === 'sources') return sourcesView()
  return commandView()
}

function viewTitle() {
  return ({ command: 'Command center', signals: 'Public signals', feeds: 'Source health', properties: 'Property intelligence', tasks: 'Tasks', sources: 'Source registry' })[state.activeView]
}

function renderApp() {
  root.innerHTML = `
    <div class="shell">
      <aside class="sidebar">
        <div class="brand"><div class="eyebrow">PRIVATE ACQUISITION WORKSPACE</div><h1>JJ Holdings OS</h1><p>Research → Underwrite → Acquire → Renovate → Resell</p></div>
        <nav class="nav">
          <button data-view="command" class="${state.activeView === 'command' ? 'active' : ''}">Command center</button>
          <button data-view="signals" class="${state.activeView === 'signals' ? 'active' : ''}">Public signals <span class="nav-count">${state.signals.filter((s) => s.review_status === 'New').length}</span></button>
          <button data-view="feeds" class="${state.activeView === 'feeds' ? 'active' : ''}">Source health</button>
          <button data-view="properties" class="${state.activeView === 'properties' ? 'active' : ''}">Property intelligence</button>
          <button data-view="tasks" class="${state.activeView === 'tasks' ? 'active' : ''}">Tasks</button>
          <button data-view="sources" class="${state.activeView === 'sources' ? 'active' : ''}">Source registry</button>
        </nav>
        <div class="sidebar-note"><strong>Live data:</strong> stable official public feeds are checked automatically. Sources requiring authentication, CAPTCHA, or operator judgment are never bypassed.</div>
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

async function loadData() {
  if (!state.session) return
  const [propertiesResult, dealsResult, tasksResult, sourcesResult, signalsResult, feedsResult, intelligenceResult] = await Promise.all([
    supabase.from('properties').select('id,address_line1,municipality,county,state,zip,block,lot,qualifier,verification_status,created_at').order('created_at', { ascending: false }),
    supabase.from('deals').select('id,property_id,lead_source,stage,status,next_action,deadline,created_at').order('created_at', { ascending: false }),
    supabase.from('tasks').select('id,deal_id,title,priority,status,due_at,created_at').order('created_at', { ascending: false }),
    supabase.from('source_records').select('id,property_id,source_type,source_org,source_url,verification_status,retrieved_at').order('retrieved_at', { ascending: false }).limit(100),
    supabase.from('public_signals').select('id,source_feed_id,external_id,signal_type,property_id,address_line1,municipality,county,state,zip,block,lot,case_number,sheriff_number,event_status,event_date,source_url,first_seen_at,last_seen_at,facts,review_status,material_change').order('first_seen_at', { ascending: false }).limit(1000),
    supabase.from('source_feeds').select('id,slug,display_name,jurisdiction,source_type,source_url,automation_mode,poll_minutes,last_checked_at,last_success_at,last_error,metadata').order('display_name'),
    supabase.from('property_intelligence').select('*').order('updated_at', { ascending: false }),
  ])
  const error = propertiesResult.error || dealsResult.error || tasksResult.error || sourcesResult.error || signalsResult.error || feedsResult.error || intelligenceResult.error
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
