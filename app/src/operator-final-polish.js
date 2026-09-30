import { supabase } from './supabase.js'
import { operatorReadiness } from './operator-readiness.js'

const esc = (value = '') => String(value ?? '')
  .replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
  .replaceAll('"','&quot;').replaceAll("'",'&#039;')

const fmt = (value) => {
  if (!value) return '—'
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? '—' : new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',year:'numeric'}).format(d)
}

const label = (value = '') => String(value || '').replaceAll('_',' ').replace(/\b\w/g, (c) => c.toUpperCase())
const propertyId = () => document.querySelector('#refresh-intelligence[data-property-id]')?.dataset.propertyId || null

function ensureStyles() {
  if (document.querySelector('[data-jj-final-polish-style]')) return
  const style = document.createElement('style')
  style.dataset.jjFinalPolishStyle = 'true'
  style.textContent = `
    .jj-operator-header{border:1px solid rgba(98,176,255,.55)!important;background:linear-gradient(180deg,rgba(98,176,255,.10),var(--panel))!important;margin-bottom:16px}
    .jj-operator-grid{display:grid;grid-template-columns:1.25fr .8fr .8fr .8fr;gap:10px;margin-top:12px}
    .jj-operator-cell{border:1px solid var(--line);border-radius:9px;padding:12px;background:rgba(255,255,255,.025)}
    .jj-operator-cell small{display:block;color:var(--muted);margin-bottom:5px}.jj-operator-cell strong{line-height:1.35}
    .jj-operator-next{margin-top:12px;border-left:3px solid var(--accent);background:rgba(98,176,255,.08);padding:12px 14px;border-radius:8px}
    .jj-operator-missing{margin-top:10px;color:var(--muted);font-size:13px}
    .jj-operator-source{margin-top:10px;font-size:13px}.jj-operator-source a{font-weight:700}
    .jj-operator-stop{border-color:rgba(255,155,155,.55)!important}.jj-operator-go{border-color:rgba(81,207,102,.55)!important}
    body:not(.jj-show-advanced) .jj-dossier-research{display:none!important}
    @media(max-width:1000px){.jj-operator-grid{grid-template-columns:1fr 1fr}}@media(max-width:620px){.jj-operator-grid{grid-template-columns:1fr}}
  `
  document.head.appendChild(style)
}

function hideResearchNoise(detail) {
  for (const h of detail.querySelectorAll('h3')) {
    const text = h.textContent.trim().toUpperCase()
    if (text.includes('FULL PROPERTY DOSSIER') || text === 'LEAD EVIDENCE CHECKS' || text === 'DECISION HEADER' || text === 'DEAL RADAR' || text === 'SOURCE CONSENSUS') {
      const panel = h.closest('.panel')
      if (panel && !panel.classList.contains('jj-operator-header')) panel.classList.add('jj-dossier-research')
    }
  }
}

async function build() {
  ensureStyles()
  const detail = document.querySelector('.property-detail')
  const id = propertyId()
  if (!detail || !id) return
  hideResearchNoise(detail)
  if (detail.querySelector(`[data-jj-operator-final="${id}"]`)) return

  const [p,s,i,d,m,r] = await Promise.all([
    supabase.from('properties').select('id,address_line1,municipality,county,verification_status').eq('id',id).maybeSingle(),
    supabase.from('public_signals').select('id,property_id,signal_type,event_status,event_date,source_url,first_seen_at,last_seen_at,source_published_at,facts,review_status,material_change,acquisition_stage').eq('property_id',id).order('last_seen_at',{ascending:false}),
    supabase.from('property_intelligence').select('property_id,next_best_action,why_now,parcel_facts,market_facts').eq('property_id',id).maybeSingle(),
    supabase.from('deals').select('property_id,stage,status,next_action').eq('property_id',id).neq('status','Closed').maybeSingle(),
    supabase.from('acquisition_models').select('property_id,arv,assumed_purchase_price,underwriting_status').eq('property_id',id).maybeSingle(),
    supabase.from('rehab_estimates').select('property_id,expected_total,estimate_status').eq('property_id',id).maybeSingle(),
  ])
  if (!p.data) return

  const signals = s.data || []
  const intel = i.data || null
  const deal = d.data || null
  const model = m.data || null
  const rehab = r.data || null
  const facts = intel?.parcel_facts || {}
  const ownerVerified = Boolean(facts.owner_verified || facts.owner_name_verified || facts.current_owner_verified)
  const titleScreened = Boolean(facts.title_screened || facts.title_verified || facts.payoff_verified)
  const valueScreened = Number(model?.arv || facts.arv || facts.assessment || facts.sale_price || 0) > 0
  const rehabScreened = Number(rehab?.expected_total || facts.rehab_estimate || 0) > 0
  const ready = operatorReadiness(p.data,signals,{ownerVerified,titleScreened,valueScreened,rehabScreened})
  const signal = signals.find((x)=>x.event_date) || signals[0] || null
  const source = signals.find((x)=>x.source_url)?.source_url || null
  const lastChecked = signals.reduce((latest,x)=> !latest || new Date(x.last_seen_at||0)>new Date(latest||0) ? x.last_seen_at : latest,null)
  const missing = ready.unknowns.length ? ready.unknowns.join(' · ') : 'No core diligence fields currently flagged missing.'
  const next = deal?.next_action || intel?.next_best_action || ready.nextAction
  const statusClass = ready.underwriteReady ? 'jj-operator-go' : ready.actionable ? '' : 'jj-operator-stop'

  const panel = document.createElement('section')
  panel.className = `panel jj-operator-header ${statusClass}`
  panel.dataset.jjOperatorFinal = id
  panel.innerHTML = `
    <div class="section-head"><div><div class="eyebrow">OPERATOR DECISION</div><h3>${esc(ready.status)}</h3><p class="sub">The answer-first view. Full source research remains available under “Show full research.”</p></div></div>
    <div class="jj-operator-grid">
      <div class="jj-operator-cell"><small>Why this property is here</small><strong>${esc(signal ? `${label(signal.signal_type)} · ${signal.event_status || 'current public record'}` : 'No current acquisition signal')}</strong></div>
      <div class="jj-operator-cell"><small>Verified stage</small><strong>${esc(ready.foreclosureStage === 'UNVERIFIED' && signal ? label(signal.signal_type) : ready.foreclosureStage)}</strong></div>
      <div class="jj-operator-cell"><small>Event date</small><strong>${esc(fmt(signal?.event_date))}</strong></div>
      <div class="jj-operator-cell"><small>Evidence freshness</small><strong>${esc(fmt(lastChecked))}</strong><span class="tiny">${ready.officialEvidenceCount} fresh official record${ready.officialEvidenceCount===1?'':'s'}</span></div>
    </div>
    <div class="jj-operator-next"><strong>Do next:</strong> ${esc(next || ready.nextAction)}</div>
    <div class="jj-operator-missing"><strong>Still unknown:</strong> ${esc(missing)}</div>
    <div class="jj-operator-source">${source ? `<a href="${esc(source)}" target="_blank" rel="noreferrer">Open official evidence</a>` : '<strong>No official source link is currently attached.</strong>'} · Parcel ${esc(p.data.verification_status || 'Unverified')} · Municipal lien ${ready.municipal.lien ? 'verified' : 'not established'}</div>`

  const summary = detail.querySelector('[data-jj-summary-v3]')
  if (summary) summary.insertAdjacentElement('beforebegin',panel)
  else detail.querySelector('.section-head')?.insertAdjacentElement('afterend',panel)
  hideResearchNoise(detail)
}

const observer = new MutationObserver(()=>{ window.clearTimeout(window.__jjFinalPolishTimer); window.__jjFinalPolishTimer = window.setTimeout(build,60) })
observer.observe(document.documentElement,{childList:true,subtree:true})
window.addEventListener('load',build)
setInterval(build,1200)
