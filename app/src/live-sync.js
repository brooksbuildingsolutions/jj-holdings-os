const UI_REFRESH_MS = 20000
const FOCUS_REFRESH_MIN_MS = 10000

let lastRefreshRequest = 0
let nextRefreshAt = Date.now() + UI_REFRESH_MS
let refreshQueued = false

function isEditing() {
  const active = document.activeElement
  if (!active) return false
  if (active.isContentEditable) return true
  return ['INPUT', 'TEXTAREA', 'SELECT'].includes(active.tagName)
}

function refreshButton() {
  return document.querySelector('#refresh')
}

function requestRefresh(reason = 'timer') {
  const button = refreshButton()
  if (!button || button.disabled || document.hidden || isEditing()) {
    nextRefreshAt = Date.now() + UI_REFRESH_MS
    return false
  }
  if (refreshQueued) return false
  refreshQueued = true
  lastRefreshRequest = Date.now()
  nextRefreshAt = lastRefreshRequest + UI_REFRESH_MS
  button.click()
  window.dispatchEvent(new CustomEvent('jj-live-sync-refresh', { detail: { reason, at: lastRefreshRequest } }))
  setTimeout(() => { refreshQueued = false }, 1500)
  return true
}

function ensureIndicator() {
  const button = refreshButton()
  if (!button) return
  const existing = document.querySelector('[data-jj-live-sync]')
  if (existing) return
  const badge = document.createElement('span')
  badge.dataset.jjLiveSync = 'true'
  badge.className = 'pill good'
  badge.style.marginLeft = '8px'
  badge.style.whiteSpace = 'nowrap'
  button.insertAdjacentElement('afterend', badge)
}

function updateIndicator() {
  const badge = document.querySelector('[data-jj-live-sync]')
  if (!badge) return
  const seconds = Math.max(0, Math.ceil((nextRefreshAt - Date.now()) / 1000))
  let text
  let cls
  if (document.hidden) {
    text = 'Live sync paused while tab is hidden'
    cls = 'pill warn'
  } else if (isEditing()) {
    text = 'Live sync waits while you type'
    cls = 'pill warn'
  } else {
    text = `Live sync · DB refresh in ${seconds}s · monitored sources poll separately`
    cls = 'pill good'
  }
  if (badge.textContent !== text) badge.textContent = text
  if (badge.className !== cls) badge.className = cls
}

function tick() {
  if (Date.now() >= nextRefreshAt) requestRefresh('20-second fallback')
  ensureIndicator()
  updateIndicator()
}

setInterval(tick, 1000)

window.addEventListener('focus', () => {
  if (Date.now() - lastRefreshRequest >= FOCUS_REFRESH_MIN_MS) requestRefresh('window focus')
  ensureIndicator()
  updateIndicator()
})

document.addEventListener('visibilitychange', () => {
  if (!document.hidden && Date.now() - lastRefreshRequest >= FOCUS_REFRESH_MIN_MS) requestRefresh('tab visible')
  ensureIndicator()
  updateIndicator()
})

// Do not observe the entire DOM here. The app re-renders often, and a broad
// MutationObserver can trigger on the badge's own text updates and lock the UI.
// The one-second tick safely re-attaches the indicator after any render.
tick()
