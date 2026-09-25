import { supabase } from './supabase.js'

// Stable operator-focus layer.
// All DOM edits are idempotent so MutationObserver cannot create a render loop.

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

function ensureStyles() {
  if (document.querySelector('[data-jj-focus-v2-styles]')) return
  const style = document.createElement('style')
  style.dataset.jjFocusV2Styles = 'true'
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
    .jj-focus-v2 { border-color:rgba(98,176,255,.48); background:linear-gradient(180deg,rgba(31,76,117,.22),var(--panel)); }
    .jj-focus-grid { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:12px; margin-top:14px; }
    .jj-focus-card { border:1px solid var(--line); border-radius:10px; padding:14px; background:rgba(255,255,255,.025); }
    .jj-focus-card h4 { margin:4px 0; font-size:16px; }
    .jj-focus-card p { margin:7px 0; line-height:1.4; }
    .jj-focus-meta { display:flex; gap:6px; flex-wrap:wrap; margin:8px 0; }
    .jj-pipeline { display:grid; grid-template-columns:repeat(5,minmax(0,1fr)); gap:10px; margin-top:14px; }
    .jj-pipeline .card { padding:14px; }
    .jj-pipeline .metric { font-size:22px; }
    .jj-deal-summary { border-color:rgba(98,176,255,.48); }
    .jj-summary-grid { display:grid; grid-template-columns:repeat(5,minmax(0,1fr)); gap:10px; margin-top:12px; }
    .jj-summary-cell { padding:12px; border:1px solid var(--line); border-radius:9px; background:rgba(255,255,255,.025); }
    .jj-summary-cell small { display:block; color:var(--muted); margin-bottom:5px; }
    .jj-summary-cell strong { display:block; line-height:1.3; }
    .jj-next-box { margin-top:12px; padding:12px 14px; border-left:3px solid var(--accent); border-radius:8px; background:rgba(98,176,255,.08); }
    .jj-advanced-hidden { display:none !important; }
    body.jj-show-advanced .jj-advanced-hidden { display:block !important; }
    @media(max-width:1100px){.jj-focus-grid{grid-template-columns:1fr}.jj-pipeline,.jj-summary-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
    @media(max-width:620px){.jj-pipeline,.jj-summary-grid{grid-template-columns:1fr}.jj-search-wrap{min-width:100%;max-width:none}}
  `
  document.head.appendChild(style)
}

async function loadData(force = false) {
  if (!supabase) return { properties:[], intelligence:[], deals:[], models:[], rehab:[], signals:[] }
  if (!force && cache && Date.now() - cacheAt < 30000) return cache
  if (loading) return loading
  loading = (async () => {
    const [p,i,d,m,r,s] = await Promise.all([
      supabase.from('properties').select('id,address_line1,municipality,county,block,lot,verification_status'),
      supabase.from('property_intelligence').select('property_id,opportunity_score,next_best_action,why_now,comp_analysis'),
      supabase.from('deals').select('id,property_id,stage,status,next_action').neq('status','Closed'),
      supabase.from('acquisition_models').select('property_id,assumed_purchase_price,arv,underwriting_status'),
      supabase.from('rehab_estimates').select('property_id,expected_total,confidence,estimate_status'),
      supabase.from('public_signals').select('id,property_id,address_line1,municipality,county,signal_type,event_status,event_date,review_status,material_change,first_seen_at').order('first_seen_at',{ascending:false}).limit(1000),
    ])
    cache = {
      properties:p.data || [], intelligence:i.data || [], deals:d.data || [],
      models:m.data || [], rehab:r.data || [], signals:s.data || [],
    }
    cacheAt = Date.now()
    loading = null
    return cache
  })().catch((error) => {
    console.error('JJ focus data', error)
    loading = null
    return cache || { properties:[], intelligence:[], deals:[], models:[], rehab:[], signals:[] }
  })
  return loading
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
  setText(nav.querySelector('[data-view="opportunities"]'), 'Opportunity Inbox')
  setText(nav.querySelector('[data-view="properties"]'), 'Deals')

  const title = document.querySelector('.topbar h2')
  const titleMap = { 'Command center':'Today', 'Opportunities':'Opportunity Inbox', 'Property intelligence':'Deals' }
  if (titleMap[title?.textContent?.trim()]) setText(title, titleMap[title.textContent.trim()])
  setText(document.querySelector('.topbar p'), 'Live acquisition workspace')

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

  const notice = document.querySelector('.notice')
  setText(notice, 'Verify title, condition, closing requirements and deal assumptions before committing capital.')
}

async function injectSearch() {
  const actions = document.querySelector('.topbar .actions')
  if (!actions || actions.querySelector('[data-jj-search]')) return
  const wrap = document.createElement('div')
  wrap.className = 'jj-search-wrap'
  wrap.dataset.jjSearch = 'true'
  wrap.innerHTML = '<input type="search" placeholder="Search address or town" aria-label="Search deals"><div class="jj-search-results" hidden></div>'
  actions.prepend(wrap)
  const input = wrap.querySelector('input')
  const results = wrap.querySelector('.jj-search-results')
  const data = await loadData()

  input.addEventListener('input', () => {
    const q = input.value.trim().toLowerCase()
    if (q.length < 2) { results.hidden = true; results.innerHTML = ''; return }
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

function statusFor(property, maps, data) {
  const intel = maps.intel.get(property.id)
  const deal = maps.deals.get(property.id)
  const model = maps.models.get(property.id)
  const rehab = maps.rehab.get(property.id)
  const signals = data.signals.filter((s) => s.property_id === property.id)
  const upcoming = [...signals].sort((a,b) => new Date(a.event_date || '2999-01-01') - new Date(b.event_date || '2999-01-01'))[0] || null
  const verified = property.verification_status === 'Verified' || Boolean(property.block && property.lot)
  const comps = Array.isArray(intel?.comp_analysis?.accepted_comps) ? intel.comp_analysis.accepted_comps.length : 0
  const rehabReady = Number(rehab?.expected_total || 0) > 0
  const modeled = Number(model?.assumed_purchase_price || 0) > 0 && Number(model?.arv || 0) > 0
  const stage = String(deal?.stage || '')
  const contactStarted = /contact|outreach|offer|contract|underwrit|fund|capital|acquir|rehab|list|sold/i.test(stage)
  let next = deal?.next_action || intel?.next_best_action || 'Review the deal file.'
  if (!verified) next = 'Verify the parcel and property record.'
  else if (!contactStarted) next = 'Verify the owner and contact path.'
  else if (!rehabReady) next = 'Build the property-specific BBS rehab scope.'
  else if (!modeled) next = 'Complete acquisition underwriting.'
  else if (!comps) next = 'Complete comparable-sale review.'
  const eventDays = daysUntil(upcoming?.event_date)
  const urgency = (upcoming?.material_change ? 75 : 0) + (eventDays !== null && eventDays >= 0 ? Math.max(0,45-Math.min(45,eventDays)) : 0) + Number(intel?.opportunity_score || 0)/4
  return { property,intel,deal,model,rehab,signals,upcoming,verified,comps,rehabReady,modeled,contactStarted,next,eventDays,urgency }
}

async function renderToday() {
  if (!document.querySelector('[data-view="command"]')?.classList.contains('active')) return
  const view = document.querySelector('#view')
  if (!view || view.querySelector('[data-jj-today-v2]')) return
  const data = await loadData()
  const maps = { intel:oneBy(data.intelligence,'property_id'), deals:oneBy(data.deals,'property_id'), models:oneBy(data.models,'property_id'), rehab:oneBy(data.rehab,'property_id') }
  const statuses = data.properties.filter((p) => isTarget(p.county)).map((p) => statusFor(p,maps,data)).sort((a,b) => b.urgency-a.urgency)
  const underwritten = data.models.filter((m) => Number(m.assumed_purchase_price||0)>0 && Number(m.arv||0)>0).length
  const scoped = data.rehab.filter((r) => Number(r.expected_total||0)>0).length
  const investorReady = statuses.filter((s) => s.modeled && s.rehabReady && s.comps>0).length
  const newSignals = data.signals.filter((s) => isTarget(s.county) && s.review_status === 'New').length
  const activeDeals = data.deals.length

  const panel = document.createElement('section')
  panel.className = 'panel jj-focus-v2'
  panel.dataset.jjTodayV2 = 'true'
  panel.innerHTML = `
    <div class="section-head"><div><h3>TODAY'S FOCUS</h3><p class="sub">The three deal-moving actions that deserve attention first.</p></div></div>
    <div class="jj-focus-grid">${statuses.slice(0,3).map((s,i) => `<article class="jj-focus-card"><div class="eyebrow">PRIORITY ${i+1}</div><h4>${esc(s.property.address_line1 || 'Property')}</h4><p class="sub">${esc([s.property.municipality,s.property.county].filter(Boolean).join(', '))}</p><div class="jj-focus-meta"><span class="pill">${s.eventDays !== null && s.eventDays >= 0 ? `${s.eventDays} days to public event` : 'No dated event'}</span><span class="pill">${s.verified?'Property verified':'Verification pending'}</span></div><p><strong>Next step:</strong> ${esc(s.next)}</p><button class="primary mini" type="button" data-jj-open="${esc(s.property.id)}">Open deal</button></article>`).join('') || '<div class="empty">No promoted Monmouth/Ocean deals yet. Review the Opportunity Inbox.</div>'}</div>
    <div class="jj-pipeline"><div class="card"><small>New signals</small><strong class="metric">${newSignals}</strong></div><div class="card"><small>Active deals</small><strong class="metric">${activeDeals}</strong></div><div class="card"><small>Underwritten</small><strong class="metric">${underwritten}</strong></div><div class="card"><small>BBS scoped</small><strong class="metric">${scoped}</strong></div><div class="card"><small>Investor-ready</small><strong class="metric">${investorReady}</strong></div></div>`
  view.prepend(panel)

  const changed = [...view.querySelectorAll('h3')].find((h) => /WHAT CHANGED TODAY|RECENT CHANGES/i.test(h.textContent))
  if (changed) setText(changed, 'RECENT CHANGES')
}

async function renderDealSummary() {
  const detail = document.querySelector('.property-detail')
  const propertyId = currentPropertyId()
  if (!detail || !propertyId || detail.querySelector(`[data-jj-summary-v2="${propertyId}"]`)) return
  const data = await loadData()
  const property = data.properties.find((p) => p.id === propertyId)
  if (!property) return
  const maps = { intel:oneBy(data.intelligence,'property_id'), deals:oneBy(data.deals,'property_id'), models:oneBy(data.models,'property_id'), rehab:oneBy(data.rehab,'property_id') }
  const s = statusFor(property,maps,data)
  const panel = document.createElement('section')
  panel.className = 'panel jj-deal-summary'
  panel.dataset.jjSummaryV2 = propertyId
  panel.innerHTML = `<div class="section-head"><div><h3>DEAL SUMMARY</h3><p class="sub">The decision-grade view. Detailed research remains below.</p></div><button class="secondary mini" type="button" data-jj-advanced-toggle>Show full research</button></div><div class="jj-summary-grid"><div class="jj-summary-cell"><small>Stage</small><strong>${esc(s.deal?.stage || (!s.verified?'Verification':'Deal review'))}</strong></div><div class="jj-summary-cell"><small>Public timing</small><strong>${s.eventDays !== null && s.eventDays >= 0 ? `${s.eventDays} days` : 'No dated event'}</strong></div><div class="jj-summary-cell"><small>Owner / contact</small><strong>${s.contactStarted?'In workflow':'Research required'}</strong></div><div class="jj-summary-cell"><small>Underwriting</small><strong>${s.modeled?'Modeled':'Not complete'}</strong><span class="tiny">${s.model?.arv ? `ARV ${money(s.model.arv)}` : 'ARV not set'}</span></div><div class="jj-summary-cell"><small>BBS rehab</small><strong>${s.rehabReady?money(s.rehab.expected_total):'Not scoped'}</strong></div></div><div class="jj-next-box"><strong>Next step:</strong> ${esc(s.next)}</div>`
  const quick = detail.querySelector('[data-jj-quick-actions]')
  if (quick) quick.insertAdjacentElement('afterend',panel)
  else detail.querySelector('.section-head')?.insertAdjacentElement('afterend',panel)

  // Hide technical panels by default without deleting them.
  detail.querySelectorAll(':scope > .panel').forEach((p) => {
    if (p === panel || p.hasAttribute('data-jj-action-center') || p.hasAttribute('data-jj-rehab-panel') || p.hasAttribute('data-jj-investor-memo') || p.hasAttribute('data-jj-value-capture')) return
    const title = p.querySelector('h3')?.textContent?.trim()?.toUpperCase() || ''
    if (['PROPERTY FACTS','RISK SCREEN','DECISION HEADER','DEAL RADAR','FORECLOSURE TIMELINE','SOURCE CONSENSUS','FORECLOSURE DETAIL — ORIGINAL SOURCE','EVIDENCE'].includes(title)) p.classList.add('jj-advanced-hidden')
  })
}

async function sync() {
  ensureStyles()
  simplifyNavigation()
  await injectSearch()
  await renderToday()
  await renderDealSummary()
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
  const toggle = event.target.closest('[data-jj-advanced-toggle]')
  if (toggle) {
    document.body.classList.toggle('jj-show-advanced')
    setText(toggle, document.body.classList.contains('jj-show-advanced') ? 'Hide full research' : 'Show full research')
  }
})