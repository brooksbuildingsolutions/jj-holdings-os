import { supabase } from './supabase.js'

const esc=(v='')=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#039;')
const money=(v)=>{const n=Number(v);return Number.isFinite(n)?new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0}).format(n):'—'}
const date=(v)=>{if(!v)return'—';const d=new Date(v);return Number.isNaN(d.getTime())?'—':new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',year:'numeric'}).format(d)}
const propertyId=()=>document.querySelector('#refresh-intelligence[data-property-id]')?.dataset.propertyId||null
let busy=false
const loaded=new Set()

async function renderSheriffDetail(){
  const pid=propertyId(),detail=document.querySelector('.property-detail')
  if(!pid||!detail||busy||loaded.has(pid))return
  busy=true
  try{
    const signalsR=await supabase.from('public_signals').select('id,sheriff_number,case_number,event_status,event_date,source_url,county').eq('property_id',pid).eq('signal_type','sheriff_foreclosure_sale').order('event_date',{ascending:true})
    const signals=signalsR.data||[]
    if(!signals.length){loaded.add(pid);return}
    const ids=signals.map(s=>s.id)
    const [detailsR,historyR]=await Promise.all([
      supabase.from('sheriff_signal_details').select('*').in('public_signal_id',ids),
      supabase.from('sheriff_signal_detail_history').select('public_signal_id,observed_at,snapshot').in('public_signal_id',ids).order('observed_at',{ascending:false}).limit(30)
    ])
    const details=detailsR.data||[], history=historyR.data||[]
    let panel=detail.querySelector('[data-jj-sheriff-detail]')
    if(!panel){panel=document.createElement('section');panel.className='panel';panel.setAttribute('data-jj-sheriff-detail','true');panel.style.marginTop='18px';const engine=detail.querySelector('[data-jj-deal-engine]');if(engine)engine.insertAdjacentElement('afterend',panel);else detail.prepend(panel)}
    panel.innerHTML=`
      <div class="section-head"><div><h3>FORECLOSURE DETAIL — ORIGINAL SOURCE</h3><p class="sub">JJ follows the summary signal into the underlying sheriff notice/detail record and keeps changes separate from the list feed.</p></div></div>
      ${signals.map(signal=>{
        const d=details.find(x=>x.public_signal_id===signal.id)
        const h=history.filter(x=>x.public_signal_id===signal.id)
        if(!d)return `<div class="jj-alert"><strong>${esc(signal.sheriff_number||'Sheriff record')}</strong> — detailed source has not been read yet. Summary status: ${esc(signal.event_status||'—')} · sale ${date(signal.event_date)}. ${signal.source_url?`<a href="${esc(signal.source_url)}" target="_blank" rel="noreferrer">Open original source</a>`:''}</div>`
        const useful=Boolean(d.case_number||d.judgment_amount||d.upset_price||d.opening_bid||d.adjournment_count||d.bankruptcy_flag)
        return `<div style="margin-bottom:16px">
          <div class="jj-truth-strip">
            <div class="jj-truth-card"><small>Sheriff #</small><strong>${esc(signal.sheriff_number||'—')}</strong></div>
            <div class="jj-truth-card"><small>Docket / case</small><strong>${esc(d.case_number||signal.case_number||'Not exposed')}</strong></div>
            <div class="jj-truth-card"><small>Sale date / status</small><strong>${date(d.sale_date||signal.event_date)} · ${esc(d.status||signal.event_status||'—')}</strong></div>
            <div class="jj-truth-card"><small>Upset price</small><strong>${d.upset_price!==null?money(d.upset_price):'Not exposed'}</strong></div>
          </div>
          <div class="table-wrap"><table><tbody>
            <tr><th>Judgment amount</th><td>${d.judgment_amount!==null?money(d.judgment_amount):'Not exposed by parsed source'}</td></tr>
            <tr><th>Opening bid</th><td>${d.opening_bid!==null?money(d.opening_bid):'Not exposed by parsed source'}</td></tr>
            <tr><th>Adjournment signals</th><td>${d.adjournment_count||0}</td></tr>
            <tr><th>Bankruptcy flag in public detail</th><td>${d.bankruptcy_flag?'Yes':'No public bankruptcy flag detected in parsed detail'}</td></tr>
            <tr><th>Detail changes captured</th><td>${h.length}</td></tr>
            <tr><th>Detail source</th><td><a href="${esc(d.detail_source_url)}" target="_blank" rel="noreferrer">Open original detail</a></td></tr>
          </tbody></table></div>
          ${useful?'':`<p class="sub">This source currently exposes little parser-readable financial detail. JJ preserves the official link and does not invent missing fields.</p>`}
          ${Array.isArray(d.status_history)&&d.status_history.length?`<p><strong>Status history found in detail:</strong> ${d.status_history.map(x=>`${x.date?date(x.date)+' · ':''}${esc(x.status)}`).join('; ')}</p>`:''}
        </div>`
      }).join('')}`
    loaded.add(pid)
  }catch(error){console.error('JJ sheriff detail UI',error)}finally{busy=false}
}

const observer=new MutationObserver(()=>queueMicrotask(renderSheriffDetail))
observer.observe(document.documentElement,{childList:true,subtree:true})
renderSheriffDetail()
