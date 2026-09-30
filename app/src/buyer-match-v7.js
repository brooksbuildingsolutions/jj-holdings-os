import { supabase } from './supabase.js'

let lastKey=''
let loading=false

const esc=(v='')=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#039;')
const money=(v)=>v===null||v===undefined||v===''?'—':new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0}).format(Number(v)||0)
const propertyId=()=>document.querySelector('#refresh-intelligence[data-property-id]')?.dataset.propertyId||null

function normalizeList(value){ return Array.isArray(value)?value.map(x=>String(x).toLowerCase()):[] }

function scorePartner(partner,property,targetPrice){
  let score=0;const reasons=[]
  const counties=normalizeList(partner.target_counties),types=normalizeList(partner.property_types)
  if(!counties.length||counties.includes(String(property.county||'').toLowerCase())){score+=3;reasons.push('county fit')}
  else return null
  if(!types.length||types.some(t=>String(property.property_type||'').toLowerCase().includes(t)||t.includes(String(property.property_type||'').toLowerCase()))){score+=2;reasons.push('property-type fit')}
  if(targetPrice){
    const min=Number(partner.amount_min||0),max=Number(partner.amount_max||0)
    if((!min||targetPrice>=min)&&(!max||targetPrice<=max)){score+=3;reasons.push('price fits saved range')}
    else if(min||max){score-=3;reasons.push('price outside saved range')}
  }
  if(partner.proof_status==='Verified'){score+=3;reasons.push('proof verified')}
  else if(partner.proof_status==='Requested'){score+=1;reasons.push('proof requested')}
  if(partner.capital_type==='Cash buyer'){score+=2;reasons.push('cash buyer')}
  return {partner,score,reasons}
}

async function mount(){
  const id=propertyId();const grid=document.querySelector('[data-jj-v6-deal] .jj-v6-grid');if(!id||!grid||loading)return
  const disposition=grid.querySelector('[data-jj-v62-disposition]');if(!disposition)return
  const key=`${id}:${disposition.dataset.jjV62Disposition||''}`
  if(grid.querySelector(`[data-jj-v7-buyer-match="${id}"]`)&&lastKey===key)return
  loading=true
  try{
    const [property,partners,offers,dispo]=await Promise.all([
      supabase.from('properties').select('id,county,property_type').eq('id',id).maybeSingle(),
      supabase.from('capital_partners').select('id,display_name,capital_type,amount_min,amount_max,target_counties,property_types,proof_status,terms_summary').eq('active',true),
      supabase.from('offer_scenarios').select('end_buyer_price,investor_max_price,created_at').eq('property_id',id).order('created_at',{ascending:false}).limit(1),
      supabase.from('deal_dispositions').select('asking_price_to_buyer').eq('property_id',id).maybeSingle(),
    ])
    if(property.error||partners.error)return
    const targetPrice=Number(dispo.data?.asking_price_to_buyer||offers.data?.[0]?.end_buyer_price||offers.data?.[0]?.investor_max_price||0)||null
    const matches=(partners.data||[]).filter(p=>['Cash buyer','Equity','Joint venture'].includes(p.capital_type)).map(p=>scorePartner(p,property.data||{},targetPrice)).filter(Boolean).sort((a,b)=>b.score-a.score).slice(0,5)
    grid.querySelectorAll('[data-jj-v7-buyer-match]').forEach(x=>x.remove())
    const card=document.createElement('section');card.className='jj-v6-card';card.dataset.jjV7BuyerMatch=id
    card.innerHTML=`<h3>Buyer match suggestions</h3><p class="sub">Ranked from the buy boxes and proof status you actually saved${targetPrice?` against ${esc(money(targetPrice))}`:''}. A suggestion is not a commitment.</p>${matches.length?matches.map(m=>`<div style="padding:9px 0;border-bottom:1px solid var(--line)"><div class="jj-v6-head"><strong>${esc(m.partner.display_name)}</strong><button type="button" class="secondary mini" data-jj-v7-use-buyer="${esc(m.partner.id)}">Use in disposition</button></div><div class="tiny">${esc(m.partner.capital_type)} · ${esc(m.partner.proof_status)} · ${esc(m.reasons.join(' · '))}</div><div class="tiny">Saved range ${esc(money(m.partner.amount_min))}–${esc(money(m.partner.amount_max))}${m.partner.terms_summary?` · ${esc(m.partner.terms_summary)}`:''}</div></div>`).join(''):'<p class="sub">No saved buyer fits this property yet. Add real buyers in Capital & Buyers, including proof status and buy box.</p>'}`
    disposition.insertAdjacentElement('afterend',card);lastKey=key
  }finally{loading=false}
}

document.addEventListener('click',(event)=>{
  const button=event.target.closest('[data-jj-v7-use-buyer]');if(!button)return
  const select=document.querySelector('[data-jj-v62-disposition-form] select[name="selected_buyer_id"]')
  if(select){select.value=button.dataset.jjV7UseBuyer;select.dispatchEvent(new Event('change',{bubbles:true}));document.querySelector('[data-jj-v62-disposition]')?.scrollIntoView({behavior:'smooth',block:'center'})}
})

const observer=new MutationObserver(()=>{clearTimeout(window.__jjBuyerMatchV7);window.__jjBuyerMatchV7=setTimeout(mount,120)})
observer.observe(document.documentElement,{childList:true,subtree:true})
setInterval(mount,1800)
mount()
