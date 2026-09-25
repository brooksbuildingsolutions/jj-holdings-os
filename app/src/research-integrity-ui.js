import { supabase } from './supabase.js'

const TARGET_SOURCE_SLUGS = [
  'monmouth_clerk_oprs',
  'ocean_clerk_land_records',
  'monmouth_tax_board_records',
  'ocean_tax_board_records',
]

const esc = (value = '') => String(value ?? '')
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;')
  .replaceAll("'", '&#039;')

const fmt = (value) => {
  if (!value) return 'Never'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? 'Unknown' : date.toLocaleString()
}

const sourceReference = (url) => {
  try {
    const parsed = new URL(url)
    if (!['https:', 'http:'].includes(parsed.protocol)) return 'Unavailable'
    return `<a class="secondary mini" href="${esc(parsed.href)}" target="_blank" rel="noopener noreferrer">Official portal</a>`
  } catch {
    return 'Unavailable'
  }
}

let snapshot = null
let loading = false
let lastLoadAt = 0

async function loadSnapshot(force = false) {
  const now = Date.now()
  if (loading) return snapshot
  if (!force && snapshot && now - lastLoadAt < 60000) return snapshot

  loading = true
  try {
    const [feedsResult, coverageResult] = await Promise.all([
      supabase
        .from('source_feeds')
        .select('slug,display_name,jurisdiction,source_type,source_url,automation_mode,poll_minutes,enabled,last_success_at,last_error,metadata')
        .in('slug', TARGET_SOURCE_SLUGS)
        .order('jurisdiction'),
      supabase
        .from('v_municipality_early_signal_coverage')
        .select('county,municipality,mapped_source_count,tax_sale_status,vacant_property_status,code_status,water_sewer_status')
        .order('county')
        .order('municipality'),
    ])

    snapshot = {
      feeds: feedsResult.data || [],
      feedsError: feedsResult.error?.message || null,
      coverage: coverageResult.data || [],
      coverageError: coverageResult.error?.message || null,
    }
    lastLoadAt = now
    return snapshot
  } catch (error) {
    snapshot = {
      feeds: [],
      feedsError: error?.message || 'Unable to load source status',
      coverage: [],
      coverageError: null,
    }
    lastLoadAt = now
    return snapshot
  } finally {
    loading = false
  }
}

function automatedVerificationState(feed) {
  const automatedFlag = feed?.metadata?.automated_clerk_verification === true
  const hasSuccess = Boolean(feed?.last_success_at)
  const automatedMode = ['poll', 'scheduled', 'automatic'].includes(String(feed?.automation_mode || '').toLowerCase())
  return automatedFlag && hasSuccess && automatedMode
}

function sourceTruthRow(feed) {
  const automated = automatedVerificationState(feed)
  const status = feed?.last_error
    ? 'ERROR — NOT VERIFIED'
    : automated
      ? 'AUTOMATED CHECK RECORDED'
      : 'NOT AUTOMATED / NOT VERIFIED'
  const cls = automated ? 'good' : feed?.last_error ? 'bad' : 'warn'
  const mode = feed?.automation_mode || 'unknown'
  const success = feed?.last_success_at ? fmt(feed.last_success_at) : 'No recorded automated success'
  return `<tr>
    <td><strong>${esc(feed?.display_name || feed?.slug || 'Unknown source')}</strong><div class="tiny">${esc(feed?.jurisdiction || '')}</div></td>
    <td>${esc(mode)}</td>
    <td><span class="pill ${cls}">${esc(status)}</span></td>
    <td>${esc(success)}</td>
    <td>${feed?.last_error ? `<span class="error-text">${esc(feed.last_error)}</span>` : '—'}</td>
    <td>${sourceReference(feed?.source_url)}</td>
  </tr>`
}

function buildClerkWorkspace(data) {
  const clerkFeeds = data.feeds.filter((feed) => /clerk/i.test(feed.slug || '') || /land_records/i.test(feed.source_type || ''))
  const taxFeeds = data.feeds.filter((feed) => /tax_board/i.test(feed.slug || ''))
  const coverage = data.coverage || []
  const totalTowns = coverage.length
  const mappedTowns = coverage.filter((row) => Number(row.mapped_source_count || 0) > 0).length
  const mappedCategories = coverage.reduce((sum, row) => sum + Number(row.mapped_source_count || 0), 0)
  const automatedClerks = clerkFeeds.filter(automatedVerificationState).length

  return `<section class="panel" data-jj-clerk-workspace style="margin-bottom:18px">
    <div class="section-head">
      <div>
        <h3>COUNTY CLERK + EARLY-SIGNAL VERIFICATION</h3>
        <p class="sub">Truth view for Monmouth/Ocean research coverage. A registered source is not treated as a verified record check.</p>
      </div>
      <button class="secondary mini" data-jj-refresh-research>Refresh status</button>
    </div>
    <div class="metrics">
      <div class="card"><small>County clerk sources registered</small><strong class="metric">${clerkFeeds.length}/2</strong><span class="metric-note">Monmouth + Ocean</span></div>
      <div class="card"><small>Clerk sources with automated proof</small><strong class="metric">${automatedClerks}/2</strong><span class="metric-note">requires a recorded successful automated check</span></div>
      <div class="card"><small>Towns with mapped early-signal endpoint</small><strong class="metric">${mappedTowns}/${totalTowns || 86}</strong><span class="metric-note">tax · vacancy · code · utility</span></div>
      <div class="card"><small>Mapped municipal categories</small><strong class="metric">${mappedCategories}/${(totalTowns || 86) * 4}</strong><span class="metric-note">unmapped stays visibly incomplete</span></div>
    </div>
    <div class="jj-alert" style="margin-top:12px">
      <strong>Actionability gate:</strong> no property should be presented as an acquisition lead because a clerk/tax portal exists. JJ needs a current property-linked official record with source, date, status and verified parcel match first.
    </div>
    ${data.feedsError ? `<div class="status error" style="margin-top:12px">Source status error: ${esc(data.feedsError)}</div>` : ''}
    ${data.coverageError ? `<div class="status error" style="margin-top:12px">Municipal coverage error: ${esc(data.coverageError)}</div>` : ''}
    <div class="table-wrap" style="margin-top:12px">
      <table>
        <thead><tr><th>County source</th><th>Mode</th><th>Verification state</th><th>Last automated success</th><th>Error</th><th>Reference</th></tr></thead>
        <tbody>${clerkFeeds.map(sourceTruthRow).join('') || '<tr><td colspan="6">No county clerk source rows are registered.</td></tr>'}</tbody>
      </table>
    </div>
    <details style="margin-top:12px">
      <summary>Tax-board research sources</summary>
      <div class="table-wrap" style="margin-top:10px">
        <table><thead><tr><th>Source</th><th>Mode</th><th>Verification state</th><th>Last success</th><th>Error</th><th>Reference</th></tr></thead><tbody>${taxFeeds.map(sourceTruthRow).join('') || '<tr><td colspan="6">No tax-board source rows are registered.</td></tr>'}</tbody></table>
      </div>
    </details>
  </section>`
}

function replaceUnsafeUnderwritingPanels() {
  const headings = [...document.querySelectorAll('.property-detail h3')]
  const acquisition = headings.find((node) => node.textContent.trim().toLowerCase() === 'acquisition price ladder')?.closest('.panel')
  if (acquisition && !acquisition.dataset.jjTruthReplaced) {
    acquisition.dataset.jjTruthReplaced = 'true'
    acquisition.innerHTML = `
      <h3>Acquisition underwriting</h3>
      <div class="jj-alert"><strong>No purchase-price suggestion until inputs are verified.</strong> Assessment, an old sale price, or a generic ARV multiple is not enough to create an offer number.</div>
      <p class="sub" style="margin-top:10px">Required inputs: supported current-value/ARV range, inspected rehab scope, closing costs, financing, holding costs, taxes/insurance, disposition costs, contingency and target return.</p>`
  }

  const rehab = headings.find((node) => node.textContent.trim().toLowerCase() === 'bbs rehab placeholder')?.closest('.panel')
  if (rehab && !rehab.dataset.jjTruthReplaced) {
    rehab.dataset.jjTruthReplaced = 'true'
    rehab.innerHTML = `
      <h3>BBS rehab underwriting</h3>
      <div class="jj-alert"><strong>No generic rehab estimate.</strong> JJ will not invent demolition, kitchen, roofing, trade or contingency costs before an inspection-backed scope or calibrated BBS cost history exists.</div>
      <p class="sub" style="margin-top:10px">Until then, repair cost is unknown and must remain unknown in the decision model.</p>`
  }

  document.querySelectorAll('.property-detail td').forEach((cell) => {
    if (cell.textContent.trim() === '$0') cell.textContent = '—'
  })

  const compsHeading = headings.find((node) => node.textContent.trim().toLowerCase() === 'smart comps v1')
  const compsPanel = compsHeading?.closest('.panel')
  if (compsPanel) {
    const text = compsPanel.textContent || ''
    if (text.includes('Estimated range: $0 to $0')) {
      const summary = [...compsPanel.querySelectorAll('p')].find((p) => p.textContent.includes('Estimated range:'))
      if (summary) summary.innerHTML = '<strong>Comp confidence:</strong> Low · <strong>Estimated range:</strong> Not enough verified comps'
    }
  }
}

function addRefreshTruthNote() {
  const evidencePanel = document.querySelector('[data-jj-evidence-check]')
  if (!evidencePanel || evidencePanel.querySelector('[data-jj-refresh-truth]')) return
  const note = document.createElement('div')
  note.className = 'jj-alert'
  note.dataset.jjRefreshTruth = 'true'
  note.style.marginTop = '10px'
  note.innerHTML = '<strong>Refresh meaning:</strong> refreshing property intelligence does not prove that the county clerk portal, court record, payoff, liens or title were newly retrieved. Those remain unverified unless a property-linked source record says otherwise.'
  evidencePanel.appendChild(note)
}

async function renderResearchTruth() {
  replaceUnsafeUnderwritingPanels()
  addRefreshTruthNote()

  const sourceHealthHeading = [...document.querySelectorAll('h3')].find((node) => node.textContent.trim().toLowerCase() === 'public-source health')
  const sourcePanel = sourceHealthHeading?.closest('.panel')
  if (!sourcePanel || document.querySelector('[data-jj-clerk-workspace]')) return

  const data = await loadSnapshot()
  if (!sourcePanel.isConnected || document.querySelector('[data-jj-clerk-workspace]')) return
  sourcePanel.insertAdjacentHTML('beforebegin', buildClerkWorkspace(data))
}

document.addEventListener('click', async (event) => {
  const button = event.target.closest('[data-jj-refresh-research]')
  if (!button) return
  button.disabled = true
  button.textContent = 'Refreshing…'
  const data = await loadSnapshot(true)
  const current = document.querySelector('[data-jj-clerk-workspace]')
  if (current) current.outerHTML = buildClerkWorkspace(data)
})

const observer = new MutationObserver(() => queueMicrotask(renderResearchTruth))
observer.observe(document.documentElement, { childList: true, subtree: true })
renderResearchTruth()
