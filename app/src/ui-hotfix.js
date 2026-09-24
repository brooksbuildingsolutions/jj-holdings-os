import { supabase } from './supabase.js'

// Phase 5 UI reliability + operator-action bridge.
// Keeps the current UI usable while the main app is being hardened.

const findTextHeading = (text) => [...document.querySelectorAll('h3')]
  .find((heading) => heading.textContent.trim().toUpperCase() === text.toUpperCase())

const currentPropertyId = () => document.querySelector('#refresh-intelligence[data-property-id]')?.dataset.propertyId || null

const injectReliabilityStyles = () => {
  if (document.querySelector('[data-jj-reliability-styles]')) return
  const style = document.createElement('style')
  style.setAttribute('data-jj-reliability-styles', 'true')
  style.textContent = `
    .table-wrap table th:last-child,
    .table-wrap table td:last-child {
      position: sticky;
      right: 0;
      z-index: 2;
      background: #0f1b2d;
      box-shadow: -8px 0 10px rgba(0,0,0,.18);
    }
    .table-wrap table th:last-child { z-index: 3; }
    [data-open-property], [data-promote-signal], [data-review-signal] { white-space: nowrap; }
    [data-jj-action-center] { border: 1px solid rgba(77, 171, 247, .35); }
    [data-jj-action-center] .jj-action-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; margin-top: 12px; }
    [data-jj-action-center] .jj-action-note { margin-top: 12px; padding: 10px 12px; border-radius: 8px; background: rgba(255,255,255,.04); }
    @media (max-width: 760px) { [data-jj-action-center] .jj-action-grid { grid-template-columns: 1fr; } }
  `
  document.head.appendChild(style)
}

let hydrateInFlight = false
let lastHydratedSignature = ''

const hydrateCommandCenterChanges = async () => {
  const changedHeading = findTextHeading('WHAT CHANGED TODAY')
  const panel = changedHeading?.closest('.panel')
  const rows = panel ? [...panel.querySelectorAll('tbody tr')] : []
  if (!rows.length || hydrateInFlight) return

  const signature = `${rows.length}:${rows.map((row) => row.textContent).join('|')}`
  if (signature === lastHydratedSignature) return
  hydrateInFlight = true

  try {
    const { data, error } = await supabase
      .from('meaningful_property_changes')
      .select('property_id,address_line1,county,previous_display,current_display,source_name,observed_at,effective_at')
      .order('observed_at', { ascending: false })
      .limit(rows.length)

    if (error || !Array.isArray(data)) return

    rows.forEach((row, index) => {
      const record = data[index]
      if (!record) return
      const cells = row.querySelectorAll('td')
      if (cells[0]) cells[0].textContent = record.address_line1 || '—'
      if (cells[1]) cells[1].textContent = record.county || '—'
      if (cells[3]) cells[3].textContent = record.previous_display || 'Previous record'
      if (cells[4]) cells[4].textContent = record.current_display || 'Updated'
      if (cells[7]) cells[7].textContent = record.source_name || 'Official source'

      const button = row.querySelector('[data-open-property]')
      if (button && record.property_id) {
        button.dataset.openProperty = record.property_id
        button.textContent = 'Open'
        button.disabled = false
      } else if (button && !record.property_id) {
        button.textContent = 'Needs match'
        button.disabled = true
      }
    })

    lastHydratedSignature = `${rows.length}:${rows.map((row) => row.textContent).join('|')}`
  } finally {
    hydrateInFlight = false
  }
}

const injectQuickActions = () => {
  const detail = document.querySelector('.property-detail')
  if (!detail || detail.querySelector('[data-jj-quick-actions]')) return

  const heading = detail.querySelector('.section-head h3')
  const address = heading?.textContent?.trim() || ''
  const bar = document.createElement('div')
  bar.setAttribute('data-jj-quick-actions', 'true')
  bar.className = 'actions'
  bar.style.margin = '12px 0 18px'
  bar.innerHTML = `
    <button class="primary" type="button" data-jj-next-action>Go to next action</button>
    <button class="secondary" type="button" data-jj-copy-address data-address="${address.replaceAll('&', '&amp;').replaceAll('"', '&quot;')}">Copy address</button>
    <button class="secondary" type="button" data-jj-open-evidence>Open official evidence</button>
  `

  const sectionHead = detail.querySelector('.section-head')
  if (sectionHead) sectionHead.insertAdjacentElement('afterend', bar)
}

const injectActionCenter = () => {
  const detail = document.querySelector('.property-detail')
  if (!detail || detail.querySelector('[data-jj-action-center]')) return

  const propertyId = currentPropertyId()
  if (!propertyId) return

  const center = document.createElement('section')
  center.className = 'panel'
  center.setAttribute('data-jj-action-center', 'true')
  center.style.marginTop = '18px'
  center.innerHTML = `
    <h3>ACTION CENTER</h3>
    <p class="sub">A good lead should immediately turn into a concrete next move.</p>
    <div class="jj-action-grid">
      <button class="primary" type="button" data-jj-start-deal>1. Start / update deal</button>
      <button class="secondary" type="button" data-jj-contact-research>2. Owner + contact research</button>
      <button class="secondary" type="button" data-jj-underwrite>3. Review acquisition numbers</button>
      <button class="secondary" type="button" data-jj-open-evidence>4. Verify official evidence</button>
    </div>
    <div class="jj-action-note" data-jj-contact-status>
      <strong>Contact data:</strong> no verified phone/email provider is connected yet. JJ will not invent contact information. Use the county property record to verify owner/mailing details, then a verified contact source can be connected later.
    </div>
    <div class="status" data-jj-action-status></div>
  `

  const firstGrid = detail.querySelector('.grid-2')
  if (firstGrid) firstGrid.insertAdjacentElement('afterend', center)
  else detail.prepend(center)
}

const syncUiReliability = () => {
  injectReliabilityStyles()
  injectQuickActions()
  injectActionCenter()
  hydrateCommandCenterChanges()
}

const observer = new MutationObserver(syncUiReliability)
observer.observe(document.documentElement, { childList: true, subtree: true })
syncUiReliability()

const openOfficialPropertySearch = async (propertyId) => {
  const { data: property, error } = await supabase
    .from('properties')
    .select('address_line1,municipality,county')
    .eq('id', propertyId)
    .single()

  if (error || !property) {
    window.alert('Property details could not be loaded for contact research.')
    return
  }

  const county = String(property.county || '').toLowerCase()
  const url = county === 'monmouth'
    ? 'https://oprs.co.monmouth.nj.us/Oprs/GooglewithUC/Default.aspx'
    : county === 'ocean'
      ? 'https://tax.co.ocean.nj.us/'
      : null

  const fullAddress = [property.address_line1, property.municipality, property.county, 'NJ'].filter(Boolean).join(', ')
  if (fullAddress) {
    try { await navigator.clipboard.writeText(fullAddress) } catch (_) { /* clipboard may be unavailable */ }
  }

  if (url) window.open(url, '_blank', 'noopener,noreferrer')
  window.alert(url
    ? `Property address copied. The official ${property.county} property search is opening. Verify owner/mailing details there. No verified phone source is connected yet.`
    : 'Property address copied. No county property-search shortcut is configured for this county yet.')
}

const startOrUpdateDeal = async (propertyId, button) => {
  const status = document.querySelector('[data-jj-action-status]')
  if (status) status.textContent = 'Starting deal workflow…'
  button.disabled = true

  try {
    let { data: deal, error } = await supabase
      .from('deals')
      .select('id,property_id,next_action')
      .eq('property_id', propertyId)
      .neq('status', 'Closed')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (error) throw error

    const nextAction = 'Verify owner identity, mailing address, title/liens, and lawful contact path.'

    if (!deal) {
      const created = await supabase
        .from('deals')
        .insert({ property_id: propertyId, lead_source: 'JJ Holdings OS', stage: 'Research', status: 'Active', next_action: nextAction })
        .select('id,property_id,next_action')
        .single()
      if (created.error) throw created.error
      deal = created.data
    } else if (deal.next_action !== nextAction) {
      const updated = await supabase
        .from('deals')
        .update({ next_action: nextAction })
        .eq('id', deal.id)
      if (updated.error) throw updated.error
    }

    const existingTask = await supabase
      .from('tasks')
      .select('id')
      .eq('deal_id', deal.id)
      .eq('status', 'Open')
      .ilike('title', '%owner%contact%')
      .limit(1)
      .maybeSingle()

    if (!existingTask.data) {
      const taskInsert = await supabase.from('tasks').insert({
        deal_id: deal.id,
        title: 'Verify owner and contact path',
        priority: 'High',
        status: 'Open',
        notes: 'Verify owner identity and mailing address from official records. Confirm title/liens before outreach. Add phone/email only from a verified, lawfully usable source.',
      })
      if (taskInsert.error) throw taskInsert.error
    }

    button.textContent = 'Deal workflow started'
    if (status) status.textContent = 'Next step created: verify owner/contact path and title/liens.'
  } catch (error) {
    button.disabled = false
    if (status) status.textContent = error?.message || 'Deal workflow could not be started.'
  }
}

document.addEventListener('click', (event) => {
  const openProperty = event.target.closest('[data-open-property]')
  if (openProperty) {
    const propertyId = openProperty.dataset.openProperty
    if (!propertyId) {
      event.preventDefault()
      event.stopImmediatePropagation()
      window.alert('This record is not linked to a property yet. Promote or match the signal first.')
      return
    }

    queueMicrotask(() => {
      const propertiesNav = document.querySelector('[data-view="properties"]')
      if (propertiesNav && !propertiesNav.classList.contains('active')) propertiesNav.click()
    })
    return
  }

  const refresh = event.target.closest('#refresh-intelligence')
  if (refresh) {
    const firstRefresh = document.querySelector('#refresh-intelligence')
    if (firstRefresh && firstRefresh !== refresh) {
      event.preventDefault()
      event.stopImmediatePropagation()
      firstRefresh.click()
    }
    return
  }

  const nextAction = event.target.closest('[data-jj-next-action]')
  if (nextAction) {
    const heading = findTextHeading('NEXT ACTION')
    heading?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    return
  }

  const startDeal = event.target.closest('[data-jj-start-deal]')
  if (startDeal) {
    const propertyId = currentPropertyId()
    if (propertyId) startOrUpdateDeal(propertyId, startDeal)
    return
  }

  const contactResearch = event.target.closest('[data-jj-contact-research]')
  if (contactResearch) {
    const propertyId = currentPropertyId()
    if (propertyId) openOfficialPropertySearch(propertyId)
    return
  }

  const underwrite = event.target.closest('[data-jj-underwrite]')
  if (underwrite) {
    const heading = findTextHeading('UNDERWRITING ENGINE') || findTextHeading('Acquisition price ladder')
    heading?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    return
  }

  const copyAddress = event.target.closest('[data-jj-copy-address]')
  if (copyAddress) {
    const address = copyAddress.dataset.address || ''
    if (!address) return
    navigator.clipboard?.writeText(address)
      .then(() => { copyAddress.textContent = 'Copied' })
      .catch(() => window.alert(address))
    return
  }

  const evidence = event.target.closest('[data-jj-open-evidence]')
  if (evidence) {
    const evidenceHeading = findTextHeading('Evidence')
    const panel = evidenceHeading?.closest('.panel')
    const sourceLink = panel?.querySelector('a[href]')
    if (sourceLink) sourceLink.click()
    else window.alert('No official evidence link is attached to this property yet.')
  }
}, true)
