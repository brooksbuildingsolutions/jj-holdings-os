import { supabase } from './supabase.js'

const TARGET = new Set(['MONMOUTH','OCEAN'])
let snapshot = null
let snapshotAt = 0
let loading = null
let rendering = false

const esc = (value='') => String(value ?? '')
  .replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
  .replaceAll('"','&quot;').replaceAll("'",'&#039;')

const money = (value) => {
  if (value === null || value === undefined || value === '') return 'Not set'
  const n = Number(value)
  return Number.isFinite(n) ? new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0}).format(n) : 'Not set'
}

const shortDate = (value) => {
  if (!value) return 'No date'
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? 'No date' : new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',year:'numeric'}).format(d)
}

const dateTime = (value) => {
  if (!value) return 'Never'
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? 'Never' : new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}).format(d)
}

const daysUntil = (value) => {
  if (!value) return null
  const n = Math.ceil((new Date(value).getTime()-Date.now())/86400000)
  return Number.isFinite(n) ? n : null
}

const stageOrder = { FIRST_OFFER:1, LATE_PRE_SALE:2, POST_FORECLOSURE:3, SUPPORTING:0 }
const stageLabel = (stage) => stage === 'FIRST_OFFER' ? 'Early opportunity' : stage === 'LATE_PRE_SALE' ? 'Late / auction stage' : stage === 'POST_FORECLOSURE' ? 'Post-foreclosure' : 'Research only'
const stageClass = (stage) => stage === 'FIRST_OFFER' ? 'good' : stage === 'LATE_PRE_SALE' ? 'warn' : stage === 'POST_FORECLOSURE' ? 'bad' : ''
const label = (value='') => String(value || '').replaceAll('_',' ').replace(/\b\w/g,(c)=>c.toUpperCase())
const targetCounty = (value) => TARGET.has(String(value || '').trim().toUpperCase())

function one(list,key,value) { return list.find((row)=>row?.[key] === value) || null }
function many(list,key,value) { return list.filter((row)=>row?.[key] === value) }

function strongestSignal(signals=[]) {
  return [...signals].sort((a,b)=>{
    const stage = (stageOrder[b.acquisition_stage]||0)-(stageOrder[a.acquisition_stage]||0)
    if (stage) return stage
    const aDate = new Date(a.event_date || a.source_published_at || '2999-01-01').getTime()
    const bDate = new Date(b.event_date || b.source_published_at || '2999-01-01').getTime()
    return aDate-bDate
  })[0] || null
}

async function safe(builder) {
  try { const r = await builder(); return {data:r.data||[],error:r.error||null} }
  catch (error) { return {data:[],error} }
}

async function load(force=false) {
  if (!force && snapshot && Date.now()-snapshotAt < 30000) return snapshot
  if (loading) return loading
  loading = (async()=>{
    const [p,i,d,t,s,m,r,prof,c,cp,cm,lg,ready,feeds] = await Promise.all([
      safe(()=>supabase.from('properties').select('id,address_line1,municipality,county,state,zip,block,lot,property_type,verification_status,created_at')),
      safe(()=>supabase.from('property_intelligence').select('*')),
      safe(()=>supabase.from('deals').select('*').neq('status','Closed')),
      safe(()=>supabase.from('tasks').select('*').neq('status','Done')),
      safe(()=>supabase.from('v_acquisition_signal_stage').select('id,property_id,address_line1,municipality,county,signal_type,event_status,event_date,source_url,source_published_at,first_seen_at,last_seen_at,acquisition_stage,acquisition_stage_label,is_first_offer_window,stage_action,case_number,sheriff_number').in('county',['Monmouth','Ocean']).order('first_seen_at',{ascending:false}).limit(2000)),
      safe(()=>supabase.from('acquisition_models').select('*')),
      safe(()=>supabase.from('rehab_estimates').select('*')),
      safe(()=>supabase.from('property_signal_profiles').select('*')),
      safe(()=>supabase.from('property_contacts').select('*')),
      safe(()=>supabase.from('capital_partners').select('*').eq('active',true)),
      safe(()=>supabase.from('deal_capital_matches').select('*')),
      safe(()=>supabase.from('deal_legal_gates').select('*')),
      safe(()=>supabase.from('v_first_offer_source_readiness').select('*').maybeSingle()),
      safe(()=>supabase.from('source_feeds').select('id,display_name,source_type,automation_mode,last_success_at,last_error,enabled').eq('enabled',true)),
    ])
    snapshot = {
      properties:p.data||[], intelligence:i.data||[], deals:d.data||[], tasks:t.data||[], signals:s.data||[], models:m.data||[], rehab:r.data||[], profiles:prof.data||[], contacts:c.data||[], capitalPartners:cp.data||[], capitalMatches:cm.data||[], legalGates:lg.data||[], readiness:Array.isArray(ready.data)?ready.data[0]:(ready.data||null), feeds:feeds.data||[],
      errors:[p,i,d,t,s,m,r,prof,c,cp,cm,lg,ready,feeds].map(x=>x.error?.message).filter(Boolean)
    }
    snapshotAt = Date.now(); loading = null; return snapshot
  })().catch((error)=>{ console.error('JJ v6 load',error); loading=null; return snapshot || {properties:[],intelligence:[],deals:[],tasks:[],signals:[],models:[],rehab:[],profiles:[],contacts:[],capitalPartners:[],capitalMatches:[],legalGates:[],readiness:null,feeds:[],errors:[error.message]} })
  return loading
}

function stateFor(data, property) {
  const signals = many(data.signals,'property_id',property.id)
  const signal = strongestSignal(signals)
  const intel = one(data.intelligence,'property_id',property.id)
  const deal = one(data.deals,'property_id',property.id)
  const model = one(data.models,'property_id',property.id)
  const rehab = one(data.rehab,'property_id',property.id)
  const profile = one(data.profiles,'property_id',property.id)
  const contacts = many(data.contacts,'property_id',property.id)
  const verifiedContact = contacts.find((x)=>x.verification_status==='Verified' && !x.do_not_contact) || null
  const capitalMatches = deal ? many(data.capitalMatches,'deal_id',deal.id) : []
  const committedCapital = capitalMatches.find((x)=>x.match_status==='Committed' && x.proof_status==='Verified') || null
  const legal = deal ? one(data.legalGates,'deal_id',deal.id) : null
  const stage = signal?.acquisition_stage || 'SUPPORTING'
  const parcelVerified = property.verification_status === 'Verified'
  const activeSignal = parcelVerified && ['FIRST_OFFER','LATE_PRE_SALE'].includes(stage)
  const value = Number(profile?.current_value_estimate || model?.arv || intel?.parcel_facts?.assessment || 0) || null
  const equity = profile?.estimated_equity === null || profile?.estimated_equity === undefined ? null : Number(profile.estimated_equity)
  const equityPct = profile?.estimated_equity_pct === null || profile?.estimated_equity_pct === undefined ? null : Number(profile.estimated_equity_pct)
  const titleReady = Boolean(legal?.title_reviewed || /reviewed|verified|clear/i.test(profile?.title_review_status || ''))
  const underwritten = Boolean(model && Number(model.arv||0)>0 && Number(model.assumed_purchase_price||0)>0)
  const rehabReady = Boolean(rehab && Number(rehab.expected_total||0)>0)
  const due = daysUntil(signal?.event_date)
  let next = deal?.next_action || intel?.next_best_action || signal?.stage_action || 'Review the official signal and verify the property.'
  if (!parcelVerified) next = 'Verify the parcel match before spending field time.'
  else if (!activeSignal) next = 'Confirm a current acquisition signal before outreach or field work.'
  else if (!verifiedContact) next = 'Verify current owner / mailing information and title-payoff path.'
  else if (!titleReady) next = 'Screen title, liens and payoff before setting an offer.'
  else if (!rehabReady) next = 'Build a property-specific BBS rehab scope.'
  else if (!underwritten) next = 'Complete acquisition underwriting and set a defensible ceiling.'
  else if (!committedCapital) next = 'Match the deal to a verified capital source or buyer.'
  else if (!legal?.attorney_reviewed && /Offer preparation|Offer submitted|Under contract|Closing/.test(deal?.stage||'')) next = 'Complete transaction-structure / attorney review before the next closing step.'
  const readiness = [parcelVerified&&activeSignal,Boolean(verifiedContact)&&titleReady,underwritten&&rehabReady,Boolean(committedCapital),Boolean(legal?.attorney_reviewed&&legal?.closing_path_confirmed)]
  const readinessCount = readiness.filter(Boolean).length
  return {property,signals,signal,intel,deal,model,rehab,profile,contacts,verifiedContact,capitalMatches,committedCapital,legal,stage,parcelVerified,activeSignal,value,equity,equityPct,titleReady,underwritten,rehabReady,due,next,readiness,readinessCount}
}

function ensureStyles() {
  if (document.querySelector('[data-jj-v6-style]')) return
  const style=document.createElement('style'); style.dataset.jjV6Style='true'; style.textContent=`
    body.jj-v6 .notice,body.jj-v6 .topbar .badge,body.jj-v6 #refresh{display:none!important}
    body.jj-v6 .shell{grid-template-columns:224px minmax(0,1fr)}body.jj-v6 .sidebar{padding:22px 16px}body.jj-v6 .main{padding:24px 32px 60px;max-width:1540px;width:100%;margin:0 auto}
    body.jj-v6 .topbar{margin-bottom:18px;align-items:center}body.jj-v6 .topbar h2{font-size:26px}body.jj-v6 .topbar p{font-size:13px}.jj-v6-hidden{display:none!important}
    .jj-v6-surface{display:grid;gap:16px}.jj-v6-hero{padding:22px;border:1px solid #31577d;border-radius:14px;background:linear-gradient(135deg,#12233a,#0c1727)}.jj-v6-hero h2{font-size:29px;margin:0 0 5px}.jj-v6-hero p{margin:0;color:var(--muted);line-height:1.45}
    .jj-v6-metrics{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:10px;margin-top:16px}.jj-v6-metric{padding:12px;border:1px solid var(--line);border-radius:9px;background:rgba(255,255,255,.025)}.jj-v6-metric small{display:block;color:var(--muted);font-size:11px}.jj-v6-metric strong{display:block;font-size:23px;margin-top:4px}.jj-v6-metric span{display:block;color:var(--muted);font-size:11px;margin-top:3px}
    .jj-v6-section{padding:18px;border:1px solid var(--line);border-radius:12px;background:var(--panel)}.jj-v6-section h3{margin:0 0 5px}.jj-v6-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap}.jj-v6-head p{margin:0;color:var(--muted)}
    .jj-v6-list{display:grid;gap:9px;margin-top:13px}.jj-v6-row{display:grid;grid-template-columns:minmax(220px,1.1fr) minmax(150px,.7fr) minmax(240px,1.3fr) auto;gap:14px;align-items:center;padding:14px;border:1px solid var(--line);border-radius:10px;background:rgba(255,255,255,.02)}.jj-v6-row h4{margin:0 0 4px;font-size:16px}.jj-v6-row p{margin:2px 0;line-height:1.35}.jj-v6-row .muted{color:var(--muted);font-size:12px}.jj-v6-row .next{font-size:13px}.jj-v6-row .stage{font-weight:800}
    .jj-v6-filters{display:flex;gap:8px;flex-wrap:wrap}.jj-v6-filters input{max-width:380px}.jj-v6-tab{border:1px solid #47627e;background:#13233a;color:#e7f2ff;border-radius:7px;padding:8px 10px}.jj-v6-tab.active{border-color:#80bfff;background:#19314e}
    .jj-v6-banner{padding:12px 14px;border-left:3px solid var(--accent);background:rgba(98,176,255,.08);border-radius:8px}.jj-v6-banner.warn{border-left-color:var(--warn);background:rgba(233,190,103,.08)}.jj-v6-banner.bad{border-left-color:var(--bad);background:rgba(255,155,155,.08)}
    .jj-v6-deal{display:grid;gap:14px}.jj-v6-dealhero{padding:20px;border:1px solid #31577d;border-radius:13px;background:linear-gradient(135deg,#102039,#0c1727)}.jj-v6-dealhero h2{margin:0 0 3px;font-size:27px}.jj-v6-dealhero .meta{color:var(--muted)}.jj-v6-dealhero .actions{margin-top:13px}
    .jj-v6-pipeline{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:8px}.jj-v6-step{padding:11px;border:1px solid var(--line);border-radius:9px;background:rgba(255,255,255,.02)}.jj-v6-step small{display:block;color:var(--muted)}.jj-v6-step strong{display:block;margin-top:4px}.jj-v6-step.good{border-color:#376a4f;background:#122b21}.jj-v6-step.warn{border-color:#725e31;background:#2c2619}
    .jj-v6-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}.jj-v6-card{padding:16px;border:1px solid var(--line);border-radius:10px;background:var(--panel)}.jj-v6-card h3,.jj-v6-card h4{margin:0 0 8px}.jj-v6-card p{line-height:1.45}.jj-v6-kv{display:grid;grid-template-columns:1fr 1fr;gap:7px}.jj-v6-kv div{padding:9px;border:1px solid var(--line);border-radius:8px}.jj-v6-kv small{display:block;color:var(--muted);font-size:11px}.jj-v6-kv strong{display:block;margin-top:3px}.jj-v6-form{display:grid;grid-template-columns:1fr 1fr;gap:9px;margin-top:10px}.jj-v6-form .wide{grid-column:1/-1}.jj-v6-form label{font-size:12px}.jj-v6-form input,.jj-v6-form select,.jj-v6-form textarea{min-height:38px}.jj-v6-checks{display:grid;grid-template-columns:1fr 1fr;gap:8px}.jj-v6-checks label{display:flex;align-items:center;gap:8px;border:1px solid var(--line);padding:8px;border-radius:8px}.jj-v6-checks input{width:auto;min-height:auto}.jj-v6-table{width:100%;border-collapse:collapse}.jj-v6-table th,.jj-v6-table td{padding:9px 7px;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}.jj-v6-table th{font-size:11px;color:var(--muted)}
    body.jj-v6:not(.jj-v6-raw) .property-detail>*:not([data-jj-v6-deal]){display:none!important}body.jj-v6 .property-detail>[data-jj-v6-deal]{display:grid!important}.jj-v6-status{margin-top:8px;font-size:12px;color:var(--muted)}
    @media(max-width:1100px){.jj-v6-metrics{grid-template-columns:repeat(2,1fr)}.jj-v6-row{grid-template-columns:1fr 1fr}.jj-v6-pipeline{grid-template-columns:repeat(2,1fr)}}
    @media(max-width:800px){body.jj-v6 .shell{grid-template-columns:1fr}body.jj-v6 .main{padding:18px}.jj-v6-grid,.jj-v6-row,.jj-v6-form,.jj-v6-kv,.jj-v6-checks{grid-template-columns:1fr}.jj-v6-form .wide{grid-column:auto}.jj-v6-pipeline,.jj-v6-metrics{grid-template-columns:1fr}}
  `; document.head.appendChild(style); document.body.classList.add('jj-v6')
}

function cleanNavigation() {
  const nav=document.querySelector('.nav'); if(!nav) return
  const labels={command:'Dashboard',opportunities:'Lead Inbox',properties:'Deals'}
  Object.entries(labels).forEach(([key,text])=>{ const b=nav.querySelector(`[data-view="${key}"]`); if(b)b.textContent=text })
  const details=nav.querySelector('.jj-system-tools'); if(details){ const s=details.querySelector('summary'); if(s)s.textContent='Data & Sources' }
  const brand=document.querySelector('.brand p'); if(brand)brand.textContent='Find → Verify → Underwrite → Buy → Renovate → Sell'
  const active=nav.querySelector('button.active')?.dataset.view
  const title=document.querySelector('.topbar h2'); if(title&&labels[active])title.textContent=labels[active]
  const sub=document.querySelector('.topbar p'); if(sub)sub.textContent=active==='command'?'What deserves your time today.':active==='opportunities'?'Real public signals organized for acquisition research.':active==='properties'?'Move each deal from evidence to closing.':'System and source detail.'
}

function hideLegacy(view, ownSelector) {
  for (const child of [...view.children]) if (!child.matches(ownSelector)) child.classList.add('jj-v6-hidden')
}

function openProperty(id) {
  const nav=document.querySelector('[data-view="properties"]')
  if(nav&&!nav.classList.contains('active'))nav.click()
  let tries=0
  const timer=setInterval(()=>{
    tries++
    const button=[...document.querySelectorAll('[data-open-property]')].find((x)=>x.dataset.openProperty===id)
    if(button){clearInterval(timer);button.click()}
    if(tries>40)clearInterval(timer)
  },60)
}

function row(s) {
  const source=s.signal?.source_url
  const valueText=s.value ? money(s.value) : 'Value not verified'
  const equityText=s.equity !== null && Number.isFinite(s.equity) ? `${money(s.equity)} est. equity` : 'Equity not verified'
  return `<article class="jj-v6-row" data-jj-v6-search="${esc(`${s.property.address_line1} ${s.property.municipality} ${s.property.county} ${s.stage}`.toLowerCase())}"><div><h4>${esc(s.property.address_line1||'Property')}</h4><p class="muted">${esc([s.property.municipality,s.property.county].filter(Boolean).join(', '))}</p><p class="muted">${esc(valueText)} · ${esc(equityText)}</p></div><div><div class="stage"><span class="pill ${stageClass(s.stage)}">${esc(stageLabel(s.stage))}</span></div><p class="muted">${s.due!==null&&s.due>=0?`${s.due} days · `:''}${esc(shortDate(s.signal?.event_date))}</p></div><div><p class="next">${esc(s.next)}</p><p class="muted">Readiness ${s.readinessCount}/5 · ${esc(label(s.signal?.signal_type||'No signal'))}</p></div><div class="actions"><button class="primary mini" type="button" data-jj-v6-open="${esc(s.property.id)}">Open</button>${source?`<a class="secondary mini" href="${esc(source)}" target="_blank" rel="noreferrer">Source</a>`:''}</div></article>`
}

function rank(states) {
  return [...states].sort((a,b)=>{
    const stage=(a.stage==='FIRST_OFFER'?0:a.stage==='LATE_PRE_SALE'?1:2)-(b.stage==='FIRST_OFFER'?0:b.stage==='LATE_PRE_SALE'?1:2)
    if(stage)return stage
    const ad=a.due===null?999:a.due, bd=b.due===null?999:b.due
    if(ad!==bd)return ad-bd
    if(a.readinessCount!==b.readinessCount)return b.readinessCount-a.readinessCount
    const ae=Number.isFinite(a.equityPct)?a.equityPct:-999, be=Number.isFinite(b.equityPct)?b.equityPct:-999
    if(ae!==be)return be-ae
    return String(a.property.address_line1||'').localeCompare(String(b.property.address_line1||''))
  })
}

function renderDashboard(data) {
  if(!document.querySelector('[data-view="command"]')?.classList.contains('active'))return
  const view=document.querySelector('#view'); if(!view)return
  let surface=view.querySelector('[data-jj-v6-dashboard]')
  if(surface)return hideLegacy(view,'[data-jj-v6-dashboard]')
  const states=data.properties.filter(p=>targetCounty(p.county)).map(p=>stateFor(data,p))
  const actionable=states.filter(s=>s.activeSignal)
  const early=actionable.filter(s=>s.stage==='FIRST_OFFER')
  const late=actionable.filter(s=>s.stage==='LATE_PRE_SALE')
  const underwritten=states.filter(s=>s.underwritten)
  const missingOwner=actionable.filter(s=>!s.verifiedContact)
  const work=rank(actionable).slice(0,10)
  const r=data.readiness
  surface=document.createElement('div'); surface.dataset.jjV6Dashboard='true'; surface.className='jj-v6-surface'; surface.innerHTML=`<section class="jj-v6-hero"><h2>Deal Dashboard</h2><p>Real Monmouth + Ocean opportunities only. Evidence first, then ownership/title, underwriting, capital and execution.</p><div class="jj-v6-metrics"><div class="jj-v6-metric"><small>Early opportunities</small><strong>${early.length}</strong><span>parcel-linked</span></div><div class="jj-v6-metric"><small>Late-stage</small><strong>${late.length}</strong><span>auction / sale exposure</span></div><div class="jj-v6-metric"><small>Underwritten</small><strong>${underwritten.length}</strong><span>real models saved</span></div><div class="jj-v6-metric"><small>Need owner/title</small><strong>${missingOwner.length}</strong><span>research bottleneck</span></div><div class="jj-v6-metric"><small>Local source coverage</small><strong>${r?`${r.towns_with_any_local_source||0}/${r.municipality_count||86}`:'—'}</strong><span>${r?`${r.mapped_local_endpoints||0}/${r.possible_local_endpoints||344} endpoints`:'measuring'}</span></div></div></section>${data.errors.length?`<div class="jj-v6-banner warn"><strong>Some data modules could not load:</strong> ${esc(data.errors.join(' · '))}</div>`:''}<section class="jj-v6-section"><div class="jj-v6-head"><div><h3>Work next</h3><p>Current acquisition signals only. Ranking uses timing and readiness; missing economics stay missing.</p></div><button class="secondary mini" data-jj-v6-refresh>Refresh data</button></div><div class="jj-v6-list">${work.length?work.map(row).join(''):'<div class="empty">No current property passes the acquisition-signal gate.</div>'}</div></section><section class="jj-v6-section"><div class="jj-v6-grid"><div><h3>What is holding deals back</h3><p class="sub">${missingOwner.length} current opportunities still need verified owner/title information. ${states.filter(s=>s.activeSignal&&!s.rehabReady).length} need a property-specific rehab scope. ${states.filter(s=>s.activeSignal&&!s.underwritten).length} still need a saved underwriting model.</p></div><div><h3>System priority</h3><p class="sub">Expand real municipal source coverage, then enrich owner/title/equity on the strongest current properties. Do not create scores or prices to fill missing data.</p></div></div></section>`
  view.prepend(surface); hideLegacy(view,'[data-jj-v6-dashboard]')
}

function renderInbox(data) {
  if(!document.querySelector('[data-view="opportunities"]')?.classList.contains('active'))return
  const view=document.querySelector('#view'); if(!view)return
  if(view.querySelector('[data-jj-v6-inbox]'))return hideLegacy(view,'[data-jj-v6-inbox]')
  const states=rank(data.properties.filter(p=>targetCounty(p.county)).map(p=>stateFor(data,p)).filter(s=>s.activeSignal))
  const early=states.filter(s=>s.stage==='FIRST_OFFER'), late=states.filter(s=>s.stage==='LATE_PRE_SALE')
  const unlinked=data.signals.filter(s=>!s.property_id&&['FIRST_OFFER','LATE_PRE_SALE'].includes(s.acquisition_stage))
  const surface=document.createElement('div'); surface.dataset.jjV6Inbox='true'; surface.className='jj-v6-surface'; surface.innerHTML=`<section class="jj-v6-section"><div class="jj-v6-head"><div><h3>Lead Inbox</h3><p>One place for current acquisition signals. No REO, no First Allegiance work orders, no unsupported “deal” labels.</p></div><div class="actions"><span class="pill good">Early ${early.length}</span><span class="pill warn">Late ${late.length}</span><span class="pill">Unmatched ${unlinked.length}</span></div></div><div class="jj-v6-filters" style="margin-top:12px"><input type="search" data-jj-v6-filter placeholder="Search address or town"><button class="jj-v6-tab active" data-jj-v6-stage="ALL">All current</button><button class="jj-v6-tab" data-jj-v6-stage="FIRST_OFFER">Early</button><button class="jj-v6-tab" data-jj-v6-stage="LATE_PRE_SALE">Late</button></div><div class="jj-v6-list" data-jj-v6-inbox-list>${states.slice(0,60).map(row).join('')||'<div class="empty">No current linked acquisition signals.</div>'}</div>${unlinked.length?`<div class="jj-v6-banner warn" style="margin-top:14px"><strong>${unlinked.length} source records still need a parcel match.</strong> They stay out of the deal queue until the property identity is resolved.</div>`:''}</section>`
  view.prepend(surface); hideLegacy(view,'[data-jj-v6-inbox]')
}

function readinessStep(ok,labelText,detail) { return `<div class="jj-v6-step ${ok?'good':'warn'}"><small>${esc(labelText)}</small><strong>${ok?'READY':'NEXT'}</strong><span class="tiny">${esc(detail)}</span></div>` }

async function detailExtras(propertyId) {
  const [e,s] = await Promise.all([
    safe(()=>supabase.from('property_evidence').select('*').eq('property_id',propertyId).order('confidence',{ascending:false})),
    safe(()=>supabase.from('source_records').select('*').eq('property_id',propertyId).order('retrieved_at',{ascending:false}).limit(20)),
  ])
  return {evidence:e.data||[],sources:s.data||[]}
}

function propertyList(data) {
  const states=rank(data.properties.filter(p=>targetCounty(p.county)).map(p=>stateFor(data,p)).filter(s=>s.activeSignal||s.deal))
  return `<section class="jj-v6-section"><div class="jj-v6-head"><div><h3>Deals</h3><p>Only properties with a current acquisition signal or an active deal file.</p></div><input type="search" data-jj-v6-deal-search placeholder="Search deals" style="max-width:380px"></div><div class="jj-v6-list" data-jj-v6-deal-list>${states.map(row).join('')||'<div class="empty">No active deal files or current acquisition signals.</div>'}</div></section>`
}

function numbersCard(s) {
  const p=s.profile||{}, m=s.model||{}, r=s.rehab||{}
  const maxAcq = Number(m.arv||0)>0 ? Number(m.arv||0) - [m.rehab,m.closing_costs,m.financing_costs,m.holding_costs,m.taxes,m.insurance,m.sales_costs,m.contingency,m.target_profit].reduce((sum,x)=>sum+Number(x||0),0) : null
  return `<section class="jj-v6-card"><h3>Deal numbers</h3><div class="jj-v6-kv"><div><small>Current value estimate</small><strong>${money(p.current_value_estimate||s.value)}</strong></div><div><small>Estimated equity</small><strong>${p.estimated_equity===null||p.estimated_equity===undefined?'Not verified':money(p.estimated_equity)}</strong></div><div><small>Mortgage estimate</small><strong>${money(p.estimated_mortgage_balance)}</strong></div><div><small>Other liens estimate</small><strong>${money(p.estimated_other_liens)}</strong></div><div><small>ARV</small><strong>${money(m.arv)}</strong></div><div><small>BBS rehab</small><strong>${money(r.expected_total||m.rehab)}</strong></div><div><small>Assumed purchase</small><strong>${money(m.assumed_purchase_price)}</strong></div><div><small>Model ceiling</small><strong>${maxAcq===null?'Not calculated':money(maxAcq)}</strong></div></div><p class="tiny">Numbers stay blank until entered or supported. The model ceiling is ARV minus the saved cost and target-profit assumptions; it is not an appraisal or automatic offer.</p></section>`
}

function contactCard(s) {
  const rows=s.contacts.map(c=>`<tr><td>${esc(c.full_name||'Unnamed')}</td><td>${esc(c.contact_role)}</td><td>${esc(c.verification_status)}</td><td>${c.do_not_contact?'Do not contact':esc(c.phone||c.email||'—')}</td></tr>`).join('')
  return `<section class="jj-v6-card"><h3>Owner / contact research</h3>${rows?`<table class="jj-v6-table"><thead><tr><th>Name</th><th>Role</th><th>Status</th><th>Contact</th></tr></thead><tbody>${rows}</tbody></table>`:'<p class="sub">No owner/contact record has been saved yet.</p>'}<details style="margin-top:10px"><summary>Add verified research</summary><form class="jj-v6-form" data-jj-v6-contact-form data-property-id="${esc(s.property.id)}"><label>Name<input name="full_name"></label><label>Role<select name="contact_role"><option>Owner</option><option>Co-owner</option><option>Executor</option><option>Attorney</option><option>Agent</option><option>Other</option></select></label><label>Mailing address<input name="mailing_address"></label><label>Phone<input name="phone"></label><label>Email<input name="email" type="email"></label><label>Verification<select name="verification_status"><option>Unverified</option><option>Needs review</option><option>Verified</option></select></label><label class="wide">Official/source URL<input name="source_url" type="url"></label><label class="wide">Notes<textarea name="notes"></textarea></label><label class="wide" style="display:flex;grid-template-columns:auto 1fr;align-items:center"><input type="checkbox" name="do_not_contact" style="width:auto;min-height:auto"> Do not contact</label><div class="wide actions"><button class="primary" type="submit">Save contact research</button></div></form></details></section>`
}

function underwritingCard(s) {
  const m=s.model||{}, r=s.rehab||{}
  return `<section class="jj-v6-card"><h3>Underwriting</h3><p class="sub">Use your actual assumptions. JJ will not fabricate missing economics.</p><form class="jj-v6-form" data-jj-v6-underwrite data-property-id="${esc(s.property.id)}" data-deal-id="${esc(s.deal?.id||'')}"><label>ARV<input name="arv" type="number" min="0" step="1000" value="${esc(m.arv||'')}"></label><label>Purchase assumption<input name="assumed_purchase_price" type="number" min="0" step="1000" value="${esc(m.assumed_purchase_price||'')}"></label><label>Rehab<input name="rehab" type="number" min="0" step="500" value="${esc(m.rehab||r.expected_total||'')}"></label><label>Closing costs<input name="closing_costs" type="number" min="0" step="100" value="${esc(m.closing_costs||'')}"></label><label>Financing costs<input name="financing_costs" type="number" min="0" step="100" value="${esc(m.financing_costs||'')}"></label><label>Holding costs<input name="holding_costs" type="number" min="0" step="100" value="${esc(m.holding_costs||'')}"></label><label>Taxes<input name="taxes" type="number" min="0" step="100" value="${esc(m.taxes||'')}"></label><label>Insurance<input name="insurance" type="number" min="0" step="100" value="${esc(m.insurance||'')}"></label><label>Selling costs<input name="sales_costs" type="number" min="0" step="100" value="${esc(m.sales_costs||'')}"></label><label>Contingency<input name="contingency" type="number" min="0" step="100" value="${esc(m.contingency||'')}"></label><label>Target profit<input name="target_profit" type="number" min="0" step="1000" value="${esc(m.target_profit||'')}"></label><label>Status<select name="underwriting_status"><option ${m.underwriting_status==='Draft'?'selected':''}>Draft</option><option ${m.underwriting_status==='Reviewed'?'selected':''}>Reviewed</option><option ${m.underwriting_status==='Approved'?'selected':''}>Approved</option></select></label><label class="wide">ARV basis<input name="arv_basis" value="${esc(m.arv_basis||'')}" placeholder="Comps / appraisal / broker opinion"></label><div class="wide actions"><button class="primary" type="submit">Save underwriting</button></div></form></section>`
}

function rehabCard(s) {
  const r=s.rehab||{}
  return `<section class="jj-v6-card"><h3>BBS rehab scope</h3><p class="sub">Save a property-specific scope instead of using placeholder rehab numbers.</p><form class="jj-v6-form" data-jj-v6-rehab data-property-id="${esc(s.property.id)}" data-deal-id="${esc(s.deal?.id||'')}"><label>Low total<input name="low_total" type="number" min="0" step="500" value="${esc(r.low_total||'')}"></label><label>Expected total<input name="expected_total" type="number" min="0" step="500" value="${esc(r.expected_total||'')}"></label><label>Heavy total<input name="heavy_total" type="number" min="0" step="500" value="${esc(r.heavy_total||'')}"></label><label>Confidence %<input name="confidence" type="number" min="0" max="100" value="${esc(r.confidence||'')}"></label><label>Building sq ft<input name="building_sqft" type="number" min="0" value="${esc(r.building_sqft||'')}"></label><label>Status<select name="estimate_status"><option ${r.estimate_status==='Draft'?'selected':''}>Draft</option><option ${r.estimate_status==='Reviewed'?'selected':''}>Reviewed</option><option ${r.estimate_status==='Approved'?'selected':''}>Approved</option></select></label><label class="wide">Scope basis<input name="scope_basis" value="${esc(r.scope_basis||'')}" placeholder="Drive-by / authorized inspection / photos / plans"></label><label class="wide">Notes<textarea name="notes">${esc(r.notes||'')}</textarea></label><div class="wide actions"><button class="primary" type="submit">Save rehab scope</button></div></form></section>`
}

function capitalCard(data,s) {
  const matched=s.deal ? s.capitalMatches.map(match=>{const partner=one(data.capitalPartners,'id',match.capital_partner_id);return `<tr><td>${esc(partner?.display_name||'Capital source')}</td><td>${esc(match.match_status)}</td><td>${esc(match.proof_status)}</td><td>${money(match.proposed_amount)}</td></tr>`}).join('') : ''
  return `<section class="jj-v6-card"><h3>Capital / buyer network</h3>${!s.deal?'<p class="sub">Start a deal file before matching capital.</p>':matched?`<table class="jj-v6-table"><thead><tr><th>Source</th><th>Status</th><th>Proof</th><th>Amount</th></tr></thead><tbody>${matched}</tbody></table>`:'<p class="sub">No capital source is matched to this deal yet.</p>'}${s.deal&&data.capitalPartners.length?`<form class="jj-v6-form" data-jj-v6-capital-match data-deal-id="${esc(s.deal.id)}"><label class="wide">Partner<select name="capital_partner_id">${data.capitalPartners.map(p=>`<option value="${esc(p.id)}">${esc(p.display_name)} · ${esc(p.capital_type)} · ${esc(p.proof_status)}</option>`).join('')}</select></label><label>Status<select name="match_status"><option>Prospect</option><option>Contacted</option><option>Interested</option><option>Committed</option><option>Declined</option></select></label><label>Proof<select name="proof_status"><option>Unverified</option><option>Requested</option><option>Verified</option><option>Expired</option></select></label><label>Amount<input name="proposed_amount" type="number" min="0" step="1000"></label><label>Terms<input name="terms_summary"></label><div class="wide actions"><button class="secondary" type="submit">Match capital</button></div></form>`:''}<details style="margin-top:10px"><summary>Add capital source</summary><form class="jj-v6-form" data-jj-v6-capital-partner><label>Name<input name="display_name" required></label><label>Type<select name="capital_type"><option>Debt</option><option>Equity</option><option>Joint venture</option><option>Cash buyer</option></select></label><label>Minimum<input name="amount_min" type="number" min="0" step="1000"></label><label>Maximum<input name="amount_max" type="number" min="0" step="1000"></label><label>Proof<select name="proof_status"><option>Unverified</option><option>Requested</option><option>Verified</option><option>Expired</option></select></label><label>Contact name<input name="contact_name"></label><label>Email<input name="email" type="email"></label><label>Phone<input name="phone"></label><label class="wide">Terms / buy box<textarea name="terms_summary"></textarea></label><div class="wide actions"><button class="primary" type="submit">Save capital source</button></div></form></details></section>`
}

function legalCard(s) {
  const g=s.legal||{}
  return `<section class="jj-v6-card"><h3>Transaction gates</h3>${!s.deal?'<p class="sub">Start a deal file before saving transaction gates.</p>':`<form class="jj-v6-form" data-jj-v6-legal data-deal-id="${esc(s.deal.id)}"><div class="wide jj-v6-checks"><label><input type="checkbox" name="foreclosure_rescue_screened" ${g.foreclosure_rescue_screened?'checked':''}> NJ distressed-property applicability screened</label><label><input type="checkbox" name="title_reviewed" ${g.title_reviewed?'checked':''}> Title / liens reviewed</label><label><input type="checkbox" name="assignment_strategy" ${g.assignment_strategy?'checked':''}> Assignment strategy</label><label><input type="checkbox" name="assignment_right_verified" ${g.assignment_right_verified?'checked':''}> Assignment right verified from contract</label><label><input type="checkbox" name="double_close_strategy" ${g.double_close_strategy?'checked':''}> Double-close strategy</label><label><input type="checkbox" name="funding_path_verified" ${g.funding_path_verified?'checked':''}> Funding path verified</label><label><input type="checkbox" name="attorney_reviewed" ${g.attorney_reviewed?'checked':''}> NJ attorney reviewed transaction</label><label><input type="checkbox" name="closing_path_confirmed" ${g.closing_path_confirmed?'checked':''}> Closing path confirmed</label></div><label class="wide">Notes<textarea name="notes">${esc(g.notes||'')}</textarea></label><div class="wide actions"><button class="primary" type="submit">Save gates</button></div></form>`}<p class="tiny">These checks only appear in the deal workflow; they do not create a blanket 82%-of-FMV rule or assume every contract is assignable.</p></section>`
}

function dealControl(s) {
  if(!s.deal)return `<section class="jj-v6-card"><h3>Deal file</h3><p class="sub">This property has evidence but no active deal record yet.</p><button class="primary" type="button" data-jj-v6-start-deal="${esc(s.property.id)}">Start deal file</button></section>`
  return `<section class="jj-v6-card"><h3>Deal control</h3><form class="jj-v6-form" data-jj-v6-deal-control data-deal-id="${esc(s.deal.id)}"><label>Stage<select name="stage">${['Research','Underwriting','Due diligence','Offer preparation','Offer submitted','Under contract','Closing','Renovation','Listed','Sold / closed','Hold / passed'].map(x=>`<option ${s.deal.stage===x?'selected':''}>${x}</option>`).join('')}</select></label><label>Status<input name="status" value="${esc(s.deal.status||'Active')}"></label><label class="wide">Next action<input name="next_action" value="${esc(s.deal.next_action||s.next)}"></label><label>Deadline<input name="deadline" type="datetime-local" value="${s.deal.deadline?esc(new Date(s.deal.deadline).toISOString().slice(0,16)):''}"></label><label>Risk note<input name="risk_note" value="${esc(s.deal.risk_note||'')}"></label><div class="wide actions"><button class="primary" type="submit">Save deal</button></div></form><form class="jj-v6-form" data-jj-v6-task data-deal-id="${esc(s.deal.id)}"><label class="wide">Quick task<input name="title" placeholder="e.g. Call tax collector / order title search" required></label><label>Priority<select name="priority"><option>Normal</option><option>High</option><option>Low</option></select></label><label>Due<input name="due_at" type="datetime-local"></label><div class="wide actions"><button class="secondary" type="submit">Add task</button></div></form></section>`
}

async function buildDeal(data,id) {
  const property=one(data.properties,'id',id); if(!property)return '<div class="empty">Property not found.</div>'
  const s=stateFor(data,property); const extra=await detailExtras(id)
  const signal=s.signal
  const signalReady=s.parcelVerified&&s.activeSignal, ownerReady=Boolean(s.verifiedContact)&&s.titleReady, underwriteReady=s.underwritten&&s.rehabReady, capitalReady=Boolean(s.committedCapital), closingReady=Boolean(s.legal?.attorney_reviewed&&s.legal?.closing_path_confirmed)
  return `<div class="jj-v6-deal" data-jj-v6-deal="${esc(id)}"><section class="jj-v6-dealhero"><div class="jj-v6-head"><div><h2>${esc(property.address_line1||'Property')}</h2><div class="meta">${esc([property.municipality,property.county].filter(Boolean).join(', '))} · ${property.block&&property.lot?`Block ${esc(property.block)} / Lot ${esc(property.lot)} · `:''}${esc(property.verification_status==='Verified'?'Parcel verified':'Parcel needs verification')}</div></div><span class="pill ${stageClass(s.stage)}">${esc(stageLabel(s.stage))}</span></div><div class="jj-v6-banner ${s.activeSignal?'':'bad'}" style="margin-top:13px"><strong>Why it is here:</strong> ${esc(signal?`${label(signal.signal_type)} · ${signal.event_status||'current public record'} · ${shortDate(signal.event_date||signal.source_published_at)}`:'No current acquisition signal is linked.')}</div><div class="actions"><strong style="align-self:center">Do next: ${esc(s.next)}</strong>${signal?.source_url?`<a class="secondary" href="${esc(signal.source_url)}" target="_blank" rel="noreferrer">Official source</a>`:''}<button class="secondary" type="button" data-jj-v6-raw>Show source research</button></div></section><div class="jj-v6-pipeline">${readinessStep(signalReady,'1 · Evidence',signalReady?'Parcel + acquisition signal verified':'Resolve parcel / current signal')}${readinessStep(ownerReady,'2 · Owner & title',ownerReady?'Owner/contact + title path':'Verify owner, liens and payoff')}${readinessStep(underwriteReady,'3 · Underwrite',underwriteReady?'ARV + rehab + purchase model saved':'Build rehab and underwriting')}${readinessStep(capitalReady,'4 · Capital',capitalReady?'Verified committed match':'Match real funding / buyer')}${readinessStep(closingReady,'5 · Offer / close',closingReady?'Attorney + closing path confirmed':'Complete only when transaction advances')}</div><div class="jj-v6-grid">${numbersCard(s)}${dealControl(s)}${contactCard(s)}${underwritingCard(s)}${rehabCard(s)}${capitalCard(data,s)}${legalCard(s)}<section class="jj-v6-card"><h3>Evidence trail</h3><p class="sub">${extra.evidence.filter(x=>x.evidence_status==='Verified').length} verified facts · ${extra.sources.length} attached source records · last public signal seen ${dateTime(signal?.last_seen_at)}</p>${extra.evidence.slice(0,6).map(e=>`<div style="padding:7px 0;border-bottom:1px solid var(--line)"><strong>${esc(e.label)}</strong><div class="tiny">${esc(e.evidence_status)} · ${esc(e.source_org||'Source')} · ${esc(e.notes||'')}</div></div>`).join('')||'<p class="sub">No structured property-evidence facts saved yet.</p>'}</section><section class="jj-v6-card"><h3>Open tasks</h3>${s.deal?many(data.tasks,'deal_id',s.deal.id).map(t=>`<div style="padding:7px 0;border-bottom:1px solid var(--line)"><strong>${esc(t.title)}</strong><div class="tiny">${esc(t.priority)} · ${esc(t.status)} · ${shortDate(t.due_at)}</div></div>`).join('')||'<p class="sub">No open tasks for this deal.</p>':'<p class="sub">Start a deal file to track tasks.</p>'}</section></div></div>`
}

async function renderDeals(data) {
  if(!document.querySelector('[data-view="properties"]')?.classList.contains('active'))return
  const view=document.querySelector('#view'); if(!view)return
  let surface=view.querySelector('[data-jj-v6-deals-surface]')
  const selected=document.querySelector('#refresh-intelligence[data-property-id]')?.dataset.propertyId || null
  if(surface && surface.dataset.selected===(selected||'')){hideLegacy(view,'[data-jj-v6-deals-surface]');return}
  surface?.remove(); surface=document.createElement('div');surface.dataset.jjV6DealsSurface='true';surface.dataset.selected=selected||'';surface.className='jj-v6-surface';surface.innerHTML=selected?await buildDeal(data,selected):propertyList(data);view.prepend(surface);hideLegacy(view,'[data-jj-v6-deals-surface]')
}

async function refreshAll(force=false) {
  if(rendering)return
  rendering=true
  try{ ensureStyles(); cleanNavigation(); const data=await load(force); await renderDashboard(data); await renderInbox(data); await renderDeals(data) }
  finally{rendering=false}
}

async function invalidateAndRender(){snapshot=null;snapshotAt=0;document.querySelector('[data-jj-v6-dashboard]')?.remove();document.querySelector('[data-jj-v6-inbox]')?.remove();document.querySelector('[data-jj-v6-deals-surface]')?.remove();await refreshAll(true)}

function formObject(form){const fd=new FormData(form);const out=Object.fromEntries(fd.entries());for(const [k,v] of Object.entries(out)){if(typeof v==='string')out[k]=v.trim()===''?null:v.trim()}return out}
function numericFields(obj,keys){for(const k of keys)if(k in obj)obj[k]=obj[k]===null?0:Number(obj[k]||0);return obj}
function checkbox(form,name){return Boolean(form.elements[name]?.checked)}

async function handleSubmit(event){
  const form=event.target
  if(!(form instanceof HTMLFormElement))return
  try{
    if(form.matches('[data-jj-v6-contact-form]')){event.preventDefault();const payload=formObject(form);payload.property_id=form.dataset.propertyId;payload.do_not_contact=checkbox(form,'do_not_contact');delete payload.do_not_contact?.valueOf;const {error}=await supabase.from('property_contacts').insert(payload);if(error)throw error;await invalidateAndRender();return}
    if(form.matches('[data-jj-v6-underwrite]')){event.preventDefault();let payload=formObject(form);payload.property_id=form.dataset.propertyId;payload.deal_id=form.dataset.dealId||null;numericFields(payload,['arv','assumed_purchase_price','rehab','closing_costs','financing_costs','holding_costs','taxes','insurance','sales_costs','contingency','target_profit']);const data=await load();const existing=one(data.models,'property_id',payload.property_id);const q=existing?supabase.from('acquisition_models').update(payload).eq('id',existing.id):supabase.from('acquisition_models').insert(payload);const {error}=await q;if(error)throw error;await invalidateAndRender();return}
    if(form.matches('[data-jj-v6-rehab]')){event.preventDefault();let payload=formObject(form);payload.property_id=form.dataset.propertyId;payload.deal_id=form.dataset.dealId||null;numericFields(payload,['low_total','expected_total','heavy_total','confidence','building_sqft']);const data=await load();const existing=one(data.rehab,'property_id',payload.property_id);const q=existing?supabase.from('rehab_estimates').update(payload).eq('id',existing.id):supabase.from('rehab_estimates').insert(payload);const {error}=await q;if(error)throw error;await invalidateAndRender();return}
    if(form.matches('[data-jj-v6-deal-control]')){event.preventDefault();const payload=formObject(form);if(payload.deadline)payload.deadline=new Date(payload.deadline).toISOString();const {error}=await supabase.from('deals').update(payload).eq('id',form.dataset.dealId);if(error)throw error;await invalidateAndRender();return}
    if(form.matches('[data-jj-v6-task]')){event.preventDefault();const payload=formObject(form);payload.deal_id=form.dataset.dealId;if(payload.due_at)payload.due_at=new Date(payload.due_at).toISOString();const {error}=await supabase.from('tasks').insert(payload);if(error)throw error;await invalidateAndRender();return}
    if(form.matches('[data-jj-v6-capital-partner]')){event.preventDefault();let payload=formObject(form);numericFields(payload,['amount_min','amount_max']);if(payload.proof_status==='Verified')payload.proof_verified_at=new Date().toISOString();const {error}=await supabase.from('capital_partners').insert(payload);if(error)throw error;await invalidateAndRender();return}
    if(form.matches('[data-jj-v6-capital-match]')){event.preventDefault();let payload=formObject(form);payload.deal_id=form.dataset.dealId;numericFields(payload,['proposed_amount']);const {error}=await supabase.from('deal_capital_matches').upsert(payload,{onConflict:'deal_id,capital_partner_id'});if(error)throw error;await invalidateAndRender();return}
    if(form.matches('[data-jj-v6-legal]')){event.preventDefault();const payload={deal_id:form.dataset.dealId,foreclosure_rescue_screened:checkbox(form,'foreclosure_rescue_screened'),title_reviewed:checkbox(form,'title_reviewed'),assignment_strategy:checkbox(form,'assignment_strategy'),assignment_right_verified:checkbox(form,'assignment_right_verified'),double_close_strategy:checkbox(form,'double_close_strategy'),funding_path_verified:checkbox(form,'funding_path_verified'),attorney_reviewed:checkbox(form,'attorney_reviewed'),closing_path_confirmed:checkbox(form,'closing_path_confirmed'),legal_watch_checked_at:new Date().toISOString(),notes:form.elements.notes?.value?.trim()||null};const {error}=await supabase.from('deal_legal_gates').upsert(payload,{onConflict:'deal_id'});if(error)throw error;await invalidateAndRender();return}
  }catch(error){event.preventDefault();window.alert(error?.message||'JJ could not save that change.')}
}

document.addEventListener('submit',handleSubmit)
document.addEventListener('click',async(event)=>{
  const open=event.target.closest('[data-jj-v6-open]');if(open){openProperty(open.dataset.jjV6Open);return}
  const refresh=event.target.closest('[data-jj-v6-refresh]');if(refresh){refresh.disabled=true;refresh.textContent='Refreshing…';await invalidateAndRender();return}
  const start=event.target.closest('[data-jj-v6-start-deal]');if(start){const data=await load();const s=stateFor(data,one(data.properties,'id',start.dataset.jjV6StartDeal));const {error}=await supabase.from('deals').insert({property_id:s.property.id,lead_source:s.signal?.signal_type||'Public signal',stage:'Research',status:'Active',next_action:s.next,deadline:s.signal?.event_date||null});if(error){window.alert(error.message);return}await invalidateAndRender();return}
  const raw=event.target.closest('[data-jj-v6-raw]');if(raw){document.body.classList.toggle('jj-v6-raw');raw.textContent=document.body.classList.contains('jj-v6-raw')?'Hide source research':'Show source research';return}
  const stage=event.target.closest('[data-jj-v6-stage]');if(stage){document.querySelectorAll('[data-jj-v6-stage]').forEach(x=>x.classList.remove('active'));stage.classList.add('active');const wanted=stage.dataset.jjV6Stage;const data=await load();const view=document.querySelector('[data-jj-v6-inbox-list]');if(view){const states=rank(data.properties.filter(p=>targetCounty(p.county)).map(p=>stateFor(data,p)).filter(s=>s.activeSignal&&(wanted==='ALL'||s.stage===wanted)));view.innerHTML=states.slice(0,60).map(row).join('')||'<div class="empty">No matching signals.</div>'}return}
})

document.addEventListener('input',(event)=>{
  if(event.target.matches('[data-jj-v6-filter],[data-jj-v6-deal-search]')){const q=event.target.value.toLowerCase().trim();const root=event.target.matches('[data-jj-v6-filter]')?document.querySelector('[data-jj-v6-inbox-list]'):document.querySelector('[data-jj-v6-deal-list]');root?.querySelectorAll('[data-jj-v6-search]').forEach(x=>x.hidden=Boolean(q&&!x.dataset.jjV6Search.includes(q)))}
})

const observer=new MutationObserver(()=>{window.clearTimeout(window.__jjV6);window.__jjV6=window.setTimeout(()=>refreshAll(false),80)})
observer.observe(document.documentElement,{childList:true,subtree:true})
setInterval(()=>refreshAll(false),1500)
refreshAll(false)
