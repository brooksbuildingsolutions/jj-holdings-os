import { supabase } from './supabase.js'

// Phase 5.2 — Decision Engine
// Replaces generic placeholder economics with property-specific, persisted underwriting.
// Same live facts power Daily Operator and Investor views.

const money = (value) => {
  const n = Number(value)
  if (!Number.isFinite(n)) return '—'
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(n)
}
const pct = (value) => Number.isFinite(Number(value)) ? `${Number(value).toFixed(1)}%` : '—'
const dt = (value) => {
  if (!value) return '—'
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? '—' : new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }).format(d)
}
const esc = (value = '') => String(value)
  .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;').replaceAll("'", '&#039;')
const num = (value) => {
  if (value === null || value === undefined || value === '') return 0
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
}
const currentPropertyId = () => document.querySelector('#refresh-intelligence[data-property-id]')?.dataset.propertyId || null
const headingPanel = (text) => [...document.querySelectorAll('.property-detail h3')]
  .find((h) => h.textContent.trim().toUpperCase() === text.toUpperCase())?.closest('.panel') || null
const asList = (value) => {
  if (Array.isArray(value)) return value.filter(Boolean)
  if (!value) return []
  if (typeof value === 'string') return [value]
  return Object.values(value).filter(Boolean).map(String)
}
const parsePublicSqftHint = (buildingDescription) => {
  const hits = String(buildingDescription || '').match(/\b(\d{3,5})\b/g) || []
  const candidates = hits.map(Number).filter((n) => n >= 400 && n <= 15000)
  return candidates.length ? candidates[candidates.length - 1] : null
}

const cache = new Map()
let sourceEdgeLoaded = false
let propertyLoadInFlight = false

function ensureStyles() {
  if (document.querySelector('[data-jj-deal-engine-styles]')) return
  const style = document.createElement('style')
  style.setAttribute('data-jj-deal-engine-styles', 'true')
  style.textContent = `
    [data-jj-deal-engine] { border: 1px solid rgba(77,171,247,.48); background: linear-gradient(180deg,rgba(26,65,104,.24),rgba(15,27,45,.18)); }
    .jj-modebar { display:flex; gap:10px; flex-wrap:wrap; align-items:center; margin:12px 0 18px; }
    .jj-truth-strip { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:10px; margin:12px 0; }
    .jj-truth-card { padding:12px; border-radius:10px; background:rgba(255,255,255,.04); border:1px solid rgba(255,255,255,.08); }
    .jj-truth-card small { display:block; opacity:.7; margin-bottom:5px; }
    .jj-truth-card strong { font-size:1.15rem; }
    .jj-alert { padding:12px 14px; border-radius:9px; background:rgba(255,190,70,.10); border-left:3px solid #ffbd45; margin:10px 0; }
    .jj-good { background:rgba(81,207,102,.09); border-left-color:#51cf66; }
    .jj-form-grid { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:10px; }
    .jj-form-grid label { display:flex; flex-direction:column; gap:5px; font-size:.85rem; }
    .jj-form-grid input,.jj-form-grid textarea,.jj-form-grid select,.jj-scope-table input { width:100%; box-sizing:border-box; }
    .jj-wide { grid-column:1/-1; }
    .jj-scope-table input { min-width:92px; }
    .jj-investor-memo { margin-top:18px; border:2px solid rgba(77,171,247,.55); }
    .jj-investor-memo[hidden] { display:none !important; }
    .jj-investor-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:14px; }
    .jj-investor-block { padding:14px; background:rgba(255,255,255,.035); border-radius:10px; }
    .jj-source-edge { border:1px solid rgba(77,171,247,.35); margin-bottom:18px; }
    .jj-status-bad { color:#ffbd45; font-weight:700; }
    .jj-status-good { color:#69db7c; font-weight:700; }
    .jj-muted { opacity:.72; }
    body.jj-investor-print .sidebar, body.jj-investor-print .topbar, body.jj-investor-print .notice, body.jj-investor-print .property-detail > *:not([data-jj-investor-memo]) { display:none !important; }
    body.jj-investor-print .main { margin:0 !important; width:100% !important; }
    @media (max-width:900px) { .jj-truth-strip,.jj-form-grid,.jj-investor-grid { grid-template-columns:1fr; } }
    @media print {
      body.jj-investor-print { background:white !important; color:black !important; }
      body.jj-investor-print [data-jj-investor-memo] { display:block !important; border:0 !important; color:black !important; background:white !important; }
      body.jj-investor-print button { display:none !important; }
    }
  `
  document.head.appendChild(style)
}

function relabelOperationalPriority() {
  document.querySelectorAll('.property-detail small, .property-detail th, #property-table th').forEach((el) => {
    const t = el.textContent.trim().toLowerCase()
    if (t === 'opportunity score') el.textContent = 'Operational priority'
  })
}

async function fetchPropertyBundle(propertyId) {
  if (cache.has(propertyId)) return cache.get(propertyId)
  const [propertyR, intelR, modelR, rehabR, signalsR, sourcesR, competitorR] = await Promise.all([
    supabase.from('properties').select('*').eq('id', propertyId).single(),
    supabase.from('property_intelligence').select('*').eq('property_id', propertyId).maybeSingle(),
    supabase.from('acquisition_models').select('*').eq('property_id', propertyId).maybeSingle(),
    supabase.from('rehab_estimates').select('*').eq('property_id', propertyId).maybeSingle(),
    supabase.from('public_signals').select('id,signal_type,event_status,event_date,source_url,source_published_at,first_seen_at,sheriff_number,case_number,facts').eq('property_id', propertyId).order('first_seen_at', { ascending: true }),
    supabase.from('source_records').select('id,source_type,source_org,source_url,verification_status,retrieved_at').eq('property_id', propertyId).order('retrieved_at', { ascending: false }),
    supabase.from('competitor_observations').select('*').eq('property_id', propertyId).order('observed_at', { ascending: true }),
  ])
  const rehab = rehabR.data || null
  let scopeItems = []
  if (rehab?.id) {
    const scopeR = await supabase.from('rehab_scope_items').select('*').eq('rehab_estimate_id', rehab.id).order('created_at')
    scopeItems = scopeR.data || []
  }
  const bundle = {
    property: propertyR.data,
    intelligence: intelR.data || null,
    model: modelR.data || null,
    rehab,
    scopeItems,
    signals: signalsR.data || [],
    sources: sourcesR.data || [],
    competitor: competitorR.data || [],
  }
  cache.set(propertyId, bundle)
  return bundle
}

function modelMath(model = {}) {
  const arv = num(model.arv)
  const purchase = num(model.assumed_purchase_price)
  const rehab = num(model.rehab)
  const nonPurchase = rehab + num(model.closing_costs) + num(model.financing_costs) + num(model.holding_costs) + num(model.taxes) + num(model.insurance) + num(model.sales_costs) + num(model.contingency)
  const totalCapital = purchase + nonPurchase
  const projectedProfit = arv && purchase ? arv - totalCapital : null
  const roi = projectedProfit !== null && totalCapital > 0 ? projectedProfit / totalCapital * 100 : null
  const margin = projectedProfit !== null && arv > 0 ? projectedProfit / arv * 100 : null
  const ceiling = arv ? arv - nonPurchase - num(model.target_profit) : null
  return { arv, purchase, rehab, nonPurchase, totalCapital, projectedProfit, roi, margin, ceiling }
}

function renderSmartComps(bundle) {
  const panel = headingPanel('Smart comps v1') || headingPanel('Smart Comps — Source-backed')
  if (!panel) return
  const comp = bundle.intelligence?.comp_analysis || {}
  const accepted = Array.isArray(comp.accepted_comps) ? comp.accepted_comps : []
  const rejected = Array.isArray(comp.rejected_examples) ? comp.rejected_examples : []
  const range = comp.public_sale_range || null
  panel.innerHTML = `
    <h3>SMART COMPS — SOURCE-BACKED</h3>
    <p class="sub">Only the backend comp screen can accept a comp. The UI no longer treats every nearby or same-town sale as comparable.</p>
    ${accepted.length ? `
      <div class="jj-truth-strip">
        <div class="jj-truth-card"><small>Accepted comps</small><strong>${accepted.length}</strong></div>
        <div class="jj-truth-card"><small>Confidence</small><strong>${esc(comp.confidence || 'Low')}</strong></div>
        <div class="jj-truth-card"><small>Median public sale</small><strong>${range ? money(range.median) : '—'}</strong></div>
        <div class="jj-truth-card"><small>Method</small><strong>${esc(comp.method_version || 'Current screen')}</strong></div>
      </div>
      <div class="table-wrap"><table><thead><tr><th>Comp</th><th>Sale</th><th>Distance</th><th>Similarity</th><th>Why accepted</th></tr></thead><tbody>
        ${accepted.map((c) => `<tr><td>${esc(c.PROP_LOC || c.address || '—')}</td><td>${money(c.SALE_PRICE || c.sale_price)}</td><td>${c.distance_miles ?? '—'} mi</td><td>${c.similarity_score ?? '—'}</td><td>${esc((c.similarity_reasons || []).join(', ') || 'Passed comp screen')}</td></tr>`).join('')}
      </tbody></table></div>
      ${rejected.length ? `<details style="margin-top:12px"><summary>Why other sales were rejected</summary><div class="table-wrap"><table><thead><tr><th>Sale</th><th>Price</th><th>Rejected because</th></tr></thead><tbody>${rejected.slice(0,10).map((c) => `<tr><td>${esc(c.PROP_LOC || '—')}</td><td>${money(c.SALE_PRICE)}</td><td>${esc((c.reject_reasons || []).join(', ') || 'Weaker match')}</td></tr>`).join('')}</tbody></table></div></details>` : ''}
    ` : `<div class="jj-alert"><strong>No accepted comp set yet.</strong> Do not present an ARV from the current data. Refresh intelligence or complete manual comp review.</div>`}
    <p class="sub">Public-record sale context is research support, not an appraisal. ARV must be entered explicitly in Underwriting with its basis.</p>`
}

function blankScopeRow(item = {}) {
  return `<tr data-jj-scope-row>
    <td><input data-scope="category" placeholder="e.g. Roof" value="${esc(item.category || '')}"></td>
    <td><input data-scope="description" placeholder="Property-specific scope" value="${esc(item.description || '')}"></td>
    <td><input data-scope="low" type="number" min="0" step="50" placeholder="Low" value="${num(item.cost_low) || ''}"></td>
    <td><input data-scope="expected" type="number" min="0" step="50" placeholder="Expected" value="${num(item.cost_expected) || ''}"></td>
    <td><input data-scope="heavy" type="number" min="0" step="50" placeholder="Heavy" value="${num(item.cost_heavy) || ''}"></td>
    <td><button type="button" class="secondary mini" data-jj-remove-scope>Remove</button></td>
  </tr>`
}

function rehabTotalsFromDom(panel) {
  const rows = [...panel.querySelectorAll('[data-jj-scope-row]')]
  const items = rows.map((row) => ({
    category: row.querySelector('[data-scope="category"]')?.value.trim() || '',
    description: row.querySelector('[data-scope="description"]')?.value.trim() || '',
    low: num(row.querySelector('[data-scope="low"]')?.value),
    expected: num(row.querySelector('[data-scope="expected"]')?.value),
    heavy: num(row.querySelector('[data-scope="heavy"]')?.value),
  })).filter((x) => x.category || x.description || x.low || x.expected || x.heavy)
  return {
    items,
    low: items.reduce((s, x) => s + x.low, 0),
    expected: items.reduce((s, x) => s + x.expected, 0),
    heavy: items.reduce((s, x) => s + x.heavy, 0),
  }
}

function updateRehabTotals(panel) {
  const t = rehabTotalsFromDom(panel)
  const target = panel.querySelector('[data-jj-rehab-totals]')
  if (target) target.innerHTML = `<strong>Property-specific range:</strong> ${money(t.low)} low · ${money(t.expected)} expected · ${money(t.heavy)} heavy`
}

function renderRehab(bundle) {
  const panel = headingPanel('BBS rehab placeholder') || headingPanel('BBS REHAB — PROPERTY-SPECIFIC')
  if (!panel) return
  const r = bundle.rehab
  const parcel = bundle.intelligence?.parcel_facts || {}
  const publicSqftHint = parsePublicSqftHint(parcel.building_description)
  const rows = bundle.scopeItems.length ? bundle.scopeItems.map(blankScopeRow).join('') : blankScopeRow()
  const status = r ? (r.estimate_status || 'Draft') : 'NOT SCOPED'
  panel.setAttribute('data-jj-rehab-panel', 'true')
  panel.innerHTML = `
    <h3>BBS REHAB — PROPERTY-SPECIFIC</h3>
    <p class="sub">No universal rehab number. Every dollar below belongs to this property and is saved as a traceable BBS scope.</p>
    <div class="jj-truth-strip">
      <div class="jj-truth-card"><small>Status</small><strong class="${r ? 'jj-status-good' : 'jj-status-bad'}">${esc(status)}</strong></div>
      <div class="jj-truth-card"><small>Expected rehab</small><strong>${r ? money(r.expected_total) : 'Not estimated'}</strong></div>
      <div class="jj-truth-card"><small>Confidence</small><strong>${r ? `${r.confidence || 0}/100` : '—'}</strong></div>
      <div class="jj-truth-card"><small>Site inspected</small><strong>${r?.site_inspected ? 'Yes' : 'No'}</strong></div>
    </div>
    <div class="jj-alert ${r ? 'jj-good' : ''}">${r ? 'Saved BBS scope is being used by underwriting.' : 'This property has no BBS estimate. JJ will not show the same canned rehab price as another house.'}</div>
    <p><strong>Public property context:</strong> ${esc(parcel.building_description || 'Building description unavailable')} · built ${esc(parcel.year_built || '—')} · ${esc(parcel.acreage || '—')} acres${publicSqftHint ? ` · description contains ${publicSqftHint.toLocaleString()} as a possible size hint (verify before using)` : ''}</p>
    <form data-jj-rehab-form>
      <div class="jj-form-grid" style="margin-bottom:12px">
        <label>Building sqft used in estimate<input name="building_sqft" type="number" min="0" value="${esc(r?.building_sqft || '')}" placeholder="Verify before entering"></label>
        <label>Scope basis<select name="scope_basis"><option value="Desktop / photos" ${r?.scope_basis === 'Desktop / photos' ? 'selected' : ''}>Desktop / photos</option><option value="Site inspection" ${r?.scope_basis === 'Site inspection' ? 'selected' : ''}>Site inspection</option><option value="Contractor takeoff" ${r?.scope_basis === 'Contractor takeoff' ? 'selected' : ''}>Contractor takeoff</option></select></label>
        <label style="justify-content:end"><span>Inspection</span><span><input name="site_inspected" type="checkbox" ${r?.site_inspected ? 'checked' : ''}> Site inspected</span></label>
      </div>
      <div class="table-wrap"><table class="jj-scope-table"><thead><tr><th>Scope</th><th>What this property needs</th><th>Low</th><th>Expected</th><th>Heavy</th><th></th></tr></thead><tbody data-jj-scope-body>${rows}</tbody></table></div>
      <div class="actions" style="margin-top:10px"><button type="button" class="secondary" data-jj-add-scope>Add scope item</button><button type="submit" class="primary">Save BBS rehab</button></div>
      <div data-jj-rehab-totals style="margin-top:12px"></div>
      <label style="display:block;margin-top:12px">Estimate notes<textarea name="notes" rows="3" placeholder="Condition, access, assumptions, exclusions">${esc(r?.notes || '')}</textarea></label>
      <div class="status" data-jj-rehab-status></div>
    </form>`
  updateRehabTotals(panel)
}

function renderUnderwriting(bundle) {
  const panel = headingPanel('Acquisition price ladder') || headingPanel('UNDERWRITING ENGINE')
  if (!panel) return
  const m = bundle.model || {}
  const rehabExpected = bundle.rehab?.expected_total ?? null
  const comp = bundle.intelligence?.comp_analysis || {}
  const range = comp.public_sale_range || null
  const math = modelMath({ ...m, rehab: m.rehab ?? rehabExpected ?? 0 })
  const modeled = num(m.arv) > 0 && num(m.assumed_purchase_price) > 0
  panel.setAttribute('data-jj-underwriting-panel', 'true')
  panel.innerHTML = `
    <h3>UNDERWRITING ENGINE</h3>
    <p class="sub">Investor economics are explicit assumptions, not guessed from tax assessment or an old deed sale.</p>
    <div class="jj-alert ${modeled ? 'jj-good' : ''}"><strong>${modeled ? 'MODELED' : 'NOT UNDERWRITTEN'}</strong> — ${modeled ? 'These numbers are saved for this property. Verify every assumption before presenting or committing capital.' : 'JJ will not invent ARV, purchase price, or profit. Enter and document the deal assumptions.'}</div>
    <p><strong>Comp reference only:</strong> ${range ? `${money(range.low)} – ${money(range.high)}; median ${money(range.median)}; ${esc(comp.confidence || 'Low')} confidence` : 'No accepted public comp range yet.'}</p>
    <form data-jj-underwriting-form class="jj-form-grid">
      <label>Assumed purchase price<input name="assumed_purchase_price" type="number" min="0" step="1000" value="${esc(m.assumed_purchase_price ?? '')}" placeholder="Required for modeled return"></label>
      <label>ARV<input name="arv" type="number" min="0" step="1000" value="${esc(m.arv ?? '')}" placeholder="Explicit assumption"></label>
      <label>Rehab<input name="rehab" type="number" min="0" step="500" value="${esc(m.rehab ?? rehabExpected ?? '')}" placeholder="From BBS scope"></label>
      <label>Closing costs<input name="closing_costs" type="number" min="0" step="500" value="${esc(m.closing_costs ?? '')}"></label>
      <label>Financing costs<input name="financing_costs" type="number" min="0" step="500" value="${esc(m.financing_costs ?? '')}"></label>
      <label>Holding costs<input name="holding_costs" type="number" min="0" step="500" value="${esc(m.holding_costs ?? '')}"></label>
      <label>Taxes during project<input name="taxes" type="number" min="0" step="500" value="${esc(m.taxes ?? '')}"></label>
      <label>Insurance<input name="insurance" type="number" min="0" step="500" value="${esc(m.insurance ?? '')}"></label>
      <label>Sales / exit costs<input name="sales_costs" type="number" min="0" step="500" value="${esc(m.sales_costs ?? '')}"></label>
      <label>Contingency<input name="contingency" type="number" min="0" step="500" value="${esc(m.contingency ?? '')}"></label>
      <label>Target profit<input name="target_profit" type="number" min="0" step="1000" value="${esc(m.target_profit ?? '')}"></label>
      <label>ARV basis<input name="arv_basis" value="${esc(m.arv_basis || '')}" placeholder="e.g. 4 accepted comps + broker review"></label>
      <label class="jj-wide">Assumptions / caveats<textarea name="assumptions_note" rows="3" placeholder="Financing terms, hold period, comp adjustments, exclusions">${esc(m.assumptions_note || '')}</textarea></label>
      <div class="jj-wide jj-truth-strip" data-jj-model-math>
        <div class="jj-truth-card"><small>Total project capital</small><strong>${modeled ? money(math.totalCapital) : '—'}</strong></div>
        <div class="jj-truth-card"><small>Projected profit</small><strong>${modeled ? money(math.projectedProfit) : '—'}</strong></div>
        <div class="jj-truth-card"><small>ROI on capital</small><strong>${modeled ? pct(math.roi) : '—'}</strong></div>
        <div class="jj-truth-card"><small>Acquisition ceiling</small><strong>${math.ceiling !== null ? money(math.ceiling) : '—'}</strong></div>
      </div>
      <div class="jj-wide actions"><button class="primary" type="submit">Save underwriting</button></div>
      <div class="jj-wide status" data-jj-underwriting-status></div>
    </form>`
}

function sourceEdgeFacts(bundle) {
  const signal = bundle.signals[0] || null
  const firstCompetitor = bundle.competitor[0] || null
  const official = signal?.source_published_at ? new Date(signal.source_published_at) : null
  const jjSeen = signal?.first_seen_at ? new Date(signal.first_seen_at) : null
  const competitor = firstCompetitor?.observed_at ? new Date(firstCompetitor.observed_at) : null
  const sourceLatencyMin = official && jjSeen ? Math.round((jjSeen - official) / 60000) : null
  const headStartHours = jjSeen && competitor ? (competitor - jjSeen) / 3600000 : null
  return { signal, firstCompetitor, sourceLatencyMin, headStartHours }
}

function renderInvestorMemo(bundle, container) {
  const m = bundle.model
  const r = bundle.rehab
  const intel = bundle.intelligence || {}
  const math = modelMath(m || {})
  const comp = intel.comp_analysis || {}
  const accepted = Array.isArray(comp.accepted_comps) ? comp.accepted_comps : []
  const edge = sourceEdgeFacts(bundle)
  const missing = asList(intel.missing_information)
  const kill = asList(intel.kill_factors)
  const modeled = m && num(m.arv) > 0 && num(m.assumed_purchase_price) > 0
  const rehabReady = r && num(r.expected_total) > 0
  container.innerHTML = `
    <div class="section-head"><div><h3>INVESTOR DEAL MEMO</h3><p class="sub">Same live deal file, stripped to decision-grade facts and assumptions.</p></div><div class="actions"><button class="secondary" type="button" data-jj-print-investor>Print / PDF</button><button class="secondary" type="button" data-jj-close-investor>Back to operator</button></div></div>
    <h2 style="margin-top:8px">${esc(bundle.property?.address_line1 || 'Property')} — ${esc(bundle.property?.municipality || '')}, ${esc(bundle.property?.county || '')}</h2>
    <div class="jj-investor-grid">
      <div class="jj-investor-block"><h4>Deal thesis / why it surfaced</h4><p>${esc(intel.why_now || 'No source-backed deal thesis completed yet.')}</p><p><strong>Operational priority:</strong> ${intel.opportunity_score ?? '—'}/100 <span class="jj-muted">(workflow priority, not investment quality)</span></p></div>
      <div class="jj-investor-block"><h4>Source edge</h4><p><strong>JJ first saw:</strong> ${dt(edge.signal?.first_seen_at)}<br><strong>Official published time:</strong> ${edge.signal?.source_published_at ? dt(edge.signal.source_published_at) : 'Not exposed by this source'}<br><strong>Measured competitor head start:</strong> ${edge.headStartHours === null ? 'Not measured yet' : `${edge.headStartHours.toFixed(1)} hours`}</p></div>
      <div class="jj-investor-block"><h4>Underwriting</h4>${modeled ? `<p><strong>Purchase:</strong> ${money(math.purchase)}<br><strong>ARV:</strong> ${money(math.arv)}<br><strong>Total capital:</strong> ${money(math.totalCapital)}<br><strong>Projected profit:</strong> ${money(math.projectedProfit)}<br><strong>ROI on capital:</strong> ${pct(math.roi)}<br><strong>Profit margin:</strong> ${pct(math.margin)}<br><strong>Acquisition ceiling for target profit:</strong> ${money(math.ceiling)}</p><p><strong>ARV basis:</strong> ${esc(m.arv_basis || 'Not documented')}</p>` : '<div class="jj-alert"><strong>NOT UNDERWRITTEN.</strong> No return figures should be presented yet.</div>'}</div>
      <div class="jj-investor-block"><h4>BBS rehab</h4>${rehabReady ? `<p><strong>Low / expected / heavy:</strong> ${money(r.low_total)} / ${money(r.expected_total)} / ${money(r.heavy_total)}<br><strong>Confidence:</strong> ${r.confidence}/100<br><strong>Site inspected:</strong> ${r.site_inspected ? 'Yes' : 'No'}<br><strong>Basis:</strong> ${esc(r.scope_basis || 'Not documented')}</p>` : '<div class="jj-alert"><strong>NOT SCOPED.</strong> No canned rehab number is being used.</div>'}</div>
      <div class="jj-investor-block"><h4>Valuation support</h4><p><strong>Accepted public comps:</strong> ${accepted.length}<br><strong>Comp confidence:</strong> ${esc(comp.confidence || 'Low')}<br><strong>Method:</strong> ${esc(comp.method_version || 'Not completed')}</p></div>
      <div class="jj-investor-block"><h4>Property / verification</h4><p><strong>Block / lot:</strong> ${esc([bundle.property?.block,bundle.property?.lot].filter(Boolean).join(' / ') || 'Not verified')}<br><strong>Parcel:</strong> ${esc(bundle.property?.verification_status || 'Unverified')}<br><strong>Title confidence:</strong> ${intel.title_confidence_score ?? 0}/100</p></div>
      <div class="jj-investor-block"><h4>Open risks / unknowns</h4>${missing.length ? `<ul>${missing.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '<p>No open-data gaps recorded.</p>'}</div>
      <div class="jj-investor-block"><h4>Kill factors</h4>${kill.length ? `<ul>${kill.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '<p>No kill factors recorded yet.</p>'}</div>
    </div>
    <div class="jj-investor-block" style="margin-top:14px"><h4>Next milestone</h4><p>${esc(intel.next_best_action || 'Complete the missing verification and underwriting steps before capital is committed.')}</p></div>`
}

function renderDecisionEngine(bundle) {
  const detail = document.querySelector('.property-detail')
  if (!detail) return
  relabelOperationalPriority()
  renderSmartComps(bundle)
  renderRehab(bundle)
  renderUnderwriting(bundle)

  let engine = detail.querySelector('[data-jj-deal-engine]')
  if (!engine) {
    engine = document.createElement('section')
    engine.className = 'panel'
    engine.setAttribute('data-jj-deal-engine', 'true')
    engine.style.marginTop = '18px'
    const top = detail.querySelector('.section-head')
    top?.insertAdjacentElement('afterend', engine)
  }
  const edge = sourceEdgeFacts(bundle)
  const modeled = bundle.model && num(bundle.model.arv)>0 && num(bundle.model.assumed_purchase_price)>0
  const rehabReady = bundle.rehab && num(bundle.rehab.expected_total)>0
  engine.innerHTML = `
    <div class="section-head"><div><h3>JJ DECISION ENGINE</h3><p class="sub">What JJ knows, what it does not know, and what must happen next.</p></div></div>
    <div class="jj-modebar"><button class="primary" type="button" data-jj-show-investor>Investor Mode</button><button class="secondary" type="button" data-jj-log-competitor>Log competitor appearance</button></div>
    <div class="jj-truth-strip">
      <div class="jj-truth-card"><small>Operational priority</small><strong>${bundle.intelligence?.opportunity_score ?? '—'}/100</strong></div>
      <div class="jj-truth-card"><small>Underwriting</small><strong class="${modeled?'jj-status-good':'jj-status-bad'}">${modeled?'MODELED':'NOT UNDERWRITTEN'}</strong></div>
      <div class="jj-truth-card"><small>BBS rehab</small><strong class="${rehabReady?'jj-status-good':'jj-status-bad'}">${rehabReady?money(bundle.rehab.expected_total):'NOT SCOPED'}</strong></div>
      <div class="jj-truth-card"><small>Measured Head Start</small><strong>${edge.headStartHours === null ? 'Not measured' : `${edge.headStartHours.toFixed(1)}h`}</strong></div>
    </div>
    <div class="jj-alert"><strong>Next move:</strong> ${esc(bundle.intelligence?.next_best_action || 'Complete the missing property verification and underwriting steps.')}</div>
    <p class="sub">JJ first seen: ${dt(edge.signal?.first_seen_at)} · Official publication time: ${edge.signal?.source_published_at ? dt(edge.signal.source_published_at) : 'not exposed'} · Source latency: ${edge.sourceLatencyMin === null ? 'not measurable yet' : `${edge.sourceLatencyMin} min`}.</p>`

  let memo = detail.querySelector('[data-jj-investor-memo]')
  if (!memo) {
    memo = document.createElement('section')
    memo.className = 'panel jj-investor-memo'
    memo.setAttribute('data-jj-investor-memo', 'true')
    memo.hidden = true
    engine.insertAdjacentElement('afterend', memo)
  }
  renderInvestorMemo(bundle, memo)
}

async function loadSourceEdgeCommandCenter() {
  if (sourceEdgeLoaded) return
  const changed = [...document.querySelectorAll('h3')].find((h) => h.textContent.trim().toUpperCase() === 'WHAT CHANGED TODAY')
  const anchor = changed?.closest('.panel')
  if (!anchor || document.querySelector('[data-jj-source-edge]')) return
  sourceEdgeLoaded = true
  const { data, error } = await supabase.from('v_source_edge_summary').select('*').order('records_seen', { ascending: false })
  if (error) { sourceEdgeLoaded = false; return }
  const target = (data || []).filter((r) => /Monmouth|Ocean/i.test(r.jurisdiction || r.display_name || '')).slice(0,6)
  const panel = document.createElement('section')
  panel.className = 'panel jj-source-edge'
  panel.setAttribute('data-jj-source-edge','true')
  panel.innerHTML = `
    <div class="section-head"><div><h3>MEASURED SOURCE EDGE</h3><p class="sub">This is the moat: direct-source coverage and measured speed. JJ does not claim a competitor advantage until timestamps prove it.</p></div></div>
    ${target.length ? `<div class="table-wrap"><table><thead><tr><th>Source</th><th>Cadence</th><th>Records</th><th>Linked</th><th>Measured latency</th><th>Health</th></tr></thead><tbody>${target.map((r) => `<tr><td>${esc(r.display_name)}</td><td>${r.automation_mode === 'poll' && r.poll_minutes ? `${r.poll_minutes} min` : esc(r.automation_mode || 'manual')}</td><td>${r.records_seen}</td><td>${r.linked_records}/${r.records_seen}</td><td>${r.latency_samples ? `${r.median_latency_minutes} min median (${r.latency_samples} samples)` : 'Not measurable yet'}</td><td>${r.last_error ? 'Error' : r.last_success_at ? 'Live' : 'Not checked'}</td></tr>`).join('')}</tbody></table></div>` : '<div class="jj-alert">Source-edge metrics are waiting for target-county samples.</div>'}`
  anchor.insertAdjacentElement('beforebegin', panel)
}

async function saveRehab(form) {
  const propertyId = currentPropertyId()
  const panel = form.closest('[data-jj-rehab-panel]')
  if (!propertyId || !panel) return
  const totals = rehabTotalsFromDom(panel)
  const status = panel.querySelector('[data-jj-rehab-status]')
  if (!totals.items.length) { if(status) status.textContent='Add at least one property-specific scope item.'; return }
  if (!totals.expected) { if(status) status.textContent='Enter an expected cost before saving.'; return }
  const completeRange = totals.items.every((x) => x.low>0 && x.expected>0 && x.heavy>0)
  const siteInspected = form.elements.site_inspected.checked
  const confidence = completeRange ? (siteInspected ? 85 : 65) : 40
  if (status) status.textContent='Saving property-specific BBS scope…'
  const estimatePayload = {
    property_id: propertyId,
    scope: { line_count: totals.items.length, method: 'property_specific_operator_scope_v1' },
    low_total: totals.low,
    expected_total: totals.expected,
    heavy_total: totals.heavy,
    materials_basis: 'Property-specific operator scope; material prices require line-item verification',
    labor_basis: 'BBS operator estimate / subcontract assumptions',
    confidence,
    notes: form.elements.notes.value.trim() || null,
    estimate_status: completeRange ? 'Scoped' : 'Draft',
    site_inspected: siteInspected,
    scope_basis: form.elements.scope_basis.value,
    building_sqft: form.elements.building_sqft.value ? num(form.elements.building_sqft.value) : null,
  }
  const saved = await supabase.from('rehab_estimates').upsert(estimatePayload,{onConflict:'owner_user_id,property_id'}).select('id').single()
  if (saved.error) { if(status) status.textContent=saved.error.message; return }
  await supabase.from('rehab_scope_items').delete().eq('rehab_estimate_id', saved.data.id)
  const rows = totals.items.map((x) => ({ rehab_estimate_id:saved.data.id, category:x.category || 'Other', description:x.description || null, cost_low:x.low, cost_expected:x.expected, cost_heavy:x.heavy, notes:'Direct property-specific cost range' }))
  const inserted = await supabase.from('rehab_scope_items').insert(rows)
  if (inserted.error) { if(status) status.textContent=inserted.error.message; return }
  await supabase.from('acquisition_models').update({ rehab: totals.expected }).eq('property_id', propertyId)
  await supabase.rpc('recompute_property_intelligence',{p_property_id:propertyId})
  cache.delete(propertyId)
  if(status) status.textContent='Saved. Underwriting now uses this property-specific rehab.'
  await refreshPropertyEngine(propertyId)
}

function updateModelMath(form) {
  const values = Object.fromEntries(new FormData(form).entries())
  const m = modelMath(values)
  const modeled = num(values.arv)>0 && num(values.assumed_purchase_price)>0
  const box = form.querySelector('[data-jj-model-math]')
  if (!box) return
  box.innerHTML = `
    <div class="jj-truth-card"><small>Total project capital</small><strong>${modeled?money(m.totalCapital):'—'}</strong></div>
    <div class="jj-truth-card"><small>Projected profit</small><strong>${modeled?money(m.projectedProfit):'—'}</strong></div>
    <div class="jj-truth-card"><small>ROI on capital</small><strong>${modeled?pct(m.roi):'—'}</strong></div>
    <div class="jj-truth-card"><small>Acquisition ceiling</small><strong>${m.ceiling!==null?money(m.ceiling):'—'}</strong></div>`
}

async function saveUnderwriting(form) {
  const propertyId = currentPropertyId()
  if (!propertyId) return
  const status = form.querySelector('[data-jj-underwriting-status]')
  const raw = Object.fromEntries(new FormData(form).entries())
  const arv = raw.arv ? num(raw.arv) : null
  const purchase = raw.assumed_purchase_price ? num(raw.assumed_purchase_price) : null
  const payload = {
    property_id:propertyId,
    assumed_purchase_price:purchase,
    arv,
    rehab:num(raw.rehab),closing_costs:num(raw.closing_costs),financing_costs:num(raw.financing_costs),holding_costs:num(raw.holding_costs),taxes:num(raw.taxes),insurance:num(raw.insurance),sales_costs:num(raw.sales_costs),contingency:num(raw.contingency),target_profit:num(raw.target_profit),
    arv_basis:raw.arv_basis.trim() || null,
    assumptions_note:raw.assumptions_note.trim() || null,
    underwriting_status:arv && purchase ? 'Modeled' : 'Incomplete',
  }
  const math = modelMath(payload)
  payload.price_ladder = { acquisition_ceiling:math.ceiling, total_project_capital:math.totalCapital, projected_profit:math.projectedProfit, roi_pct:math.roi, margin_pct:math.margin, method:'explicit_underwriting_v1' }
  if(status) status.textContent='Saving underwriting…'
  const saved = await supabase.from('acquisition_models').upsert(payload,{onConflict:'owner_user_id,property_id'})
  if(saved.error) { if(status) status.textContent=saved.error.message; return }
  await supabase.rpc('recompute_property_intelligence',{p_property_id:propertyId})
  cache.delete(propertyId)
  if(status) status.textContent=arv && purchase ? 'Saved. Investor Mode now uses these modeled assumptions.' : 'Saved as incomplete. JJ will not display modeled returns until ARV and purchase price are entered.'
  await refreshPropertyEngine(propertyId)
}

async function logCompetitor(propertyId) {
  const competitorName = window.prompt('Competitor/site observed (example: Foreclosure.com):','Foreclosure.com')
  if (!competitorName) return
  const observed = window.prompt('When did you first see this property there? Use local date/time like 2026-09-24 19:30:','')
  if (!observed) return
  const date = new Date(observed)
  if (Number.isNaN(date.getTime())) { window.alert('That date/time could not be read.'); return }
  const { error } = await supabase.from('competitor_observations').insert({ property_id:propertyId, competitor_name:competitorName.trim(), observed_at:date.toISOString() })
  if (error) { window.alert(error.message); return }
  cache.delete(propertyId)
  await refreshPropertyEngine(propertyId)
}

async function refreshPropertyEngine(propertyId) {
  cache.delete(propertyId)
  const bundle = await fetchPropertyBundle(propertyId)
  renderDecisionEngine(bundle)
}

async function sync() {
  ensureStyles()
  relabelOperationalPriority()
  loadSourceEdgeCommandCenter()
  const propertyId = currentPropertyId()
  if (!propertyId || propertyLoadInFlight) return
  const detail = document.querySelector('.property-detail')
  if (!detail) return
  if (detail.querySelector(`[data-jj-engine-property="${propertyId}"]`)) return
  propertyLoadInFlight = true
  try {
    const bundle = await fetchPropertyBundle(propertyId)
    renderDecisionEngine(bundle)
    detail.setAttribute('data-jj-engine-property',propertyId)
  } catch (error) {
    console.error('JJ Decision Engine:',error)
  } finally { propertyLoadInFlight=false }
}

const observer = new MutationObserver(() => queueMicrotask(sync))
observer.observe(document.documentElement,{childList:true,subtree:true})
sync()

document.addEventListener('input',(event) => {
  const rehabPanel = event.target.closest('[data-jj-rehab-panel]')
  if(rehabPanel) updateRehabTotals(rehabPanel)
  const modelForm = event.target.closest('[data-jj-underwriting-form]')
  if(modelForm) updateModelMath(modelForm)
})

document.addEventListener('submit',(event) => {
  const rehab = event.target.closest('[data-jj-rehab-form]')
  if(rehab){ event.preventDefault(); saveRehab(rehab); return }
  const underwriting = event.target.closest('[data-jj-underwriting-form]')
  if(underwriting){ event.preventDefault(); saveUnderwriting(underwriting) }
})

document.addEventListener('click',(event) => {
  const add = event.target.closest('[data-jj-add-scope]')
  if(add){ const body=add.closest('[data-jj-rehab-panel]')?.querySelector('[data-jj-scope-body]'); if(body) body.insertAdjacentHTML('beforeend',blankScopeRow()); return }
  const remove = event.target.closest('[data-jj-remove-scope]')
  if(remove){ const panel=remove.closest('[data-jj-rehab-panel]'); remove.closest('[data-jj-scope-row]')?.remove(); if(panel) updateRehabTotals(panel); return }
  const show = event.target.closest('[data-jj-show-investor]')
  if(show){ const memo=document.querySelector('[data-jj-investor-memo]'); if(memo){ memo.hidden=false; memo.scrollIntoView({behavior:'smooth',block:'start'}); } return }
  const close = event.target.closest('[data-jj-close-investor]')
  if(close){ const memo=document.querySelector('[data-jj-investor-memo]'); if(memo) memo.hidden=true; return }
  const print = event.target.closest('[data-jj-print-investor]')
  if(print){ document.body.classList.add('jj-investor-print'); window.print(); setTimeout(()=>document.body.classList.remove('jj-investor-print'),250); return }
  const log = event.target.closest('[data-jj-log-competitor]')
  if(log){ const pid=currentPropertyId(); if(pid) logCompetitor(pid); }
})
