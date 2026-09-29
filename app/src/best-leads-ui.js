import { safeSourceUrl } from './lead-evidence.mjs'
import { supabase } from './supabase.js'

let snapshot = null
let snapshotAt = 0
let loading = null
let mounting = false

const esc = (value = '') => String(value ?? '')
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;')
  .replaceAll("'", '&#039;')

const fmtDate = (value) => {
  if (!value) return 'Unknown date'
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? 'Unknown date'
    : new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(date)
}

const daysUntil = (value) => {
  if (!value) return null
  const n = Math.ceil((new Date(value).getTime() - Date.now()) / 86400000)
  return Number.isFinite(n) ? n : null
}

const daysSince = (value) => {
  if (!value) return null
  const n = Math.floor((Date.now() - new Date(value).getTime()) / 86400000)
  return Number.isFinite(n) ? n : null
}

const lagHours = (signal) => {
  const published = Date.parse(signal?.source_published_at || '')
  const firstSeen = Date.parse(signal?.first_seen_at || '')
  if (!Number.isFinite(published) || !Number.isFinite(firstSeen) || firstSeen < published) return null
  return (firstSeen - published) / 3600000
}

const lagLabel = (signal) => {
  const hours = lagHours(signal)
  if (hours === null) return { text: 'Detection speed unknown', cls: '' }
  if (hours < 1) return { text: `JJ caught it in ${Math.max(1, Math.round(hours * 60))} min`, cls: 'good' }
  if (hours <= 24) return { text: `JJ caught it in ${Math.round(hours)} hr`, cls: 'good' }
  if (hours <= 72) return { text: `JJ detected ${Math.round(hours / 24)} days after publication`, cls: 'warn' }
  return { text: `JJ detected ${Math.round(hours / 24)} days after publication`, cls: 'bad' }
}

function timingInfo(signal) {
  const type = String(signal?.signal_type || '').toLowerCase()
  const eventDays = daysUntil(signal?.event_date)
  const publishedAge = daysSince(signal?.source_published_at || signal?.first_seen_at)

  if (type.includes('municipal_tax_sale')) {
    return {
      headline: eventDays === null ? 'Date unknown' : eventDays < 0 ? `${Math.abs(eventDays)} days past` : `${eventDays} days`,
      label: `Until municipal tax-lien sale · ${fmtDate(signal?.event_date)}`,
      note: 'This is a tax-lien sale signal, not a sheriff foreclosure sale.',
      next: signal?.queue_next_action || 'Verify current tax/redemption status, owner/mailing record, title/payoff, and whether a mortgage foreclosure is also active.',
      sort: eventDays !== null && eventDays >= 0 ? eventDays : 999,
    }
  }

  if (type.includes('foreclosure') || type.includes('lis_pendens')) {
    return {
      headline: publishedAge === null ? 'Recent filing' : publishedAge === 0 ? 'Today' : `${publishedAge} days ago`,
      label: `Foreclosure filing signal · ${fmtDate(signal?.source_published_at || signal?.event_date)}`,
      note: 'A filing is an early distress signal; it is not a sheriff-sale deadline.',
      next: signal?.queue_next_action || 'Confirm the case is active, then verify owner/title/payoff before outreach or underwriting.',
      sort: publishedAge === null ? 90 : Math.max(0, Math.min(90, publishedAge)),
    }
  }

  return {
    headline: eventDays !== null && eventDays >= 0 ? `${eventDays} days` : 'Recent signal',
    label: signal?.stage_label || 'Early public signal',
    note: 'Read the official source before treating the date as a deadline.',
    next: signal?.queue_next_action || 'Verify what the official event means, then verify owner/title/payoff before underwriting or outreach.',
    sort: eventDays !== null && eventDays >= 0 ? eventDays : publishedAge === null ? 999 : publishedAge,
  }
}

function ensureStyles() {
  if (document.querySelector('[data-jj-best-leads-styles]')) return
  const style = document.createElement('style')
  style.dataset.jjBestLeadsStyles = 'true'
  style.textContent = `
    .jj-best-leads { border-color:rgba(98,176,255,.55); background:linear-gradient(180deg,rgba(44,91,145,.16),var(--panel)); }
    .jj-best-head { display:flex; justify-content:space-between; gap:12px; align-items:flex-start; flex-wrap:wrap; }
    .jj-best-head h3 { margin:0 0 4px; }
    .jj-best-note { margin-top:10px; padding:10px 12px; border-left:3px solid #62b0ff; background:rgba(98,176,255,.07); border-radius:8px; }
    .jj-best-note.bad { border-left-color:#ff9b9b; background:rgba(255,155,155,.08); }
    .jj-best-list { display:grid; gap:10px; margin-top:12px; }
    .jj-best-card { border:1px solid var(--line); border-radius:11px; padding:14px; background:rgba(255,255,255,.025); }
    .jj-best-row { display:grid; grid-template-columns:minmax(220px,1.2fr) minmax(180px,.8fr) minmax(220px,1.2fr); gap:12px; align-items:start; }
    .jj-best-rank { color:#62b0ff; font-size:11px; font-weight:900; letter-spacing:.08em; }
    .jj-best-address { font-size:17px; font-weight:900; margin:3px 0; }
    .jj-best-clock strong { display:block; font-size:28px; line-height:1.05; margin-bottom:4px; }
    .jj-best-clock span { color:var(--muted); }
    .jj-best-next strong { display:block; margin-bottom:5px; }
    .jj-best-next p { margin:0; line-height:1.42; }
    .jj-best-meta { display:flex; gap:6px; flex-wrap:wrap; margin-top:9px; }
    .jj-best-actions { display:flex; gap:8px; flex-wrap:wrap; margin-top:10px; }
    .jj-lag.good { border-color:rgba(81,207,102,.5); }
    .jj-lag.warn { border-color:rgba(233,190,103,.55); }
    .jj-lag.bad { border-color:rgba(255,155,155,.55); }
    @media(max-width:900px){.jj-best-row{grid-template-columns:1fr}.jj-best-clock strong{font-size:24px}}
  `
  document.head.appendChild(style)
}

function compactError(result, label) {
  if (!result?.error) return null
  const message = result.error.message || result.error.details || 'Unknown data error'
  return `${label}: ${message}`
}

async function loadData(force = false) {
  if (!force && snapshot && Date.now() - snapshotAt < 30000) return snapshot
  if (loading) return loading

  loading = (async () => {
    const [queueResult, dealsResult, unlinkedResult] = await Promise.all([
      supabase.from('v_best_leads_queue')
        .select('property_id,address_line1,municipality,county,zip,block,lot,verification_status,research_priority_score,acquisition_stage,stage_label,qualifying_signal_count,signal_id,signal_type,event_status,event_date,source_published_at,first_seen_at,last_seen_at,material_change,source_url,data_confidence,why_now,queue_next_action')
        .eq('acquisition_stage', 'FIRST_OFFER')
        .in('county', ['Monmouth', 'Ocean'])
        .limit(500),
      supabase.from('deals')
        .select('id,property_id,stage,status,next_action')
        .neq('status', 'Closed'),
      supabase.from('v_acquisition_signal_stage')
        .select('id')
        .eq('acquisition_stage', 'FIRST_OFFER')
        .is('property_id', null)
        .in('county', ['Monmouth', 'Ocean'])
        .limit(2000),
    ])

    const errors = [
      compactError(queueResult, 'Verified lead queue'),
      compactError(dealsResult, 'Deal files'),
      compactError(unlinkedResult, 'Unlinked signal count'),
    ].filter(Boolean)

    if (queueResult.error) {
      snapshot = {
        leads: [],
        deals: [],
        unlinkedCount: 0,
        fatalError: errors.join(' | '),
        warnings: [],
      }
      snapshotAt = Date.now()
      loading = null
      return snapshot
    }

    snapshot = {
      leads: queueResult.data || [],
      deals: dealsResult.data || [],
      unlinkedCount: unlinkedResult.error ? null : (unlinkedResult.data || []).length,
      fatalError: null,
      warnings: errors,
    }
    snapshotAt = Date.now()
    loading = null
    return snapshot
  })().catch((error) => {
    console.error('JJ best leads data', error)
    loading = null
    snapshot = {
      leads: [],
      deals: [],
      unlinkedCount: 0,
      fatalError: error?.message || 'Unexpected lead-data error',
      warnings: [],
    }
    snapshotAt = Date.now()
    return snapshot
  })

  return loading
}

function buildLeads(data) {
  const deals = new Map(data.deals.map((row) => [row.property_id, row]))
  const leads = data.leads
    .filter((lead) => lead.verification_status === 'Verified' && lead.acquisition_stage === 'FIRST_OFFER')
    .map((lead) => {
      const timing = timingInfo(lead)
      const lag = lagLabel(lead)
      const deal = deals.get(lead.property_id) || null
      const readiness = (deal ? 2 : 0) + (lead.block && lead.lot ? 1 : 0)
      return { ...lead, timing, lag, deal, readiness, lagHours: lagHours(lead) }
    })

  leads.sort((a, b) => {
    if (a.timing.sort !== b.timing.sort) return a.timing.sort - b.timing.sort
    if (a.readiness !== b.readiness) return b.readiness - a.readiness
    const aLag = a.lagHours === null ? Number.POSITIVE_INFINITY : a.lagHours
    const bLag = b.lagHours === null ? Number.POSITIVE_INFINITY : b.lagHours
    if (aLag !== bLag) return aLag - bLag
    return String(a.address_line1 || '').localeCompare(String(b.address_line1 || ''))
  })

  return leads
}

function openProperty(propertyId) {
  const nav = document.querySelector('[data-view="properties"]')
  if (!nav) return
  if (!nav.classList.contains('active')) nav.click()
  let tries = 0
  const timer = setInterval(() => {
    tries += 1
    const button = [...document.querySelectorAll('[data-open-property]')]
      .find((node) => node.dataset.openProperty === propertyId)
    if (button) {
      clearInterval(timer)
      button.click()
    }
    if (tries > 30) clearInterval(timer)
  }, 75)
}

function render(firstPanel, data) {
  const old = document.querySelector('[data-jj-best-leads]')
  if (old) old.remove()

  const panel = document.createElement('section')
  panel.className = 'panel jj-best-leads'
  panel.dataset.jjBestLeads = 'true'

  if (data.fatalError) {
    panel.innerHTML = `
      <div class="jj-best-head">
        <div>
          <h3>BEST LEADS RIGHT NOW</h3>
          <p class="sub">Lead data is unavailable. JJ is not treating a failed query as zero leads.</p>
        </div>
        <div class="actions"><button class="secondary mini" type="button" data-jj-best-refresh>Retry</button></div>
      </div>
      <div class="jj-best-note bad"><strong>Lead queue could not be verified.</strong> ${esc(data.fatalError)}</div>
    `
    firstPanel.insertAdjacentElement('beforebegin', panel)
    firstPanel.style.display = 'none'
    firstPanel.dataset.jjHiddenByBestLeads = 'true'
    return
  }

  const leads = buildLeads(data)
  const top = leads.slice(0, 5)
  const sharedClock = top.length > 1 && new Set(top.map((lead) => `${lead.signal_type}|${lead.event_date}`)).size === 1
  const unlinkedText = data.unlinkedCount === null
    ? ' · unlinked early-signal count unavailable'
    : data.unlinkedCount
      ? ` · ${data.unlinkedCount} early signals still need parcel matching`
      : ''
  const warningText = data.warnings.length ? ` Data warning: ${data.warnings.join(' | ')}` : ''

  panel.innerHTML = `
    <div class="jj-best-head">
      <div>
        <h3>BEST LEADS RIGHT NOW</h3>
        <p class="sub">Timing + verified evidence first. This is an operator work queue, not a profit ranking.</p>
      </div>
      <div class="actions">
        <button class="secondary mini" type="button" data-jj-best-refresh>Refresh</button>
        <button class="secondary mini" type="button" data-jj-show-all-early>Show all early signals</button>
      </div>
    </div>
    <div class="jj-best-note"><strong>${leads.length} verified parcel-linked first-offer leads</strong>${esc(unlinkedText)}. ${sharedClock ? `The top leads currently share the same ${esc(fmtDate(top[0].event_date))} event date, so readiness and detection speed are used only as tie-breakers.` : 'The queue is ordered by verified timing, then file readiness.'}${warningText ? `<span class="tiny">${esc(warningText)}</span>` : ''}</div>
    <div class="jj-best-list">
      ${top.length ? top.map((lead, index) => {
        const sourceUrl = safeSourceUrl(lead.source_url)
        return `
        <article class="jj-best-card jj-lag ${esc(lead.lag.cls)}">
          <div class="jj-best-row">
            <div>
              <div class="jj-best-rank">WORK NEXT ${index + 1}</div>
              <div class="jj-best-address">${esc(lead.address_line1 || 'Property')}</div>
              <div class="sub">${esc([lead.municipality, lead.county].filter(Boolean).join(', '))}</div>
              <div class="jj-best-meta">
                <span class="pill good">Parcel verified</span>
                ${lead.deal ? '<span class="pill good">Deal file linked</span>' : '<span class="pill warn">Deal file needed</span>'}
                <span class="pill ${esc(lead.lag.cls)}">${esc(lead.lag.text)}</span>
                ${Number.isFinite(Number(lead.data_confidence)) ? `<span class="pill">Evidence ${esc(lead.data_confidence)}%</span>` : ''}
              </div>
            </div>
            <div class="jj-best-clock">
              <strong>${esc(lead.timing.headline)}</strong>
              <span>${esc(lead.timing.label)}</span>
              <div class="tiny" style="margin-top:6px">${esc(lead.timing.note)}</div>
            </div>
            <div class="jj-best-next">
              <strong>Your next move</strong>
              <p>${esc(lead.timing.next)}</p>
            </div>
          </div>
          <div class="jj-best-actions">
            <button class="primary mini" type="button" data-jj-best-open="${esc(lead.property_id)}">Open deal</button>
            ${sourceUrl ? `<a class="secondary mini" href="${esc(sourceUrl)}" target="_blank" rel="noreferrer">Official source</a>` : ''}
          </div>
        </article>
      `}).join('') : '<div class="empty">No property currently passes the full verified first-offer evidence gate.</div>'}
    </div>
  `

  firstPanel.insertAdjacentElement('beforebegin', panel)
  firstPanel.style.display = 'none'
  firstPanel.dataset.jjHiddenByBestLeads = 'true'
}

async function mount(force = false) {
  if (mounting) return
  const firstPanel = document.querySelector('.jj-first-offer[data-jj-today-v3]')
  if (!firstPanel) return
  if (!force && document.querySelector('[data-jj-best-leads]')) {
    if (firstPanel.dataset.jjShowAllEarly !== 'true') firstPanel.style.display = 'none'
    return
  }

  mounting = true
  try {
    ensureStyles()
    const data = await loadData(force)
    if (!document.querySelector('.jj-first-offer[data-jj-today-v3]')) return
    render(firstPanel, data)
  } catch (error) {
    console.error('JJ best leads', error)
  } finally {
    mounting = false
  }
}

document.addEventListener('click', async (event) => {
  const open = event.target.closest('[data-jj-best-open]')
  if (open) {
    openProperty(open.dataset.jjBestOpen)
    return
  }

  const showAll = event.target.closest('[data-jj-show-all-early]')
  if (showAll) {
    const firstPanel = document.querySelector('.jj-first-offer[data-jj-today-v3]')
    if (!firstPanel) return
    const showing = firstPanel.dataset.jjShowAllEarly === 'true'
    firstPanel.dataset.jjShowAllEarly = showing ? 'false' : 'true'
    firstPanel.style.display = showing ? 'none' : ''
    showAll.textContent = showing ? 'Show all early signals' : 'Hide all early signals'
    return
  }

  const refresh = event.target.closest('[data-jj-best-refresh]')
  if (refresh) {
    refresh.disabled = true
    refresh.textContent = 'Refreshing…'
    snapshot = null
    snapshotAt = 0
    document.querySelector('[data-jj-best-leads]')?.remove()
    await mount(true)
  }
})

setInterval(() => mount(false), 1000)
mount(false)
