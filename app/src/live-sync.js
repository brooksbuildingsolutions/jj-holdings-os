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
  updateIndicator()
}

function updateIndicator() {
  const badge = document.querySelector('[data-jj-live-sync]')
  if (!badge) return
  const seconds = Math.max(0, Math.ceil((nextRefreshAt - Date.now()) / 1000))
  if (document.hidden) {
    badge.textContent = 'Live sync paused while tab is hidden'
    badge.className = 'pill warn'
    return
  }
  if (isEditing()) {
    badge.textContent = 'Live sync waits while you type'
    badge.className = 'pill warn'
    return
  }
  badge.textContent = `Live sync · DB refresh in ${seconds}s · monitored sources poll separately`
  badge.className = 'pill good'
}

setInterval(() => {
  if (Date.now() >= nextRefreshAt) requestRefresh('20-second fallback')
  ensureIndicator()
  updateIndicator()
}, 1000)

window.addEventListener('focus', () => {
  if (Date.now() - lastRefreshRequest >= FOCUS_REFRESH_MIN_MS) requestRefresh('window focus')
})

document.addEventListener('visibilitychange', () => {
  if (!document.hidden && Date.now() - lastRefreshRequest >= FOCUS_REFRESH_MIN_MS) requestRefresh('tab visible')
  ensureIndicator()
  updateIndicator()
})

const observer = new MutationObserver(() => {
  ensureIndicator()
  updateIndicator()
})
observer.observe(document.documentElement, { childList: true, subtree: true })

ensureIndicator()
updateIndicator()
