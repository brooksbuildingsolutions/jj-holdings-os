import { supabase } from './supabase.js'

// Phase 5.4 — First-Offer Operator Layer
// JJ's acquisition goal is to surface objective public signals early enough to verify,
// underwrite and prepare an offer before a property reaches auction-stage exposure.
// Late-stage sheriff inventory remains useful, but is never labeled as first-mover inventory.

const TARGET = new Set(['MONMOUTH', 'OCEAN'])
let cache = null
let cacheAt = 0
let loading = null
let syncQueued = false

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

const setText = (el, text) => {
  if (el && el.textContent !== text) el.textContent = text
}

const currentPropertyId = () => document.querySelector('#refresh-intelligence[data-property-id]')?.dataset.propertyId || null
const isTarget = (county) => TARGET.has(String(county || '').trim().toUpperCase())

const STAGE = {
  FIRST_OFFER: { label: 'First-offer window', cls: 'good', order: 1 },
  LATE_PRE_SALE: { label: 'Late foreclosure / auction', cls: 'warn', order: 2 },
  POST_FORECLOSURE: { label: 'Post-foreclosure / REO', cls: 'bad', order: 3 },
  SUPPORTING: { label: 'Supporting intelligence', cls: '', order: 0 },
}

function ensureStyles() {
  if (document.querySelector('[data-jj-focus-v3-styles]')) return
  const style = document.createElement('style')
  style.dataset.jjFocusV3Styles = 'true'
  style.textContent = `
    .jj-system-tools { margin-top:8px; border-top:1px solid var(--line); padding-top:8px; }
    .jj-system-tools summary { cursor:pointer; color:var(--muted); font-size:12px; font-weight:800; text-transform:uppercase; padding:8px 12px; }
    .jj-system-tools > div { display:grid; gap:8px; margin-top:4px; }
    .jj-search-wrap { position:relative; min-width:260px; max-width:420px; flex:1; }
    .jj-search-wrap input { min-height:38px; }
    .jj-search-results { position:absolute; top:44px; left:0; right:0; z-index:60; background:#0d1727; border:1px solid var(--line); border-radius:10px; overflow:hidden; box-shadow:0 16px 38px rgba(0,0,0,.4); }
    .jj-search-results[hidden] { display:none; }
    .jj-search-result { display:block; width:100%; text-align:left; border:0; border-bottom:1px solid var(--line); background:transparent; color:inherit; padding:11px 12px; }
    .jj-search-result:hover { background:#13233a; }
    .jj-search-result small { display:block; color:var(--muted); margin-top:3px; }
    .jj-first-offer { border-color:rgba(81,207,102,.55); background:linear-gradient(180deg,rgba(43,112,65,.18),var(--panel)); }
    .jj-late-stage { border-color:rgba(233,190,103,.45); }
    .jj-post-stage { border-color:rgba(255,155,155,.35); }
    .jj-stage-grid { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:12px; margin-top:14px; }
    .jj-stage-card { border:1px solid var(--line); border-radius:10px; padding:14px; background:rgba(255,255,255,.025); }
    .jj-stage-card h4 { margin:4px 0; font-size:16px; }
    .jj-stage-card p { margin:7px 0; line-height:1.4; }
    .jj-stage-meta { display:flex; gap:6px; flex-wrap:wrap; margin:8px 0; }
    .jj-pipeline { display:grid; grid-template-columns:repeat(5,minmax(0,1fr)); gap:10px; margin-top:14px; }
    .jj-pipeline .card { padding:14px; }
    .jj-pipeline .metric { font-size:22px; }
    .jj-deal-summary { border-color:rgba(98,176,255,.48); }
    .jj-summary-grid { display:grid; grid-template-columns:repeat(6,minmax(0,1fr)); gap:10px; margin-top:12px; }
    .jj-summary-cell { padding:12px; border:1px solid var(--line); border-radius:9px; background:rgba(255,255,255,.025); }
    .jj-summary-cell small { display:block; color:var(--muted); margin-bottom:5px; }
    .jj-summary-cell strong { display:block; line-height:1.3; }
    .jj-next-box { margin-top:12px; padding:12px 14px; border-left:3px solid var(--accent); border-radius:8px; background:rgba(98,176,255,.08); }
    .jj-first-offer-rule { margin-top:12px; padding:12px 14px; border-radius:9px; background:rgba(81,207,102,.08); border-left:3px solid #51cf66; }
    .jj-first-offer-rule.warn { background:rgba(233,190,103,.08); border-left-color:#e9be67; }
    .jj-first-offer-rule.bad { background:rgba(255,155,155,.08); border-left-color:#ff9b9b; }
    .jj-stage-counts { display:flex; gap:8px; flex-wrap:wrap; margin-top:10px; }
    .jj-advanced-hidden { display:none !important; }
    body.jj-show-advanced .jj-advanced-hidden { display:block !important; }
    .jj-legacy-acquisition { display:none !important; }
    body.jj-show-advanced .jj-legacy-acquisition { display:block !important; }
    @media(max-width:1150px){.jj-stage-grid{grid-template-columns:1fr}.jj-pipeline{grid-template-columns:repeat(2,minmax(0,1fr))}.jj-summary-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
    @media(max-width:620px){.jj-pipeline,.jj-summary-grid{grid-template-columns:1fr}.jj-search-wrap{min-width:100%;max-width:none}}
  `
  document.head.appendChild(style)
}

async function loadData(force = false) {
  if (!supabase) return emptyData()
  if (!force && cache && Date.now() - cacheAt < 30000) return cache
  if (loading) return loading
  loading = (async () => {
    const [p,i,d,m,r,s,ready] = await Promise.all([
      supabase.from('properties').select('id,address_line1,municipality,county,block,lot,verification_status'),
      supabase.from('property_intelligence').select('property_id,opportunity_score,next_best_action,why_now,comp_analysis'),
      supabase.from('deals').select('id,property_id,stage,status,next_action').neq('status','Closed'),
      supabase.from('acquisition_models').select('property_id,assumed_purchase_price,arv,underwriting_status'),
      supabase.from('rehab_estimates').select('property_id,expected_total,confidence,estimate_status'),
      supabase.from('v_acquisition_signal_stage').select('id,property_id,address_line1,municipality,county,signal_type,event_status,event_date,source_url,source_published_at,first_seen_at,review_status,material_change,acquisition_stage,acquisition_stage_label,acquisition_priority_weight,is_first_offer_window,stage_action,sheriff_number,case_number').order('first_seen_at',{ascending:false}).limit(1500),
      supabase.from('v_first_offer_source_readiness').select('*').maybeSingle(),
    ])
    cache = {
      properties:p.data || [], intelligence:i.data || [], deals:d.data || [],
      models:m.data || [], rehab:r.data || [], signals:s.data || [],
      readiness:ready.data || null,
    }
    cacheAt = Date.now()
    loading = null
    return cache
  })().catch((error) => {
    console.error('JJ first-offer data', error)
    loading = null
    return cache || emptyData()
  })
  return loading
}

function emptyData() {
  return { properties:[], intelligence:[], deals:[], models:[], rehab:[], signals:[], readiness:null }
}

const oneBy = (list, key) => {
  const map = new Map()
  for (const row of list) if (row?.[key] && !map.has(row[key])) map.set(row[key], row)
  return map
}

function simplifyNavigation() {
  const nav = document.querySelector('.nav')
  if (!nav) return
  setText(nav.querySelector('[data-view="command"]'), 'Today')
  setText(nav.querySelector('[data-view="opportunities"]'), 'Acquisition Inbox')
  setText(nav.querySelector('[data-view="properties"]'), 'Deals')

  const title = document.querySelector('.topbar h2')
  const titleMap = { 'Command center':'Today', 'Opportunities':'Acquisition Inbox', 'Opportunity Inbox':'Acquisition Inbox', 'Property intelligence':'Deals' }
  if (titleMap[title?.textContent?.trim()]) setText(title, titleMap[title.textContent.trim()])
  setText(document.querySelector('.topbar p'), 'Early signal → verify → underwrite → offer → fund → execute')

  if (!nav.querySelector('.jj-system-tools')) {
    const label = [...nav.querySelectorAll('.nav-label')].find((x) => x.textContent.trim().toLowerCase() === 'secondary')
    if (label) {
      const details = document.createElement('details')
      details.className = 'jj-system-tools'
      details.innerHTML = '<summary>System tools</summary><div></div>'
      const inner = details.querySelector('div')
      const feed = nav.querySelector('[data-view="feeds"]')
      const sources = nav.querySelector('[data-view="sources"]')
      label.replaceWith(details)
      if (feed) inner.appendChild(feed)
      if (sources) inner.appendChild(sources)
    }
  }

  setText(document.querySelector('.notice'), 'JJ separates early acquisition signals from auction-stage and post-foreclosure inventory. Verify title, condition, ownership and deal assumptions before an offer or capital commitment.')
}

async function injectSearch() {
  const actions = document.querySelector('.topbar .actions')
  if (!actions || actions.querySelector('[data-jj-search-v3]')) return
  const wrap = document.createElement('div')
  wrap.className = 'jj-search-wrap'
  wrap.dataset.jjSearchV3 = 'true'
  wrap.innerHTML = '<input type="search" placeholder="Search address or town" aria-label="Search deals"><div class="jj-search-results" hidden></div>'
  actions.prepend(wrap)
  const input = wrap.querySelector('input')
  const results = wrap.querySelector('.jj-search-results')

  input.addEventListener('input', async () => {
    const q = input.value.trim().toLowerCase()
    if (q.length < 2) { results.hidden = true; results.innerHTML = ''; return }
    const data = await loadData()
    const hits = data.properties.filter((p) => `${p.address_line1} ${p.municipality} ${p.county}`.toLowerCase().includes(q)).slice(0,7)
    results.innerHTML = hits.length
      ? hits.map((p) => `<button type="button" class="jj-search-result" data-jj-open="${esc(p.id)}"><strong>${esc(p.address_line1 || 'Property')}</strong><small>${esc([p.municipality,p.county].filter(Boolean).join(' · '))}</small></button>`).join('')
      : '<div class="jj-search-result"><small>No matching deal file.</small></div>'
    results.hidden = false
  })
}

function openProperty(propertyId) {
  const nav = document.querySelector('[data-view="properties"]')
  if (!nav) return
  if (!nav.classList.contains('active')) nav.click()
  let tries = 0
  const timer = setInterval(() => {
    tries += 1
    const button = [...document.querySelectorAll('[data-open-property]')].find((b) => b.dataset.openProperty === propertyId)
    if (button) { clearInterval(timer); button.click() }
    if (tries > 20) clearInterval(timer)
  }, 50)
}

function currentSignalStage(signal) {
  if (signal.review_status === 'Ignored') return 'SUPPORTING'
  if (signal.acquisition_stage === 'POST_FORECLOSURE') return 'POST_FORECLOSURE'
  if (!signal.source_url) return 'SUPPORTING'
  const status = String(signal.event_status || '').toLowerCase()
  if (/cancel|withdraw|dismiss|on hold|bankrupt/.test(status)) return 'SUPPORTING'
  if (signal.acquisition_stage === 'FIRST_OFFER') {
    const dated = signal.source_published_at || signal.event_date
    if (!dated || Date.now() - new Date(dated).getTime() > 90 * 86400000) return 'SUPPORTING'
  }
  if (signal.acquisition_stage === 'LATE_PRE_SALE' && (!signal.event_date || new Date(signal.event_date).getTime() < Date.now())) return 'SUPPORTING'
  return signal.acquisition_stage
}

function currentStage(signals) {
  if (!signals.length) return 'SUPPORTING'
  // Current acquisition timing follows the furthest progressed verified public stage.
  // An old early signal does not stay "first offer" after the property reaches sheriff sale.
  return [...signals].sort((a,b) => (STAGE[currentSignalStage(b)]?.order || 0) - (STAGE[currentSignalStage(a)]?.order || 0))[0] && currentSignalStage([...signals].sort((a,b) => (STAGE[currentSignalStage(b)]?.order || 0) - (STAGE[currentSignalStage(a)]?.order || 0))[0]) || 'SUPPORTING'
}

function statusFor(property, maps, data) {
  const intel = maps.intel.get(property.id)
  const deal = maps.deals.get(property.id)
  const model = maps.models.get(property.id)
  const rehab = maps.rehab.get(property.id)
  const signals = data.signals.filter((s) => s.property_id === property.id)
  const stage = currentStage(signals)
  const upcoming = [...signals].filter((s) => s.event_date).sort((a,b) => new Date(a.event_date) - new Date(b.event_date))[0] || signals[0] || null
  const verified = property.verification_status === 'Verified' || Boolean(property.block && property.lot)
  const comps = Array.isArray(intel?.comp_analysis?.accepted_comps) ? intel.comp_analysis.accepted_comps.length : 0
  const rehabReady = Number(rehab?.expected_total || 0) > 0
  const modeled = Number(model?.assumed_purchase_price || 0) > 0 && Number(model?.arv || 0) > 0
  const dealStage = String(deal?.stage || '')
  const contactStarted = /contact|outreach|offer|contract|underwrit|fund|capital|acquir|rehab|list|sold/i.test(dealStage)
  let next = deal?.next_action || intel?.next_best_action || 'Review the deal file.'
  if (!verified) next = 'Verify the parcel and property record.'
  else if (!signals.some((signal) => currentSignalStage(signal) !== 'SUPPORTING')) next = 'Research only: verify a current official distress record before field visit or outreach.'
  else if (!contactStarted) next = 'Verify ownership and contact path, then move to underwriting.'
  else if (!rehabReady) next = 'Build the property-specific BBS rehab scope.'
  else if (!modeled) next = 'Complete acquisition underwriting.'
  else if (!comps) next = 'Complete comparable-sale review.'
  const eventDays = daysUntil(upcoming?.event_date)
  const base = stage === 'FIRST_OFFER' ? 1000 : stage === 'LATE_PRE_SALE' ? 300 : stage === 'POST_FORECLOSURE' ? 50 : 0
  const urgency = base + (upcoming?.material_change ? 75 : 0) + (eventDays !== null && eventDays >= 0 ? Math.max(0,45-Math.min(45,eventDays)) : 0) + Number(intel?.opportunity_score || 0)/4
  return { property,intel,deal,model,rehab,signals,stage,upcoming,verified,comps,rehabReady,modeled,contactStarted,next,eventDays,urgency }
}

function signalKey(signal) {
  return signal.property_id || `${signal.county || ''}|${signal.address_line1 || ''}|${signal.sheriff_number || signal.case_number || signal.id}`
}

function uniqueSignals(signals) {
  const seen = new Set()
  return signals.filter((s) => {
    const key = signalKey(s)
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

function signalCard(signal, index, stageLabel) {
  const days = daysUntil(signal.event_date)
  const timing = days !== null && days >= 0 ? `${days} days to ${shortDate(signal.event_date)}` : signal.event_date ? shortDate(signal.event_date) : 'No dated event'
  const title = signal.address_line1 || signal.sheriff_number || signal.case_number || String(signal.signal_type || 'Public signal').replaceAll('_',' ')
  const action = signal.acquisition_stage === 'FIRST_OFFER'
    ? 'Verify property + ownership immediately, enrich contact path, underwrite, prepare offer.'
    : signal.acquisition_stage === 'LATE_PRE_SALE'
      ? 'Late-stage: verify whether an owner sale is still possible before the public sale.'
      : signal.acquisition_stage === 'POST_FORECLOSURE'
        ? 'Route to REO/BBS renovation or disposition workflow.'
        : 'Use as supporting intelligence.'
  return `<article class="jj-stage-card"><div class="eyebrow">${esc(stageLabel)} ${index + 1}</div><h4>${esc(title)}</h4><p class="sub">${esc([signal.municipality,signal.county].filter(Boolean).join(', ') || 'Location pending match')}</p><div class="jj-stage-meta"><span class="pill ${STAGE[signal.acquisition_stage]?.cls || ''}">${esc(STAGE[signal.acquisition_stage]?.label || signal.acquisition_stage)}</span><span class="pill">${esc(timing)}</span>${signal.property_id ? '<span class="pill good">Deal file linked</span>' : '<span class="pill warn">Needs property match</span>'}</div><p>${esc(action)}</p><div class="actions">${signal.property_id ? `<button class="primary mini" type="button" data-jj-open="${esc(signal.property_id)}">Open deal</button>` : `<button class="primary mini" type="button" data-jj-promote-signal-v3="${esc(signal.id)}">Build deal file</button>`}${signal.source_url ? `<a class="secondary mini" href="${esc(signal.source_url)}" target="_blank" rel="noreferrer">Official source</a>` : ''}</div></article>`
}

function coverageText(readiness) {
  if (!readiness) return 'Early-source coverage is still being measured.'
  return `${readiness.towns_with_any_local_source || 0}/${readiness.municipality_count || 86} towns mapped · ${readiness.mapped_local_endpoints || 0}/${readiness.possible_local_endpoints || 344} tax/vacancy/code/utility endpoints.`
}

function markLegacyCommandPanels(view) {
  [...view.querySelectorAll('h3')].forEach((h) => {
    const title = h.textContent.trim().toUpperCase()
    if (['BEST MONMOUTH OPPORTUNITIES','BEST OCEAN OPPORTUNITIES','TOP MONMOUTH DEALS','TOP OCEAN DEALS','NEEDS ACTION','INCOMING SIGNALS'].includes(title)) {
      const panel = h.closest('.panel')
      if (panel) panel.classList.add('jj-legacy-acquisition')
    }
  })
}

async function renderToday() {
  if (!document.querySelector('[data-view="command"]')?.classList.contains('active')) return
  const view = document.querySelector('#view')
  if (!view || view.querySelector('[data-jj-today-v3]')) return
  const data = await loadData()
  markLegacyCommandPanels(view)

  const first = uniqueSignals(data.signals.filter((s) => isTarget(s.county) && currentSignalStage(s) === 'FIRST_OFFER')).slice(0,3)
  const late = uniqueSignals(data.signals.filter((s) => isTarget(s.county) && currentSignalStage(s) === 'LATE_PRE_SALE')).slice(0,3)
  const post = uniqueSignals(data.signals.filter((s) => isTarget(s.county) && currentSignalStage(s) === 'POST_FORECLOSURE')).slice(0,3)

  const maps = { intel:oneBy(data.intelligence,'property_id'), deals:oneBy(data.deals,'property_id'), models:oneBy(data.models,'property_id'), rehab:oneBy(data.rehab,'property_id') }
  const statuses = data.properties.filter((p) => isTarget(p.county)).map((p) => statusFor(p,maps,data))
  const underwritten = data.models.filter((m) => Number(m.assumed_purchase_price||0)>0 && Number(m.arv||0)>0).length
  const scoped = data.rehab.filter((r) => Number(r.expected_total||0)>0).length
  const investorReady = statuses.filter((s) => s.modeled && s.rehabReady && s.comps>0).length

  const firstPanel = document.createElement('section')
  firstPanel.className = 'panel jj-first-offer'
  firstPanel.dataset.jjTodayV3 = 'true'
  firstPanel.innerHTML = `
    <div class="section-head"><div><h3>FIRST-OFFER WINDOW</h3><p class="sub">Only early-stage public signals belong here. Sheriff-sale inventory does not.</p></div><div class="actions"><button class="secondary mini" type="button" data-jj-refresh-v3>Refresh</button><button class="secondary mini" type="button" data-jj-advanced-toggle>System detail</button></div></div>
    ${first.length ? `<div class="jj-stage-grid">${first.map((s,i)=>signalCard(s,i,'EARLY LEAD')).join('')}</div>` : `<div class="jj-first-offer-rule warn"><strong>No first-offer signals are being ingested yet.</strong><br>The current live Monmouth/Ocean inventory is auction-stage. ${esc(coverageText(data.readiness))}<br><span class="tiny">Priority build: Clerk/court filing signals, municipal tax-sale/delinquency, vacancy, code and utility sources. Until those feeds are connected, JJ cannot honestly claim to be first.</span></div>`}
    <div class="jj-pipeline"><div class="card"><small>First-offer signals</small><strong class="metric">${data.signals.filter((s)=>isTarget(s.county)&&s.acquisition_stage==='FIRST_OFFER').length}</strong></div><div class="card"><small>Late-stage signals</small><strong class="metric">${data.signals.filter((s)=>isTarget(s.county)&&s.acquisition_stage==='LATE_PRE_SALE').length}</strong></div><div class="card"><small>Underwritten</small><strong class="metric">${underwritten}</strong></div><div class="card"><small>BBS scoped</small><strong class="metric">${scoped}</strong></div><div class="card"><small>Investor-ready</small><strong class="metric">${investorReady}</strong></div></div>`
  view.prepend(firstPanel)

  if (late.length) {
    const latePanel = document.createElement('section')
    latePanel.className = 'panel jj-late-stage'
    latePanel.dataset.jjLateStage = 'true'
    latePanel.innerHTML = `<div class="section-head"><div><h3>LATE-STAGE WATCH</h3><p class="sub">Potentially actionable before sale, but not a first-to-know advantage.</p></div></div><div class="jj-stage-grid">${late.map((s,i)=>signalCard(s,i,'LATE')).join('')}</div>`
    firstPanel.insertAdjacentElement('afterend',latePanel)
  }

  if (post.length) {
    const postPanel = document.createElement('section')
    postPanel.className = 'panel jj-post-stage jj-advanced-hidden'
    postPanel.dataset.jjPostStage = 'true'
    postPanel.innerHTML = `<div class="section-head"><div><h3>POST-FORECLOSURE / REO</h3><p class="sub">Route these to BBS/REO execution, not the first-offer acquisition queue.</p></div></div><div class="jj-stage-grid">${post.map((s,i)=>signalCard(s,i,'REO')).join('')}</div>`
    document.querySelector('[data-jj-late-stage]')?.insertAdjacentElement('afterend',postPanel) || firstPanel.insertAdjacentElement('afterend',postPanel)
  }
}

async function renderInbox() {
  if (!document.querySelector('[data-view="opportunities"]')?.classList.contains('active')) return
  const view = document.querySelector('#view')
  if (!view || view.querySelector('[data-jj-inbox-v3]')) return
  const data = await loadData()
  const first = uniqueSignals(data.signals.filter((s) => isTarget(s.county) && currentSignalStage(s) === 'FIRST_OFFER'))
  const late = uniqueSignals(data.signals.filter((s) => isTarget(s.county) && currentSignalStage(s) === 'LATE_PRE_SALE'))
  const post = uniqueSignals(data.signals.filter((s) => isTarget(s.county) && currentSignalStage(s) === 'POST_FORECLOSURE'))

  const existing = view.querySelector(':scope > .panel')
  if (existing) existing.classList.add('jj-legacy-acquisition')

  const panel = document.createElement('section')
  panel.className = 'panel'
  panel.dataset.jjInboxV3 = 'true'
  panel.innerHTML = `<div class="section-head"><div><h3>ACQUISITION INBOX</h3><p class="sub">Sorted by acquisition timing, not by a generic score.</p></div><div class="jj-stage-counts"><span class="pill good">First-offer ${first.length}</span><span class="pill warn">Late-stage ${late.length}</span><span class="pill bad">Post-foreclosure ${post.length}</span></div></div>
    <section style="margin-top:16px"><h4>1. First-offer window</h4>${first.length ? `<div class="jj-stage-grid">${first.slice(0,12).map((s,i)=>signalCard(s,i,'EARLY')).join('')}</div>` : `<div class="jj-first-offer-rule warn"><strong>Empty by design.</strong> JJ has no verified early-stage Monmouth/Ocean signals yet. ${esc(coverageText(data.readiness))}</div>`}</section>
    <section style="margin-top:20px"><h4>2. Late foreclosure / auction</h4>${late.length ? `<div class="jj-stage-grid">${late.slice(0,12).map((s,i)=>signalCard(s,i,'LATE')).join('')}</div>` : '<div class="empty">No late-stage records.</div>'}</section>
    <details style="margin-top:20px"><summary>Post-foreclosure / REO and supporting records</summary>${post.length ? `<div class="jj-stage-grid">${post.slice(0,12).map((s,i)=>signalCard(s,i,'REO')).join('')}</div>` : '<div class="empty">No post-foreclosure records detected.</div>'}</details>`
  view.prepend(panel)
}

async function renderDealSummary() {
  const detail = document.querySelector('.property-detail')
  const propertyId = currentPropertyId()
  if (!detail || !propertyId || detail.querySelector(`[data-jj-summary-v3="${propertyId}"]`)) return
  const data = await loadData()
  const property = data.properties.find((p) => p.id === propertyId)
  if (!property) return
  const maps = { intel:oneBy(data.intelligence,'property_id'), deals:oneBy(data.deals,'property_id'), models:oneBy(data.models,'property_id'), rehab:oneBy(data.rehab,'property_id') }
  const s = statusFor(property,maps,data)
  const stageMeta = STAGE[s.stage] || STAGE.SUPPORTING
  const ruleClass = s.stage === 'FIRST_OFFER' ? '' : s.stage === 'LATE_PRE_SALE' ? 'warn' : 'bad'
  const ruleText = s.stage === 'FIRST_OFFER'
    ? 'Early window: move from verification to owner/contact enrichment and underwriting as fast as the evidence supports.'
    : s.stage === 'LATE_PRE_SALE'
      ? 'Late-stage: this property is already in sheriff/auction-stage exposure. It may still be actionable, but JJ must not present it as a first-mover lead.'
      : s.stage === 'POST_FORECLOSURE'
        ? 'Post-foreclosure: route toward REO/BBS renovation or disposition rather than owner acquisition.'
        : 'Research only: no current verified acquisition signal is linked. Do not make a field visit or outreach based on parcel facts or a score.'

  const panel = document.createElement('section')
  panel.className = 'panel jj-deal-summary'
  panel.dataset.jjSummaryV3 = propertyId
  panel.innerHTML = `<div class="section-head"><div><h3>DEAL SUMMARY</h3><p class="sub">Acquisition timing first; economics and execution second.</p></div><button class="secondary mini" type="button" data-jj-advanced-toggle>Show full research</button></div><div class="jj-summary-grid"><div class="jj-summary-cell"><small>Acquisition timing</small><strong><span class="pill ${stageMeta.cls}">${esc(stageMeta.label)}</span></strong></div><div class="jj-summary-cell"><small>Deal stage</small><strong>${esc(s.deal?.stage || (!s.verified?'Verification':'Research'))}</strong></div><div class="jj-summary-cell"><small>Public timing</small><strong>${s.eventDays !== null && s.eventDays >= 0 ? `${s.eventDays} days` : 'No dated event'}</strong></div><div class="jj-summary-cell"><small>Owner / contact</small><strong>${s.contactStarted?'In workflow':'Research required'}</strong></div><div class="jj-summary-cell"><small>Underwriting</small><strong>${s.modeled?'Modeled':'Not complete'}</strong><span class="tiny">${s.model?.arv ? `ARV ${money(s.model.arv)}` : 'ARV not set'}</span></div><div class="jj-summary-cell"><small>BBS rehab</small><strong>${s.rehabReady?money(s.rehab.expected_total):'Not scoped'}</strong></div></div><div class="jj-first-offer-rule ${ruleClass}"><strong>Acquisition rule:</strong> ${esc(ruleText)}</div><div class="jj-next-box"><strong>Next step:</strong> ${esc(s.next)}</div>`
  const quick = detail.querySelector('[data-jj-quick-actions]')
  if (quick) quick.insertAdjacentElement('afterend',panel)
  else detail.querySelector('.section-head')?.insertAdjacentElement('afterend',panel)

  detail.querySelectorAll(':scope > .panel').forEach((p) => {
    if (p === panel || p.hasAttribute('data-jj-action-center') || p.hasAttribute('data-jj-rehab-panel') || p.hasAttribute('data-jj-investor-memo') || p.hasAttribute('data-jj-value-capture')) return
    const title = p.querySelector('h3')?.textContent?.trim()?.toUpperCase() || ''
    if (['PROPERTY FACTS','RISK SCREEN','DECISION HEADER','DEAL RADAR','FORECLOSURE TIMELINE','SOURCE CONSENSUS','FORECLOSURE DETAIL — ORIGINAL SOURCE','EVIDENCE'].includes(title)) p.classList.add('jj-advanced-hidden')
  })
}

async function enhanceInvestorMemo() {
  const memo = document.querySelector('[data-jj-investor-memo]')
  const propertyId = currentPropertyId()
  if (!memo || !propertyId || memo.querySelector('[data-jj-investor-stage]')) return
  const data = await loadData()
  const property = data.properties.find((p)=>p.id===propertyId)
  if (!property) return
  const maps = { intel:oneBy(data.intelligence,'property_id'), deals:oneBy(data.deals,'property_id'), models:oneBy(data.models,'property_id'), rehab:oneBy(data.rehab,'property_id') }
  const s = statusFor(property,maps,data)
  const stageMeta = STAGE[s.stage] || STAGE.SUPPORTING
  const block = document.createElement('div')
  block.dataset.jjInvestorStage = 'true'
  block.className = `jj-first-offer-rule ${s.stage === 'FIRST_OFFER' ? '' : s.stage === 'LATE_PRE_SALE' ? 'warn' : 'bad'}`
  block.innerHTML = `<strong>Acquisition timing:</strong> ${esc(stageMeta.label)}. ${esc(s.stage === 'FIRST_OFFER' ? 'This is within JJ’s intended early-acquisition window.' : s.stage === 'LATE_PRE_SALE' ? 'This is already auction-stage inventory; do not present it as a first-to-market advantage.' : 'This is not an early owner-acquisition lead.')}`
  memo.querySelector('.section-head')?.insertAdjacentElement('afterend',block)
}

async function promoteSignal(signalId, button) {
  button.disabled = true
  button.textContent = 'Building…'
  try {
    const { data, error } = await supabase.rpc('promote_public_signal', { p_signal_id:signalId })
    if (error) throw error
    const propertyId = Array.isArray(data) ? data[0]?.property_id : (data?.property_id || data)
    if (!propertyId) throw new Error('No property ID returned from signal promotion.')
    await supabase.functions.invoke('enrich-property', { body:{ property_id:propertyId } })
    cache = null
    cacheAt = 0
    openProperty(propertyId)
  } catch (error) {
    button.disabled = false
    button.textContent = 'Build deal file'
    window.alert(error?.message || 'Deal file could not be created.')
  }
}

async function sync() {
  ensureStyles()
  simplifyNavigation()
  await injectSearch()
  await renderToday()
  await renderInbox()
  await renderDealSummary()
  await enhanceInvestorMemo()
}

function queueSync() {
  if (syncQueued) return
  syncQueued = true
  queueMicrotask(async () => {
    syncQueued = false
    await sync()
  })
}

const observer = new MutationObserver(queueSync)
observer.observe(document.documentElement,{childList:true,subtree:true})
queueSync()

document.addEventListener('click',(event) => {
  const open = event.target.closest('[data-jj-open]')
  if (open) { openProperty(open.dataset.jjOpen); return }

  const promote = event.target.closest('[data-jj-promote-signal-v3]')
  if (promote) { promoteSignal(promote.dataset.jjPromoteSignalV3,promote); return }

  const refresh = event.target.closest('[data-jj-refresh-v3]')
  if (refresh) {
    cache = null
    cacheAt = 0
    document.querySelector('[data-jj-today-v3]')?.remove()
    document.querySelector('[data-jj-late-stage]')?.remove()
    document.querySelector('[data-jj-post-stage]')?.remove()
    renderToday()
    return
  }

  const toggle = event.target.closest('[data-jj-advanced-toggle]')
  if (toggle) {
    document.body.classList.toggle('jj-show-advanced')
    setText(toggle, document.body.classList.contains('jj-show-advanced') ? 'Hide system detail' : 'Show full research')
  }
})