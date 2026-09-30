import { supabase } from './supabase.js'
import { operatorReadiness } from './operator-readiness.js'

const esc=(v='')=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#039;')
const currentPropertyId=()=>document.querySelector('#refresh-intelligence[data-property-id]')?.dataset.propertyId||null
let busy=false,lastId=null

function ensureStyles(){
 if(document.querySelector('[data-jj-pursue-styles]'))return
 const s=document.createElement('style');s.dataset.jjPursueStyles='true';s.textContent=`
 .jj-pursue{margin:14px 0;padding:16px;border:1px solid var(--line);border-radius:12px;background:rgba(255,255,255,.025)}
 .jj-pursue.good{border-color:rgba(81,207,102,.6)}.jj-pursue.warn{border-color:rgba(233,190,103,.6)}.jj-pursue.bad{border-color:rgba(255,155,155,.55)}
 .jj-pursue-head{display:flex;justify-content:space-between;gap:12px;align-items:flex-start;flex-wrap:wrap}.jj-pursue h3{margin:0}.jj-pursue-status{font-weight:900;font-size:18px}
 .jj-pursue-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-top:12px}.jj-pursue-cell{border:1px solid var(--line);border-radius:9px;padding:11px}.jj-pursue-cell small{display:block;color:var(--muted);margin-bottom:5px}
 .jj-pursue-next{margin-top:12px;padding:12px;border-left:3px solid #62b0ff;background:rgba(98,176,255,.07);border-radius:8px}.jj-pursue ul{margin:7px 0 0;padding-left:19px}
 @media(max-width:800px){.jj-pursue-grid{grid-template-columns:1fr}}
 `;document.head.appendChild(s)
}

async function evidenceStatus(propertyId){
 const {data=[]}=await supabase.from('property_evidence').select('fact_key,evidence_status').eq('property_id',propertyId)
 const verified=(key)=>data.some(r=>r.fact_key===key&&r.evidence_status==='Verified')
 const valueScreened=data.some(r=>['zillow_value','redfin_value','realtor_value','official_assessed_value','arv'].includes(r.fact_key)&&['Verified','Estimated'].includes(r.evidence_status))
 return {ownerVerified:verified('current_owner')||verified('owner_mailing_identity'),titleScreened:verified('title_screen')||verified('mortgage_balance')||verified('payoff_status'),valueScreened,rehabScreened:verified('rehab_range')||verified('bbs_rehab_estimate')}
}

async function refresh(){
 const id=currentPropertyId(),detail=document.querySelector('.property-detail');if(!id||!detail||busy)return
 if(id===lastId&&detail.querySelector('[data-jj-pursue]'))return
 busy=true
 try{
  const [pR,sR,opts]=await Promise.all([
   supabase.from('properties').select('id,address_line1,municipality,county,verification_status').eq('id',id).single(),
   supabase.from('public_signals').select('id,property_id,signal_type,event_status,event_date,source_url,source_published_at,first_seen_at,last_seen_at,review_status,acquisition_stage,facts').eq('property_id',id).order('last_seen_at',{ascending:false}),
   evidenceStatus(id)
  ])
  if(pR.error||sR.error)return
  const r=operatorReadiness(pR.data,sR.data||[],opts)
  let mount=detail.querySelector('[data-jj-pursue-mount]');if(!mount){mount=document.createElement('div');mount.dataset.jjPursueMount='true';detail.prepend(mount)}
  const cls=r.underwriteReady?'good':r.actionable?'warn':'bad'
  mount.innerHTML=`<section class="jj-pursue ${cls}" data-jj-pursue>
   <div class="jj-pursue-head"><div><h3>CAN I ACTUALLY PURSUE THIS?</h3><div class="sub">Real-record decision gate before you drive, spend money, or treat the property like a deal.</div></div><div class="jj-pursue-status">${esc(r.status)}</div></div>
   <div class="jj-pursue-grid"><div class="jj-pursue-cell"><small>Verified foreclosure stage</small><strong>${esc(r.foreclosureStage)}</strong></div><div class="jj-pursue-cell"><small>Fresh official evidence</small><strong>${esc(r.officialEvidenceCount)}</strong></div><div class="jj-pursue-cell"><small>Municipal lien</small><strong>${r.municipal.lien?'VERIFIED':'NOT ESTABLISHED'}</strong></div></div>
   ${r.blockers.length?`<div class="jj-pursue-next"><strong>Why not yet</strong><ul>${r.blockers.map(x=>`<li>${esc(x)}</li>`).join('')}</ul></div>`:''}
   ${r.unknowns.length?`<div class="jj-pursue-next"><strong>Finish before underwriting</strong><ul>${r.unknowns.map(x=>`<li>${esc(x)}</li>`).join('')}</ul></div>`:''}
   <div class="jj-pursue-next"><strong>Next move</strong><div>${esc(r.nextAction)}</div></div>
  </section>`
  lastId=id
 }catch(e){console.warn('JJ pursue readiness',e)}finally{busy=false}
}
ensureStyles();new MutationObserver(()=>queueMicrotask(refresh)).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['data-property-id']});refresh()
