import { supabase } from './supabase.js'

// Phase 5.3 — Operator Focus Layer
// Keeps the backend depth, but makes the daily experience feel like a focused acquisition desk.

const TARGET_COUNTIES = new Set(['MONMOUTH', 'OCEAN'])
const CACHE_TTL = 30000
let cache = { at: 0, data: null }
let loadPromise = null
let simplePropertyView = localStorage.getItem('jj_property_view') !== 'full'

const esc = (value = '') => String(value ?? '')
  .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;').replaceAll("'", '&#039;')

const money = (value) => {
  const n = Number(value)
  return Number.isFinite(n)
    ? new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(n)
    : '—'
}

const shortDate = (value) => {
  if (!value) return '—'
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? '—' : new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(d)
}

const daysUntil = (value) => {
  if (!value) return null
  const n = Math.ceil((new Date(value).getTime() - Date.now()) / 86400000)
  return Number.isFinite(n) ? n : null
}

const targetCounty = (county) => TARGET_COUNTIES.has(String(county || '').trim().toUpperCase())
const currentPropertyId = () => document.querySelector('#refresh-intelligence[data-property-id]')?.dataset.propertyId || null
const heading = (text) => [...document.querySelectorAll('h3')].find((h) => h.textContent.trim().toUpperCase() === text.toUpperCase())

function ensureStyles() {
  if (document.querySelector('[data-jj-operator-focus-styles]')) return
  const style = document.createElement('style')
  style.dataset.jjOperatorFocusStyles = 'true'
  style.textContent = `
    .jj-system-tools { margin-top: 4px; border-top: 1px solid var(--line); padding-top: 8px; }
    .jj-system-tools summary { cursor:pointer; color:var(--muted); font-size:12px; font-weight:800; letter-spacing:.04em; text-transform:uppercase; padding:8px 12px; }
    .jj-system-tools > div { display:grid; gap:8px; margin-top:4px; }
    .jj-search-wrap { position:relative; min-width:280px; flex:1; max-width:440px; }
    .jj-search-wrap input { min-height:38px; }
    .jj-search-results { position:absolute; left:0; right:0; top:44px; z-index:50; background:#0d1727; border:1px solid var(--line); border-radius:10px; box-shadow:0 14px 34px rgba(0,0,0,.35); overflow:hidden; }
    .jj-search-results[hidden] { display:none; }
    .jj-search-result { display:block; width:100%; border:0; border-bottom:1px solid var(--line); background:transparent; color:inherit; text-align:left; padding:11px 12px; }
    .jj-search-result:hover { background:#13233a; }
    .jj-search-result:last-child { border-bottom:0; }
    .jj-search-result small { display:block; color:var(--muted); margin-top:3px; }
    .jj-focus { border-color:rgba(98,176,255,.45); background:linear-gradient(180deg,rgba(33,77,119,.22),rgba(17,29,48,1)); }
    .jj-focus-grid { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:12px; margin-top:14px; }
    .jj-focus-card { border:1px solid var(--line); border-radius:10px; padding:14px; background:rgba(255,255,255,.025); }
    .jj-focus-card h4 { margin:0 0 5px; font-size:16px; }
    .jj-focus-card p { margin:6px 0; line-height:1.4; }
    .jj-focus-meta { display:flex; gap:6px; flex-wrap:wrap; margin:8px 0; }
    .jj-focus-card .actions { margin-top:10px; }
    .jj-pipeline { display:grid; grid-template-columns:repeat(5,minmax(0,1fr)); gap:10px; margin-top:14px; }
    .jj-pipeline .card { padding:14px; }
    .jj-pipeline .metric { font-size:23px; }
    .jj-compact-change:not(.jj-show-change-details) table th:nth-child(4),
    .jj-compact-change:not(.jj-show-change-details) table td:nth-child(4),
    .jj-compact-change:not(.jj-show-change-details) table th:nth-child(5),
    .jj-compact-change:not(.jj-show-change-details) table td:nth-child(5),
    .jj-compact-change:not(.jj-show-change-details) table th:nth-child(6),
    .jj-compact-change:not(.jj-show-change-details) table td:nth-child(6),
    .jj-compact-change:not(.jj-show-change-details) table th:nth-child(7),
    .jj-compact-change:not(.jj-show-change-details) table td:nth-child(7),
    .jj-compact-change:not(.jj-show-change-details) table th:nth-child(8),
    .jj-compact-change:not(.jj-show-change-details) table td:nth-child(8) { display:none; }
    .jj-command-advanced { display:none !important; }
    body.jj-show-system-intelligence .jj-command-advanced { display:block !important; }
    .jj-simple-snapshot { border:1px solid rgba(98,176,255,.48); background:linear-gradient(180deg,rgba(29,73,112,.24),rgba(17,29,48,.9)); }
    .jj-snapshot-grid { display:grid; grid-template-columns:repeat(5,minmax(0,1fr)); gap:10px; margin-top:12px; }
    .jj-snapshot-card { padding:12px; border-radius:9px; border:1px solid rgba(255,255,255,.09); background:rgba(255,255,255,.025); min-height:88px; }
    .jj-snapshot-card small { display:block; color:var(--muted); margin-bottom:5px; }
    .jj-snapshot-card strong { display:block; font-size:1rem; line-height:1.3; }
    .jj-next-step { border-left:3px solid var(--accent); background:rgba(98,176,255,.08); border-radius:8px; padding:12px 14px; margin-top:12px; }
    .jj-readiness { display:flex; gap:6px; flex-wrap:wrap; margin-top:10px; }
    .jj-check { border:1px solid var(--line); border-radius:999px; padding:5px 8px; font-size:12px; color:var(--muted); }
    .jj-check.done { color:#c8f5dc; border-color:#376a4f; background:#173126; }
    .jj-check.pending { color:#ffe5ad; border-color:#725e31; background:#302819; }
    .property-detail.jj-simple-property > .detail-metrics,
    .property-detail.jj-simple-property > #intelligence-status,
    .property-detail.jj-simple-property .jj-advanced-panel { display:none !important; }
    .jj-command-tools { display:flex; gap:8px; flex-wrap:wrap; margin-top:10px; }
    .jj-section-help { font-size:12px; color:var(--muted); }
    @media(max-width:1100px){ .jj-focus-grid{grid-template-columns:1fr}.jj-pipeline{grid-template-columns:repeat(2,minmax(0,1fr))}.jj-snapshot-grid{grid-template-columns:repeat(2,minmax(0,1fr))} }
    @media(max-width:620px){ .jj-pipeline,.jj-snapshot-grid{grid-template-columns:1fr}.jj-search-wrap{min-width:100%;max-width:none}.topbar .actions{width:100%} }
  `
  document.head.appendChild(style)
}

async function loadData(force = false) {
  if (!force && cache.data && Date.now() - cache.at < CACHE_TTL) return cache.data
  if (loadPromise) return loadPromise

  loadPromise = (async () => {
    const [propertiesR, intelR, dealsR, modelsR, rehabR, signalsR] = await Promise.all([
      supabase.from('properties').select('id,address_line1,municipality,county,block,lot,verification_status,created_at'),
      supabase.from('property_intelligence').select('property_id,opportunity_score,next_best_action,why_now,title_confidence_score,comp_analysis,updated_at'),
      supabase.from('deals').select('id,property_id,stage,status,next_action,deadline,updated_at').neq('status','Closed'),
      supabase.from('acquisition_models').select('property_id,assumed_purchase_price,arv,rehab,underwriting_status,updated_at'),
      supabase.from('rehab_estimates').select('property_id,expected_total,low_total,heavy_total,confidence,estimate_status,site_inspected,updated_at'),
      supabase.from('public_signals').select('id,property_id,address_line1,municipality,county,signal_type,event_status,event_date,review_status,material_change,first_seen_at,source_url').order('first_seen_at',{ascending:false}).limit(1000),
    ])

    const data = {
      properties: propertiesR.data || [],
      intelligence: intelR.data || [],
      deals: dealsR.data || [],
      models: modelsR.data || [],
      rehab: rehabR.data || [],
      signals: signalsR.data || [],
    }
    cache = { at: Date.now(), data }
    loadPromise = null
    return data
  })().catch((error) => {
    loadPromise = null
    console.error('JJ operator focus data:', error)
    return cache.data || { properties:[], intelligence:[], deals:[], models:[], rehab:[], signals:[] }
  })

  return loadPromise
}

function indexBy(list, key) {
  const map = new Map()
  list.forEach((item) => { if (item?.[key] && !map.has(item[key])) map.set(item[key], item) })
  return map
}

function signalsForProperty(signals, propertyId) {
  return signals.filter((signal) => signal.property_id === propertyId)
}

function acceptedCompCount(intel) {
  const comp = intel?.comp_analysis || {}
  return Array.isArray(comp.accepted_comps) ? comp.accepted_comps.length : 0
}

function lifecycleAdvanced(stage = '') {
  return /contact|outreach|offer|contract|underwrit|fund|capital|closed|acquir|rehab|renovat|list|disposition|sold/i.test(String(stage))
}

function propertyStatus(property, data) {
  const intel = data.intel.get(property.id) || null
  const deal = data.deals.get(property.id) || null
  const model = data.models.get(property.id) || null
  const rehab = data.rehab.get(property.id) || null
  const signals = signalsForProperty(data.raw.signals, property.id)
  const upcoming = signals
    .filter((s) => !s.event_date || daysUntil(s.event_date) === null || daysUntil(s.event_date) >= 0)
    .sort((a,b) => new Date(a.event_date || '2999-01-01') - new Date(b.event_date || '2999-01-01'))[0] || signals[0] || null

  const verified = property.verification_status === 'Verified' || Boolean(property.block && property.lot)
  const evidence = signals.length > 0
  const comps = acceptedCompCount(intel) > 0
  const rehabReady = Number(rehab?.expected_total || 0) > 0
  const modeled = Number(model?.assumed_purchase_price || 0) > 0 && Number(model?.arv || 0) > 0
  const contactAdvanced = lifecycleAdvanced(deal?.stage)
  const readinessCount = [verified,evidence,comps,rehabReady,modeled].filter(Boolean).length
  const eventDays = daysUntil(upcoming?.event_date)

  let nextStep = deal?.next_action || intel?.next_best_action || 'Review the deal file.'
  let nextType = 'review'
  if (!verified) { nextStep = 'Verify the parcel and property record.'; nextType = 'verify' }
  else if (!contactAdvanced) { nextStep = 'Verify the owner and contact path.'; nextType = 'contact' }
  else if (!rehabReady) { nextStep = 'Build the property-specific BBS rehab scope.'; nextType = 'rehab' }
  else if (!modeled) { nextStep = 'Complete acquisition underwriting.'; nextType = 'underwrite' }
  else if (acceptedCompCount(intel) === 0) { nextStep = 'Complete comparable-sale review before investor presentation.'; nextType = 'comps' }

  const urgency = (upcoming?.material_change ? 80 : 0)
    + (eventDays !== null && eventDays >= 0 ? Math.max(0, 45 - Math.min(eventDays,45)) : 0)
    + Number(intel?.opportunity_score || 0) / 4

  return { property,intel,deal,model,rehab,signals,upcoming,verified,evidence,comps,rehabReady,modeled,contactAdvanced,readinessCount,eventDays,nextStep,nextType,urgency }
}

function normalizedData(raw) {
  return {
    raw,
    intel:indexBy(raw.intelligence,'property_id'),
    deals:indexBy(raw.deals,'property_id'),
    models:indexBy(raw.models,'property_id'),
    rehab:indexBy(raw.rehab,'property_id'),
  }
}

function openProperty(propertyId) {
  const nav = document.querySelector('[data-view="properties"]')
  if (!nav) return
  if (!nav.classList.contains('active')) nav.click()
  let tries = 0
  const timer = setInterval(() => {
    tries += 1
    const button = [...document.querySelectorAll('[data-open-property]')]
      .find((b) => b.dataset.openProperty === propertyId)
    if (button) {
      clearInterval(timer)
      button.click()
    } else if (tries > 15) clearInterval(timer)
  }, 40)
}

function simplifyNavigation() {
  const nav = document.querySelector('.nav')
  if (!nav) return
  const command = nav.querySelector('[data-view="command"]')
  const opportunities = nav.querySelector('[data-view="opportunities"]')
  const properties = nav.querySelector('[data-view="properties"]')
  if (command) command.textContent = 'Today'
  if (opportunities) opportunities.textContent = 'Opportunity Inbox'
  if (properties) properties.textContent = 'Deals'

  const title = document.querySelector('.topbar h2')
  if (title) {
    const map = { 'Command center':'Today', 'Opportunities':'Opportunity Inbox', 'Property intelligence':'Deals', 'Source health':'Source Health', 'Source registry':'Source Registry' }
    if (map[title.textContent.trim()]) title.textContent = map[title.textContent.trim()]
  }
  const subtitle = document.querySelector('.topbar p')
  if (subtitle) subtitle.textContent = 'Live acquisition workspace'

  if (!nav.querySelector('.jj-system-tools')) {
    const label = [...nav.querySelectorAll('.nav-label')].find((x) => x.textContent.trim().toLowerCase() === 'secondary')
    if (label) {
      const details = document.createElement('details')
      details.className = 'jj-system-tools'
      const summary = document.createElement('summary')
      summary.textContent = 'System tools'
      const inner = document.createElement('div')
      const feed = nav.querySelector('[data-view="feeds"]')
      const sources = nav.querySelector('[data-view="sources"]')
      details.append(summary,inner)
      label.replaceWith(details)
      if (feed) inner.appendChild(feed)
      if (sources) inner.appendChild(sources)
    }
  }

  const notice = document.querySelector('.notice')
  if (notice) notice.textContent = 'Verify title, condition, closing requirements and deal assumptions before committing capital.'
}

async function injectUniversalSearch() {
  const actions = document.querySelector('.topbar .actions')
  if (!actions || actions.querySelector('[data-jj-universal-search]')) return
  const wrapper = document.createElement('div')
  wrapper.className = 'jj-search-wrap'
  wrapper.dataset.jjUniversalSearch = 'true'
  wrapper.innerHTML = `<input type="search" aria-label="Search JJ Holdings OS" placeholder="Search address, town or sheriff signal"><div class="jj-search-results" hidden></div>`
  actions.prepend(wrapper)
  const input = wrapper.querySelector('input')
  const results = wrapper.querySelector('.jj-search-results')
  const raw = await loadData()

  input.addEventListener('input', () => {
    const q = input.value.trim().toLowerCase()
    if (q.length < 2) { results.hidden = true; results.innerHTML=''; return }
    const propertyHits = raw.properties
      .filter((p) => `${p.address_line1} ${p.municipality} ${p.county}`.toLowerCase().includes(q))
      .slice(0,5)
      .map((p) => ({ kind:'property', propertyId:p.id, title:p.address_line1, meta:`${p.municipality || ''}${p.county ? ` · ${p.county}` : ''}` }))
    const signalHits = raw.signals
      .filter((s) => !s.property_id && `${s.address_line1} ${s.municipality} ${s.county} ${s.signal_type}`.toLowerCase().includes(q))
      .slice(0,3)
      .map((s) => ({ kind:'signal', title:s.address_line1 || s.signal_type, meta:`Unlinked signal · ${s.county || 'NJ'} · ${String(s.signal_type||'').replaceAll('_',' ')}` }))
    const hits = [...propertyHits,...signalHits]
    results.innerHTML = hits.length
      ? hits.map((hit) => `<button class="jj-search-result" type="button" data-jj-search-kind="${hit.kind}" ${hit.propertyId ? `data-jj-search-property="${esc(hit.propertyId)}"` : ''}><strong>${esc(hit.title || 'Record')}</strong><small>${esc(hit.meta)}</small></button>`).join('')
      : '<div class="jj-search-result"><small>No matching JJ record.</small></div>'
    results.hidden = false
  })

  wrapper.addEventListener('click',(event) => {
    const button = event.target.closest('[data-jj-search-kind]')
    if (!button) return
    results.hidden = true
    if (button.dataset.jjSearchKind === 'property') openProperty(button.dataset.jjSearchProperty)
    else document.querySelector('[data-view="opportunities"]')?.click()
  })
}

function focusCard(item, index) {
  const signal = item.upcoming
  const why = signal?.material_change
    ? 'Official record changed'
    : signal
      ? String(signal.signal_type || 'Public signal').replaceAll('_',' ')
      : item.intel?.why_now || 'Active deal file'
  const deadline = item.eventDays !== null && item.eventDays >= 0
    ? `${item.eventDays} day${item.eventDays === 1 ? '' : 's'} to ${shortDate(signal?.event_date)}`
    : signal?.event_date ? shortDate(signal.event_date) : 'No public deadline'
  return `<article class="jj-focus-card">
    <div class="eyebrow">PRIORITY ${index + 1}</div>
    <h4>${esc(item.property.address_line1 || 'Property')}</h4>
    <p class="sub">${esc([item.property.municipality,item.property.county].filter(Boolean).join(', '))}</p>
    <div class="jj-focus-meta"><span class="pill">${esc(why)}</span><span class="pill ${item.eventDays !== null && item.eventDays <= 14 ? 'warn':''}">${esc(deadline)}</span><span class="pill">${item.readinessCount}/5 deal file</span></div>
    <p><strong>Next step:</strong> ${esc(item.nextStep)}</p>
    <div class="actions"><button class="primary mini" type="button" data-jj-focus-open="${esc(item.property.id)}">Open deal</button></div>
  </article>`
}

async function renderTodayFocus() {
  const view = document.querySelector('#view')
  const todayActive = document.querySelector('[data-view="command"]')?.classList.contains('active')
  if (!view || !todayActive) return
  if (view.querySelector('[data-jj-today-focus]')) return

  const raw = await loadData()
  const data = normalizedData(raw)
  const statuses = raw.properties
    .filter((p) => targetCounty(p.county))
    .map((p) => propertyStatus(p,data))
    .sort((a,b) => b.urgency - a.urgency)

  const newSignals = raw.signals.filter((s) => targetCounty(s.county) && s.review_status === 'New').length
  const activeDeals = raw.deals.filter((d) => d.status !== 'Closed').length
  const underwritten = raw.models.filter((m) => Number(m.assumed_purchase_price||0)>0 && Number(m.arv||0)>0).length
  const rehabScoped = raw.rehab.filter((r) => Number(r.expected_total||0)>0).length
  const modelSet = new Set(raw.models.filter((m) => Number(m.assumed_purchase_price||0)>0 && Number(m.arv||0)>0).map((m)=>m.property_id))
  const rehabSet = new Set(raw.rehab.filter((r) => Number(r.expected_total||0)>0).map((r)=>r.property_id))
  const investorReady = raw.properties.filter((p) => modelSet.has(p.id) && rehabSet.has(p.id) && acceptedCompCount(data.intel.get(p.id)) > 0).length

  const panel = document.createElement('section')
  panel.className = 'panel jj-focus'
  panel.dataset.jjTodayFocus = 'true'
  panel.innerHTML = `
    <div class="section-head">
      <div><h3>TODAY'S FOCUS</h3><p class="sub">The three deal-moving actions that deserve attention first.</p></div>
      <div class="actions"><button class="secondary mini" type="button" data-jj-refresh-focus>Refresh priorities</button><button class="secondary mini" type="button" data-jj-toggle-system>System intelligence</button></div>
    </div>
    <div class="jj-focus-grid">${statuses.slice(0,3).map(focusCard).join('') || '<div class="empty">No promoted Monmouth/Ocean deals yet. Review the Opportunity Inbox.</div>'}</div>
    <div class="jj-pipeline">
      <div class="card"><small>New signals</small><strong class="metric">${newSignals}</strong><span class="metric-note">awaiting review</span></div>
      <div class="card"><small>Active deal files</small><strong class="metric">${activeDeals}</strong><span class="metric-note">being worked</span></div>
      <div class="card"><small>Underwritten</small><strong class="metric">${underwritten}</strong><span class="metric-note">purchase + ARV modeled</span></div>
      <div class="card"><small>BBS scoped</small><strong class="metric">${rehabScoped}</strong><span class="metric-note">property-specific rehab</span></div>
      <div class="card"><small>Investor-ready</small><strong class="metric">${investorReady}</strong><span class="metric-note">model + rehab + comps</span></div>
    </div>`

  view.prepend(panel)
}

function simplifyCommandCenter() {
  const todayActive = document.querySelector('[data-view="command"]')?.classList.contains('active')
  if (!todayActive) return

  const changed = heading('WHAT CHANGED TODAY') || heading('RECENT CHANGES')
  const changedPanel = changed?.closest('.panel')
  if (changedPanel) {
    changed.textContent = 'RECENT CHANGES'
    changedPanel.classList.add('jj-compact-change')
    const sub = changedPanel.querySelector('.sub')
    if (sub) sub.textContent = 'Material public-record changes in Monmouth and Ocean.'
    const head = changedPanel.querySelector('.section-head')
    if (head && !head.querySelector('[data-jj-change-details]')) {
      const button = document.createElement('button')
      button.className = 'secondary mini'
      button.type = 'button'
      button.dataset.jjChangeDetails = 'true'
      button.textContent = 'Show details'
      head.appendChild(button)
    }
  }

  const rename = {
    'BEST MONMOUTH OPPORTUNITIES':'TOP MONMOUTH DEALS',
    'BEST OCEAN OPPORTUNITIES':'TOP OCEAN DEALS',
    'NEEDS ACTION':'INCOMING SIGNALS',
    'MEASURED SOURCE EDGE':'SOURCE ADVANTAGE',
    '86-TOWN EARLY-SIGNAL NETWORK':'EARLY-SIGNAL COVERAGE',
  }
  document.querySelectorAll('#view h3').forEach((h) => {
    const key = h.textContent.trim().toUpperCase()
    if (rename[key]) h.textContent = rename[key]
  })

  document.querySelectorAll('[data-jj-source-edge],[data-jj-coverage]').forEach((panel) => panel.classList.add('jj-command-advanced'))
}

function stageLabel(deal, status) {
  const stage = String(deal?.stage || '').trim()
  if (stage) return stage
  if (!status.verified) return 'Verification'
  if (!status.contactAdvanced) return 'Owner research'
  if (!status.rehabReady || !status.modeled) return 'Underwriting'
  return 'Deal review'
}

function snapshotMarkup(status) {
  const signal = status.upcoming
  const compCount = acceptedCompCount(status.intel)
  const deadline = status.eventDays !== null && status.eventDays >= 0
    ? `${status.eventDays} days`
    : signal?.event_date ? shortDate(signal.event_date) : 'None'
  const contactText = status.contactAdvanced ? 'In workflow' : 'Research required'
  const underwritingText = status.modeled ? 'Modeled' : 'Not complete'
  const rehabText = status.rehabReady ? `${money(status.rehab.expected_total)} expected` : 'Not scoped'
  const investorText = status.modeled && status.rehabReady && compCount > 0 ? 'Ready for review' : 'Not ready'

  return `
    <div class="section-head"><div><h3>DEAL SUMMARY</h3><p class="sub">The decision-grade view. Full research is still available when needed.</p></div><div class="actions"><button class="secondary mini" type="button" data-jj-property-mode>${simplePropertyView ? 'Full research' : 'Simple view'}</button></div></div>
    <div class="jj-snapshot-grid">
      <div class="jj-snapshot-card"><small>Stage</small><strong>${esc(stageLabel(status.deal,status))}</strong></div>
      <div class="jj-snapshot-card"><small>Public deadline</small><strong>${esc(deadline)}</strong><span class="tiny">${signal?.event_date ? shortDate(signal.event_date) : 'No dated event'}</span></div>
      <div class="jj-snapshot-card"><small>Owner / contact</small><strong>${esc(contactText)}</strong><span class="tiny">Verified contact provider pending</span></div>
      <div class="jj-snapshot-card"><small>Underwriting</small><strong>${esc(underwritingText)}</strong><span class="tiny">${status.model?.arv ? `ARV ${money(status.model.arv)}` : 'No ARV assumption'}</span></div>
      <div class="jj-snapshot-card"><small>BBS rehab</small><strong>${esc(rehabText)}</strong><span class="tiny">${status.rehabReady ? `${status.rehab.confidence || 0}/100 confidence` : 'Property-specific scope required'}</span></div>
    </div>
    <div class="jj-readiness">
      <span class="jj-check ${status.verified?'done':'pending'}">Property ${status.verified?'verified':'pending'}</span>
      <span class="jj-check ${status.evidence?'done':'pending'}">Public evidence ${status.evidence?'linked':'pending'}</span>
      <span class="jj-check ${compCount>0?'done':'pending'}">Comps ${compCount>0?`${compCount} accepted`:'pending'}</span>
      <span class="jj-check ${status.rehabReady?'done':'pending'}">BBS scope ${status.rehabReady?'ready':'pending'}</span>
      <span class="jj-check ${status.modeled?'done':'pending'}">Underwriting ${status.modeled?'ready':'pending'}</span>
      <span class="jj-check ${investorText==='Ready for review'?'done':'pending'}">Investor file ${investorText}</span>
    </div>
    <div class="jj-next-step"><strong>Next step:</strong> ${esc(status.nextStep)}</div>
    <div class="actions" style="margin-top:12px">
      <button class="primary" type="button" data-jj-snapshot-next="${esc(status.nextType)}">Do next step</button>
      <button class="secondary" type="button" data-jj-snapshot-contact>Owner / contact</button>
      <button class="secondary" type="button" data-jj-snapshot-investor>Investor view</button>
    </div>`
}

function relabelPropertySections(detail) {
  const map = {
    'WHY NOW':'WHY THIS DEAL SURFACED',
    'NEXT ACTION':'NEXT STEP',
    'PROPERTY FACTS':'PROPERTY',
    'RISK SCREEN':'RISK CHECKS',
    'DECISION HEADER':'DEAL STATUS',
    'DEAL RADAR':'DEAL READINESS',
    'WHAT CHANGED':'RECENT PROPERTY CHANGES',
    'FORECLOSURE TIMELINE':'EVENT TIMELINE',
    'SOURCE CONSENSUS':'VERIFIED FACTS',
    'SMART COMPS V1':'COMPARABLE SALES',
    'SMART COMPS — SOURCE-BACKED':'COMPARABLE SALES',
    'ACQUISITION PRICE LADDER':'OFFER RANGE',
    'BBS REHAB PLACEHOLDER':'BBS REHAB PLAN',
    'BBS REHAB — PROPERTY-SPECIFIC':'BBS REHAB PLAN',
    'UNDERWRITING ENGINE':'DEAL UNDERWRITING',
    'JJ DECISION ENGINE':'DEAL READINESS',
    'FORECLOSURE DETAIL — ORIGINAL SOURCE':'FORECLOSURE RECORD',
    'END-TO-END MONEY MAP':'DEAL LIFECYCLE & ECONOMICS',
    'EVIDENCE':'SOURCE EVIDENCE',
  }
  detail.querySelectorAll('h3').forEach((h) => {
    const key = h.textContent.trim().toUpperCase()
    if (map[key]) h.textContent = map[key]
  })

  const advanced = new Set(['PROPERTY','RISK CHECKS','DEAL STATUS','DEAL READINESS','RECENT PROPERTY CHANGES','EVENT TIMELINE','VERIFIED FACTS','FORECLOSURE RECORD','SOURCE EVIDENCE','OFFER RANGE'])
  detail.querySelectorAll('.panel').forEach((panel) => {
    if (panel.hasAttribute('data-jj-simple-snapshot') || panel.hasAttribute('data-jj-action-center') || panel.hasAttribute('data-jj-rehab-panel') || panel.hasAttribute('data-jj-investor-memo') || panel.hasAttribute('data-jj-value-capture')) return
    const h = panel.querySelector(':scope > h3, :scope > .section-head h3')
    if (h && advanced.has(h.textContent.trim().toUpperCase())) panel.classList.add('jj-advanced-panel')
  })
}

async function renderPropertySnapshot() {
  const detail = document.querySelector('.property-detail')
  const propertyId = currentPropertyId()
  if (!detail || !propertyId) return
  detail.classList.toggle('jj-simple-property', simplePropertyView)
  relabelPropertySections(detail)

  let panel = detail.querySelector('[data-jj-simple-snapshot]')
  if (panel && panel.dataset.jjSimpleSnapshot === propertyId) return
  if (panel) panel.remove()

  const raw = await loadData()
  const data = normalizedData(raw)
  const property = raw.properties.find((p) => p.id === propertyId)
  if (!property) return
  const status = propertyStatus(property,data)

  panel = document.createElement('section')
  panel.className = 'panel jj-simple-snapshot'
  panel.dataset.jjSimpleSnapshot = propertyId
  panel.innerHTML = snapshotMarkup(status)

  const actions = detail.querySelector('[data-jj-quick-actions]')
  if (actions) actions.insertAdjacentElement('afterend',panel)
  else detail.querySelector('.section-head')?.insertAdjacentElement('afterend',panel)
}

function performNextStep(type) {
  const detail = document.querySelector('.property-detail')
  if (!detail) return
  if (type === 'contact' || type === 'verify') {
    const button = detail.querySelector('[data-jj-contact-research]')
    if (button) button.click()
    else detail.querySelector('[data-jj-action-center]')?.scrollIntoView({behavior:'smooth',block:'start'})
    return
  }
  if (type === 'rehab') {
    heading('BBS REHAB PLAN')?.scrollIntoView({behavior:'smooth',block:'start'})
    return
  }
  if (type === 'underwrite' || type === 'comps') {
    ;(heading(type === 'comps' ? 'COMPARABLE SALES' : 'DEAL UNDERWRITING') || heading('DEAL UNDERWRITING'))?.scrollIntoView({behavior:'smooth',block:'start'})
    return
  }
  detail.querySelector('[data-jj-action-center]')?.scrollIntoView({behavior:'smooth',block:'start'})
}

function simplifyCopy() {
  const actionCenter = document.querySelector('[data-jj-action-center]')
  if (actionCenter) {
    const sub = actionCenter.querySelector('.sub')
    if (sub) sub.textContent = 'Move the deal forward from one place.'
    const buttons = actionCenter.querySelectorAll('.jj-action-grid button')
    if (buttons[0]) buttons[0].textContent = 'Start deal workflow'
    if (buttons[1]) buttons[1].textContent = 'Owner / contact research'
    if (buttons[2]) buttons[2].textContent = 'Underwrite deal'
    if (buttons[3]) buttons[3].textContent = 'Official evidence'
  }

  const engine = document.querySelector('[data-jj-deal-engine]')
  if (engine) {
    const sub = engine.querySelector('.sub')
    if (sub) sub.textContent = 'Current readiness, economics and next decision.'
  }
}

async function sync() {
  ensureStyles()
  simplifyNavigation()
  injectUniversalSearch()
  renderTodayFocus()
  simplifyCommandCenter()
  renderPropertySnapshot()
  simplifyCopy()
  relabelPropertySections(document.querySelector('.property-detail') || document.createElement('div'))
}

const observer = new MutationObserver(() => queueMicrotask(sync))
observer.observe(document.documentElement,{childList:true,subtree:true})
sync()

document.addEventListener('click',(event) => {
  const focusOpen = event.target.closest('[data-jj-focus-open]')
  if (focusOpen) { openProperty(focusOpen.dataset.jjFocusOpen); return }

  const refresh = event.target.closest('[data-jj-refresh-focus]')
  if (refresh) {
    cache = { at:0, data:null }
    document.querySelector('[data-jj-today-focus]')?.remove()
    renderTodayFocus()
    return
  }

  const system = event.target.closest('[data-jj-toggle-system]')
  if (system) {
    document.body.classList.toggle('jj-show-system-intelligence')
    system.textContent = document.body.classList.contains('jj-show-system-intelligence') ? 'Hide system intelligence' : 'System intelligence'
    return
  }

  const changeDetails = event.target.closest('[data-jj-change-details]')
  if (changeDetails) {
    const panel = changeDetails.closest('.jj-compact-change')
    panel?.classList.toggle('jj-show-change-details')
    changeDetails.textContent = panel?.classList.contains('jj-show-change-details') ? 'Hide details' : 'Show details'
    return
  }

  const mode = event.target.closest('[data-jj-property-mode]')
  if (mode) {
    simplePropertyView = !simplePropertyView
    localStorage.setItem('jj_property_view', simplePropertyView ? 'simple' : 'full')
    const detail = document.querySelector('.property-detail')
    detail?.classList.toggle('jj-simple-property', simplePropertyView)
    mode.textContent = simplePropertyView ? 'Full research' : 'Simple view'
    return
  }

  const next = event.target.closest('[data-jj-snapshot-next]')
  if (next) { performNextStep(next.dataset.jjSnapshotNext); return }

  const contact = event.target.closest('[data-jj-snapshot-contact]')
  if (contact) { document.querySelector('[data-jj-contact-research]')?.click(); return }

  const investor = event.target.closest('[data-jj-snapshot-investor]')
  if (investor) { document.querySelector('[data-jj-show-investor]')?.click(); return }
})
