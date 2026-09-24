import { supabase } from './supabase.js'

const esc=(v='')=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#039;')
let loading=false,rendered=false

async function renderCoverage(){
  if(rendered||loading)return
  const sourceEdge=[...document.querySelectorAll('h3')].find(h=>h.textContent.trim().toUpperCase()==='MEASURED SOURCE EDGE')?.closest('.panel')
  const changed=[...document.querySelectorAll('h3')].find(h=>h.textContent.trim().toUpperCase()==='WHAT CHANGED TODAY')?.closest('.panel')
  const anchor=sourceEdge||changed
  if(!anchor)return
  loading=true
  try{
    const [coverageR,opraR]=await Promise.all([
      supabase.from('v_municipality_early_signal_coverage').select('*').order('county').order('municipality'),
      supabase.from('opra_requests').select('id,status,due_at,request_type',{count:'exact'})
    ])
    if(coverageR.error)return
    const rows=coverageR.data||[]
    const total=rows.length
    const monmouth=rows.filter(r=>r.county==='Monmouth').length
    const ocean=rows.filter(r=>r.county==='Ocean').length
    const mapped=rows.reduce((s,r)=>s+Number(r.mapped_source_count||0),0)
    const possible=total*4
    const townsWithAny=rows.filter(r=>Number(r.mapped_source_count||0)>0).length
    const openOpra=(opraR.data||[]).filter(r=>!['Complete','Closed','Denied'].includes(r.status)).length
    const panel=document.createElement('section')
    panel.className='panel'
    panel.setAttribute('data-jj-coverage','true')
    panel.style.marginBottom='18px'
    panel.innerHTML=`
      <div class="section-head"><div><h3>86-TOWN EARLY-SIGNAL NETWORK</h3><p class="sub">County-official municipality catalog plus a source map for tax-sale, vacancy, code and water/sewer signals. A source is counted only after its exact endpoint is verified.</p></div></div>
      <div class="metrics">
        <div class="card"><small>Municipal targets</small><strong class="metric">${total}</strong><span class="metric-note">${monmouth} Monmouth · ${ocean} Ocean</span></div>
        <div class="card"><small>Towns with mapped local source</small><strong class="metric">${townsWithAny}</strong><span class="metric-note">out of ${total}</span></div>
        <div class="card"><small>Verified local source categories</small><strong class="metric">${mapped}/${possible}</strong><span class="metric-note">tax · vacancy · code · utility</span></div>
        <div class="card"><small>Open records requests</small><strong class="metric">${openOpra}</strong><span class="metric-note">tracked separately from automated sources</span></div>
      </div>
      <div class="jj-alert" style="margin-top:12px"><strong>Moat status:</strong> the full municipal universe is cataloged. Unmapped endpoints are shown as gaps instead of being treated as data coverage. This matrix is where JJ expands earlier than sheriff-stage inventory.</div>
      <details style="margin-top:12px"><summary>View municipality coverage matrix</summary><div class="table-wrap" style="margin-top:10px"><table><thead><tr><th>Town</th><th>County</th><th>Tax sale</th><th>Vacancy</th><th>Code</th><th>Water/sewer</th><th>Mapped</th></tr></thead><tbody>${rows.map(r=>`<tr><td>${esc(r.municipality)}</td><td>${esc(r.county)}</td><td>${esc(r.tax_sale_status)}</td><td>${esc(r.vacant_property_status)}</td><td>${esc(r.code_status)}</td><td>${esc(r.water_sewer_status)}</td><td>${Number(r.mapped_source_count||0)}/4</td></tr>`).join('')}</tbody></table></div></details>`
    anchor.insertAdjacentElement(sourceEdge?'afterend':'beforebegin',panel)
    rendered=true
  }catch(error){console.error('JJ municipality coverage',error)}finally{loading=false}
}
const observer=new MutationObserver(()=>queueMicrotask(renderCoverage))
observer.observe(document.documentElement,{childList:true,subtree:true})
renderCoverage()
