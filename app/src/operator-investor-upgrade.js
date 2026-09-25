import { supabase } from './supabase.js'

const money = (value) => {
  const number = Number(value)
  if (!Number.isFinite(number)) return 'Not modeled'
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(number)
}

const shortDate = (value) => {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

const daysUntil = (value) => {
  if (!value) return null
  const days = Math.ceil((new Date(value).getTime() - Date.now()) / 86400000)
  return Number.isFinite(days) ? days : null
}

const safeArray = (value) => Array.isArray(value) ? value : value ? [value] : []

const parseSqft = (intelligence = {}) => {
  const facts = intelligence.parcel_facts || {}
  const direct = Number(facts.building_sqft || facts.sqft || facts.square_feet || 0)
  if (direct >= 300 && direct <= 15000) return direct
  const desc = String(facts.building_description || '')
  const candidates = [...desc.matchAll(/\b(\d{3,5})\b/g)].map((match) => Number(match[1])).filter((n) => n >= 300 && n <= 15000)
  return candidates.length ? candidates[candidates.length - 1] : null
}

const rehabRates = {
  cosmetic: { low: 18, expected: 28, heavy: 38, label: 'Cosmetic / turnover' },
  moderate: { low: 35, expected: 55, heavy: 75, label: 'Moderate renovation' },
  heavy: { low: 65, expected: 90, heavy: 120, label: 'Heavy renovation' },
  gut: { low: 100, expected: 140, heavy: 190, label: 'Gut / major systems' },
}

const getHeading = (text) => [...document.querySelectorAll('h2,h3,h4')].find((node) => node.textContent.trim().toUpperCase() === text.toUpperCase())

const currentAddress = () => document.querySelector('.property-detail > .section-head h3')?.textContent?.trim() || ''

async function loadDealContext() {
  const address = currentAddress()
  if (!address) return null

  const { data: property } = await supabase.from('properties').select('*').eq('address_line1', address).maybeSingle()
  if (!property) return null

  const [intelResult, rehabResult, acquisitionResult, signalResult, sourceResult, dealResult] = await Promise.all([
    supabase.from('property_intelligence').select('*').eq('property_id', property.id).order('updated_at', { ascending: false }).limit(1).maybeSingle(),
    supabase.from('rehab_estimates').select('*').eq('property_id', property.id).order('updated_at', { ascending: false }).limit(1).maybeSingle(),
    supabase.from('acquisition_models').select('*').eq('property_id', property.id).order('updated_at', { ascending: false }).limit(1).maybeSingle(),
    supabase.from('public_signals').select('id,signal_type,event_status,event_date,source_url,first_seen_at,case_number,sheriff_number,facts').eq('property_id', property.id).order('first_seen_at', { ascending: true }),
    supabase.from('source_records').select('id,source_type,source_org,source_url,verification_status,retrieved_at').eq('property_id', property.id).order('retrieved_at', { ascending: false }),
    supabase.from('deals').select('*').eq('property_id', property.id).order('updated_at', { ascending: false }).limit(1).maybeSingle(),
  ])

  return {
    property,
    intelligence: intelResult.data || null,
    rehab: rehabResult.data || null,
    acquisition: acquisitionResult.data || null,
    signals: signalResult.data || [],
    sources: sourceResult.data || [],
    deal: dealResult.data || null,
  }
}

function readiness(context) {
  const intel = context.intelligence || {}
  const consensus = intel.source_consensus || {}
  const comps = intel.comp_analysis || {}
  const hasComps = Array.isArray(comps.accepted) ? comps.accepted.length > 0 : Object.keys(comps || {}).length > 0
  const linkedSignal = context.signals.length > 0
  const titleConfidence = Number(intel.title_confidence_score || 0)
  return [
    ['Official event linked', linkedSignal, linkedSignal ? `${context.signals.length} event(s)` : 'No linked event'],
    ['Parcel identity', Boolean(context.property.block && context.property.lot), context.property.block && context.property.lot ? `Block ${context.property.block} / Lot ${context.property.lot}` : 'Block / lot missing'],
    ['Comp support', hasComps, hasComps ? 'Comp analysis present' : 'No accepted comp set yet'],
    ['BBS rehab', Boolean(context.rehab && Number(context.rehab.expected_total) > 0), context.rehab ? `${money(context.rehab.expected_total)} · confidence ${context.rehab.confidence || 0}%` : 'Not scoped'],
    ['Underwriting', Boolean(context.acquisition && Number(context.acquisition.arv) > 0), context.acquisition ? `${context.acquisition.underwriting_status || 'Draft'} · ARV ${money(context.acquisition.arv)}` : 'Not underwritten'],
    ['Title / liens', titleConfidence >= 70, titleConfidence ? `${titleConfidence}% confidence` : 'Not verified'],
    ['Owner contact', false, 'Verified contact provider not connected'],
  ]
}

function nextStep(context) {
  const intel = context.intelligence || {}
  const comps = intel.comp_analysis || {}
  const hasComps = Array.isArray(comps.accepted) ? comps.accepted.length > 0 : Object.keys(comps || {}).length > 0
  if (!context.signals.length) return ['Verify event + parcel', 'The property is not tied to a current public event. Verify the official source before spending time on outreach.']
  if (!context.property.block || !context.property.lot) return ['Match parcel', 'Get block/lot and verify the exact parcel before underwriting.']
  if (!hasComps) return ['Build valuation', 'Refresh intelligence and build an accepted comp set before discussing purchase price.']
  if (!context.rehab) return ['Scope BBS rehab', 'Create a property-specific rehab range. Do not use a generic renovation number.']
  if (!context.acquisition) return ['Underwrite acquisition', 'Set ARV, rehab, carrying costs and target profit to produce a defensible acquisition ceiling.']
  if (Number(intel.title_confidence_score || 0) < 70) return ['Verify title / liens / payoff', 'Economics are not investor-ready until senior liens and payoff assumptions are verified.']
  return ['Owner/contact research', 'The deal file is ready for verified owner/contact research and a controlled outreach step.']
}

function replaceFakeRehab(context) {
  const heading = [...document.querySelectorAll('h3')].find((node) => node.textContent.toLowerCase().includes('bbs rehab placeholder'))
  const oldPanel = heading?.closest('.panel')
  if (!oldPanel || oldPanel.dataset.rehabReplaced === 'true') return
  oldPanel.dataset.rehabReplaced = 'true'

  const sqft = parseSqft(context.intelligence || {})
  const saved = context.rehab
  oldPanel.innerHTML = `
    <div class="section-head">
      <div><h3>BBS REHAB INTELLIGENCE</h3><p class="sub">Property-specific only. Generic identical rehab totals are intentionally disabled.</p></div>
      <span class="pill ${saved ? 'good' : 'warn'}">${saved ? 'SAVED ESTIMATE' : 'NOT YET SCOPED'}</span>
    </div>
    ${saved ? `
      <div class="metrics detail-metrics">
        <div class="card"><small>Low</small><strong class="metric">${money(saved.low_total)}</strong></div>
        <div class="card"><small>Expected</small><strong class="metric">${money(saved.expected_total)}</strong></div>
        <div class="card"><small>Heavy</small><strong class="metric">${money(saved.heavy_total)}</strong></div>
        <div class="card"><small>Confidence</small><strong class="metric">${saved.confidence || 0}%</strong><span class="metric-note">${saved.site_inspected ? 'Site inspected' : 'Pre-inspection'}</span></div>
      </div>
      <p><strong>Basis:</strong> ${saved.scope_basis || saved.notes || 'BBS operator estimate'} · ${saved.building_sqft ? `${saved.building_sqft} sf` : 'square footage not stored'}</p>
    ` : `
      <div class="notice" style="margin:12px 0">No investor-facing rehab number will be shown until JJ has a property-specific basis. ${sqft ? `Public property data suggests about <strong>${Math.round(sqft).toLocaleString()} sf</strong>; confirm it before relying on a per-square-foot planning range.` : 'Building square footage is not verified yet.'}</div>
      <div class="form-grid">
        <label>Building sqft<input id="jj-rehab-sqft" type="number" min="300" value="${sqft ? Math.round(sqft) : ''}" placeholder="Verify sqft"></label>
        <label>Condition assumption<select id="jj-rehab-condition">
          <option value="cosmetic">Cosmetic / turnover</option>
          <option value="moderate" selected>Moderate renovation</option>
          <option value="heavy">Heavy renovation</option>
          <option value="gut">Gut / major systems</option>
        </select></label>
        <label class="wide">Scope basis<input id="jj-rehab-basis" value="Pre-inspection planning range" placeholder="Inspection, photos, walkthrough, etc."></label>
      </div>
      <div id="jj-rehab-preview" class="notice" style="margin:12px 0">Enter/confirm square footage to calculate a planning range.</div>
      <div class="actions"><button class="primary" type="button" id="jj-save-rehab">Save property-specific rehab range</button></div>
      <p class="sub">Planning rates are editable assumptions, not BBS actual-cost history. Once inspected, replace this range with real scope quantities, subcontract quotes and BBS production costs.</p>
    `}
  `

  if (!saved) bindRehabForm(context)
}

function bindRehabForm(context) {
  const sqftInput = document.querySelector('#jj-rehab-sqft')
  const condition = document.querySelector('#jj-rehab-condition')
  const preview = document.querySelector('#jj-rehab-preview')
  const render = () => {
    const sqft = Number(sqftInput?.value || 0)
    const rate = rehabRates[condition?.value] || rehabRates.moderate
    if (!sqft) { if (preview) preview.textContent = 'Enter/confirm square footage to calculate a planning range.'; return }
    if (preview) preview.innerHTML = `<strong>${rate.label}:</strong> ${money(sqft * rate.low)} low · ${money(sqft * rate.expected)} expected · ${money(sqft * rate.heavy)} heavy <span class="tiny">(${rate.low}/${rate.expected}/${rate.heavy} per sf planning assumptions)</span>`
  }
  sqftInput?.addEventListener('input', render)
  condition?.addEventListener('change', render)
  render()

  document.querySelector('#jj-save-rehab')?.addEventListener('click', async (event) => {
    const sqft = Number(sqftInput?.value || 0)
    if (!sqft) return window.alert('Confirm building square footage first.')
    const rate = rehabRates[condition.value] || rehabRates.moderate
    const payload = {
      property_id: context.property.id,
      low_total: Math.round(sqft * rate.low),
      expected_total: Math.round(sqft * rate.expected),
      heavy_total: Math.round(sqft * rate.heavy),
      confidence: 25,
      site_inspected: false,
      building_sqft: sqft,
      estimate_status: 'Planning',
      scope_basis: document.querySelector('#jj-rehab-basis')?.value || 'Pre-inspection planning range',
      materials_basis: "Planning assumptions; replace with BBS actuals + observed material pricing",
      labor_basis: 'Planning assumptions; replace after BBS scope',
      notes: `${rate.label} using ${rate.low}/${rate.expected}/${rate.heavy} per-sf planning assumptions. Not an inspected estimate.`,
      scope: { condition: condition.value, planning_rates_per_sqft: rate },
    }
    event.currentTarget.disabled = true
    event.currentTarget.textContent = 'Saving…'
    const { error } = await supabase.from('rehab_estimates').insert(payload)
    if (error) { event.currentTarget.disabled = false; event.currentTarget.textContent = 'Save property-specific rehab range'; return window.alert(error.message) }
    window.location.reload()
  })
}

function injectDealReadiness(context) {
  const detail = document.querySelector('.property-detail')
  if (!detail || detail.querySelector('[data-jj-deal-readiness]')) return
  const [stepTitle, stepDetail] = nextStep(context)
  const rows = readiness(context)
  const panel = document.createElement('section')
  panel.className = 'panel'
  panel.dataset.jjDealReadiness = 'true'
  panel.style.marginTop = '18px'
  panel.innerHTML = `
    <div class="section-head"><div><h3>DEAL READINESS</h3><p class="sub">This is the execution checklist. Green means supported; yellow means the deal file is incomplete.</p></div><span class="pill warn">NEXT: ${stepTitle}</span></div>
    <div class="grid-2">
      <div class="table-wrap"><table><tbody>${rows.map(([label, ready, detail]) => `<tr><th>${label}</th><td><span class="pill ${ready ? 'good' : 'warn'}">${ready ? 'READY' : 'MISSING'}</span><div class="tiny">${detail}</div></td></tr>`).join('')}</tbody></table></div>
      <div><h4>Direct next step</h4><p><strong>${stepTitle}</strong></p><p>${stepDetail}</p><p class="sub">JJ should never jump to a phone call just because a distress record exists. The system first builds a verified property/deal file, then surfaces verified contact data when a provider is connected.</p></div>
    </div>`
  const head = detail.querySelector('.section-head')
  head?.insertAdjacentElement('afterend', panel)
}

function investorNumbers(context) {
  const a = context.acquisition
  const rehab = context.rehab
  if (!a) return { purchase: null, arv: null, rehab: rehab?.expected_total ?? null, other: null, totalCapital: null, profit: null }
  const purchase = Number(a.assumed_purchase_price ?? 0) || null
  const arv = Number(a.arv ?? 0) || null
  const rehabCost = Number(rehab?.expected_total ?? a.rehab ?? 0) || 0
  const other = ['closing_costs','financing_costs','holding_costs','taxes','insurance','sales_costs','contingency'].reduce((sum, key) => sum + Number(a[key] || 0), 0)
  return {
    purchase,
    arv,
    rehab: rehabCost || null,
    other,
    totalCapital: purchase ? purchase + rehabCost + other : null,
    profit: purchase && arv ? arv - purchase - rehabCost - other : null,
  }
}

function openInvestorMode(context) {
  document.querySelector('#jj-investor-overlay')?.remove()
  const intel = context.intelligence || {}
  const numbers = investorNumbers(context)
  const firstSignal = context.signals[0]
  const days = daysUntil(firstSignal?.event_date)
  const risks = safeArray(intel.kill_factors).concat(safeArray(intel.risk_flags)).filter(Boolean).slice(0, 5)
  const missing = safeArray(intel.missing_information).filter(Boolean).slice(0, 5)
  const readyCount = readiness(context).filter(([, ready]) => ready).length
  const readinessCount = readiness(context).length

  const overlay = document.createElement('div')
  overlay.id = 'jj-investor-overlay'
  overlay.style.cssText = 'position:fixed;inset:0;background:#08111f;z-index:9999;overflow:auto;padding:32px;color:#fff'
  overlay.innerHTML = `
    <div style="max-width:1100px;margin:0 auto">
      <div class="section-head"><div><div class="eyebrow">JJ HOLDINGS OS · INVESTOR MODE</div><h1 style="margin:6px 0">${context.property.address_line1}</h1><p>${[context.property.municipality, context.property.county, 'NJ'].filter(Boolean).join(', ')}</p></div><div class="actions"><button class="secondary" id="jj-print-investor">Print / PDF</button><button class="primary" id="jj-close-investor">Back to operator</button></div></div>
      <div class="notice" style="margin:18px 0">Investment assumptions are separated from verified facts. Missing data is shown as missing rather than filled with generic numbers.</div>
      <div class="metrics detail-metrics">
        <div class="card"><small>Assumed purchase</small><strong class="metric">${money(numbers.purchase)}</strong></div>
        <div class="card"><small>ARV assumption</small><strong class="metric">${money(numbers.arv)}</strong></div>
        <div class="card"><small>Expected rehab</small><strong class="metric">${money(numbers.rehab)}</strong></div>
        <div class="card"><small>Total modeled capital</small><strong class="metric">${money(numbers.totalCapital)}</strong></div>
        <div class="card"><small>Modeled profit</small><strong class="metric">${money(numbers.profit)}</strong></div>
        <div class="card"><small>Deal-file readiness</small><strong class="metric">${readyCount}/${readinessCount}</strong></div>
      </div>
      <div class="grid-2" style="margin-top:18px">
        <section class="panel"><h3>WHY THIS SURFACED</h3><p>${intel.why_now || firstSignal?.signal_type?.replaceAll('_',' ') || 'No current public-event explanation is stored.'}</p><p><strong>First detected by JJ:</strong> ${firstSignal?.first_seen_at ? new Date(firstSignal.first_seen_at).toLocaleString() : '—'}<br><strong>Event / sale date:</strong> ${shortDate(firstSignal?.event_date)}${days !== null ? ` · ${days} days` : ''}<br><strong>Status:</strong> ${firstSignal?.event_status || '—'}</p></section>
        <section class="panel"><h3>JJ EDGE</h3><p>Direct county/public-source monitoring + change history + parcel/comp/rehab/underwriting in one file.</p><p><strong>Source:</strong> ${context.sources[0]?.source_org || 'Official public source'}<br><strong>Head start vs competitor:</strong> Not measured yet — JJ will not claim an advantage until competitor observation data exists.</p></section>
      </div>
      <div class="grid-2" style="margin-top:18px">
        <section class="panel"><h3>BBS EXECUTION</h3>${context.rehab ? `<p><strong>${money(context.rehab.expected_total)}</strong> expected · ${money(context.rehab.low_total)}–${money(context.rehab.heavy_total)} range</p><p>${context.rehab.scope_basis || context.rehab.notes || 'Property-specific BBS estimate'}</p>` : '<p><strong>Rehab not yet modeled.</strong></p><p>No generic renovation figure is presented to investors. A property-specific BBS range is required.</p>'}</section>
        <section class="panel"><h3>CAPITAL + RETURN</h3><table><tbody><tr><th>Purchase</th><td>${money(numbers.purchase)}</td></tr><tr><th>Rehab</th><td>${money(numbers.rehab)}</td></tr><tr><th>Other modeled costs</th><td>${money(numbers.other)}</td></tr><tr><th>Total capital</th><td>${money(numbers.totalCapital)}</td></tr><tr><th>ARV</th><td>${money(numbers.arv)}</td></tr><tr><th>Modeled profit</th><td>${money(numbers.profit)}</td></tr></tbody></table></section>
      </div>
      <div class="grid-2" style="margin-top:18px">
        <section class="panel"><h3>WHAT COULD KILL IT</h3>${risks.length ? `<ul>${risks.map((item) => `<li>${typeof item === 'string' ? item : JSON.stringify(item)}</li>`).join('')}</ul>` : '<p>No deal-killer list has been verified yet.</p>'}</section>
        <section class="panel"><h3>WHAT IS STILL MISSING</h3>${missing.length ? `<ul>${missing.map((item) => `<li>${typeof item === 'string' ? item : JSON.stringify(item)}</li>`).join('')}</ul>` : '<p>Missing-information list is not populated yet.</p>'}</section>
      </div>
      <section class="panel" style="margin-top:18px"><h3>NEXT MILESTONE</h3><p><strong>${nextStep(context)[0]}</strong> — ${nextStep(context)[1]}</p></section>
    </div>`
  document.body.appendChild(overlay)
  document.querySelector('#jj-close-investor')?.addEventListener('click', () => overlay.remove())
  document.querySelector('#jj-print-investor')?.addEventListener('click', () => window.print())
}

function injectInvestorButton(context) {
  const actions = document.querySelector('.topbar .actions')
  if (!actions || actions.querySelector('#jj-investor-mode')) return
  const button = document.createElement('button')
  button.id = 'jj-investor-mode'
  button.className = 'primary'
  button.textContent = 'Investor Mode'
  button.addEventListener('click', () => openInvestorMode(context))
  actions.prepend(button)
}

let running = false
async function upgrade() {
  if (running || !document.querySelector('.property-detail')) return
  running = true
  try {
    const context = await loadDealContext()
    if (!context) return
    replaceFakeRehab(context)
    injectDealReadiness(context)
    injectInvestorButton(context)
  } finally {
    running = false
  }
}

const observer = new MutationObserver(() => { void upgrade() })
observer.observe(document.documentElement, { childList: true, subtree: true })
void upgrade()
