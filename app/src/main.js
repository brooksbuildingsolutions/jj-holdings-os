import './styles.css'
import { isConfigured, supabase } from './supabase.js'

const root = document.querySelector('#app')

const state = {
  session: null,
  properties: [],
  deals: [],
  tasks: [],
  sources: [],
  activeView: 'command',
  loading: false,
}

const escapeHtml = (value = '') => String(value)
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;')
  .replaceAll("'", '&#039;')

const fmtDate = (value) => {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(date)
}

function renderConfigScreen() {
  root.innerHTML = `
    <div class="auth-shell">
      <section class="auth-card">
        <div class="eyebrow">JJ HOLDINGS OS · PHASE 2</div>
        <h1>Secure app scaffold is ready</h1>
        <p>The app is intentionally refusing to load real records until a Supabase project is connected.</p>
        <div class="config-warning">
          Missing <strong>VITE_SUPABASE_URL</strong> and/or <strong>VITE_SUPABASE_ANON_KEY</strong>.
          Copy <code>.env.example</code> to <code>.env</code> inside the <code>app</code> folder and add the public project values.
        </div>
        <p>No service-role key belongs in the browser or this repository.</p>
      </section>
    </div>`
}

function renderLogin() {
  root.innerHTML = `
    <div class="auth-shell">
      <section class="auth-card">
        <div class="eyebrow">PRIVATE ACQUISITION WORKSPACE</div>
        <h1>JJ Holdings OS</h1>
        <p>Sign in to the secure Phase 2 workspace. Public sign-up is not exposed in this app.</p>
        <form id="login-form">
          <label>Email
            <input id="email" type="email" autocomplete="email" required>
          </label>
          <label>Password
            <input id="password" type="password" autocomplete="current-password" required>
          </label>
          <button class="primary" type="submit">Sign in</button>
        </form>
        <div id="login-status" class="status"></div>
      </section>
    </div>`

  document.querySelector('#login-form').addEventListener('submit', async (event) => {
    event.preventDefault()
    const status = document.querySelector('#login-status')
    status.className = 'status'
    status.textContent = 'Signing in…'

    const email = document.querySelector('#email').value.trim()
    const password = document.querySelector('#password').value
    const { error } = await supabase.auth.signInWithPassword({ email, password })

    if (error) {
      status.className = 'status error'
      status.textContent = error.message
      return
    }

    status.className = 'status success'
    status.textContent = 'Signed in.'
  })
}

function propertyLabel(property) {
  if (!property) return 'Unknown property'
  const city = property.municipality ? `, ${property.municipality}` : ''
  return `${property.address_line1}${city}`
}

function metricCards() {
  const activeDeals = state.deals.filter((deal) => !['Sold / closed', 'Hold / passed'].includes(deal.stage)).length
  const openTasks = state.tasks.filter((task) => task.status !== 'Done').length
  const verified = state.properties.filter((property) => property.verification_status === 'Verified').length

  return `
    <div class="metrics">
      <div class="card"><small>Properties</small><strong class="metric">${state.properties.length}</strong></div>
      <div class="card"><small>Active deals</small><strong class="metric">${activeDeals}</strong></div>
      <div class="card"><small>Open tasks</small><strong class="metric">${openTasks}</strong></div>
      <div class="card"><small>Verified properties</small><strong class="metric">${verified}</strong></div>
    </div>`
}

function commandView() {
  const upcoming = state.tasks
    .filter((task) => task.status !== 'Done')
    .sort((a, b) => new Date(a.due_at || '2999-01-01') - new Date(b.due_at || '2999-01-01'))
    .slice(0, 6)

  const dealRows = state.deals.slice(0, 8).map((deal) => {
    const property = state.properties.find((item) => item.id === deal.property_id)
    return `
      <tr>
        <td>${escapeHtml(propertyLabel(property))}</td>
        <td><span class="pill">${escapeHtml(deal.stage || 'Research')}</span></td>
        <td>${escapeHtml(deal.next_action || '—')}</td>
        <td>${fmtDate(deal.deadline)}</td>
      </tr>`
  }).join('')

  return `
    ${metricCards()}
    <div class="grid-2">
      <section class="panel">
        <div class="section-head">
          <div><h3>Active acquisition pipeline</h3><p class="sub">Live records from the authenticated workspace.</p></div>
        </div>
        ${state.deals.length ? `
          <div class="table-wrap"><table>
            <thead><tr><th>Property</th><th>Stage</th><th>Next action</th><th>Deadline</th></tr></thead>
            <tbody>${dealRows}</tbody>
          </table></div>` : '<div class="empty">No deal records yet.</div>'}
      </section>
      <section class="panel">
        <h3>Priority queue</h3>
        <p class="sub">Next open tasks, ordered by due date.</p>
        ${upcoming.length ? `<div class="table-wrap"><table>
          <thead><tr><th>Task</th><th>Priority</th><th>Due</th></tr></thead>
          <tbody>${upcoming.map((task) => `<tr><td>${escapeHtml(task.title)}</td><td><span class="pill ${task.priority === 'High' ? 'warn' : ''}">${escapeHtml(task.priority)}</span></td><td>${fmtDate(task.due_at)}</td></tr>`).join('')}</tbody>
        </table></div>` : '<div class="empty">No open tasks yet.</div>'}
      </section>
    </div>
    <section class="panel">
      <h3>Phase 2 security boundary</h3>
      <p class="sub">The browser uses only the public Supabase anon key. Row Level Security in the database restricts each authenticated user to their own records. Service-role credentials must never be placed in this app.</p>
    </section>`
}

function propertiesView() {
  const rows = state.properties.map((property) => `
    <tr>
      <td>${escapeHtml(property.address_line1)}</td>
      <td>${escapeHtml(property.municipality || '—')}</td>
      <td>${escapeHtml(property.county || '—')}</td>
      <td>${escapeHtml([property.block, property.lot].filter(Boolean).join(' / ') || '—')}</td>
      <td><span class="pill ${property.verification_status === 'Verified' ? 'good' : 'warn'}">${escapeHtml(property.verification_status)}</span></td>
    </tr>`).join('')

  return `
    <div class="grid-2">
      <section class="panel">
        <div class="section-head">
          <div><h3>Property records</h3><p class="sub">Secure records visible only to the signed-in user under current Phase 2 policies.</p></div>
          <input id="property-search" type="search" placeholder="Search address, town, county" aria-label="Search property records">
        </div>
        <div id="property-table">
          ${state.properties.length ? `<div class="table-wrap"><table>
            <thead><tr><th>Address</th><th>Municipality</th><th>County</th><th>Block / lot</th><th>Verification</th></tr></thead>
            <tbody>${rows}</tbody>
          </table></div>` : '<div class="empty">No property records yet. Add the first one using the form.</div>'}
        </div>
      </section>
      <section class="panel">
        <h3>Add property</h3>
        <p class="sub">Property facts only. Do not store homeowner contact details in this phase.</p>
        <form id="property-form" class="form-grid" style="margin-top:16px">
          <label class="wide">Street address
            <input name="address_line1" required autocomplete="off">
          </label>
          <label>Municipality
            <input name="municipality" autocomplete="off">
          </label>
          <label>County
            <select name="county">
              <option value="">Select</option>
              <option>Monmouth</option>
              <option>Ocean</option>
              <option>Middlesex</option>
              <option>Burlington</option>
              <option>Atlantic</option>
              <option>Essex</option>
              <option>Other</option>
            </select>
          </label>
          <label>ZIP
            <input name="zip" inputmode="numeric" autocomplete="off">
          </label>
          <label>State
            <input name="state" value="NJ" maxlength="2">
          </label>
          <label>Block
            <input name="block" autocomplete="off">
          </label>
          <label>Lot
            <input name="lot" autocomplete="off">
          </label>
          <label>Qualifier
            <input name="qualifier" autocomplete="off">
          </label>
          <label>Verification
            <select name="verification_status"><option>Unverified</option><option>Needs review</option><option>Verified</option></select>
          </label>
          <div class="wide actions"><button class="primary" type="submit">Save property</button></div>
        </form>
        <div id="property-status" class="status"></div>
      </section>
    </div>`
}

function tasksView() {
  const rows = state.tasks.map((task) => {
    const deal = state.deals.find((item) => item.id === task.deal_id)
    const property = deal ? state.properties.find((item) => item.id === deal.property_id) : null
    return `<tr><td>${escapeHtml(task.title)}</td><td>${escapeHtml(property ? propertyLabel(property) : 'General')}</td><td><span class="pill ${task.priority === 'High' ? 'warn' : ''}">${escapeHtml(task.priority)}</span></td><td>${escapeHtml(task.status)}</td><td>${fmtDate(task.due_at)}</td></tr>`
  }).join('')

  return `<section class="panel"><h3>Tasks</h3><p class="sub">Operational follow-ups tied to deals or the general workspace.</p>
    ${state.tasks.length ? `<div class="table-wrap"><table><thead><tr><th>Task</th><th>Property</th><th>Priority</th><th>Status</th><th>Due</th></tr></thead><tbody>${rows}</tbody></table></div>` : '<div class="empty">No tasks yet.</div>'}
  </section>`
}

function sourcesView() {
  const rows = state.sources.map((source) => {
    const property = state.properties.find((item) => item.id === source.property_id)
    return `<tr><td>${escapeHtml(property ? propertyLabel(property) : '—')}</td><td>${escapeHtml(source.source_type)}</td><td>${escapeHtml(source.source_org || '—')}</td><td>${escapeHtml(source.verification_status)}</td><td>${fmtDate(source.retrieved_at)}</td></tr>`
  }).join('')

  return `<section class="panel"><h3>Source registry</h3><p class="sub">Every material property fact should retain provenance and a verification state.</p>
    ${state.sources.length ? `<div class="table-wrap"><table><thead><tr><th>Property</th><th>Source type</th><th>Organization</th><th>Status</th><th>Retrieved</th></tr></thead><tbody>${rows}</tbody></table></div>` : '<div class="empty">No source records yet.</div>'}
  </section>`
}

function currentView() {
  if (state.activeView === 'properties') return propertiesView()
  if (state.activeView === 'tasks') return tasksView()
  if (state.activeView === 'sources') return sourcesView()
  return commandView()
}

function renderApp() {
  root.innerHTML = `
    <div class="shell">
      <aside class="sidebar">
        <div class="brand">
          <div class="eyebrow">PRIVATE ACQUISITION WORKSPACE</div>
          <h1>JJ Holdings OS</h1>
          <p>Research → Underwrite → Acquire → Renovate → Resell</p>
        </div>
        <nav class="nav">
          <button data-view="command" class="${state.activeView === 'command' ? 'active' : ''}">Command center</button>
          <button data-view="properties" class="${state.activeView === 'properties' ? 'active' : ''}">Properties</button>
          <button data-view="tasks" class="${state.activeView === 'tasks' ? 'active' : ''}">Tasks</button>
          <button data-view="sources" class="${state.activeView === 'sources' ? 'active' : ''}">Source registry</button>
        </nav>
        <div class="sidebar-note">Phase 2 secure foundation. Property facts are supported; private homeowner/contact storage remains intentionally out of scope.</div>
      </aside>
      <main class="main">
        <header class="topbar">
          <div>
            <h2>${state.activeView === 'command' ? 'Command center' : state.activeView[0].toUpperCase() + state.activeView.slice(1)}</h2>
            <p>Authenticated workspace · database-backed records</p>
          </div>
          <div class="actions">
            <span class="badge">${escapeHtml(state.session?.user?.email || 'Authenticated')}</span>
            <button id="refresh" class="secondary">Refresh</button>
            <button id="signout" class="secondary danger">Sign out</button>
          </div>
        </header>
        <div class="notice">Store only property and deal-operating facts in this phase. Homeowner names, phone numbers, email addresses, legal documents, and other sensitive records stay out until the next privacy/security review.</div>
        <div id="view">${currentView()}</div>
      </main>
    </div>`

  document.querySelectorAll('[data-view]').forEach((button) => {
    button.addEventListener('click', () => {
      state.activeView = button.dataset.view
      renderApp()
    })
  })

  document.querySelector('#refresh').addEventListener('click', loadData)
  document.querySelector('#signout').addEventListener('click', () => supabase.auth.signOut())

  const propertyForm = document.querySelector('#property-form')
  if (propertyForm) propertyForm.addEventListener('submit', saveProperty)

  const search = document.querySelector('#property-search')
  if (search) search.addEventListener('input', filterProperties)
}

function filterProperties(event) {
  const query = event.target.value.trim().toLowerCase()
  const rows = document.querySelectorAll('#property-table tbody tr')
  rows.forEach((row) => {
    row.hidden = query && !row.textContent.toLowerCase().includes(query)
  })
}

async function saveProperty(event) {
  event.preventDefault()
  const status = document.querySelector('#property-status')
  status.className = 'status'
  status.textContent = 'Saving…'

  const formData = new FormData(event.currentTarget)
  const payload = Object.fromEntries(formData.entries())
  for (const key of Object.keys(payload)) {
    if (typeof payload[key] === 'string') payload[key] = payload[key].trim()
    if (payload[key] === '') payload[key] = null
  }

  const { error } = await supabase.from('properties').insert(payload)
  if (error) {
    status.className = 'status error'
    status.textContent = error.message
    return
  }

  status.className = 'status success'
  status.textContent = 'Property saved.'
  event.currentTarget.reset()
  event.currentTarget.elements.state.value = 'NJ'
  event.currentTarget.elements.verification_status.value = 'Unverified'
  await loadData()
}

async function loadData() {
  if (!state.session) return
  state.loading = true

  const [propertiesResult, dealsResult, tasksResult, sourcesResult] = await Promise.all([
    supabase.from('properties').select('id,address_line1,municipality,county,state,zip,block,lot,qualifier,verification_status,created_at').order('created_at', { ascending: false }),
    supabase.from('deals').select('id,property_id,stage,status,next_action,deadline,created_at').order('created_at', { ascending: false }),
    supabase.from('tasks').select('id,deal_id,title,priority,status,due_at,created_at').order('created_at', { ascending: false }),
    supabase.from('source_records').select('id,property_id,source_type,source_org,verification_status,retrieved_at').order('retrieved_at', { ascending: false }).limit(50),
  ])

  const error = propertiesResult.error || dealsResult.error || tasksResult.error || sourcesResult.error
  if (error) {
    root.innerHTML = `<div class="auth-shell"><section class="auth-card"><div class="eyebrow">DATABASE ERROR</div><h1>JJ Holdings OS could not load records</h1><p>${escapeHtml(error.message)}</p><p>Confirm the Phase 2 schema was applied and Row Level Security policies exist.</p><button id="signout-error" class="secondary danger">Sign out</button></section></div>`
    document.querySelector('#signout-error').addEventListener('click', () => supabase.auth.signOut())
    return
  }

  state.properties = propertiesResult.data || []
  state.deals = dealsResult.data || []
  state.tasks = tasksResult.data || []
  state.sources = sourcesResult.data || []
  state.loading = false
  renderApp()
}

async function start() {
  if (!isConfigured) {
    renderConfigScreen()
    return
  }

  const { data } = await supabase.auth.getSession()
  state.session = data.session

  supabase.auth.onAuthStateChange(async (_event, session) => {
    state.session = session
    if (session) await loadData()
    else renderLogin()
  })

  if (state.session) await loadData()
  else renderLogin()
}

start()
