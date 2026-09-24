// Phase 5 UI reliability bridge.
// Keeps property navigation and quick actions usable while the main UI is being hardened.

const findTextHeading = (text) => [...document.querySelectorAll('h3')]
  .find((heading) => heading.textContent.trim().toUpperCase() === text.toUpperCase())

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
  `
  document.head.appendChild(style)
}

const cleanBrokenObjectLabels = () => {
  const changedHeading = findTextHeading('WHAT CHANGED TODAY')
  const panel = changedHeading?.closest('.panel')
  if (!panel) return
  panel.querySelectorAll('td').forEach((cell) => {
    if (cell.textContent.trim() === '[object Object]') cell.textContent = 'Updated — open property for details'
  })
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

const syncUiReliability = () => {
  injectReliabilityStyles()
  injectQuickActions()
  cleanBrokenObjectLabels()
}

const observer = new MutationObserver(syncUiReliability)
observer.observe(document.documentElement, { childList: true, subtree: true })
syncUiReliability()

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

    // main.js selects the property. After that render completes, jump to Properties
    // so the selected Deal War Room is actually visible.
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
