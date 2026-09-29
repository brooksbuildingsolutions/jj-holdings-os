import { supabase } from './supabase.js'

let marketCache = null
let marketCacheAt = 0
let marketLoading = null
let propertyLoading = null

const esc = (value = '') => String(value ?? '')
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;')
  .replaceAll("'", '&#039;')

const fmtDate = (value) => {
  if (!value) return 'Not loaded'
  const date = new Date(`${String(value).slice(0, 10)}T12:00:00`)
  return Number.isNaN(date.getTime())
    ? 'Not loaded'
    : new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric' }).format(date)
}

const money = (value) => {
  const number = Number(value)
  return Number.isFinite(number)
    ? new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(number)
    : 'Not loaded'
}

const numberText = (value) => {
  const number = Number(value)
  return Number.isFinite(number) ? new Intl.NumberFormat('en-US').format(number) : 'Not loaded'
}

const pct = (value) => {
  const number = Number(value)
  if (!Number.isFinite(number)) return 'No comparison yet'
  const sign = number > 0 ? '+' : ''
  return `${sign}${number.toFixed(1)}%`
}

const safeUrl = (value) => {
  try {
    const url = new URL(String(value || ''))
    return ['http:', 'https:'].includes(url.protocol) ? url.toString() : null
  } catch {
    return null
  }
}

function ensureStyles() {
  if (document.querySelector('[data-jj-market-stress-styles]')) return
  const style = document.createElement('style')
  style.dataset.jjMarketStressStyles = 'true'
  style.textContent = `
    .jj-market-stress { border-color:rgba(233,190,103,.5); background:linear-gradient(180deg,rgba(233,190,103,.08),var(--panel)); }
    .jj-market-head { display:flex; justify-content:space-between; gap:12px; align-items:flex-start; flex-wrap:wrap; }
    .jj-market-head h3 { margin:0 0 4px; }
    .jj-market-rule { margin-top:12px; padding:11px 13px; border-left:3px solid #e9be67; background:rgba(233,190,103,.07); border-radius:8px; line-height:1.45; }
    .jj-market-counties { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:12px; margin-top:14px; }
    .jj-market-county { border:1px solid var(--line); border-radius:11px; padding:14px; background:rgba(255,255,255,.025); }
    .jj-market-county h4 { margin:0 0 3px; font-size:17px; }
    .jj-market-period { color:var(--muted); font-size:12px; margin-bottom:10px; }
    .jj-market-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px; }
    .jj-market-stat { border:1px solid var(--line); border-radius:9px; padding:9px 10px; min-height:72px; }
    .jj-market-stat small { display:block; color:var(--muted); margin-bottom:5px; }
    .jj-market-stat strong { display:block; font-size:18px; line-height:1.15; }
    .jj-market-stat span { display:block; color:var(--muted); font-size:11px; margin-top:4px; }
    .jj-market-source { margin-top:10px; display:flex; gap:8px; align-items:center; flex-wrap:wrap; }
    .jj-arv-stress { border-color:rgba(233,190,103,.5); }
    .jj-arv-cards { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:8px; margin-top:10px; }
    .jj-arv-card { border:1px solid var(--line); border-radius:9px; padding:11px; }
    .jj-arv-card small { display:block; color:var(--muted); margin-bottom:5px; }
    .jj-arv-card strong { font-size:20px; }
    @media(max-width:900px){.jj-market-counties{grid-template-columns:1fr}.jj-market-grid{grid-template-columns:1fr 1fr}.jj-arv-cards{grid-template-columns:1fr 1fr}}
    @media(max-width:560px){.jj-market-grid,.jj-arv-cards{grid-template-columns:1fr}}
  `
  document.head.appendChild(style)
}

async function loadMarket(force = false) {
  if (!force && marketCache && Date.now() - marketCacheAt < 30000) return marketCache
  if (marketLoading) return marketLoading

  marketLoading = supabase.from('v_market_stress_dashboard')
    .select('county,current_as_of_date,previous_as_of_date,active_inventory,previous_active_inventory,active_inventory_change_pct,price_reductions,previous_price_reductions,price_reductions_change_pct,median_days_on_market,previous_median_days_on_market,median_days_on_market_change_pct,median_closed_price,median_closed_price_change_pct,closed_price_per_sqft,closed_price_per_sqft_change_pct,median_list_price,previous_median_list_price,median_list_price_change_pct,lis_pendens_captured_30d,lis_pendens_feed_live,foreclosure_start_signals_30d,foreclosure_notice_feed_live,sheriff_sale_pipeline,new_sheriff_signals_30d,previous_new_sheriff_signals_30d,sheriff_feed_live,source_name,source_url,source_note,trend_status')
    .in('county', ['Monmouth', 'Ocean'])
    .then((result) => {
      if (result.error) throw result.error
      marketCache = result.data || []
      marketCacheAt = Date.now()
      marketLoading = null
      return marketCache
    })
    .catch((error) => {
      marketLoading = null
      throw error
    })

  return marketLoading
}

function metric(label, value, change = null, note = '') {
  return `<div class="jj-market-stat"><small>${esc(label)}</small><strong>${esc(value)}</strong>${change ? `<span>${esc(change)}</span>` : ''}${note ? `<span>${esc(note)}</span>` : ''}</div>`
}

function countyCard(row) {
  const source = safeUrl(row.source_url)
  const currentPeriod = fmtDate(row.current_as_of_date)
  const previousPeriod = fmtDate(row.previous_as_of_date)
  const lisValue = row.lis_pendens_feed_live ? numberText(row.lis_pendens_captured_30d) : 'Not automated yet'
  const lisNote = row.lis_pendens_feed_live
    ? 'Captured in the last 30 days'
    : 'County-clerk/court capture is still manual; zero is not treated as zero filings.'
  const startValue = row.foreclosure_notice_feed_live ? numberText(row.foreclosure_start_signals_30d) : 'Coverage incomplete'
  const startNote = row.foreclosure_notice_feed_live ? 'Captured foreclosure start/notice signals, 30d' : 'No verified automated notice/start feed.'
  const sheriffValue = row.sheriff_feed_live ? numberText(row.sheriff_sale_pipeline) : 'Feed unavailable'
  const sheriffNote = row.sheriff_feed_live ? `${numberText(row.new_sheriff_signals_30d)} new sheriff signals captured in 30d` : 'Do not rely on pipeline count.'

  return `<article class="jj-market-county">
    <h4>${esc(row.county)} County</h4>
    <div class="jj-market-period">Market comparison: ${esc(currentPeriod)} vs ${esc(previousPeriod)}</div>
    <div class="jj-market-grid">
      ${metric('Lis pendens', lisValue, null, lisNote)}
      ${metric('Foreclosure start / notice', startValue, null, startNote)}
      ${metric('Active sheriff-sale pipeline', sheriffValue, null, sheriffNote)}
      ${metric('Active inventory', numberText(row.active_inventory), `${pct(row.active_inventory_change_pct)} vs prior period`)}
      ${metric('Price reductions', numberText(row.price_reductions), `${pct(row.price_reductions_change_pct)} vs prior period`)}
      ${metric('Median days on market', numberText(row.median_days_on_market), `${pct(row.median_days_on_market_change_pct)} vs prior period`)}
      ${metric('Median listing price', money(row.median_list_price), `${pct(row.median_list_price_change_pct)} vs prior period`)}
      ${metric('Closed-sale price / $ per sq ft', row.median_closed_price ? money(row.median_closed_price) : 'Not loaded', row.median_closed_price ? `${pct(row.median_closed_price_change_pct)} vs prior period` : null, row.median_closed_price ? '' : 'Intentionally blank until a verified closed-sales source is connected.')}
    </div>
    <div class="jj-market-source">
      <span class="pill ${row.trend_status === 'TREND_READY' ? 'good' : 'warn'}">${esc(String(row.trend_status || 'BUILDING_BASELINE').replaceAll('_', ' '))}</span>
      ${source ? `<a class="secondary mini" href="${esc(source)}" target="_blank" rel="noreferrer">Market source</a>` : ''}
    </div>
  </article>`
}

function commandAnchor() {
  const best = document.querySelector('[data-jj-best-leads]')
  if (best) return { node: best, position: 'afterend' }
  const heading = [...document.querySelectorAll('.panel h3')]
    .find((node) => node.textContent.trim().toUpperCase() === 'WHAT CHANGED TODAY')
  return heading ? { node: heading.closest('.panel'), position: 'beforebegin' } : null
}

async function mountMarket(force = false) {
  if (!force && document.querySelector('[data-jj-market-stress]')) return
  const anchor = commandAnchor()
  if (!anchor?.node) return
  ensureStyles()

  try {
    const rows = await loadMarket(force)
    const currentAnchor = commandAnchor()
    if (!currentAnchor?.node) return
    document.querySelector('[data-jj-market-stress]')?.remove()

    const panel = document.createElement('section')
    panel.className = 'panel jj-market-stress'
    panel.dataset.jjMarketStress = 'true'
    panel.innerHTML = `
      <div class="jj-market-head">
        <div>
          <h3>MARKET STRESS WATCH — MONMOUTH + OCEAN</h3>
          <p class="sub">Distress and market weakening are tracked together. This is a market-condition screen, not a profit ranking or an instruction to buy.</p>
        </div>
        <button class="secondary mini" type="button" data-jj-market-refresh>Refresh</button>
      </div>
      <div class="jj-market-rule"><strong>Sequence to watch:</strong> distress ↑ + inventory ↑ + price cuts ↑ + days on market ↑ + closed prices ↓. When several move together, JJ should tighten acquisition assumptions and stress ARV harder before investor capital is committed.</div>
      <div class="jj-market-counties">${rows.length ? rows.sort((a,b) => String(a.county).localeCompare(String(b.county))).map(countyCard).join('') : '<div class="empty">Market-stress data is unavailable.</div>'}</div>
      <p class="sub" style="margin-top:10px">A foreclosure or lis pendens signal is not proof of equity or a viable acquisition. Title, liens, payoff, seller authority/willingness, rehab, legal gates and comp-backed ARV still have to pass.</p>
    `
    currentAnchor.node.insertAdjacentElement(currentAnchor.position, panel)
  } catch (error) {
    console.error('JJ market stress', error)
  }
}

const currentPropertyId = () => document.querySelector('#refresh-intelligence[data-property-id]')?.dataset.propertyId || null

async function mountPropertyStress() {
  const propertyId = currentPropertyId()
  const detail = document.querySelector('.property-detail')
  if (!propertyId || !detail) return
  if (detail.querySelector(`[data-jj-arv-stress="${CSS.escape(propertyId)}"]`)) return
  if (propertyLoading === propertyId) return

  propertyLoading = propertyId
  ensureStyles()
  try {
    const result = await supabase.from('v_property_downside_arv')
      .select('property_id,current_arv,arv_basis,underwriting_status,downside_arv_10,downside_arv_15,downside_arv_20,stress_test_status')
      .eq('property_id', propertyId)
      .maybeSingle()
    if (result.error) throw result.error
    if (currentPropertyId() !== propertyId || !document.querySelector('.property-detail')) return

    detail.querySelectorAll('[data-jj-arv-stress]').forEach((node) => node.remove())
    const row = result.data || { stress_test_status: 'ARV_MISSING' }
    const panel = document.createElement('section')
    panel.className = 'panel jj-arv-stress'
    panel.dataset.jjArvStress = propertyId

    if (row.stress_test_status !== 'READY') {
      panel.innerHTML = `<h3>DOWNSIDE ARV STRESS TEST</h3><div class="jj-market-rule"><strong>Withheld — ${esc(String(row.stress_test_status || 'ARV_MISSING').replaceAll('_',' '))}.</strong> JJ will not manufacture a downside value from assessment data or loose nearby sales. Save a comp-backed ARV, its basis and completed underwriting status first.</div>`
    } else {
      panel.innerHTML = `
        <h3>DOWNSIDE ARV STRESS TEST</h3>
        <p class="sub">Comp-backed ARV sensitivity only. These are stress scenarios, not forecasts.</p>
        <div class="jj-arv-cards">
          <div class="jj-arv-card"><small>Current ARV</small><strong>${esc(money(row.current_arv))}</strong></div>
          <div class="jj-arv-card"><small>ARV if -10%</small><strong>${esc(money(row.downside_arv_10))}</strong></div>
          <div class="jj-arv-card"><small>ARV if -15%</small><strong>${esc(money(row.downside_arv_15))}</strong></div>
          <div class="jj-arv-card"><small>ARV if -20%</small><strong>${esc(money(row.downside_arv_20))}</strong></div>
        </div>
        <div class="jj-market-rule"><strong>Deal check:</strong> if the economics only work at the current/highest ARV, flag the deal for tighter acquisition pricing or further diligence before committing capital.</div>
        <p class="sub">ARV basis: ${esc(row.arv_basis || 'Not recorded')} · Underwriting: ${esc(row.underwriting_status || 'Unknown')}</p>
      `
    }

    const evidence = detail.querySelector('[data-jj-evidence-check]')
    if (evidence) evidence.insertAdjacentElement('afterend', panel)
    else detail.insertAdjacentElement('afterbegin', panel)
  } catch (error) {
    console.error('JJ downside ARV', error)
  } finally {
    if (propertyLoading === propertyId) propertyLoading = null
  }
}

document.addEventListener('click', async (event) => {
  const refresh = event.target.closest('[data-jj-market-refresh]')
  if (!refresh) return
  refresh.disabled = true
  refresh.textContent = 'Refreshing…'
  marketCache = null
  marketCacheAt = 0
  await mountMarket(true)
})

let queued = false
const mountAll = () => {
  if (queued) return
  queued = true
  queueMicrotask(async () => {
    queued = false
    await Promise.all([mountMarket(false), mountPropertyStress()])
  })
}

new MutationObserver(mountAll).observe(document.documentElement, { childList: true, subtree: true })
setInterval(mountAll, 1500)
mountAll()
