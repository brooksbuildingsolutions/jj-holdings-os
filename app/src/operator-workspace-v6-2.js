import { supabase } from './supabase.js'

let customView = null
let busy = false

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
const selectedPropertyId = () => document.querySelector('#refresh-intelligence[data-property-id]')?.dataset.propertyId || null

function ensureStyles(){
  if(document.querySelector('[data-jj-v62-style]'))return
  const style=document.createElement('style');style.dataset.jjV62Style='true';style.textContent=`
    .jj-v62-links{display:flex;gap:7px;flex-wrap:wrap;margin:10px 0}.jj-v62-note{font-size:12px;color:var(--muted);line-height:1.4}.jj-v62-table{width:100%;border-collapse:collapse}.jj-v62-table th,.jj-v62-table td{padding:8px 6px;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}.jj-v62-table th{font-size:11px;color:var(--muted)}
    .jj-v62-pipeline{display:grid;gap:14px}.jj-v62-column{border:1px solid var(--line);border-radius:11px;padding:14px;background:var(--panel)}.jj-v62-column h3{margin:0 0 10px}.jj-v62-deal{display:grid;grid-template-columns:minmax(220px,1fr) minmax(260px,1.3fr) 140px auto;gap:12px;align-items:center;padding:11px;border-top:1px solid var(--line)}.jj-v62-deal:first-of-type{border-top:0}.jj-v62-deal p{margin:2px 0}.jj-v62-capital-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}.jj-v62-capital{border:1px solid var(--line);border-radius:10px;padding:14px;background:rgba(255,255,255,.02)}.jj-v62-capital h4{margin:0 0 5px}.jj-v62-capital p{margin:4px 0;line-height:1.35}.jj-v62-global-form{display:grid;grid-template-columns:1fr 1fr;gap:9px;margin-top:12px}.jj-v62-global-form .wide{grid-column:1/-1}.jj-v62-toast{position:fixed;right:18px;bottom:18px;z-index:10000;background:#13233a;border:1px solid #31577d;padding:11px 14px;border-radius:8px;box-shadow:0 8px 30px rgba(0,0,0,.35)}
    .jj-v62-offer-preview{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:7px;margin:10px 0}.jj-v62-offer-preview>div{padding:9px;border:1px solid var(--line);border-radius:8px;background:rgba(255,255,255,.02)}.jj-v62-offer-preview small{display:block;color:var(--muted);font-size:11px}.jj-v62-offer-preview strong{display:block;margin-top:3px}.jj-v62-question{padding:9px 10px;border-left:3px solid #31577d;background:rgba(98,176,255,.05);margin:8px 0;border-radius:6px}.jj-v62-question strong{display:block;margin-bottom:3px}.jj-v62-scenario{padding:8px 0;border-bottom:1px solid var(--line)}.jj-v62-scenario:last-child{border-bottom:0}.jj-v62-scenario p{margin:2px 0}.jj-v62-warning{padding:9px 10px;border-left:3px solid var(--warn);background:rgba(233,190,103,.07);border-radius:6px;margin:10px 0}
    @media(max-width:1000px){.jj-v62-deal{grid-template-columns:1fr 1fr}.jj-v62-capital-grid{grid-template-columns:1fr 1fr}.jj-v62-offer-preview{grid-template-columns:1fr 1fr}}@media(max-width:700px){.jj-v62-deal,.jj-v62-capital-grid,.jj-v62-global-form,.jj-v62-offer-preview{grid-template-columns:1fr}.jj-v62-global-form .wide{grid-column:auto}}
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
  const [p,profile,contacts,attempts,docs,deal,seller,offers,model,rehab,capital,disposition,buyerOffers,actuals] = await Promise.all([
    supabase.from('properties').select('id,address_line1,municipality,county,block,lot,property_type').eq('id',propertyId).maybeSingle(),
    supabase.from('property_signal_profiles').select('*').eq('property_id',propertyId).maybeSingle(),
    supabase.from('property_contacts').select('*').eq('property_id',propertyId).order('created_at',{ascending:false}),
    supabase.from('property_contact_attempts').select('*').eq('property_id',propertyId).order('attempted_at',{ascending:false}).limit(30),
    supabase.from('deal_documents').select('*').eq('property_id',propertyId).order('created_at',{ascending:false}).limit(40),
    supabase.from('deals').select('*').eq('property_id',propertyId).neq('status','Closed').maybeSingle(),
    supabase.from('seller_situations').select('*').eq('property_id',propertyId).maybeSingle(),
    supabase.from('offer_scenarios').select('*').eq('property_id',propertyId).order('created_at',{ascending:false}).limit(20),
    supabase.from('acquisition_models').select('*').eq('property_id',propertyId).maybeSingle(),
    supabase.from('rehab_estimates').select('*').eq('property_id',propertyId).maybeSingle(),
    supabase.from('capital_partners').select('*').eq('active',true).order('created_at',{ascending:false}),
    supabase.from('deal_dispositions').select('*').eq('property_id',propertyId).maybeSingle(),
    supabase.from('deal_buyer_offers').select('*').eq('property_id',propertyId).order('created_at',{ascending:false}).limit(30),
    supabase.from('deal_actuals').select('*').eq('property_id',propertyId).maybeSingle(),
  ])
  return {property:p.data,profile:profile.data,contacts:contacts.data||[],attempts:attempts.data||[],docs:docs.data||[],deal:deal.data,seller:seller.data,offers:offers.data||[],model:model.data,rehab:rehab.data,capital:capital.data||[],disposition:disposition.data,buyerOffers:buyerOffers.data||[],actuals:actuals.data}
}

function titleEquityCard(bundle){
  const p=bundle.profile||{};const links=countyLinks(bundle.property)
  return `<section class="jj-v6-card" data-jj-v62-title><h3>Title & equity research</h3><p class="sub">Save what public records actually support. Estimates stay labeled as estimates.</p><div class="jj-v62-links">${links.map(([name,url])=>`<a class="secondary mini" href="${esc(url)}" target="_blank" rel="noreferrer">${esc(name)}</a>`).join('')}</div><form class="jj-v6-form" data-jj-v62-profile data-property-id="${esc(bundle.property.id)}"><label>Last deed date<input name="last_deed_date" type="date" value="${esc(p.last_deed_date||'')}"></label><label>Last deed price<input name="last_deed_price" type="number" min="0" step="1000" value="${esc(p.last_deed_price||'')}"></label><label>Current value estimate<input name="current_value_estimate" type="number" min="0" step="1000" value="${esc(p.current_value_estimate||'')}"></label><label>Value basis<input name="current_value_basis" value="${esc(p.current_value_basis||'')}" placeholder="Comps / broker opinion / appraisal"></label><label>Mortgage balance estimate<input name="estimated_mortgage_balance" type="number" min="0" step="1000" value="${esc(p.estimated_mortgage_balance||'')}"></label><label>Mortgage basis<input name="mortgage_balance_basis" value="${esc(p.mortgage_balance_basis||'')}"></label><label>Other liens estimate<input name="estimated_other_liens" type="number" min="0" step="1000" value="${esc(p.estimated_other_liens||'')}"></label><label>Other liens basis<input name="other_liens_basis" value="${esc(p.other_liens_basis||'')}"></label><label>Latest mortgage recorded<input name="latest_mortgage_recorded_at" type="date" value="${esc(p.latest_mortgage_recorded_at||'')}"></label><label>Latest refinance recorded<input name="latest_refinance_recorded_at" type="date" value="${esc(p.latest_refinance_recorded_at||'')}"></label><label>Tax status<select name="tax_delinquency_status"><option>${esc(p.tax_delinquency_status||'Unknown')}</option><option>Unknown</option><option>Current</option><option>Delinquent</option><option>Tax sale scheduled</option><option>Tax lien sold</option><option>Redeemed</option></select></label><label>Vacancy<select name="vacancy_status"><option>${esc(p.vacancy_status||'Unknown')}</option><option>Unknown</option><option>Occupied</option><option>Vacant</option><option>Registered vacant</option></select></label><label>Code status<select name="code_status"><option>${esc(p.code_status||'Unknown')}</option><option>Unknown</option><option>No open issue found</option><option>Open violation</option><option>Penalty</option><option>Lien verified</option></select></label><label>Title review<select name="title_review_status"><option>${esc(p.title_review_status||'Not reviewed')}</option><option>Not reviewed</option><option>In review</option><option>Reviewed</option><option>Issue found</option><option>Clear for current stage</option></select></label><label>Confidence %<input name="data_confidence" type="number" min="0" max="100" value="${esc(p.data_confidence??0)}"></label><label class="wide">Source notes<textarea name="source_notes">${esc(p.source_notes||'')}</textarea></label><div class="wide jj-v6-kv"><div><small>Calculated estimated equity</small><strong>${money(p.estimated_equity)}</strong></div><div><small>Calculated equity %</small><strong>${p.estimated_equity_pct===null||p.estimated_equity_pct===undefined?'—':`${Number(p.estimated_equity_pct).toFixed(1)}%`}</strong></div></div><div class="wide actions"><button class="primary" type="submit">Save title & equity research</button></div></form><p class="jj-v62-note">Recorded mortgages and public liens help estimate equity, but current payoff and full title become reliable only when supported by current payoff/title work.</p></section>`
}

function outreachCard(bundle){
  const attempts=bundle.attempts.map(a=>{const c=bundle.contacts.find(x=>x.id===a.contact_id);return `<tr><td>${dateTime(a.attempted_at)}</td><td>${esc(a.method)}</td><td>${esc(c?.full_name||'General')}</td><td>${esc(a.outcome)}</td><td>${esc(a.notes||'—')}</td><td>${dateTime(a.next_followup_at)}</td></tr>`}).join('')
  return `<section class="jj-v6-card" data-jj-v62-outreach><h3>Outreach log</h3><p class="sub">Every owner conversation stays tied to the property.</p>${attempts?`<div style="overflow:auto"><table class="jj-v62-table"><thead><tr><th>When</th><th>Method</th><th>Contact</th><th>Outcome</th><th>Notes</th><th>Follow-up</th></tr></thead><tbody>${attempts}</tbody></table></div>`:'<p class="sub">No outreach attempts saved yet.</p>'}<form class="jj-v6-form" data-jj-v62-outreach-form data-property-id="${esc(bundle.property.id)}"><label>Contact<select name="contact_id"><option value="">General / unknown</option>${bundle.contacts.map(c=>`<option value="${esc(c.id)}">${esc(c.full_name||c.contact_role||'Contact')} · ${esc(c.verification_status)}</option>`).join('')}</select></label><label>Method<select name="method"><option>Call</option><option>Email</option><option>Mail</option><option>Door</option><option>Other</option></select></label><label>Outcome<select name="outcome"><option>No answer</option><option>Left message</option><option>Spoke</option><option>Interested</option><option>Not interested</option><option>Wrong contact</option><option>Do not contact</option><option>Other</option></select></label><label>Next follow-up<input name="next_followup_at" type="datetime-local"></label><label class="wide">Notes<textarea name="notes"></textarea></label><div class="wide actions"><button class="secondary" type="submit">Log outreach</button></div></form></section>`
}

function sellerSituationCard(bundle){
  const s=bundle.seller||{}
  return `<section class="jj-v6-card" data-jj-v62-seller><h3>Seller situation</h3><p class="sub">This is where public distress becomes a real conversation. Do not infer these answers from a tax/foreclosure signal.</p><div class="jj-v62-question"><strong>What would a good outcome look like?</strong><span class="tiny">Price, certainty, time, move-out help, tenant issue, estate issue, or another seller-stated goal.</span></div><form class="jj-v6-form" data-jj-v62-seller-form data-property-id="${esc(bundle.property.id)}" data-deal-id="${esc(bundle.deal?.id||'')}" data-seller-id="${esc(s.id||'')}"><label>Conversation status<select name="conversation_status">${['Not contacted','Contacted','Conversation started','Qualified','Follow-up','Not interested','Do not contact'].map(x=>`<option ${s.conversation_status===x?'selected':''}>${x}</option>`).join('')}</select></label><label>Desired close date<input name="desired_close_date" type="date" value="${esc(s.desired_close_date||'')}"></label><label>Occupancy<select name="occupancy_status">${['Unknown','Owner occupied','Tenant occupied','Vacant','Partially occupied'].map(x=>`<option ${s.occupancy_status===x?'selected':''}>${x}</option>`).join('')}</select></label><label>Seller-stated price<input name="seller_stated_price" type="number" min="0" step="1000" value="${esc(s.seller_stated_price||'')}"></label><label>Seller net goal<input name="seller_net_goal" type="number" min="0" step="1000" value="${esc(s.seller_net_goal||'')}"></label><label>Seller-stated payoff<input name="seller_stated_payoff" type="number" min="0" step="1000" value="${esc(s.seller_stated_payoff||'')}"></label><label>Seller-stated other liens<input name="seller_stated_other_liens" type="number" min="0" step="1000" value="${esc(s.seller_stated_other_liens||'')}"></label><label>Known delinquency amount<input name="delinquency_amount" type="number" min="0" step="100" value="${esc(s.delinquency_amount||'')}"></label><label class="wide">Seller goal / desired outcome<textarea name="seller_goal">${esc(s.seller_goal||'')}</textarea></label><label class="wide">Decision makers<input name="decision_makers" value="${esc(s.decision_makers||'')}" placeholder="Who must agree / sign?"></label><label class="wide">Property condition stated by seller<textarea name="property_condition">${esc(s.property_condition||'')}</textarea></label><label>Move-out needs<input name="move_out_needs" value="${esc(s.move_out_needs||'')}"></label><label>Tenant notes<input name="tenant_notes" value="${esc(s.tenant_notes||'')}"></label><label class="wide">Repair notes<textarea name="repair_notes">${esc(s.repair_notes||'')}</textarea></label><label class="wide">Situation notes<textarea name="situation_notes">${esc(s.situation_notes||'')}</textarea></label><div class="wide actions"><button class="primary" type="submit">Save seller situation</button></div></form></section>`
}

function investorMax(model){
  if(!model || !Number(model.arv||0))return null
  return Number(model.arv||0)-['rehab','closing_costs','financing_costs','holding_costs','taxes','insurance','sales_costs','contingency','target_profit'].reduce((sum,key)=>sum+Number(model[key]||0),0)
}

function offerLabCard(bundle){
  const latest=bundle.offers[0]||{}
  const p=bundle.profile||{},s=bundle.seller||{},m=bundle.model||{},r=bundle.rehab||{}
  const max=investorMax(m)
  const purchase=latest.purchase_price ?? s.seller_stated_price ?? m.assumed_purchase_price ?? ''
  const payoff=latest.estimated_payoff ?? s.seller_stated_payoff ?? p.estimated_mortgage_balance ?? ''
  const liens=latest.estimated_other_liens ?? s.seller_stated_other_liens ?? p.estimated_other_liens ?? ''
  const endBuyer=latest.end_buyer_price ?? max ?? ''
  const history=bundle.offers.map(o=>`<div class="jj-v62-scenario"><div class="jj-v6-head"><strong>${esc(o.scenario_name)}</strong><span class="pill ${o.status==='Accepted'?'good':o.status==='Rejected'?'bad':'warn'}">${esc(o.status)}</span></div><p>${money(o.purchase_price)} seller contract · ${money(o.seller_net_estimate)} estimated seller net · ${money(o.end_buyer_price)} buyer price · ${money(o.jj_gross_spread_estimate)} JJ gross spread</p><p class="tiny">${esc(o.notes||'')}</p></div>`).join('')
  return `<section class="jj-v6-card" data-jj-v62-offer><h3>Offer Lab</h3><p class="sub">Build an offer from real economics and the seller's stated needs. Distress alone never sets the price.</p>${max!==null?`<div class="jj-v62-warning"><strong>Underwriting-derived investor ceiling: ${money(max)}</strong><div class="tiny">ARV minus the saved rehab, transaction, holding and target-profit assumptions. Review the underwriting before relying on it.</div></div>`:'<div class="jj-v62-warning"><strong>No investor ceiling yet.</strong><div class="tiny">Finish underwriting first so the wholesale spread is not based on a guessed buyer price.</div></div>'}<form class="jj-v6-form" data-jj-v62-offer-form data-property-id="${esc(bundle.property.id)}" data-deal-id="${esc(bundle.deal?.id||'')}"><label>Scenario<select name="scenario_name"><option>Conservative</option><option selected>Target</option><option>Maximum</option><option>Custom</option></select></label><label>Status<select name="status"><option>Draft</option><option>Reviewed</option><option>Presented</option><option>Accepted</option><option>Rejected</option><option>Expired</option></select></label><label>Seller contract price<input name="purchase_price" type="number" min="0" step="1000" value="${esc(purchase)}"></label><label>Current market value estimate<input name="estimated_market_value" type="number" min="0" step="1000" value="${esc(latest.estimated_market_value??p.current_value_estimate??'')}"></label><label>ARV<input name="arv" type="number" min="0" step="1000" value="${esc(latest.arv??m.arv??'')}"></label><label>Rehab<input name="rehab" type="number" min="0" step="500" value="${esc(latest.rehab??r.expected_total??m.rehab??'')}"></label><label>Payoff estimate<input name="estimated_payoff" type="number" min="0" step="1000" value="${esc(payoff)}"></label><label>Other liens / taxes<input name="estimated_other_liens" type="number" min="0" step="1000" value="${esc(liens)}"></label><label>Seller closing adjustments<input name="seller_closing_costs" type="number" min="0" step="100" value="${esc(latest.seller_closing_costs??0)}"></label><label>Expected end-buyer price<input name="end_buyer_price" type="number" min="0" step="1000" value="${esc(endBuyer)}"></label><label>Desired JJ assignment fee<input name="desired_assignment_fee" type="number" min="0" step="500" value="${esc(latest.desired_assignment_fee??'')}"></label><label>Value basis<input name="value_basis" value="${esc(latest.value_basis??p.current_value_basis??m.arv_basis??'')}"></label><label class="wide">Payoff / lien basis<input name="payoff_basis" value="${esc(latest.payoff_basis??p.mortgage_balance_basis??'')}"></label><div class="wide jj-v62-offer-preview" data-jj-v62-offer-preview><div><small>Estimated seller net</small><strong data-preview-seller-net>—</strong></div><div><small>JJ gross spread</small><strong data-preview-spread>—</strong></div><div><small>Max seller contract for desired fee</small><strong data-preview-max-contract>${max===null?'—':money(max-Number(latest.desired_assignment_fee||0))}</strong></div><div><small>Seller net goal gap</small><strong data-preview-net-gap>—</strong></div></div><label class="wide">Notes<textarea name="notes"></textarea></label><div class="wide actions"><button class="primary" type="submit">Save offer scenario</button></div></form>${history?`<details style="margin-top:10px"><summary>Saved scenarios (${bundle.offers.length})</summary>${history}</details>`:''}<p class="jj-v62-note">Seller net and JJ spread are estimates until payoff, title, closing costs, buyer price and transaction structure are confirmed.</p></section>`
}

function dispositionCard(bundle){
  const d=bundle.disposition||{}
  if(!bundle.deal)return `<section class="jj-v6-card"><h3>Disposition</h3><p class="sub">Start a deal file before marketing or matching a buyer.</p></section>`
  const buyerOptions=bundle.capital.filter(x=>x.capital_type==='Cash buyer'||x.capital_type==='Equity'||x.capital_type==='Joint venture').map(x=>`<option value="${esc(x.id)}" ${d.selected_buyer_id===x.id?'selected':''}>${esc(x.display_name)} · ${esc(x.proof_status)}</option>`).join('')
  const offers=bundle.buyerOffers.map(o=>{const p=bundle.capital.find(x=>x.id===o.capital_partner_id);return `<tr><td>${esc(p?.display_name||o.buyer_name||'Buyer')}</td><td>${money(o.offer_price)}</td><td>${esc(o.status)}</td><td>${esc(o.proof_status)}</td><td>${o.closing_days?`${o.closing_days} days`:'—'}</td></tr>`}).join('')
  return `<section class="jj-v6-card" data-jj-v62-disposition><h3>Buyer / disposition</h3><p class="sub">Once under contract, move the deal to the right verified buyer or capital path.</p><form class="jj-v6-form" data-jj-v62-disposition-form data-disposition-id="${esc(d.id||'')}" data-deal-id="${esc(bundle.deal.id)}" data-property-id="${esc(bundle.property.id)}"><label>Exit strategy<select name="exit_strategy">${['Undecided','Assignment','Double close','JJ acquisition','Investor JV','Retail listing / referral','Pass / terminate'].map(x=>`<option ${d.exit_strategy===x?'selected':''}>${x}</option>`).join('')}</select></label><label>Status<select name="status">${['Planning','Marketing to buyers','Buyer selected','Assignment signed','Closing scheduled','Closed','Passed'].map(x=>`<option ${d.status===x?'selected':''}>${x}</option>`).join('')}</select></label><label>Buyer asking price<input name="asking_price_to_buyer" type="number" min="0" step="1000" value="${esc(d.asking_price_to_buyer||'')}"></label><label>Selected buyer<select name="selected_buyer_id"><option value="">None yet</option>${buyerOptions}</select></label><label>Contracted buyer price<input name="contracted_buyer_price" type="number" min="0" step="1000" value="${esc(d.contracted_buyer_price||'')}"></label><label>Assignment fee<input name="assignment_fee" type="number" min="0" step="500" value="${esc(d.assignment_fee||'')}"></label><label>Earnest money<input name="earnest_money" type="number" min="0" step="100" value="${esc(d.earnest_money||'')}"></label><label>Buyer inspection deadline<input name="buyer_inspection_deadline" type="date" value="${esc(d.buyer_inspection_deadline||'')}"></label><label>Buyer close date<input name="buyer_close_date" type="date" value="${esc(d.buyer_close_date||'')}"></label><label class="wide">Notes<textarea name="notes">${esc(d.notes||'')}</textarea></label><div class="wide actions"><button class="primary" type="submit">Save disposition</button></div></form>${offers?`<div style="overflow:auto;margin-top:10px"><table class="jj-v62-table"><thead><tr><th>Buyer</th><th>Offer</th><th>Status</th><th>Proof</th><th>Close</th></tr></thead><tbody>${offers}</tbody></table></div>`:'<p class="sub">No buyer offers recorded yet.</p>'}<details style="margin-top:10px"><summary>Add buyer offer</summary><form class="jj-v6-form" data-jj-v62-buyer-offer data-deal-id="${esc(bundle.deal.id)}" data-property-id="${esc(bundle.property.id)}"><label>Buyer<select name="capital_partner_id"><option value="">Other buyer</option>${buyerOptions}</select></label><label>Buyer name<input name="buyer_name"></label><label>Offer price<input name="offer_price" type="number" min="0" step="1000" required></label><label>Status<select name="status"><option>Received</option><option>Countered</option><option>Accepted</option><option>Rejected</option><option>Withdrawn</option></select></label><label>Proof<select name="proof_status"><option>Unverified</option><option>Requested</option><option>Verified</option><option>Expired</option></select></label><label>Closing days<input name="closing_days" type="number" min="0"></label><label class="wide">Contingencies<input name="contingencies"></label><label class="wide">Notes<textarea name="notes"></textarea></label><div class="wide actions"><button class="secondary" type="submit">Record buyer offer</button></div></form></details></section>`
}

function actualsCard(bundle){
  if(!bundle.deal)return ''
  const a=bundle.actuals||{}
  return `<section class="jj-v6-card" data-jj-v62-actuals><h3>Actual results & lessons</h3><p class="sub">Close the feedback loop so future underwriting gets better from real outcomes.</p><form class="jj-v6-form" data-jj-v62-actuals-form data-actuals-id="${esc(a.id||'')}" data-deal-id="${esc(bundle.deal.id)}" data-property-id="${esc(bundle.property.id)}"><label>Actual seller contract<input name="actual_contract_price" type="number" min="0" step="1000" value="${esc(a.actual_contract_price||'')}"></label><label>Actual assignment fee<input name="actual_assignment_fee" type="number" min="0" step="500" value="${esc(a.actual_assignment_fee||'')}"></label><label>Actual JJ purchase<input name="actual_purchase_price" type="number" min="0" step="1000" value="${esc(a.actual_purchase_price||'')}"></label><label>Actual rehab<input name="actual_rehab" type="number" min="0" step="500" value="${esc(a.actual_rehab||'')}"></label><label>Actual resale<input name="actual_sale_price" type="number" min="0" step="1000" value="${esc(a.actual_sale_price||'')}"></label><label>Holding days<input name="actual_holding_days" type="number" min="0" value="${esc(a.actual_holding_days||'')}"></label><label>Actual profit<input name="actual_profit" type="number" step="500" value="${esc(a.actual_profit||'')}"></label><label>Closed date<input name="closed_at" type="date" value="${esc(a.closed_at||'')}"></label><label class="wide">What did we learn?<textarea name="lessons">${esc(a.lessons||'')}</textarea></label><div class="wide actions"><button class="secondary" type="submit">Save actual results</button></div></form></section>`
}

function docsCard(bundle){
  const rows=bundle.docs.map(d=>`<tr><td>${esc(d.category)}</td><td>${d.document_url?`<a href="${esc(d.document_url)}" target="_blank" rel="noreferrer">${esc(d.label)}</a>`:esc(d.label)}</td><td>${esc(d.status)}</td><td>${esc(d.source_org||'—')}</td><td>${date(d.created_at)}</td></tr>`).join('')
  return `<section class="jj-v6-card" data-jj-v62-docs><h3>Deal documents</h3>${rows?`<div style="overflow:auto"><table class="jj-v62-table"><thead><tr><th>Type</th><th>Document</th><th>Status</th><th>Source</th><th>Added</th></tr></thead><tbody>${rows}</tbody></table></div>`:'<p class="sub">No documents or document links saved yet.</p>'}<form class="jj-v6-form" data-jj-v62-doc-form data-property-id="${esc(bundle.property.id)}" data-deal-id="${esc(bundle.deal?.id||'')}"><label>Category<select name="category"><option>Title</option><option>Tax</option><option>Foreclosure</option><option>Contract</option><option>Closing</option><option>Rehab</option><option>Capital</option><option>Photo</option><option>Other</option></select></label><label>Status<select name="status"><option>Received</option><option>Draft</option><option>Reviewed</option><option>Final</option></select></label><label class="wide">Label<input name="label" required placeholder="Title search / tax statement / inspection photos"></label><label class="wide">Document URL or local reference<input name="document_url" placeholder="Optional link/reference"></label><label>Source organization<input name="source_org"></label><label>Notes<input name="notes"></label><div class="wide actions"><button class="secondary" type="submit">Add document</button></div></form></section>`
}

function upgradeStageDropdown(){
  const select=document.querySelector('[data-jj-v6-deal] form[data-jj-v6-deal-control] select[name="stage"]')
  if(!select)return
  const wanted=['Research','Seller conversation','Underwriting','Due diligence','Offer preparation','Offer submitted','Under contract','Disposition','Closing','Renovation','Listed','Sold / closed','Hold / passed']
  const current=select.value
  select.innerHTML=wanted.map(x=>`<option ${x===current?'selected':''}>${x}</option>`).join('')
}

function patchDashboardCopy(){
  document.querySelectorAll('[data-jj-v6-dashboard] h3').forEach(h=>{
    if(h.textContent.trim()!=='System priority')return
    const p=h.parentElement?.querySelector('p')
    if(p)p.textContent='Work the strongest early signals through owner/title, seller conversation, offer structure and buyer matching. Keep expanding monitored endpoints, but do not let source-map work replace live deal work.'
  })
}

async function mountDealExtras(){
  if(customView)return
  const id=selectedPropertyId();const grid=document.querySelector('[data-jj-v6-deal] .jj-v6-grid')
  if(!id||!grid)return
  upgradeStageDropdown()
  if(grid.querySelector(`[data-jj-v62-bundle="${id}"]`))return
  const bundle=await loadDealExtras(id);if(!bundle.property||selectedPropertyId()!==id)return
  grid.querySelectorAll('[data-jj-v62-bundle]').forEach(x=>x.remove())
  const wrap=document.createElement('div');wrap.dataset.jjV62Bundle=id;wrap.style.display='contents';wrap.innerHTML=sellerSituationCard(bundle)+offerLabCard(bundle)+dispositionCard(bundle)+titleEquityCard(bundle)+outreachCard(bundle)+docsCard(bundle)+actualsCard(bundle);grid.appendChild(wrap)
  updateOfferPreview(grid.querySelector('[data-jj-v62-offer-form]'))
}

function addCustomNav(){
  const nav=document.querySelector('.nav');if(!nav)return
  if(!nav.querySelector('[data-jj-v62-view="pipeline"]')){
    const anchor=nav.querySelector('.jj-system-tools')||nav.querySelector('[data-view="feeds"]')
    const pipeline=document.createElement('button');pipeline.type='button';pipeline.dataset.jjV62View='pipeline';pipeline.textContent='Pipeline'
    const capital=document.createElement('button');capital.type='button';capital.dataset.jjV62View='capital';capital.textContent='Capital & Buyers'
    if(anchor){nav.insertBefore(pipeline,anchor);nav.insertBefore(capital,anchor)}else{nav.append(pipeline,capital)}
  }
  nav.querySelectorAll('[data-jj-v62-view]').forEach(b=>b.classList.toggle('active',b.dataset.jjV62View===customView))
}

async function loadGlobal(){
  const [properties,deals,tasks,capital,sellers,offers,dispositions] = await Promise.all([
    supabase.from('properties').select('id,address_line1,municipality,county'),
    supabase.from('deals').select('*').neq('status','Closed').order('updated_at',{ascending:false}),
    supabase.from('tasks').select('*').neq('status','Done').order('due_at',{ascending:true}),
    supabase.from('capital_partners').select('*').eq('active',true).order('created_at',{ascending:false}),
    supabase.from('seller_situations').select('property_id,conversation_status,seller_stated_price,seller_net_goal'),
    supabase.from('offer_scenarios').select('property_id,deal_id,status,purchase_price,seller_net_estimate,created_at').order('created_at',{ascending:false}),
    supabase.from('deal_dispositions').select('*'),
  ])
  return {properties:properties.data||[],deals:deals.data||[],tasks:tasks.data||[],capital:capital.data||[],sellers:sellers.data||[],offers:offers.data||[],dispositions:dispositions.data||[]}
}

function pipelineHtml(data){
  const stages=['Research','Seller conversation','Underwriting','Due diligence','Offer preparation','Offer submitted','Under contract','Disposition','Closing','Renovation','Listed','Hold / passed']
  const unknown=data.deals.filter(d=>!stages.includes(d.stage))
  const sections=stages.map(stage=>{const deals=data.deals.filter(d=>d.stage===stage);if(!deals.length)return '';return `<section class="jj-v62-column"><h3>${esc(stage)} <span class="pill">${deals.length}</span></h3>${deals.map(d=>{const p=data.properties.find(x=>x.id===d.property_id);const task=data.tasks.find(t=>t.deal_id===d.id);const seller=data.sellers.find(x=>x.property_id===d.property_id);const offer=data.offers.find(x=>x.deal_id===d.id||x.property_id===d.property_id);const dispo=data.dispositions.find(x=>x.deal_id===d.id);return `<div class="jj-v62-deal"><div><strong>${esc(p?.address_line1||'Property')}</strong><p class="tiny">${esc([p?.municipality,p?.county].filter(Boolean).join(', '))}</p></div><div><p>${esc(d.next_action||'No next action saved')}</p><p class="tiny">Seller: ${esc(seller?.conversation_status||'not qualified')} · Offer: ${esc(offer?.status||'none')} · Exit: ${esc(dispo?.status||'not set')}</p>${task?`<p class="tiny">Task: ${esc(task.title)}</p>`:''}</div><div><span class="tiny">Deadline</span><strong>${date(d.deadline)}</strong></div><button class="primary mini" data-jj-v62-open="${esc(d.property_id)}">Open</button></div>`}).join('')}</section>`}).join('')
  const unclassified=unknown.length?`<section class="jj-v62-column"><h3>Needs stage cleanup <span class="pill warn">${unknown.length}</span></h3>${unknown.map(d=>{const p=data.properties.find(x=>x.id===d.property_id);return `<div class="jj-v62-deal"><div><strong>${esc(p?.address_line1||'Property')}</strong><p class="tiny">Current stage: ${esc(d.stage)}</p></div><div><p>${esc(d.next_action||'Choose the correct stage.')}</p></div><div></div><button class="primary mini" data-jj-v62-open="${esc(d.property_id)}">Open</button></div>`}).join('')}</section>`:''
  return `<div class="jj-v6-surface" data-jj-v62-global><section class="jj-v6-hero"><h2>Deal Pipeline</h2><p>One operating path: research → seller conversation → underwriting → offer → contract → disposition / closing → BBS rehab or exit.</p></section><div class="jj-v62-pipeline">${sections+unclassified||'<section class="jj-v6-section"><p class="sub">No active deal files.</p></section>'}</div></div>`
}

function capitalHtml(data){
  const cards=data.capital.map(p=>`<article class="jj-v62-capital"><div class="jj-v6-head"><h4>${esc(p.display_name)}</h4><span class="pill ${p.proof_status==='Verified'?'good':p.proof_status==='Expired'?'bad':'warn'}">${esc(p.proof_status)}</span></div><p><strong>${esc(p.capital_type)}</strong> · ${money(p.amount_min)}–${money(p.amount_max)}</p><p class="tiny">${esc(p.terms_summary||'No terms / buy box saved')}</p><p class="tiny">${esc([p.contact_name,p.email,p.phone].filter(Boolean).join(' · ')||'No contact details saved')}</p></article>`).join('')
  return `<div class="jj-v6-surface" data-jj-v62-global><section class="jj-v6-hero"><h2>Capital & Buyers</h2><p>Verified cash buyers, lenders, equity partners and JV partners. Proof status stays visible.</p></section><section class="jj-v6-section"><div class="jj-v62-capital-grid">${cards||'<p class="sub">No capital partners or buyers saved yet.</p>'}</div><details style="margin-top:14px"><summary>Add capital source / buyer</summary><form class="jj-v62-global-form" data-jj-v62-global-capital><label>Name<input name="display_name" required></label><label>Type<select name="capital_type"><option>Debt</option><option>Equity</option><option>Joint venture</option><option>Cash buyer</option></select></label><label>Minimum<input name="amount_min" type="number" min="0" step="1000"></label><label>Maximum<input name="amount_max" type="number" min="0" step="1000"></label><label>Proof status<select name="proof_status"><option>Unverified</option><option>Requested</option><option>Verified</option><option>Expired</option></select></label><label>Contact name<input name="contact_name"></label><label>Email<input name="email" type="email"></label><label>Phone<input name="phone"></label><label class="wide">Terms / buy box<textarea name="terms_summary"></textarea></label><div class="wide actions"><button class="primary" type="submit">Save capital source</button></div></form></details></section></div>`
}

async function renderCustom(){
  if(!customView)return
  const view=document.querySelector('#view');if(!view)return
  const data=await loadGlobal();if(!customView)return
  view.innerHTML=customView==='pipeline'?pipelineHtml(data):capitalHtml(data)
  const title=document.querySelector('.topbar h2');if(title)title.textContent=customView==='pipeline'?'Pipeline':'Capital & Buyers'
  const sub=document.querySelector('.topbar p');if(sub)sub.textContent=customView==='pipeline'?'Move the same deal through one clear workflow.':'Reusable funding and buyer network.'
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

async function submitSeller(form){
  const payload={property_id:form.dataset.propertyId,deal_id:form.dataset.dealId||null,conversation_status:val(form,'conversation_status')||'Not contacted',desired_close_date:val(form,'desired_close_date'),occupancy_status:val(form,'occupancy_status')||'Unknown',seller_stated_price:num(form,'seller_stated_price'),seller_net_goal:num(form,'seller_net_goal'),seller_stated_payoff:num(form,'seller_stated_payoff'),seller_stated_other_liens:num(form,'seller_stated_other_liens'),delinquency_amount:num(form,'delinquency_amount'),seller_goal:val(form,'seller_goal'),decision_makers:val(form,'decision_makers'),property_condition:val(form,'property_condition'),move_out_needs:val(form,'move_out_needs'),tenant_notes:val(form,'tenant_notes'),repair_notes:val(form,'repair_notes'),situation_notes:val(form,'situation_notes'),conversation_at:new Date().toISOString(),updated_at:new Date().toISOString()}
  const id=form.dataset.sellerId
  const q=id?supabase.from('seller_situations').update(payload).eq('id',id):supabase.from('seller_situations').insert(payload)
  const {error}=await q;if(error)throw error
}

async function submitOffer(form){
  const purchase=num(form,'purchase_price')||0,payoff=num(form,'estimated_payoff')||0,liens=num(form,'estimated_other_liens')||0,sellerCosts=num(form,'seller_closing_costs')||0,endBuyer=num(form,'end_buyer_price')||0
  const payload={property_id:form.dataset.propertyId,deal_id:form.dataset.dealId||null,scenario_name:val(form,'scenario_name')||'Target',status:val(form,'status')||'Draft',purchase_price:purchase||null,estimated_market_value:num(form,'estimated_market_value'),arv:num(form,'arv'),rehab:num(form,'rehab'),estimated_payoff:payoff||null,estimated_other_liens:liens||null,seller_closing_costs:sellerCosts,seller_net_estimate:purchase-payoff-liens-sellerCosts,investor_max_price:endBuyer||null,desired_assignment_fee:num(form,'desired_assignment_fee')||0,end_buyer_price:endBuyer||null,jj_gross_spread_estimate:endBuyer?endBuyer-purchase:null,value_basis:val(form,'value_basis'),payoff_basis:val(form,'payoff_basis'),notes:val(form,'notes'),presented_at:val(form,'status')==='Presented'?new Date().toISOString():null,updated_at:new Date().toISOString()}
  const {error}=await supabase.from('offer_scenarios').insert(payload);if(error)throw error
}

async function submitDisposition(form){
  const payload={deal_id:form.dataset.dealId,property_id:form.dataset.propertyId,exit_strategy:val(form,'exit_strategy')||'Undecided',status:val(form,'status')||'Planning',asking_price_to_buyer:num(form,'asking_price_to_buyer'),selected_buyer_id:val(form,'selected_buyer_id'),contracted_buyer_price:num(form,'contracted_buyer_price'),assignment_fee:num(form,'assignment_fee'),earnest_money:num(form,'earnest_money'),buyer_inspection_deadline:val(form,'buyer_inspection_deadline'),buyer_close_date:val(form,'buyer_close_date'),notes:val(form,'notes'),updated_at:new Date().toISOString()}
  const id=form.dataset.dispositionId
  const q=id?supabase.from('deal_dispositions').update(payload).eq('id',id):supabase.from('deal_dispositions').insert(payload)
  const {error}=await q;if(error)throw error
}

async function submitBuyerOffer(form){
  const payload={deal_id:form.dataset.dealId,property_id:form.dataset.propertyId,capital_partner_id:val(form,'capital_partner_id'),buyer_name:val(form,'buyer_name'),offer_price:num(form,'offer_price'),status:val(form,'status')||'Received',proof_status:val(form,'proof_status')||'Unverified',closing_days:num(form,'closing_days'),contingencies:val(form,'contingencies'),notes:val(form,'notes')}
  const {error}=await supabase.from('deal_buyer_offers').insert(payload);if(error)throw error
}

async function submitActuals(form){
  const payload={deal_id:form.dataset.dealId,property_id:form.dataset.propertyId,actual_contract_price:num(form,'actual_contract_price'),actual_assignment_fee:num(form,'actual_assignment_fee'),actual_purchase_price:num(form,'actual_purchase_price'),actual_rehab:num(form,'actual_rehab'),actual_sale_price:num(form,'actual_sale_price'),actual_holding_days:num(form,'actual_holding_days'),actual_profit:num(form,'actual_profit'),closed_at:val(form,'closed_at'),lessons:val(form,'lessons'),updated_at:new Date().toISOString()}
  const id=form.dataset.actualsId
  const q=id?supabase.from('deal_actuals').update(payload).eq('id',id):supabase.from('deal_actuals').insert(payload)
  const {error}=await q;if(error)throw error
}

function updateOfferPreview(form){
  if(!form)return
  const purchase=Number(form.elements.purchase_price?.value||0),payoff=Number(form.elements.estimated_payoff?.value||0),liens=Number(form.elements.estimated_other_liens?.value||0),sellerCosts=Number(form.elements.seller_closing_costs?.value||0),buyer=Number(form.elements.end_buyer_price?.value||0),fee=Number(form.elements.desired_assignment_fee?.value||0)
  const sellerNet=purchase-payoff-liens-sellerCosts,spread=buyer?buyer-purchase:0,maxContract=buyer?buyer-fee:0
  const sellerGoal=Number(document.querySelector('[data-jj-v62-seller-form] input[name="seller_net_goal"]')?.value||0)
  const set=(sel,text)=>{const el=form.querySelector(sel);if(el)el.textContent=text}
  set('[data-preview-seller-net]',purchase?money(sellerNet):'—')
  set('[data-preview-spread]',buyer&&purchase?money(spread):'—')
  set('[data-preview-max-contract]',buyer?money(maxContract):'—')
  set('[data-preview-net-gap]',sellerGoal&&purchase?money(sellerNet-sellerGoal):'—')
}

document.addEventListener('submit',async(event)=>{
  const form=event.target;if(!(form instanceof HTMLFormElement))return
  const match=form.matches('[data-jj-v62-profile],[data-jj-v62-outreach-form],[data-jj-v62-doc-form],[data-jj-v62-global-capital],[data-jj-v62-seller-form],[data-jj-v62-offer-form],[data-jj-v62-disposition-form],[data-jj-v62-buyer-offer],[data-jj-v62-actuals-form]');if(!match)return
  event.preventDefault();if(busy)return;busy=true
  try{
    if(form.matches('[data-jj-v62-profile]')){await submitProfile(form);toast('Title & equity research saved.')}
    else if(form.matches('[data-jj-v62-outreach-form]')){await submitOutreach(form);toast('Outreach logged.')}
    else if(form.matches('[data-jj-v62-doc-form]')){await submitDoc(form);toast('Document saved.')}
    else if(form.matches('[data-jj-v62-global-capital]')){await submitCapital(form);toast('Capital source saved.');await renderCustom();return}
    else if(form.matches('[data-jj-v62-seller-form]')){await submitSeller(form);toast('Seller situation saved.')}
    else if(form.matches('[data-jj-v62-offer-form]')){await submitOffer(form);toast('Offer scenario saved.')}
    else if(form.matches('[data-jj-v62-disposition-form]')){await submitDisposition(form);toast('Disposition saved.')}
    else if(form.matches('[data-jj-v62-buyer-offer]')){await submitBuyerOffer(form);toast('Buyer offer recorded.')}
    else if(form.matches('[data-jj-v62-actuals-form]')){await submitActuals(form);toast('Actual results saved.')}
    await refreshDealExtras()
  }catch(error){window.alert(error?.message||'JJ could not save that record.')}finally{busy=false}
},true)

document.addEventListener('input',(event)=>{
  const form=event.target.closest?.('[data-jj-v62-offer-form]')
  if(form)updateOfferPreview(form)
})

document.addEventListener('click',async(event)=>{
  const custom=event.target.closest('[data-jj-v62-view]');if(custom){customView=custom.dataset.jjV62View;document.querySelectorAll('.nav button').forEach(x=>x.classList.remove('active'));custom.classList.add('active');await renderCustom();return}
  if(event.target.closest('[data-view]')){customView=null;setTimeout(()=>{addCustomNav();mountDealExtras();patchDashboardCopy()},80);return}
  const open=event.target.closest('[data-jj-v62-open]');if(open){customView=null;const nav=document.querySelector('[data-view="properties"]');nav?.click();let tries=0;const timer=setInterval(()=>{tries++;const b=[...document.querySelectorAll('[data-open-property]')].find(x=>x.dataset.openProperty===open.dataset.jjV62Open);if(b){clearInterval(timer);b.click()}if(tries>40)clearInterval(timer)},60)}
})

async function mount(){
  ensureStyles();addCustomNav();patchDashboardCopy();if(customView){const view=document.querySelector('#view');if(view&&!view.querySelector('[data-jj-v62-global]'))await renderCustom();return}await mountDealExtras()
}

const observer=new MutationObserver(()=>{clearTimeout(window.__jjV62Timer);window.__jjV62Timer=setTimeout(mount,100)})
observer.observe(document.documentElement,{childList:true,subtree:true})
setInterval(mount,1400)
mount()