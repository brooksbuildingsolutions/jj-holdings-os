// Temporary Phase 5.2 runtime guard. Remove when deal-engine is folded into the main app.
// Marks the rendered engine with its property ID so MutationObserver-driven UI updates do not loop.

const syncEngineMarker = () => {
  const propertyId = document.querySelector('#refresh-intelligence[data-property-id]')?.dataset.propertyId || null
  const detail = document.querySelector('.property-detail')
  const engine = detail?.querySelector('[data-jj-deal-engine]')
  if (!propertyId || !engine) return
  if (engine.dataset.jjEngineProperty !== propertyId) engine.dataset.jjEngineProperty = propertyId
}

const observer = new MutationObserver(syncEngineMarker)
observer.observe(document.documentElement, { childList: true, subtree: true })
syncEngineMarker()
