import { supabase } from './supabase.js'

const esc = (value = '') => String(value)
  .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;').replaceAll("'", '&#039;')
const money = (value) => Number.isFinite(Number(value)) ? new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0}).format(Number(value)) : '—'
const asNumber = (value) => { const n = Number(value); return Number.isFinite(n) ? n : null }
const firstDate = (...values) => { for (const value of values) { if (!value) continue; const d = new Date(value); if (!Number.isNaN(d.getTime())) return d } return null }
const yearsSince = (date) => date ? Math.max(0,(Date.now()-date.getTime())/31557600000) : null
const clamp = (n,min,max) => Math.max(min,Math.min(max,n))
const getCurrentPropertyId = () => document.querySelector('#refresh-intelligence[data-property-id]')?.dataset.propertyId || null

function scoreSignals(signals = []) {
  const normalized = signals.map((s) => `${s.signal_type || ''} ${s.event_status || ''}`.toLowerCase())
  let score = 0
  if (normalized.some((x) => /lis pendens|foreclosure|sheriff/.test(x))) score += 12
  if (normalized.some((x) => /tax sale|tax delin|municipal lien/.test(x))) score += 4
  if (normalized.some((x) => /vacan|occupancy|abandon/.test(x))) score += 2
  if (normalized.some((x) => /code|violation|utility|water|sewer/.test(x))) score += 2
  return clamp(score,0,20)
}
function recencyScore(signals = []) {
  const dates = signals.map((s)=>firstDate(s.event_date,s.source_published_at,s.first_seen_at)).filter(Boolean).sort((a,b)=>b-a)
  if (!dates.length) return 0
  const days = (Date.now()-dates[0].getTime())/86400000
  if (days<=7) return 10
  if (days<=30) return 8
  if (days<=90) return 5
  if (days<=180) return 3
  return 1
}
function ownershipScore(years) {
  if (years === null) return 0
  if (years>=25) return 20
  if (years>=15) return 17
  if (years>=10) return 13
  if (years>=5) return 7
  return 2
}
function equityScore(pct) {
  if (pct === null) return 0
  if (pct>=60) return 35
  if (pct>=45) return 30
  if (pct>=30) return 22
  if (pct>=15) return 12
  if (pct>0) return 5
  return 0
}
function evidenceScore(sources = []) { return clamp(sources.filter((s)=>String(s.verification_status||'').toLowerCase()==='verified').length,0,5) }
function repairScore(intel = {}) {
  const risk=[...(Array.isArray(intel.risk_flags)?intel.risk_flags:[]),...Object.values(intel.risk_screen||{}).filter((x)=>typeof x==='string')].join(' ').toLowerCase()
  if (/major|structural|fire|mold|water damage|unsafe|rehab/.test(risk)) return 10
  if (/repair|deferred|condition|violation/.test(risk)) return 6
  return 0
}
function classify(score,equity,distress) {
  if (equity===null) return 'VERIFY EQUITY FIRST'
  if (score>=75 && distress>=8) return 'PRIORITY RESEARCH'
  if (score>=55) return 'STRONG WATCH'
  if (score>=35) return 'WATCH'
  return 'LOW CURRENT PRIORITY'
}

async function loadBundle(propertyId) {
  const [propertyR,intelR,signalsR,sourcesR,profileR,radarR] = await Promise.all([
    supabase.from('properties').select('*').eq('id',propertyId).single(),
    supabase.from('property_intelligence').select('*').eq('property_id',propertyId).maybeSingle(),
    supabase.from('public_signals').select('signal_type,event_status,event_date,source_published_at,first_seen_at').eq('property_id',propertyId),
    supabase.from('source_records').select('verification_status,source_type,source_org,retrieved_at').eq('property_id',propertyId),
    supabase.from('property_signal_profiles').select('*').eq('property_id',propertyId).maybeSingle(),
    supabase.from('v_head_start_radar').select('*').eq('property_id',propertyId).maybeSingle(),
  ])
  return { property:propertyR.data||{}, intel:intelR.data||{}, signals:signalsR.data||[], sources:sourcesR.data||[], profile:profileR.data||null, radar:radarR.data||null }
}

function injectStyles() {
  if (document.querySelector('[data-jj-servicer-styles]')) return
  const style=document.createElement('style'); style.dataset.jjServicerStyles='true'
  style.textContent=`
    .jj-servicer-layer{margin:16px 0;padding:16px;border:1px solid rgba(99,179,237,.5);border-radius:12px;background:linear-gradient(180deg,rgba(24,72,112,.27),rgba(10,24,40,.25))}
    .jj-servicer-grid{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:10px;margin:12px 0}.jj-servicer-card{padding:11px;border:1px solid rgba(255,255,255,.09);border-radius:9px;background:rgba(255,255,255,.035)}.jj-servicer-card small{display:block;opacity:.68;margin-bottom:4px}.jj-servicer-card strong{font-size:1.08rem}
    .jj-servicer-tag{display:inline-block;padding:5px 8px;border-radius:999px;background:rgba(99,179,237,.13);border:1px solid rgba(99,179,237,.35);font-weight:700;font-size:.78rem}.jj-servicer-warning{padding:10px 12px;border-left:3px solid #ffbd45;background:rgba(255,189,69,.08);margin-top:10px}
    .jj-signal-form{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:9px;margin-top:14px}.jj-signal-form label{display:flex;flex-direction:column;gap:4px;font-size:.78rem}.jj-signal-form input,.jj-signal-form select,.jj-signal-form textarea{width:100%;box-sizing:border-box}.jj-span-2{grid-column:span 2}.jj-span-all{grid-column:1/-1}
    @media(max-width:900px){.jj-servicer-grid,.jj-signal-form{grid-template-columns:1fr 1fr}}@media(max-width:600px){.jj-servicer-grid,.jj-signal-form{grid-template-columns:1fr}}
  `
  document.head.appendChild(style)
}

function render(container,bundle) {
  const p=bundle.profile||{}
  const equity=p.estimated_equity_pct===null||p.estimated_equity_pct===undefined ? null : asNumber(p.estimated_equity_pct)
  const years=yearsSince(firstDate(p.last_deed_date))
  const distress=scoreSignals(bundle.signals)
  const localScore=clamp(equityScore(equity)+ownershipScore(years)+distress+recencyScore(bundle.signals)+repairScore(bundle.intel)+evidenceScore(bundle.sources),0,100)
  const score=asNumber(bundle.radar?.head_start_score) ?? localScore
  const status=bundle.radar?.head_start_status || classify(score,equity,distress)
  const equityText=equity===null?'Unverified':`${equity.toFixed(0)}%`
  const ownershipText=years===null?'Unknown':`${years.toFixed(1)} yr`
  container.innerHTML=`
    <div class="jj-servicer-layer" data-jj-servicer-layer data-property-id="${esc(bundle.property.id)}">
      <div style="display:flex;justify-content:space-between;gap:12px;align-items:center;flex-wrap:wrap">
        <div><h3 style="margin:0">HEAD START — EARLY SIGNAL + EQUITY RADAR</h3><p class="sub" style="margin:5px 0 0">Ranks independently sourced public/authorized signals before a property reaches late-stage REO. Equity is weighted highest; ownership length is supporting evidence only.</p></div><span class="jj-servicer-tag">${esc(status)}</span>
      </div>
      <div class="jj-servicer-grid">
        <div class="jj-servicer-card"><small>Head Start score</small><strong>${score}/100</strong></div>
        <div class="jj-servicer-card"><small>Estimated equity</small><strong>${esc(equityText)}</strong></div>
        <div class="jj-servicer-card"><small>Estimated equity $</small><strong>${money(p.estimated_equity)}</strong></div>
        <div class="jj-servicer-card"><small>Ownership length</small><strong>${esc(ownershipText)}</strong></div>
        <div class="jj-servicer-card"><small>Distress evidence</small><strong>${distress}/20</strong></div>
      </div>
      <div class="jj-servicer-grid">
        <div class="jj-servicer-card"><small>Current value</small><strong>${money(p.current_value_estimate)}</strong></div>
        <div class="jj-servicer-card"><small>Mortgage est.</small><strong>${money(p.estimated_mortgage_balance)}</strong></div>
        <div class="jj-servicer-card"><small>Other liens est.</small><strong>${money(p.estimated_other_liens)}</strong></div>
        <div class="jj-servicer-card"><small>Tax status</small><strong>${esc(p.tax_delinquency_status||'Unknown')}</strong></div>
        <div class="jj-servicer-card"><small>Vacancy/code</small><strong>${esc(`${p.vacancy_status||'Unknown'} / ${p.code_status||'Unknown'}`)}</strong></div>
      </div>
      ${equity===null?'<div class="jj-servicer-warning"><strong>Verify equity before prioritizing this property.</strong> Add value, mortgage/refinance, and lien evidence below. A decades-old purchase alone is not enough.</div>':''}
      <details style="margin-top:12px" ${equity===null?'open':''}><summary><strong>Update deed / mortgage / lien profile</strong></summary>
        <form class="jj-signal-form" data-jj-signal-form>
          <label>Last deed date<input name="last_deed_date" type="date" value="${esc(p.last_deed_date||'')}"></label>
          <label>Last deed price<input name="last_deed_price" type="number" min="0" step="100" value="${esc(p.last_deed_price??'')}"></label>
          <label>Current value estimate<input name="current_value_estimate" type="number" min="0" step="100" value="${esc(p.current_value_estimate??'')}"></label>
          <label>Value basis<input name="current_value_basis" placeholder="Comp review / appraisal / assessed context" value="${esc(p.current_value_basis||'')}"></label>
          <label>Mortgage balance estimate<input name="estimated_mortgage_balance" type="number" min="0" step="100" value="${esc(p.estimated_mortgage_balance??'')}"></label>
          <label>Mortgage basis<input name="mortgage_balance_basis" placeholder="Recorded mortgage + amortization / payoff" value="${esc(p.mortgage_balance_basis||'')}"></label>
          <label>Other liens estimate<input name="estimated_other_liens" type="number" min="0" step="100" value="${esc(p.estimated_other_liens??'')}"></label>
          <label>Lien basis<input name="other_liens_basis" placeholder="Tax / judgment / municipal" value="${esc(p.other_liens_basis||'')}"></label>
          <label>Latest mortgage recorded<input name="latest_mortgage_recorded_at" type="date" value="${esc(p.latest_mortgage_recorded_at||'')}"></label>
          <label>Latest refinance recorded<input name="latest_refinance_recorded_at" type="date" value="${esc(p.latest_refinance_recorded_at||'')}"></label>
          <label>Tax delinquency<select name="tax_delinquency_status"><option>${esc(p.tax_delinquency_status||'Unknown')}</option><option>Unknown</option><option>Current</option><option>Delinquent</option><option>Tax sale signal</option></select></label>
          <label>Vacancy<select name="vacancy_status"><option>${esc(p.vacancy_status||'Unknown')}</option><option>Unknown</option><option>Occupied</option><option>Possible vacancy</option><option>Verified vacant</option></select></label>
          <label>Code status<select name="code_status"><option>${esc(p.code_status||'Unknown')}</option><option>Unknown</option><option>Clear</option><option>Open issue</option><option>Multiple issues</option></select></label>
          <label>Title review<select name="title_review_status"><option>${esc(p.title_review_status||'Not reviewed')}</option><option>Not reviewed</option><option>Researching</option><option>Reviewed</option><option>Clear</option><option>Issue found</option></select></label>
          <label>Data confidence<input name="data_confidence" type="number" min="0" max="100" value="${esc(p.data_confidence??0)}"></label>
          <label class="jj-span-all">Source notes<textarea name="source_notes" rows="2" placeholder="Record source, instrument/date, assumptions, and anything still unverified">${esc(p.source_notes||'')}</textarea></label>
          <div class="jj-span-all"><button type="submit">Save Head Start profile</button> <span data-jj-save-status class="sub"></span></div>
        </form>
      </details>
      <div class="jj-servicer-warning"><strong>Separation rule:</strong> BBS/First Allegiance work-order information is not an acquisition lead source. JJ Holdings must support this profile with independently obtained public or authorized data.</div>
    </div>`

  const form=container.querySelector('[data-jj-signal-form]')
  form?.addEventListener('submit',async(event)=>{
    event.preventDefault()
    const statusEl=form.querySelector('[data-jj-save-status]'); statusEl.textContent='Saving…'
    const fd=new FormData(form)
    const nullableNumber=(name)=>{const raw=fd.get(name); return raw===''?null:Number(raw)}
    const nullableText=(name)=>{const raw=String(fd.get(name)||'').trim(); return raw||null}
    const payload={
      property_id:bundle.property.id,
      last_deed_date:nullableText('last_deed_date'), last_deed_price:nullableNumber('last_deed_price'),
      current_value_estimate:nullableNumber('current_value_estimate'), current_value_basis:nullableText('current_value_basis'),
      estimated_mortgage_balance:nullableNumber('estimated_mortgage_balance'), mortgage_balance_basis:nullableText('mortgage_balance_basis'),
      estimated_other_liens:nullableNumber('estimated_other_liens'), other_liens_basis:nullableText('other_liens_basis'),
      latest_mortgage_recorded_at:nullableText('latest_mortgage_recorded_at'), latest_refinance_recorded_at:nullableText('latest_refinance_recorded_at'),
      tax_delinquency_status:fd.get('tax_delinquency_status')||'Unknown', vacancy_status:fd.get('vacancy_status')||'Unknown', code_status:fd.get('code_status')||'Unknown', title_review_status:fd.get('title_review_status')||'Not reviewed',
      data_confidence:clamp(Number(fd.get('data_confidence')||0),0,100), source_notes:nullableText('source_notes'), updated_at:new Date().toISOString(),
    }
    const { error }=await supabase.from('property_signal_profiles').upsert(payload,{onConflict:'owner_user_id,property_id'})
    if (error) { statusEl.textContent=`Save failed: ${error.message}`; return }
    statusEl.textContent='Saved.'; lastPropertyId=null; setTimeout(refresh,150)
  })
}

let lastPropertyId=null, inFlight=false
async function refresh() {
  const id=getCurrentPropertyId(); if (!id||inFlight) return
  const host=document.querySelector('.property-detail'); if (!host) return
  if (id===lastPropertyId && host.querySelector('[data-jj-servicer-layer]')) return
  inFlight=true
  try {
    const bundle=await loadBundle(id)
    let mount=host.querySelector('[data-jj-servicer-mount]')
    if (!mount) { mount=document.createElement('section'); mount.dataset.jjServicerMount='true'; const firstPanel=host.querySelector('.panel'); if(firstPanel) firstPanel.insertAdjacentElement('afterend',mount); else host.prepend(mount) }
    render(mount,bundle); lastPropertyId=id
  } catch(error) { console.warn('JJ Head Start intelligence layer:',error) } finally { inFlight=false }
}

injectStyles()
const observer=new MutationObserver(()=>queueMicrotask(refresh))
observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['data-property-id']})
refresh()
