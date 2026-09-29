import { supabase } from './supabase.js'

const cache = new Map()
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

const fmtDateTime = (value) => {
  if (!value) return 'Unknown time'
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? 'Unknown time'
    : new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(date)
}

const daysUntil = (value) => {
  if (!value) return null
  const ms = new Date(value).getTime() - Date.now()
  const days = Math.ceil(ms / 86400000)
  return Number.isFinite(days) ? days : null
}

function detectionLag(signal) {
  const published = Date.parse(signal?.source_published_at || '')
  const firstSeen = Date.parse(signal?.first_seen_at || '')
  if (!Number.isFinite(published) || !Number.isFinite(firstSeen) || firstSeen < published) {
    return {
      headline: 'Unknown',
      detail: 'Publication-to-detection timing is not available yet.',
      hours: null,
      cls: '',
    }
  }

  const hours = (firstSeen - published) / 3600000
  let headline
  if (hours < 1) headline = `${Math.max(1, Math.round(hours * 60))} min`
  else if (hours < 48) headline = `${Math.round(hours)} hours`
  else headline = `${Math.round(hours / 24)} days`

  return {
    headline,
    detail: `Official publication ${fmtDateTime(signal.source_published_at)} · JJ first detected ${fmtDateTime(signal.first_seen_at)}`,
    hours,
    cls: hours <= 24 ? 'good' : hours <= 72 ? 'warn' : 'bad',
  }
}

function ensureStyles() {
  if (document.querySelector('[data-jj-deal-cockpit-styles]')) return
  const style = document.createElement('style')
  style.dataset.jjDealCockpitStyles = 'true'
  style.textContent = `
    .property-detail.jj-simple-deal-view > .panel:not([data-jj-deal-cockpit]) { display:none !important; }
    .jj-deal-cockpit { border-color:rgba(81,207,102,.55); background:linear-gradient(180deg,rgba(43,112,65,.15),var(--panel)); margin-top:16px; }
    .jj-cockpit-head { display:flex; justify-content:space-between; align-items:flex-start; gap:12px; flex-wrap:wrap; }
    .jj-cockpit-head h3 { margin:0 0 4px; }
    .jj-cockpit-timing { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:10px; margin-top:14px; }
    .jj-cockpit-card { border:1px solid var(--line); border-radius:10px; padding:14px; background:rgba(255,255,255,.025); min-height:105px; }
    .jj-cockpit-card.good { border-color:rgba(81,207,102,.5); }
    .jj-cockpit-card.warn { border-color:rgba(233,190,103,.55); }
    .jj-cockpit-card.bad { border-color:rgba(255,155,155,.55); }
    .jj-cockpit-card small { display:block; color:var(--muted); font-weight:800; letter-spacing:.04em; margin-bottom:6px; }
    .jj-cockpit-card strong { display:block; font-size:22px; line-height:1.15; margin-bottom:5px; }
    .jj-cockpit-card.hero strong { font-size:34px; }
    .jj-cockpit-grid { display:grid; grid-template-columns:1fr 1fr; gap:12px; margin-top:12px; }
    .jj-cockpit-box { border:1px solid var(--line); border-radius:10px; padding:14px; background:rgba(255,255,255,.02); }
    .jj-cockpit-box h4 { margin:0 0 8px; }
    .jj-cockpit-box p { margin:5px 0; line-height:1.45; }
    .jj-cockpit-next { font-size:16px; font-weight:700; }
    .jj-cockpit-warning { margin-top:12px; padding:12px 14px; border-left:3px solid #e9be67; border-radius:8px; background:rgba(233,190,103,.08); line-height:1.45; }
    .jj-cockpit-latency { margin-top:12px; padding:12px 14px; border-radius:8px; line-height:1.45; }
    .jj-cockpit-latency.warn { border-left:3px solid #e9be67; background:rgba(233,190,103,.08); }
    .jj-cockpit-latency.bad { border-left:3px solid #ff9b9b; background:rgba(255,155,155,.08); }
    .jj-cockpit-actions { display:flex; gap:8px; flex-wrap:wrap; margin-top:12px; }
    @media(max-width:1100px){.jj-cockpit-timing{grid-template-columns:repeat(2,minmax(0,1fr))}}
    @media(max-width:850px){.jj-cockpit-timing,.jj-cockpit-grid{grid-template-columns:1fr}}
  `
  document.head.appendChild(style)
}

function timingMeaning(signal) {
  const type = String(signal?.signal_type || '').toLowerCase()
  const stage = String(signal?.acquisition_stage || '').toUpperCase()

  if (type.includes('municipal_tax_sale')) {
    return {
      label: 'Municipal tax-lien sale',
      stage: 'Early distress signal',
      warning: 'This is the municipal tax-lien sale date. It is not a sheriff sale and should not be presented as the date ownership of the house transfers.',
      why: 'The municipality published this parcel for tax sale, which creates a real timing signal worth researching before the lien sale occurs.',
      next: 'Verify the owner and mailing address, current tax balance/redemption status, whether any mortgage foreclosure is also active, and the title/payoff picture before deciding on outreach or an offer.'
    }
  }

  if (type.includes('sheriff') || type.includes('auction') || stage === 'LATE_PRE_SALE') {
    return {
      label: 'Sheriff / auction date',
      stage: 'Late-stage timing',
      warning: 'This is late in the process. Confirm adjournment, cancellation, bankruptcy and current sale status before relying on the date.',
      why: 'A public sale has been scheduled, so the remaining owner-acquisition window may be short.',
      next: 'Verify the current sale status, title/payoff and owner contact path immediately before deciding whether an owner transaction is still possible.'
    }
  }

  if (type.includes('foreclosure') || type.includes('lis_pendens')) {
    return {
      label: 'Foreclosure filing',
      stage: 'Early foreclosure timing',
      warning: 'A filing date is an early process signal, not proof of the current payoff, owner intent or sale deadline.',
      why: 'A foreclosure-related public filing can create an earlier research window than sheriff-sale inventory.',
      next: 'Confirm the case is still active, verify ownership/title and payoff, then complete the property-specific legal and economic screens before outreach.'
    }
  }

  return {
    label: signal?.acquisition_stage_label || 'Public distress signal',
    stage: stage === 'FIRST_OFFER' ? 'Early research window' : 'Research signal',
    warning: 'The event date must be interpreted according to the underlying source. JJ should not turn every public date into a foreclosure deadline.',
    why: 'JJ found a current public signal linked to this parcel.',
    next: 'Read the official source, verify what the date actually represents, then verify ownership/title/payoff before underwriting or outreach.'
  }
}

async function load(propertyId) {
  if (cache.has(propertyId)) return cache.get(propertyId)
  const promise = (async () => {
    const [propertyResult, signalResult] = await Promise.all([
      supabase.from('properties')
        .select('id,address_line1,municipality,county,block,lot,verification_status')
        .eq('id', propertyId)
        .single(),
      supabase.from('v_acquisition_signal_stage')
        .select('id,property_id,signal_type,event_status,event_date,source_url,source_published_at,first_seen_at,last_seen_at,acquisition_stage,acquisition_stage_label,is_first_offer_window')
        .eq('property_id', propertyId)
        .order('event_date', { ascending: true })
        .limit(25),
    ])

    const signals = signalResult.data || []
    const late = signals.find((row) => String(row.acquisition_stage || '').toUpperCase() === 'LATE_PRE_SALE')
    const first = signals.find((row) => String(row.acquisition_stage || '').toUpperCase() === 'FIRST_OFFER')
    const active = late || first || signals[0] || null
    return { property: propertyResult.data || null, signal: active }
  })()
  cache.set(propertyId, promise)
  return promise
}

function correctVerificationWording(detail) {
  const sub = detail.querySelector(':scope > .section-head .sub')
  if (sub && / · Verified\s*$/.test(sub.textContent || '')) {
    sub.textContent = sub.textContent.replace(/ · Verified\s*$/, ' · Parcel verified')
  }

  detail.querySelectorAll('strong').forEach((node) => {
    if (node.textContent.trim() === 'Verification state:') {
      const next = node.nextSibling
      if (next?.nodeType === Node.TEXT_NODE && next.textContent.trim() === 'Verified') next.textContent = ' Parcel verified'
    }
  })
}

function render(detail, bundle) {
  const { property, signal } = bundle
  const existing = detail.querySelector('[data-jj-deal-cockpit]')
  if (existing) existing.remove()

  const meaning = timingMeaning(signal)
  const days = daysUntil(signal?.event_date)
  const daysText = days === null ? 'No date' : days < 0 ? `${Math.abs(days)} days past` : `${days} days`
  const dateText = signal?.event_date ? fmtDate(signal.event_date) : 'No event date'
  const parcelState = property?.verification_status === 'Verified' ? 'Parcel verified' : 'Parcel needs verification'
  const actionState = signal ? 'Research now' : 'Hold — verify signal'
  const lag = detectionLag(signal)

  const panel = document.createElement('section')
  panel.className = 'panel jj-deal-cockpit'
  panel.dataset.jjDealCockpit = property?.id || 'unknown'
  panel.innerHTML = `
    <div class="jj-cockpit-head">
      <div>
        <h3>WHAT MATTERS RIGHT NOW</h3>
        <p class="sub">Timing first. Then verification. Then economics.</p>
      </div>
      <span class="pill ${signal?.acquisition_stage === 'FIRST_OFFER' ? 'good' : signal?.acquisition_stage === 'LATE_PRE_SALE' ? 'warn' : ''}">${esc(meaning.stage)}</span>
    </div>

    <div class="jj-cockpit-timing">
      <div class="jj-cockpit-card hero"><small>TIME LEFT ON THIS SIGNAL</small><strong>${esc(daysText)}</strong><span>${esc(meaning.label)} · ${esc(dateText)}</span></div>
      <div class="jj-cockpit-card ${esc(lag.cls)}"><small>JJ DETECTION SPEED</small><strong>${esc(lag.headline)}</strong><span>${esc(lag.detail)}</span></div>
      <div class="jj-cockpit-card"><small>WHAT IS VERIFIED</small><strong>${esc(parcelState)}</strong><span>${property?.block && property?.lot ? `Block ${esc(property.block)} · Lot ${esc(property.lot)}` : 'Block/lot still needs confirmation'}</span></div>
      <div class="jj-cockpit-card"><small>WHAT YOU SHOULD DO</small><strong>${esc(actionState)}</strong><span>Do not underwrite or make an offer from the timing signal alone.</span></div>
    </div>

    ${lag.hours !== null && lag.hours > 24 ? `<div class="jj-cockpit-latency ${lag.hours > 72 ? 'bad' : 'warn'}"><strong>Timing-edge problem:</strong> JJ found this ${esc(lag.headline)} after the official publication. If timing is the advantage, this source needs to be caught faster. The property can still be researched, but JJ should not pretend this was an early detection.</div>` : ''}

    <div class="jj-cockpit-grid">
      <div class="jj-cockpit-box"><h4>Why this is on your screen</h4><p>${esc(meaning.why)}</p><p class="tiny">Signal: ${esc(signal?.signal_type || 'None')} · Status: ${esc(signal?.event_status || 'Unknown')} · First seen by JJ: ${esc(fmtDate(signal?.first_seen_at))}</p></div>
      <div class="jj-cockpit-box"><h4>Your next move</h4><p class="jj-cockpit-next">${esc(meaning.next)}</p></div>
    </div>

    <div class="jj-cockpit-warning"><strong>Timing note:</strong> ${esc(meaning.warning)}</div>

    <div class="jj-cockpit-actions">
      ${signal?.source_url ? `<a class="primary" href="${esc(signal.source_url)}" target="_blank" rel="noreferrer">Open official source</a>` : ''}
      <button class="secondary" type="button" data-jj-show-full-deal>Show full research</button>
    </div>
  `

  const anchor = detail.querySelector(':scope > .section-head')
  if (anchor) anchor.insertAdjacentElement('afterend', panel)
  else detail.prepend(panel)

  detail.classList.add('jj-simple-deal-view')
  correctVerificationWording(detail)

  const toggle = panel.querySelector('[data-jj-show-full-deal]')
  toggle?.addEventListener('click', () => {
    const showingFull = detail.classList.toggle('jj-show-full-deal')
    if (showingFull) detail.classList.remove('jj-simple-deal-view')
    else detail.classList.add('jj-simple-deal-view')
    toggle.textContent = showingFull ? 'Hide full research' : 'Show full research'
    correctVerificationWording(detail)
  })
}

async function mount() {
  if (mounting) return
  const detail = document.querySelector('.property-detail')
  const propertyId = document.querySelector('#refresh-intelligence[data-property-id]')?.dataset.propertyId
  if (!detail || !propertyId) return
  if (detail.querySelector(`[data-jj-deal-cockpit="${propertyId}"]`)) {
    correctVerificationWording(detail)
    return
  }

  mounting = true
  try {
    ensureStyles()
    const bundle = await load(propertyId)
    if (!document.querySelector('.property-detail') || document.querySelector('#refresh-intelligence[data-property-id]')?.dataset.propertyId !== propertyId) return
    render(detail, bundle)
  } catch (error) {
    console.error('JJ deal cockpit', error)
  } finally {
    mounting = false
  }
}

setInterval(mount, 800)
mount()
