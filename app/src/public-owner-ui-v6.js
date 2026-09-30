import { supabase } from './supabase.js'

const PARCEL_SOURCE = 'https://maps.nj.gov/arcgis/rest/services/Framework/Cadastral/MapServer/0'
let working = new Set()

const esc = (value='') => String(value ?? '')
  .replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
  .replaceAll('"','&quot;').replaceAll("'",'&#039;')
const money = (value) => value === null || value === undefined || value === '' ? '—' : new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0}).format(Number(value)||0)
const date = (value) => value ? new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',year:'numeric'}).format(new Date(`${value}T12:00:00`)) : '—'

function propertyId(){ return document.querySelector('#refresh-intelligence[data-property-id]')?.dataset.propertyId || null }

async function readSnapshot(id){
  const [contacts,profile] = await Promise.all([
    supabase.from('property_contacts').select('id,full_name,mailing_address,verification_status,updated_at,do_not_contact,source_url,notes').eq('property_id',id).eq('source_url',PARCEL_SOURCE).order('updated_at',{ascending:false}).limit(1),
    supabase.from('property_signal_profiles').select('last_deed_date,last_deed_price,data_confidence,source_notes').eq('property_id',id).maybeSingle(),
  ])
  return {contact:contacts.data?.[0] || null, profile:profile.data || null}
}

function renderCard(id,snapshot,statusText=''){
  const grid=document.querySelector('[data-jj-v6-deal] .jj-v6-grid')
  if(!grid || propertyId()!==id)return
  let card=grid.querySelector('[data-jj-public-owner]')
  if(!card){card=document.createElement('section');card.className='jj-v6-card';card.dataset.jjPublicOwner=id;grid.prepend(card)}
  const c=snapshot.contact,p=snapshot.profile||{}
  card.innerHTML=`<div class="jj-v6-head"><div><h3>Public owner & deed snapshot</h3><p class="sub">Pulled from New Jersey's public parcel/MOD-IV composite. Confirm current deed/title before relying on ownership.</p></div><button class="secondary mini" type="button" data-jj-owner-refresh="${esc(id)}">Refresh public record</button></div>${statusText?`<div class="jj-v6-banner" style="margin:10px 0">${esc(statusText)}</div>`:''}<div class="jj-v6-kv"><div><small>Owner on public parcel record</small><strong>${esc(c?.full_name||'Not found')}</strong></div><div><small>Mailing address</small><strong>${esc(c?.mailing_address||'Not found')}</strong></div><div><small>Last deed date</small><strong>${esc(date(p.last_deed_date))}</strong></div><div><small>Last deed price</small><strong>${esc(money(p.last_deed_price))}</strong></div><div><small>Record status</small><strong>${esc(c?.verification_status||'Needs lookup')}</strong></div><div><small>Research confidence</small><strong>${Number.isFinite(Number(p.data_confidence))?`${Number(p.data_confidence)}%`:'—'}</strong></div></div>${c?.do_not_contact?'<div class="jj-v6-banner bad" style="margin-top:10px"><strong>DO NOT CONTACT</strong> is recorded for this contact.</div>':''}`
}

async function enrich(id,manual=false){
  if(!id||working.has(id))return
  working.add(id)
  try{
    const before=await readSnapshot(id)
    if(!manual && before.contact){renderCard(id,before);return}
    renderCard(id,before,'Checking New Jersey public owner/deed data…')
    const {data,error}=await supabase.functions.invoke('enrich-public-owner',{body:{property_id:id}})
    if(error)throw error
    const after=await readSnapshot(id)
    const message=data?.matched===false?'No confident NJ parcel match was found.':data?.owner_found?'Public owner/deed context refreshed.':'Parcel matched, but no owner name was returned.'
    renderCard(id,after,message)
  }catch(error){
    const current=await readSnapshot(id).catch(()=>({contact:null,profile:null}))
    renderCard(id,current,`Public owner lookup failed: ${error?.message||'unknown error'}`)
  }finally{working.delete(id)}
}

async function mount(){
  const id=propertyId();if(!id||!document.querySelector('[data-jj-v6-deal]'))return
  const snap=await readSnapshot(id)
  renderCard(id,snap)
  const key=`jj-owner-looked-up:${id}`
  if(!snap.contact && !sessionStorage.getItem(key)){
    sessionStorage.setItem(key,'1')
    enrich(id,false)
  }
}

document.addEventListener('click',(event)=>{
  const button=event.target.closest('[data-jj-owner-refresh]')
  if(button)enrich(button.dataset.jjOwnerRefresh,true)
})

const observer=new MutationObserver(()=>{clearTimeout(window.__jjOwnerV6);window.__jjOwnerV6=setTimeout(mount,120)})
observer.observe(document.documentElement,{childList:true,subtree:true})
setInterval(mount,1800)
mount()
