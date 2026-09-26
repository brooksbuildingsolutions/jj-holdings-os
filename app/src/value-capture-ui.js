import { supabase } from './supabase.js'

const money = (value) => {
  const n = Number(value)
  if (!Number.isFinite(n)) return '—'
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(n)
}
const num = (value) => Number.isFinite(Number(value)) ? Number(value) : 0
const modeled = (value) => value !== null && value !== undefined && value !== ''
const esc = (value='') => String(value ?? '').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#039;')
const currentPropertyId = () => document.querySelector('#refresh-intelligence[data-property-id]')?.dataset.propertyId || null

const lifecycle = [
  'Signal detected',
  'Property verified',
  'Owner/contact research',
  'Offer / contract',
  'Capital committed',
  'Closed',
  'BBS rehab',
  'Disposition / listing',
  'Sold',
]

function inferLifecycleIndex(deal, property, intel, model, rehab) {
  let idx = 0
  if (property?.block && property?.lot) idx = Math.max(idx, 1)
  const stage = String(deal?.stage || '').toLowerCase()
  if (/contact|outreach/.test(stage)) idx = Math.max(idx, 2)
  if (/offer|contract|underwrite/.test(stage) || (model && num(model.assumed_purchase_price) > 0)) idx = Math.max(idx, 3)
  if (/fund|capital/.test(stage)) idx = Math.max(idx, 4)
  if (/closed|owned|acquired/.test(stage)) idx = Math.max(idx, 5)
  if (/rehab|renovat/.test(stage) || rehab?.site_inspected) idx = Math.max(idx, 6)
  if (/list|disposition|market/.test(stage)) idx = Math.max(idx, 7)
  if (/sold/.test(stage)) idx = 8
  if (num(intel?.title_confidence_score) < 70 && idx > 3) idx = 3
  return idx
}

function dealMath(model, rehab) {
  if (!model || !num(model.arv) || !num(model.assumed_purchase_price)) return null
  const rehabCost = num(rehab?.expected_total) || num(model.rehab)
  const other = ['closing_costs','financing_costs','holding_costs','taxes','insurance','sales_costs','contingency'].reduce((sum,key)=>sum+num(model[key]),0)
  const purchase = num(model.assumed_purchase_price)
  const arv = num(model.arv)
  const total = purchase + rehabCost + other
  const profit = arv - total
  return { purchase, arv, rehabCost, other, total, profit, roi: total ? profit/total*100 : null }
}

async function loadBundle(propertyId) {
  const [propertyR, dealR, intelR, modelR, rehabR, captureR] = await Promise.all([
    supabase.from('properties').select('*').eq('id', propertyId).single(),
    supabase.from('deals').select('*').eq('property_id', propertyId).order('updated_at',{ascending:false}).limit(1).maybeSingle(),
    supabase.from('property_intelligence').select('*').eq('property_id', propertyId).maybeSingle(),
    supabase.from('acquisition_models').select('*').eq('property_id', propertyId).maybeSingle(),
    supabase.from('rehab_estimates').select('*').eq('property_id', propertyId).order('updated_at',{ascending:false}).limit(1).maybeSingle(),
    supabase.from('deal_value_capture').select('*').eq('property_id', propertyId).maybeSingle(),
  ])
  return {
    property: propertyR.data,
    deal: dealR.data || null,
    intel: intelR.data || null,
    model: modelR.data || null,
    rehab: rehabR.data || null,
    capture: captureR.data || null,
  }
}

function ensureStyles() {
  if (document.querySelector('[data-jj-value-capture-styles]')) return
  const style = document.createElement('style')
  style.dataset.jjValueCaptureStyles = 'true'
  style.textContent = `
    .jj-life { display:grid; grid-template-columns:repeat(9,minmax(90px,1fr)); gap:6px; overflow:auto; padding-bottom:6px; }
    .jj-life-step { padding:9px 8px; border-radius:8px; border:1px solid rgba(255,255,255,.10); background:rgba(255,255,255,.025); min-width:90px; font-size:.76rem; }
    .jj-life-step.done { border-color:rgba(81,207,102,.55); background:rgba(81,207,102,.08); }
    .jj-life-step.current { border-color:#4dabf7; background:rgba(77,171,247,.15); font-weight:700; }
    .jj-capture-grid { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:10px; }
    .jj-capture-grid label { display:flex; flex-direction:column; gap:5px; }
    @media(max-width:900px){.jj-capture-grid{grid-template-columns:1fr}.jj-life{grid-template-columns:repeat(9,120px)}}
  `
  document.head.appendChild(style)
}

function render(bundle) {
  const detail = document.querySelector('.property-detail')
  if (!detail) return
  ensureStyles()
  const id = bundle.property?.id
  let panel = detail.querySelector('[data-jj-value-capture]')
  if (!panel) {
    panel = document.createElement('section')
    panel.className = 'panel'
    panel.dataset.jjValueCapture = id
    panel.style.marginTop = '18px'
    const engine = detail.querySelector('[data-jj-deal-engine]')
    if (engine) engine.insertAdjacentElement('afterend', panel)
    else detail.prepend(panel)
  }
  const current = inferLifecycleIndex(bundle.deal,bundle.property,bundle.intel,bundle.model,bundle.rehab)
  const dm = dealMath(bundle.model,bundle.rehab)
  const c = bundle.capture || {}
  const bbsGross = modeled(c.bbs_contract_revenue) && modeled(c.bbs_internal_cost) ? num(c.bbs_contract_revenue)-num(c.bbs_internal_cost) : null
  const otherRevenueModeled = [c.brokerage_revenue,c.financing_or_assignment_revenue,c.other_revenue].some(modeled)
  const otherBusinessRevenue = num(c.brokerage_revenue)+num(c.financing_or_assignment_revenue)+num(c.other_revenue)
  const enterpriseModeled = bbsGross !== null || otherRevenueModeled
  const enterpriseSide = (bbsGross ?? 0) + otherBusinessRevenue
  panel.innerHTML = `
    <div class="section-head"><div><h3>END-TO-END MONEY MAP</h3><p class="sub">JJ is not just a foreclosure list. This tracks the opportunity from first signal through acquisition, BBS execution and final sale.</p></div><span class="pill">${esc(lifecycle[current])}</span></div>
    <div class="jj-life">${lifecycle.map((step,i)=>`<div class="jj-life-step ${i<current?'done':i===current?'current':''}">${i+1}. ${esc(step)}</div>`).join('')}</div>
    <div class="grid-2" style="margin-top:14px">
      <div>
        <h4>Property-level deal economics</h4>
        ${dm ? `<div class="table-wrap"><table><tbody>
          <tr><th>Assumed purchase</th><td>${money(dm.purchase)}</td></tr>
          <tr><th>Expected BBS rehab</th><td>${money(dm.rehabCost)}</td></tr>
          <tr><th>Other modeled deal costs</th><td>${money(dm.other)}</td></tr>
          <tr><th>Total modeled capital</th><td>${money(dm.total)}</td></tr>
          <tr><th>ARV assumption</th><td>${money(dm.arv)}</td></tr>
          <tr><th>Modeled property profit</th><td><strong>${money(dm.profit)}</strong></td></tr>
          <tr><th>Modeled ROI</th><td>${dm.roi===null?'—':dm.roi.toFixed(1)+'%'}</td></tr>
        </tbody></table></div>` : `<div class="jj-alert"><strong>NOT UNDERWRITTEN.</strong> JJ will not show investor return until purchase price, ARV and deal costs are explicitly modeled.</div>`}
      </div>
      <div>
        <h4>JJ / BBS value-capture layers</h4>
        <p class="sub">Operator-only. These are business-side economics and are kept separate from the investor's property return so nothing is double-counted or hidden.</p>
        <form data-jj-capture-form class="jj-capture-grid">
          <label>BBS contract revenue<input name="bbs_contract_revenue" type="number" min="0" step="500" value="${esc(c.bbs_contract_revenue ?? '')}" placeholder="If BBS performs rehab"></label>
          <label>BBS internal cost<input name="bbs_internal_cost" type="number" min="0" step="500" value="${esc(c.bbs_internal_cost ?? '')}" placeholder="Labor + materials + subs"></label>
          <label>Brokerage / disposition revenue<input name="brokerage_revenue" type="number" min="0" step="250" value="${esc(c.brokerage_revenue ?? '')}" placeholder="Only if applicable"></label>
          <label>Assignment / financing revenue<input name="financing_or_assignment_revenue" type="number" min="0" step="250" value="${esc(c.financing_or_assignment_revenue ?? '')}"></label>
          <label>Other deal revenue<input name="other_revenue" type="number" min="0" step="250" value="${esc(c.other_revenue ?? '')}"></label>
          <label>Notes<input name="notes" value="${esc(c.notes ?? '')}" placeholder="Who earns what / why"></label>
          <div style="grid-column:1/-1" class="jj-truth-strip">
            <div class="jj-truth-card"><small>BBS gross profit</small><strong>${bbsGross===null?'Not modeled':money(bbsGross)}</strong></div>
            <div class="jj-truth-card"><small>Other business-side revenue</small><strong>${otherRevenueModeled?money(otherBusinessRevenue):'Not modeled'}</strong></div>
            <div class="jj-truth-card"><small>Total business-side value capture</small><strong>${enterpriseModeled?money(enterpriseSide):'Not modeled'}</strong></div>
            <div class="jj-truth-card"><small>Investor/property profit</small><strong>${dm?money(dm.profit):'Not modeled'}</strong></div>
          </div>
          <div style="grid-column:1/-1" class="actions"><button class="secondary" type="submit">Save value-capture assumptions</button></div>
          <div style="grid-column:1/-1" class="status" data-jj-capture-status></div>
        </form>
      </div>
    </div>
    <div class="jj-alert" style="margin-top:12px"><strong>Why this matters:</strong> national foreclosure sites mostly stop at finding a property. JJ is being built to measure where the opportunity came from, whether the property works, how BBS will execute it, how capital performs and where the business captures value through the entire lifecycle.</div>`

  const form = panel.querySelector('[data-jj-capture-form]')
  form?.addEventListener('submit', async (event) => {
    event.preventDefault()
    const status = panel.querySelector('[data-jj-capture-status]')
    status.textContent = 'Saving…'
    const data = Object.fromEntries(new FormData(form).entries())
    for (const key of ['bbs_contract_revenue','bbs_internal_cost','brokerage_revenue','financing_or_assignment_revenue','other_revenue']) data[key] = data[key] === '' ? null : Number(data[key])
    data.property_id = id
    data.deal_id = bundle.deal?.id || null
    const { error } = await supabase.from('deal_value_capture').upsert(data,{onConflict:'owner_user_id,property_id'})
    if (error) { status.textContent = error.message; return }
    status.textContent = 'Saved. Refreshing value map…'
    setTimeout(()=>window.location.reload(),300)
  })
}

let busy=false, active=null
async function run() {
  const pid=currentPropertyId()
  if(!pid||busy||active===pid)return
  busy=true
  try { const bundle=await loadBundle(pid); render(bundle); active=pid }
  catch(error){ console.error('JJ value capture',error) }
  finally{busy=false}
}

const observer=new MutationObserver(()=>queueMicrotask(run))
observer.observe(document.documentElement,{childList:true,subtree:true})
run()
