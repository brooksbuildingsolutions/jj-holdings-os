import { supabase } from './supabase.js'

let customView = null
let busy = false
let lastPropertyId = null

const esc = (value='') => String(value ?? '')
  .replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
  .replaceAll('"','&quot;').replaceAll("'",'&#039;')

const money = (value) => {
  if (value === null || value === undefined || value === '') return '—'
  const n = Number(value)
  return Number.isFinite(n) ? new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0}).format(n) : '—'
}

const date = (value) => {
  if (!value) return '—'
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? '—' : new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',year:'numeric'}).format(d)
}

const dateTime = (value) => {
  if (!value) return '—'
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? '—' : new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}).format(d)
}

const val = (form,name) => {
  const raw=form.elements[name]?.value
  return raw === undefined || raw === null || String(raw).trim()==='' ? null : String(raw).trim()
}
const num = (form,name) => { const raw=val(form,name); return raw===null?null:Number(raw) }

function selectedPropertyId(){ return document.querySelector('#refresh-intelligence[data-property-id]')?.dataset.propertyId || null }

function ensureStyles(){
  if(document.querySelector('[data-jj-v62-style]'))return
  const style=document.createElement('style');style.dataset.jjV62Style='true';style.textContent=`
    .jj-v62-links{display:flex;gap:7px;flex-wrap:wrap;margin:10px 0}.jj-v62-note{font-size:12px;color:var(--muted);line-height:1.4}.jj-v62-table{width:100%;border-collapse:collapse}.jj-v62-table th,.jj-v62-table td{padding:8px 6px;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}.jj-v62-table th{font-size:11px;color:var(--muted)}
    .jj-v62-pipeline{display:grid;gap:14px}.jj-v62-column{border:1px solid var(--line);border-radius:11px;padding:14px;background:var(--panel)}.jj-v62-column h3{margin:0 0 10px}.jj-v62-deal{display:grid;grid-template-columns:minmax(220px,1fr) minmax(260px,1.3fr) 140px auto;gap:12px;align-items:center;padding:11px;border-top:1px solid var(--line)}.jj-v62-deal:first-of-type{border-top:0}.jj-v62-deal p{margin:2px 0}.jj-v62-capital-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}.jj-v62-capital{border:1px solid var(--line);border-radius:10px;padding:14px;background:rgba(255,255,255,.02)}.jj-v62-capital h4{margin:0 0 5px}.jj-v62-capital p{margin:4px 0;line-height:1.35}.jj-v62-global-form{display:grid;grid-template-columns:1fr 1fr;gap:9px;margin-top:12px}.jj-v62-global-form .wide{grid-column:1/-1}.jj-v62-toast{position:fixed;right:18px;bottom:18px;z-index:10000;background:#13233a;border:1px solid #31577d;padding:11px 14px;border-radius:8px;box-shadow:0 8px 30px rgba(0,0,0,.35)}
    @media(max-width:1000px){.jj-v62-deal{grid-template-columns:1fr 1fr}.jj-v62-capital-grid{grid-template-columns:1fr 1fr}}@media(max-width:700px){.jj-v62-deal,.jj-v62-capital-grid,.jj-v62-global-form{grid-template-columns:1fr}.jj-v62-global-form .wide{grid-column:auto}}
  `;document.head.appendChild(style)
}

function toast(text){
  document.querySelector('.jj-v62-toast')?.remove();const n=document.createElement('div');n.className='jj-v62-toast';n.textContent=text;document.body.appendChild(n);setTimeout(()=>n.remove(),2400)
}

function countyLinks(property){
  if(String(property?.county).toUpperCase()==='MONMOUTH') return [
    ['Monmouth Clerk / OPRS','https://oprs.co.monmouth.nj.us/oprs/clerk/ClerkHome.aspx?op=basic'],
    ['Monmouth County property records','https://oprs.co.monmouth.nj.us/']
  ]
  if(String(property?.county).toUpperCase()==='OCEAN') return [
    ['Ocean County Tax Board','https://tax.co.ocean.nj.us/'],
    ['Ocean County Clerk','https://www.oceancountyclerk.com/']
  ]
  return []
}

async function loadDealExtras(propertyId){
  const [p,profile,contacts,attempts,docs,deal] = await Promise.all([
    supabase.from('properties').select('id,address_line1,municipality,county,block,lot').eq('id',propertyId).maybeSingle(),
    supabase.from('property_signal_profiles').select('*').eq('property_id',propertyId).maybeSingle(),
    supabase.from('property_contacts').select('*').eq('property_id',propertyId).order('created_at',{ascending:false}),
    supabase.from('property_contact_attempts').select('*').eq('property_id',propertyId).order('attempted_at',{ascending:false}).limit(20),
    supabase.from('deal_documents').select('*').eq('property_id',propertyId).order('created_at',{ascending:false}).limit(30),
    supabase.from('deals').select('id,property_id,stage,status').eq('property_id',propertyId).neq('status','Closed').maybeSingle(),
  ])
  return {property:p.data,profile:profile.data,contacts:contacts.data||[],attempts:attempts.data||[],docs:docs.data||[],deal:deal.data}
}

function titleEquityCard(bundle){
  const p=bundle.profile||{};const links=countyLinks(bundle.property)
  return `<section class="jj-v6-card" data-jj-v62-title><h3>Title & equity research</h3><p class="sub">Save what public records actually support. Estimates stay labeled as estimates.</p><div class="jj-v62-links">${links.map(([name,url])=>`<a class="secondary mini" href="${esc(url)}" target="_blank" rel="noreferrer">${esc(name)}</a>`).join('')}</div><form class="jj-v6-form" data-jj-v62-profile data-property-id="${esc(bundle.property.id)}"><label>Last deed date<input name="last_deed_date" type="date" value="${esc(p.last_deed_date||'')}"></label><label>Last deed price<input name="last_deed_price" type="number" min="0" step="1000" value="${esc(p.last_deed_price||'')}"></label><label>Current value estimate<input name="current_value_estimate" type="number" min="0" step="1000" value="${esc(p.current_value_estimate||'')}"></label><label>Value basis<input name="current_value_basis" value="${esc(p.current_value_basis||'')}" placeholder="Comps / public sale data / appraisal"></label><label>Mortgage balance estimate<input name="estimated_mortgage_balance" type="number" min="0" step="1000" value="${esc(p.estimated_mortgage_balance||'')}"></label><label>Mortgage basis<input name="mortgage_balance_basis" value="${esc(p.mortgage_balance_basis||'')}"></label><label>Other liens estimate<input name="estimated_other_liens" type="number" min="0" step="1000" value="${esc(p.estimated_other_liens||'')}"></label><label>Other liens basis<input name="other_liens_basis" value="${esc(p.other_liens_basis||'')}"></label><label>Latest mortgage recorded<input name="latest_mortgage_recorded_at" type="date" value="${esc(p.latest_mortgage_recorded_at||'')}"></label><label>Latest refinance recorded<input name="latest_refinance_recorded_at" type="date" value="${esc(p.latest_refinance_recorded_at||'')}"></label><label>Tax status<select name="tax_delinquency_status"><option>${esc(p.tax_delinquency_status||'Unknown')}</option><option>Unknown</option><option>Current</option><option>Delinquent</option><option>Tax sale scheduled</option><option>Tax lien sold</option><option>Redeemed</option></select></label><label>Vacancy<select name="vacancy_status"><option>${esc(p.vacancy_status||'Unknown')}</option><option>Unknown</option><option>Occupied</option><option>Vacant</option><option>Registered vacant</option></select></label><label>Code status<select name="code_status"><option>${esc(p.code_status||'Unknown')}</option><option>Unknown</option><option>No open issue found</option><option>Open violation</option><option>Penalty</option><option>Lien verified</option></select></label><label>Title review<select name="title_review_status"><option>${esc(p.title_review_status||'Not reviewed')}</option><option>Not reviewed</option><option>In review</option><option>Reviewed</option><option>Issue found</option><option>Clear for current stage</option></select></label><label>Confidence %<input name="data_confidence" type="number" min="0" max="100" value="${esc(p.data_confidence??0)}"></label><label class="wide">Source notes<textarea name="source_notes">${esc(p.source_notes||'')}</textarea></label><div class="wide jj-v6-kv"><div><small>Calculated estimated equity</small><strong>${money(p.estimated_equity)}</strong></div><div><small>Calculated equity %</small><strong>${p.estimated_equity_pct===null||p.estimated_equity_pct===undefined?'—':`${Number(p.estimated_equity_pct).toFixed(1)}%`}</strong></div></div><div class="wide actions"><button class="primary" type="submit">Save title & equity research</button></div></form><p class="jj-v62-note">County portals are research tools, not title insurance or a complete title search.</p></section>`
}

function outreachCard(bundle){
  const attempts=bundle.attempts.map(a=>{const c=bundle.contacts.find(x=>x.id===a.contact_id);return `<tr><td>${dateTime(a.attempted_at)}</td><td>${esc(a.method)}</td><td>${esc(c?.full_name||'General')}</td><td>${esc(a.outcome)}</td><td>${esc(a.notes||'—')}</td><td>${dateTime(a.next_followup_at)}</td></tr>`}).join('')
  return `<section class="jj-v6-card" data-jj-v62-outreach><h3>Outreach log</h3><p class="sub">Keep every owner contact attempt tied to the property.</p>${attempts?`<div style="overflow:auto"><table class="jj-v62-table"><thead><tr><th>When</th><th>Method</th><th>Contact</th><th>Outcome</th><th>Notes</th><th>Follow-up</th></tr></thead><tbody>${attempts}</tbody></table></div>`:'<p class="sub">No outreach attempts saved yet.</p>'}<form class="jj-v6-form" data-jj-v62-outreach-form data-property-id="${esc(bundle.property.id)}"><label>Contact<select name="contact_id"><option value="">General / unknown</option>${bundle.contacts.map(c=>`<option value="${esc(c.id)}">${esc(c.full_name||c.contact_role||'Contact')} · ${esc(c.verification_status)}</option>`).join('')}</select></label><label>Method<select name="method"><option>Call</option><option>Email</option><option>Mail</option><option>Door</option><option>Other</option></select></label><label>Outcome<select name="outcome"><option>No answer</option><option>Left message</option><option>Spoke</option><option>Interested</option><option>Not interested</option><option>Wrong contact</option><option>Do not contact</option><option>Other</option></select></label><label>Next follow-up<input name="next_followup_at" type="datetime-local"></label><label class="wide">Notes<textarea name="notes"></textarea></label><div class="wide actions"><button class="secondary" type="submit">Log outreach</button></div></form></section>`
}

function docsCard(bundle){
  const rows=bundle.docs.map(d=>`<tr><td>${esc(d.category)}</td><td>${d.document_url?`<a href="${esc(d.document_url)}" target="_blank" rel="noreferrer">${esc(d.label)}</a>`:esc(d.label)}</td><td>${esc(d.status)}</td><td>${esc(d.source_org||'—')}</td><td>${date(d.created_at)}</td></tr>`).join('')
  return `<section class="jj-v6-card" data-jj-v62-docs><h3>Deal documents</h3>${rows?`<div style="overflow:auto"><table class="jj-v62-table"><thead><tr><th>Type</th><th>Document</th><th>Status</th><th>Source</th><th>Added</th></tr></thead><tbody>${rows}</tbody></table></div>`:'<p class="sub">No documents or document links saved yet.</p>'}<form class="jj-v6-form" data-jj-v62-doc-form data-property-id="${esc(bundle.property.id)}" data-deal-id="${esc(bundle.deal?.id||'')}"><label>Category<select name="category"><option>Title</option><option>Tax</option><option>Foreclosure</option><option>Contract</option><option>Closing</option><option>Rehab</option><option>Capital</option><option>Photo</option><option>Other</option></select></label><label>Status<select name="status"><option>Received</option><option>Draft</option><option>Reviewed</option><option>Final</option></select></label><label class="wide">Label<input name="label" required placeholder="Title search / tax statement / inspection photos"></label><label class="wide">Document URL or local reference<input name="document_url" placeholder="Optional link/reference"></label><label>Source organization<input name="source_org"></label><label>Notes<input name="notes"></label><div class="wide actions"><button class="secondary" type="submit">Add document</button></div></form></section>`
}

async function mountDealExtras(){
  if(customView)return
  const id=selectedPropertyId();const grid=document.querySelector('[data-jj-v6-deal] .jj-v6-grid')
  if(!id||!grid)return
  if(grid.querySelector(`[data-jj-v62-bundle="${id}"]`))return
  const bundle=await loadDealExtras(id);if(!bundle.property)return
  if(selectedPropertyId()!==id)return
  grid.querySelectorAll('[data-jj-v62-bundle]').forEach(x=>x.remove())
  const wrap=document.createElement('div');wrap.dataset.jjV62Bundle=id;wrap.style.display='contents';wrap.innerHTML=titleEquityCard(bundle)+outreachCard(bundle)+docsCard(bundle);grid.appendChild(wrap);lastPropertyId=id
}

function addCustomNav(){
  const nav=document.querySelector('.nav');if(!nav)return
  if(!nav.querySelector('[data-jj-v62-view="pipeline"]')){
    const anchor=nav.querySelector('.jj-system-tools')||nav.querySelector('[data-view="feeds"]')
    const pipeline=document.createElement('button');pipeline.type='button';pipeline.dataset.jjV62View='pipeline';pipeline.textContent='Pipeline'
    const capital=document.createElement('button');capital.type='button';capital.dataset.jjV62View='capital';capital.textContent='Capital'
    if(anchor){nav.insertBefore(pipeline,anchor);nav.insertBefore(capital,anchor)}else{nav.append(pipeline,capital)}
  }
  nav.querySelectorAll('[data-jj-v62-view]').forEach(b=>b.classList.toggle('active',b.dataset.jjV62View===customView))
}

async function loadGlobal(){
  const [properties,deals,tasks,capital] = await Promise.all([
    supabase.from('properties').select('id,address_line1,municipality,county'),
    supabase.from('deals').select('*').neq('status','Closed').order('updated_at',{ascending:false}),
    supabase.from('tasks').select('*').neq('status','Done').order('due_at',{ascending:true}),
    supabase.from('capital_partners').select('*').eq('active',true).order('created_at',{ascending:false}),
  ])
  return {properties:properties.data||[],deals:deals.data||[],tasks:tasks.data||[],capital:capital.data||[]}
}

function pipelineHtml(data){
  const stages=['Research','Underwriting','Due diligence','Offer preparation','Offer submitted','Under contract','Closing','Renovation','Listed','Hold / passed']
  const sections=stages.map(stage=>{const deals=data.deals.filter(d=>d.stage===stage);if(!deals.length)return '';return `<section class="jj-v62-column"><h3>${esc(stage)} <span class="pill">${deals.length}</span></h3>${deals.map(d=>{const p=data.properties.find(x=>x.id===d.property_id);const task=data.tasks.find(t=>t.deal_id===d.id);return `<div class="jj-v62-deal"><div><strong>${esc(p?.address_line1||'Property')}</strong><p class="tiny">${esc([p?.municipality,p?.county].filter(Boolean).join(', '))}</p></div><div><p>${esc(d.next_action||'No next action saved')}</p>${task?`<p class="tiny">Task: ${esc(task.title)}</p>`:''}</div><div><span class="tiny">Deadline</span><strong>${date(d.deadline)}</strong></div><button class="primary mini" data-jj-v62-open="${esc(d.property_id)}">Open</button></div>`}).join('')}</section>`}).join('')
  return `<div class="jj-v6-surface" data-jj-v62-global><section class="jj-v6-hero"><h2>Deal Pipeline</h2><p>Every active deal file, grouped by the actual acquisition/execution stage.</p></section><div class="jj-v62-pipeline">${sections||'<section class="jj-v6-section"><p class="sub">No active deal files.</p></section>'}</div></div>`
}

function capitalHtml(data){
  const cards=data.capital.map(p=>`<article class="jj-v62-capital"><div class="jj-v6-head"><h4>${esc(p.display_name)}</h4><span class="pill ${p.proof_status==='Verified'?'good':p.proof_status==='Expired'?'bad':'warn'}">${esc(p.proof_status)}</span></div><p><strong>${esc(p.capital_type)}</strong> · ${money(p.amount_min)}–${money(p.amount_max)}</p><p class="tiny">${esc(p.terms_summary||'No terms / buy box saved')}</p><p class="tiny">${esc([p.contact_name,p.email,p.phone].filter(Boolean).join(' · ')||'No contact details saved')}</p></article>`).join('')
  return `<div class="jj-v6-surface" data-jj-v62-global><section class="jj-v6-hero"><h2>Capital & Buyers</h2><p>Keep real lenders, equity partners, JV partners and cash buyers in one reusable network. “Verified” should mean proof was actually checked.</p></section><section class="jj-v6-section"><div class="jj-v62-capital-grid">${cards||'<p class="sub">No capital partners or buyers saved yet.</p>'}</div><details style="margin-top:14px"><summary>Add capital source / buyer</summary><form class="jj-v62-global-form" data-jj-v62-global-capital><label>Name<input name="display_name" required></label><label>Type<select name="capital_type"><option>Debt</option><option>Equity</option><option>Joint venture</option><option>Cash buyer</option></select></label><label>Minimum<input name="amount_min" type="number" min="0" step="1000"></label><label>Maximum<input name="amount_max" type="number" min="0" step="1000"></label><label>Proof status<select name="proof_status"><option>Unverified</option><option>Requested</option><option>Verified</option><option>Expired</option></select></label><label>Contact name<input name="contact_name"></label><label>Email<input name="email" type="email"></label><label>Phone<input name="phone"></label><label class="wide">Terms / buy box<textarea name="terms_summary"></textarea></label><div class="wide actions"><button class="primary" type="submit">Save capital source</button></div></form></details></section></div>`
}

async function renderCustom(){
  if(!customView)return
  const view=document.querySelector('#view');if(!view)return
  const data=await loadGlobal();if(!customView)return
  view.innerHTML=customView==='pipeline'?pipelineHtml(data):capitalHtml(data)
  const title=document.querySelector('.topbar h2');if(title)title.textContent=customView==='pipeline'?'Pipeline':'Capital & Buyers'
  const sub=document.querySelector('.topbar p');if(sub)sub.textContent=customView==='pipeline'?'Move real deals forward without losing the next action.':'Reusable funding and buyer network.'
  addCustomNav()
}

async function refreshDealExtras(){
  const id=selectedPropertyId();if(!id)return
  document.querySelector(`[data-jj-v62-bundle="${id}"]`)?.remove();await mountDealExtras()
}

async function submitProfile(form){
  const payload={property_id:form.dataset.propertyId,last_deed_date:val(form,'last_deed_date'),last_deed_price:num(form,'last_deed_price'),current_value_estimate:num(form,'current_value_estimate'),current_value_basis:val(form,'current_value_basis'),estimated_mortgage_balance:num(form,'estimated_mortgage_balance'),mortgage_balance_basis:val(form,'mortgage_balance_basis'),estimated_other_liens:num(form,'estimated_other_liens'),other_liens_basis:val(form,'other_liens_basis'),latest_mortgage_recorded_at:val(form,'latest_mortgage_recorded_at'),latest_refinance_recorded_at:val(form,'latest_refinance_recorded_at'),tax_delinquency_status:val(form,'tax_delinquency_status')||'Unknown',vacancy_status:val(form,'vacancy_status')||'Unknown',code_status:val(form,'code_status')||'Unknown',title_review_status:val(form,'title_review_status')||'Not reviewed',data_confidence:Number(val(form,'data_confidence')||0),source_notes:val(form,'source_notes'),updated_at:new Date().toISOString()}
  const {error}=await supabase.from('property_signal_profiles').upsert(payload,{onConflict:'property_id'});if(error)throw error
}

async function submitOutreach(form){
  const payload={property_id:form.dataset.propertyId,contact_id:val(form,'contact_id'),method:val(form,'method')||'Call',outcome:val(form,'outcome')||'No answer',notes:val(form,'notes'),next_followup_at:val(form,'next_followup_at')?new Date(val(form,'next_followup_at')).toISOString():null}
  const {error}=await supabase.from('property_contact_attempts').insert(payload);if(error)throw error
  if(payload.outcome==='Do not contact'&&payload.contact_id)await supabase.from('property_contacts').update({do_not_contact:true,updated_at:new Date().toISOString()}).eq('id',payload.contact_id)
}

async function submitDoc(form){
  const payload={property_id:form.dataset.propertyId,deal_id:form.dataset.dealId||null,category:val(form,'category')||'Other',status:val(form,'status')||'Received',label:val(form,'label'),document_url:val(form,'document_url'),source_org:val(form,'source_org'),notes:val(form,'notes')}
  const {error}=await supabase.from('deal_documents').insert(payload);if(error)throw error
}

async function submitCapital(form){
  const payload={display_name:val(form,'display_name'),capital_type:val(form,'capital_type')||'Debt',amount_min:num(form,'amount_min'),amount_max:num(form,'amount_max'),proof_status:val(form,'proof_status')||'Unverified',contact_name:val(form,'contact_name'),email:val(form,'email'),phone:val(form,'phone'),terms_summary:val(form,'terms_summary')}
  if(payload.proof_status==='Verified')payload.proof_verified_at=new Date().toISOString()
  const {error}=await supabase.from('capital_partners').insert(payload);if(error)throw error
}

document.addEventListener('submit',async(event)=>{
  const form=event.target;if(!(form instanceof HTMLFormElement))return
  const match=form.matches('[data-jj-v62-profile],[data-jj-v62-outreach-form],[data-jj-v62-doc-form],[data-jj-v62-global-capital]');if(!match)return
  event.preventDefault();if(busy)return;busy=true
  try{
    if(form.matches('[data-jj-v62-profile]')){await submitProfile(form);toast('Title & equity research saved.');await refreshDealExtras()}
    else if(form.matches('[data-jj-v62-outreach-form]')){await submitOutreach(form);toast('Outreach logged.');await refreshDealExtras()}
    else if(form.matches('[data-jj-v62-doc-form]')){await submitDoc(form);toast('Document saved.');await refreshDealExtras()}
    else {await submitCapital(form);toast('Capital source saved.');await renderCustom()}
  }catch(error){window.alert(error?.message||'JJ could not save that record.')}finally{busy=false}
},true)

document.addEventListener('click',async(event)=>{
  const custom=event.target.closest('[data-jj-v62-view]');if(custom){customView=custom.dataset.jjV62View;document.querySelectorAll('.nav button').forEach(x=>x.classList.remove('active'));custom.classList.add('active');await renderCustom();return}
  if(event.target.closest('[data-view]')){customView=null;setTimeout(()=>{addCustomNav();mountDealExtras()},80);return}
  const open=event.target.closest('[data-jj-v62-open]');if(open){customView=null;const nav=document.querySelector('[data-view="properties"]');nav?.click();let tries=0;const timer=setInterval(()=>{tries++;const b=[...document.querySelectorAll('[data-open-property]')].find(x=>x.dataset.openProperty===open.dataset.jjV62Open);if(b){clearInterval(timer);b.click()}if(tries>40)clearInterval(timer)},60)}
})

async function mount(){
  ensureStyles();addCustomNav();if(customView){const view=document.querySelector('#view');if(view&&!view.querySelector('[data-jj-v62-global]'))await renderCustom();return}await mountDealExtras()
}

const observer=new MutationObserver(()=>{clearTimeout(window.__jjV62Timer);window.__jjV62Timer=setTimeout(mount,100)})
observer.observe(document.documentElement,{childList:true,subtree:true})
setInterval(mount,1400)
mount()
