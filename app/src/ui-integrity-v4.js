import { supabase } from './supabase.js'

let queued = false
let running = false
let closedCache = null
let closedCacheAt = 0

const esc = (value = '') => String(value ?? '')
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;')
  .replaceAll("'", '&#039;')

const money = (value) => {
  if (value === null || value === undefined || value === '') return 'Not loaded'
  const n = Number(value)
  return Number.isFinite(n)
    ? new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(n)
    : 'Not loaded'
}

const pct = (value) => {
  if (value === null || value === undefined || value === '') return 'No comparison yet'
  const n = Number(value)
  if (!Number.isFinite(n)) return 'No comparison yet'
  return `${n > 0 ? '+' : ''}${n.toFixed(1)}%`
}

const safeUrl = (value) => {
  try {
    const u = new URL(String(value || ''))
    return ['http:', 'https:'].includes(u.protocol) ? u.href : null
  } catch {
    return null
  }
}

function dedupe(selector) {
  const nodes = [...document.querySelectorAll(selector)]
  nodes.slice(1).forEach((node) => node.remove())
}

function removeDuplicatePanels() {
  for (const selector of [
    '[data-jj-today-v3]',
    '[data-jj-late-stage]',
    '[data-jj-post-stage]',
    '[data-jj-inbox-v3]',
    '[data-jj-best-leads]',
    '[data-jj-market-stress]',
    '[data-jj-coverage]',
  ]) dedupe(selector)
}

function repairEmptyFirstOfferCopy() {
  const panel = document.querySelector('[data-jj-today-v3]')
  if (!panel || panel.querySelector('.jj-stage-card')) return
  const box = panel.querySelector('.jj-first-offer-rule')
  if (!box) return
  let html = box.innerHTML
  html = html.replace(
    'No first-offer signals are being ingested yet.',
    'No verified first-offer signals are available in this view right now.'
  )
  html = html.replace(
    'The current live Monmouth/Ocean inventory is auction-stage.',
    'Early-source coverage is still incomplete; do not infer that no early distress exists.'
  )
  if (box.innerHTML !== html) box.innerHTML = html
}

function repairSourceEdgeTruth() {
  const panel = [...document.querySelectorAll('.panel')]
    .find((node) => node.querySelector('h3')?.textContent?.trim()?.toUpperCase() === 'MEASURED SOURCE EDGE')
  if (!panel) return

  panel.querySelectorAll('tbody tr').forEach((row) => {
    const cells = row.querySelectorAll('td')
    if (cells.length < 6) return
    const cadence = cells[1]?.textContent?.trim()?.toLowerCase() || ''
    const latency = cells[4]
    const health = cells[5]

    if (cadence.includes('on_demand') || cadence.includes('on demand')) {
      const text = 'On-demand/backfill — not detection-speed evidence'
      if (latency.textContent.trim() !== text) latency.textContent = text
      if (health.textContent.trim() === 'Live') health.textContent = 'On demand'
    } else if (cadence.includes('bulk')) {
      const text = 'Bulk import — not detection-speed evidence'
      if (latency.textContent.trim() !== text) latency.textContent = text
      if (health.textContent.trim() === 'Live') health.textContent = 'Bulk'
    }
  })
}

async function loadClosedSales() {
  if (closedCache && Date.now() - closedCacheAt < 30000) return closedCache
  const { data, error } = await supabase.from('v_market_stress_closed_sales')
    .select('county,as_of_date,median_closed_price,closed_price_per_sqft,median_closed_price_yoy_pct,closed_price_per_sqft_yoy_pct,closed_sales_source_name,closed_sales_source_url')
    .in('county', ['Monmouth', 'Ocean'])
  if (error) throw error
  closedCache = data || []
  closedCacheAt = Date.now()
  return closedCache
}

async function repairClosedSales() {
  const panel = document.querySelector('[data-jj-market-stress]')
  if (!panel) return

  let rows
  try {
    rows = await loadClosedSales()
  } catch (error) {
    console.error('JJ closed-sale market metrics', error)
    return
  }

  for (const row of rows) {
    const card = [...panel.querySelectorAll('.jj-market-county')]
      .find((node) => node.querySelector('h4')?.textContent?.trim() === `${row.county} County`)
    if (!card) continue

    const stat = [...card.querySelectorAll('.jj-market-stat')]
      .find((node) => node.querySelector('small')?.textContent?.trim()?.startsWith('Closed-sale'))
    if (stat) {
      const desired = `<small>Closed-sale market</small><strong>${esc(money(row.median_closed_price))} median</strong><span>${esc(money(row.closed_price_per_sqft))} / sq ft</span><span>${esc(pct(row.median_closed_price_yoy_pct))} median price YoY · ${esc(pct(row.closed_price_per_sqft_yoy_pct))} $/sq ft YoY</span>`
      if (stat.innerHTML !== desired) stat.innerHTML = desired
    }

    const sourceUrl = safeUrl(row.closed_sales_source_url)
    const sourceWrap = card.querySelector('.jj-market-source')
    if (sourceUrl && sourceWrap && !sourceWrap.querySelector('[data-jj-closed-source]')) {
      const link = document.createElement('a')
      link.className = 'secondary mini'
      link.dataset.jjClosedSource = 'true'
      link.href = sourceUrl
      link.target = '_blank'
      link.rel = 'noreferrer'
      link.textContent = 'Closed-sales source'
      sourceWrap.appendChild(link)
    }
  }
}

async function repair() {
  removeDuplicatePanels()
  repairEmptyFirstOfferCopy()
  repairSourceEdgeTruth()
  await repairClosedSales()
  removeDuplicatePanels()
}

function scheduleRepair() {
  if (running) return
  if (queued) return
  queued = true
  queueMicrotask(async () => {
    queued = false
    running = true
    try { await repair() } finally { running = false }
  })
}

new MutationObserver(scheduleRepair).observe(document.documentElement, { childList: true, subtree: true })
setInterval(scheduleRepair, 1200)
scheduleRepair()
