import { supabase } from './supabase.js'

let profiles = new Map()
let loadedAt = 0
let loading = null

const money = (value) => {
  const n = Number(value)
  return Number.isFinite(n) ? new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0}).format(n) : '—'
}

async function loadProfiles(){
  if(Date.now()-loadedAt<30000 && profiles.size)return profiles
  if(loading)return loading
  loading=(async()=>{
    const {data,error}=await supabase.from('property_signal_profiles').select('property_id,current_value_estimate,estimated_equity,estimated_equity_pct')
    if(!error){profiles=new Map((data||[]).map(row=>[row.property_id,row]));loadedAt=Date.now()}
    loading=null;return profiles
  })()
  return loading
}

function propertyIdFromRow(row){
  return row.querySelector('[data-jj-v6-open]')?.dataset.jjV6Open || row.querySelector('[data-jj-v62-open]')?.dataset.jjV62Open || null
}

function patchRow(row,map){
  const id=propertyIdFromRow(row);if(!id)return
  const profile=map.get(id)
  const info=row.querySelector(':scope > div:first-child');if(!info)return
  const muted=[...info.querySelectorAll('p.muted')]
  if(muted.length<2)return
  const current=profile?.current_value_estimate!==null&&profile?.current_value_estimate!==undefined ? `${money(profile.current_value_estimate)} current-value estimate` : 'Current value not verified'
  const equity=profile?.estimated_equity!==null&&profile?.estimated_equity!==undefined ? `${money(profile.estimated_equity)} estimated equity` : 'Equity not verified'
  muted[1].textContent=`${current} · ${equity}`
}

function patchDealCard(map){
  const id=document.querySelector('#refresh-intelligence[data-property-id]')?.dataset.propertyId
  if(!id)return
  const profile=map.get(id)
  const cards=[...document.querySelectorAll('[data-jj-v6-deal] .jj-v6-card')]
  const card=cards.find(c=>c.querySelector('h3')?.textContent.trim()==='Deal numbers')
  if(!card)return
  const cells=[...card.querySelectorAll('.jj-v6-kv > div')]
  const current=cells.find(c=>c.querySelector('small')?.textContent.trim()==='Current value estimate')
  if(current){
    const strong=current.querySelector('strong')
    if(strong)strong.textContent=profile?.current_value_estimate!==null&&profile?.current_value_estimate!==undefined ? money(profile.current_value_estimate) : 'Not verified'
  }
}

async function patch(){
  const map=await loadProfiles()
  document.querySelectorAll('.jj-v6-row').forEach(row=>patchRow(row,map))
  patchDealCard(map)
}

const observer=new MutationObserver(()=>{clearTimeout(window.__jjTruthV6);window.__jjTruthV6=setTimeout(patch,90)})
observer.observe(document.documentElement,{childList:true,subtree:true})
setInterval(patch,1800)
patch()
