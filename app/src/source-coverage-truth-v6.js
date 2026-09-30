import { supabase } from './supabase.js'

let cache = null
let loadedAt = 0

async function load(){
  if(cache && Date.now()-loadedAt<30000)return cache
  const [ready,statuses]=await Promise.all([
    supabase.from('v_first_offer_source_readiness').select('*').maybeSingle(),
    supabase.from('municipality_source_registry').select('tax_sale_status'),
  ])
  const counts={}
  for(const row of statuses.data||[])counts[row.tax_sale_status]=(counts[row.tax_sale_status]||0)+1
  cache={r:ready.data||null,counts};loadedAt=Date.now();return cache
}

async function patch(){
  const {r,counts}=await load();if(!r)return
  for(const metric of document.querySelectorAll('.jj-v6-metric')){
    const small=metric.querySelector('small')
    if(small?.textContent?.trim()!=='Local source coverage')continue
    small.textContent='Town source map'
    const strong=metric.querySelector('strong')
    const span=metric.querySelector('span')
    if(strong)strong.textContent=`${r.towns_with_any_local_source||0}/${r.municipality_count||86}`
    if(span)span.textContent=`${r.tax_sale_sources||0}/86 tax pages · ${counts.Monitored||0} monitored · ${r.mapped_local_endpoints||0}/${r.possible_local_endpoints||344} distress endpoints`
  }
}

const observer=new MutationObserver(()=>{clearTimeout(window.__jjCoverageTruth);window.__jjCoverageTruth=setTimeout(patch,100)})
observer.observe(document.documentElement,{childList:true,subtree:true})
setInterval(patch,1800)
patch()
