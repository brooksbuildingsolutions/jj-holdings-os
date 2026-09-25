import { supabase } from './supabase.js'

const esc=(v='')=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#039;')
let mounting=false

function validHttpUrl(value){
  try { const u=new URL(value); return ['http:','https:'].includes(u.protocol) ? u.href : null } catch { return null }
}

function makeSlug(name){
  const base=String(name||'source').toLowerCase().replace(/[^a-z0-9]+/g,'_').replace(/^_+|_+$/g,'').slice(0,40)||'source'
  const suffix=(globalThis.crypto?.randomUUID?.()||`${Date.now()}_${Math.random()}`).replaceAll('-','').slice(0,10)
  return `custom_${base}_${suffix}`
}

async function loadCustomSources(){
  const { data, error } = await supabase.from('source_feeds').select('id,slug,display_name,jurisdiction,source_type,source_url,automation_mode,enabled,metadata,created_at').order('created_at',{ascending:false})
  if(error) throw error
  return (data||[]).filter(row=>row?.metadata?.user_added===true)
}

function rowsHtml(rows){
  if(!rows.length) return '<tr><td colspan="6">No custom research sources added yet.</td></tr>'
  return rows.map(row=>`<tr>
    <td><strong>${esc(row.display_name)}</strong><div class="tiny">${esc(row.source_url)}</div></td>
    <td>${esc(row.jurisdiction||'—')}</td>
    <td>${esc(String(row.source_type||'other').replaceAll('_',' '))}</td>
    <td>${row.metadata?.automation_requested ? '<span class="pill warn">Automation requested</span>' : '<span class="pill">Reference only</span>'}</td>
    <td><a class="secondary mini" href="${esc(row.source_url)}" target="_blank" rel="noopener noreferrer">Open</a></td>
    <td><button class="secondary mini danger" data-remove-custom-source="${esc(row.id)}">Remove</button></td>
  </tr>`).join('')
}

async function renderCustomList(panel){
  const target=panel?.querySelector('[data-custom-source-list]')
  if(!target) return
  target.innerHTML='<tr><td colspan="6">Loading…</td></tr>'
  try { target.innerHTML=rowsHtml(await loadCustomSources()) }
  catch(error){ target.innerHTML=`<tr><td colspan="6" class="error-text">${esc(error?.message||'Could not load custom sources')}</td></tr>` }
}

function panelHtml(){
  return `<section class="panel" data-jj-source-manager style="margin-bottom:18px">
    <div class="section-head"><div><h3>ADD RESEARCH SOURCE</h3><p class="sub">Paste any useful public website here. It is saved as a research reference first; JJ will not label it automated until a verified collector exists for that specific site.</p></div></div>
    <form data-custom-source-form class="grid-2" style="gap:12px">
      <label>Website name<input name="display_name" required placeholder="Example: Brick Township Tax Collector"></label>
      <label>Website URL<input name="source_url" required type="url" placeholder="https://..."></label>
      <label>Jurisdiction<input name="jurisdiction" placeholder="Brick Township, Ocean County, NJ"></label>
      <label>Source type<select name="source_type"><option value="foreclosure">Foreclosure</option><option value="land_records">Land records / clerk</option><option value="tax_records">Tax records</option><option value="tax_sale">Tax sale / lien</option><option value="code_enforcement">Code enforcement</option><option value="vacancy">Vacant property</option><option value="utility">Water / sewer</option><option value="permits">Permits</option><option value="public_notices">Public notices</option><option value="property_sales">Property sales / comps</option><option value="gis">GIS / parcel map</option><option value="environmental">Environmental</option><option value="other" selected>Other</option></select></label>
      <label style="grid-column:1/-1">What is this useful for?<input name="notes" placeholder="Example: delinquent tax list, code liens, pre-foreclosure clues"></label>
      <label style="grid-column:1/-1;display:flex;gap:8px;align-items:center"><input name="automation_requested" type="checkbox" style="width:auto"> Try to automate this source when technically and legally practical</label>
      <div style="grid-column:1/-1;display:flex;gap:10px;align-items:center"><button class="primary" type="submit">Add source</button><span class="status" data-custom-source-status></span></div>
    </form>
    <div class="table-wrap" style="margin-top:14px"><table><thead><tr><th>Source</th><th>Jurisdiction</th><th>Type</th><th>Automation</th><th></th><th></th></tr></thead><tbody data-custom-source-list><tr><td colspan="6">Loading…</td></tr></tbody></table></div>
  </section>`
}

async function saveSource(form){
  const status=form.querySelector('[data-custom-source-status]')
  if(!status) return
  status.className='status'; status.textContent='Saving…'
  const fd=new FormData(form)
  const url=validHttpUrl(String(fd.get('source_url')||'').trim())
  if(!url){ status.className='status error'; status.textContent='Enter a valid http/https URL.'; return }
  const name=String(fd.get('display_name')||'').trim()
  if(!name){ status.className='status error'; status.textContent='Enter a website name.'; return }
  const { data:{ user }, error:userError }=await supabase.auth.getUser()
  if(userError||!user){ status.className='status error'; status.textContent='Could not identify signed-in user.'; return }
  const automationRequested=fd.get('automation_requested')==='on'
  const row={
    owner_user_id:user.id,
    slug:makeSlug(name),
    display_name:name,
    jurisdiction:String(fd.get('jurisdiction')||'').trim()||null,
    source_type:String(fd.get('source_type')||'other'),
    source_url:url,
    automation_mode:'manual',
    poll_minutes:null,
    enabled:true,
    metadata:{
      user_added:true,
      user_added_at:new Date().toISOString(),
      notes:String(fd.get('notes')||'').trim()||null,
      automation_requested:automationRequested,
      automation_status:automationRequested?'pending source-specific verification':'reference-only',
      automation_rule:'Never mark automated merely because a URL was added.'
    }
  }
  const { error }=await supabase.from('source_feeds').insert(row)
  if(error){ status.className='status error'; status.textContent=error.message; return }
  form.reset(); status.className='status'; status.textContent='Source added.'
  await renderCustomList(form.closest('[data-jj-source-manager]'))
}

async function mount(){
  if(mounting || document.querySelector('[data-jj-source-manager]')) return
  const health=[...document.querySelectorAll('h3')].find(h=>h.textContent.trim().toLowerCase()==='public-source health')?.closest('.panel')
  const clerk=document.querySelector('[data-jj-clerk-workspace]')
  const anchor=clerk||health
  if(!anchor) return

  mounting=true
  try {
    anchor.insertAdjacentHTML('beforebegin',panelHtml())
    const panel=document.querySelector('[data-jj-source-manager]')
    if(!panel) return
    const form=panel.querySelector('[data-custom-source-form]')
    form?.addEventListener('submit',async event=>{event.preventDefault();await saveSource(form)})
    panel.addEventListener('click',async event=>{
      const button=event.target.closest('[data-remove-custom-source]')
      if(!button)return
      if(!window.confirm('Remove this custom research source from JJ?'))return
      button.disabled=true
      const { error }=await supabase.from('source_feeds').delete().eq('id',button.dataset.removeCustomSource)
      if(error){ window.alert(error.message); button.disabled=false; return }
      await renderCustomList(panel)
    })
    await renderCustomList(panel)
  } finally {
    mounting=false
  }
}

setTimeout(mount,500)
setInterval(mount,1000)
