import { supabase } from './supabase.js'

const esc = (value = '') => String(value)
  .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;').replaceAll("'", '&#039;')

const money = (value) => {
  const n = Number(value)
  if (!Number.isFinite(n)) return '—'
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(n)
}

const currentPropertyId = () => document.querySelector('#refresh-intelligence[data-property-id]')?.dataset.propertyId || null

function styles() {
  if (document.querySelector('[data-jj-dossier-styles]')) return
  const style = document.createElement('style')
  style.dataset.jjDossierStyles = 'true'
  style.textContent = `
    .jj-dossier{margin:16px 0;padding:16px;border:1px solid rgba(125,211,252,.45);border-radius:12px;background:rgba(13,30,48,.34)}
    .jj-dossier h3{margin:0}.jj-dossier .sub{margin:5px 0 0;opacity:.75}
    .jj-dossier-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin:14px 0}
    .jj-dossier-card{padding:11px;border-radius:9px;border:1px solid rgba(255,255,255,.09);background:rgba(255,255,255,.035)}
    .jj-dossier-card small{display:block;opacity:.68;margin-bottom:5px}.jj-dossier-card strong{display:block;font-size:1.05rem}
    .jj-dossier-section{margin-top:14px}.jj-dossier-section h4{margin:0 0 8px}
    .jj-dossier-table{width:100%;border-collapse:collapse;font-size:.9rem}.jj-dossier-table th,.jj-dossier-table td{padding:8px;border-bottom:1px solid rgba(255,255,255,.08);vertical-align:top;text-align:left}
    .jj-badge{display:inline-block;padding:3px 7px;border-radius:999px;border:1px solid rgba(255,255,255,.16);font-size:.74rem;white-space:nowrap}
    .jj-badge-verified{border-color:rgba(105,219,124,.55);background:rgba(105,219,124,.10)}
    .jj-badge-estimated{border-color:rgba(77,171,247,.55);background:rgba(77,171,247,.10)}
    .jj-badge-conflicting{border-color:rgba(255,189,69,.60);background:rgba(255,189,69,.10)}
    .jj-badge-unverified,.jj-badge-not-found{border-color:rgba(255,107,107,.45);background:rgba(255,107,107,.08)}
    .jj-dossier-callout{padding:12px;border-left:3px solid #ffbd45;background:rgba(255,189,69,.08);margin-top:10px}
    .jj-dossier-good{border-left-color:#69db7c;background:rgba(105,219,124,.07)}
    .jj-dossier a{overflow-wrap:anywhere}
    @media(max-width:900px){.jj-dossier-grid{grid-template-columns:1fr 1fr}.jj-dossier-table{font-size:.82rem}}
  `
  document.head.appendChild(style)
}

function factByKey(rows, key) {
  return rows.find((r) => r.fact_key === key) || null
}

function displayValue(row) {
  if (!row) return '—'
  if (row.value_text) return row.value_text
  if (row.value_number !== null && row.value_number !== undefined) return String(row.value_number)
  if (row.value_date) return row.value_date
  if (row.value_boolean !== null && row.value_boolean !== undefined) return row.value_boolean ? 'Yes' : 'No'
  return '—'
}

function badge(status = 'Unverified') {
  const klass = String(status).toLowerCase().replaceAll(' ', '-')
  return `<span class="jj-badge jj-badge-${esc(klass)}">${esc(status)}</span>`
}

async function load(propertyId) {
  const [pR, eR, sR, profR, radarR] = await Promise.all([
    supabase.from('properties').select('*').eq('id', propertyId).single(),
    supabase.from('property_evidence').select('*').eq('property_id', propertyId).order('category').order('confidence', { ascending: false }),
    supabase.from('source_records').select('*').eq('property_id', propertyId).order('retrieved_at', { ascending: false }),
    supabase.from('property_signal_profiles').select('*').eq('property_id', propertyId).maybeSingle(),
    supabase.from('v_head_start_radar').select('*').eq('property_id', propertyId).maybeSingle(),
  ])
  return {
    property: pR.data || {},
    evidence: eR.data || [],
    sources: sR.data || [],
    profile: profR.data || null,
    radar: radarR.data || null,
  }
}

function render(host, bundle) {
  const rows = bundle.evidence
  const foreclosure = factByKey(rows, 'foreclosure_status_current')
  const sheriff = factByKey(rows, 'sheriff_sale_status')
  const mortgage = factByKey(rows, 'mortgage_balance')
  const codeLien = factByKey(rows, 'code_violation_lien_2025')
  const officialSale = factByKey(rows, 'official_last_sale')
  const zillow = factByKey(rows, 'zillow_value')
  const redfin = factByKey(rows, 'redfin_value')
  const realtor = factByKey(rows, 'realtor_value')
  const floorLow = factByKey(rows, 'floor_zillow_low')
  const floorScreen = factByKey(rows, 'floor_zillow_estimate')
  const offer500 = factByKey(rows, 'offer_500k_screen')
  const verified = rows.filter((r) => r.evidence_status === 'Verified').length
  const estimated = rows.filter((r) => r.evidence_status === 'Estimated').length
  const conflicts = rows.filter((r) => r.evidence_status === 'Conflicting').length
  const unresolved = rows.filter((r) => ['Unverified','Not found'].includes(r.evidence_status)).length

  const grouped = rows.reduce((acc, row) => {
    const key = row.category || 'Other'
    if (!acc[key]) acc[key] = []
    acc[key].push(row)
    return acc
  }, {})

  const valuationNumbers = [zillow?.value_number, redfin?.value_number, realtor?.value_number].map(Number).filter(Number.isFinite)
  const valuationMin = valuationNumbers.length ? Math.min(...valuationNumbers) : null
  const valuationMax = valuationNumbers.length ? Math.max(...valuationNumbers) : null

  host.innerHTML = `
    <section class="jj-dossier" data-jj-property-dossier>
      <div style="display:flex;justify-content:space-between;gap:12px;align-items:flex-start;flex-wrap:wrap">
        <div>
          <h3>FULL PROPERTY DOSSIER — SOURCE BACKED</h3>
          <p class="sub">Answers first. Every material number keeps its source, confidence, and conflicts instead of silently filling blanks.</p>
        </div>
        <div>${bundle.radar ? `<strong>${bundle.radar.head_start_score ?? '—'}/100</strong><br><small>${esc(bundle.radar.head_start_status || 'Head Start')}</small>` : ''}</div>
      </div>

      <div class="jj-dossier-grid">
        <div class="jj-dossier-card"><small>Foreclosure</small><strong>${esc(displayValue(foreclosure))}</strong>${foreclosure ? badge(foreclosure.evidence_status) : ''}</div>
        <div class="jj-dossier-card"><small>Sheriff sale</small><strong>${esc(displayValue(sheriff))}</strong>${sheriff ? badge(sheriff.evidence_status) : ''}</div>
        <div class="jj-dossier-card"><small>Public value screen</small><strong>${valuationMin !== null ? `${money(valuationMin)}–${money(valuationMax)}` : '—'}</strong><small>AVMs, not appraisal</small></div>
        <div class="jj-dossier-card"><small>Mortgage / payoff</small><strong>${esc(displayValue(mortgage))}</strong>${mortgage ? badge(mortgage.evidence_status) : ''}</div>
        <div class="jj-dossier-card"><small>Official/county sale record</small><strong>${esc(displayValue(officialSale))}</strong>${officialSale ? badge(officialSale.evidence_status) : ''}</div>
        <div class="jj-dossier-card"><small>Verified municipal lien</small><strong>${esc(displayValue(codeLien))}</strong>${codeLien ? badge(codeLien.evidence_status) : ''}</div>
        <div class="jj-dossier-card"><small>82% screen — Zillow estimate</small><strong>${esc(displayValue(floorScreen))}</strong><small>Only if NJ distressed-property law applies</small></div>
        <div class="jj-dossier-card"><small>$500K offer screen</small><strong>${esc(displayValue(offer500))}</strong><small>Public-value screen only</small></div>
      </div>

      ${mortgage?.evidence_status === 'Unverified' ? `<div class="jj-dossier-callout"><strong>Equity is not yet proven.</strong> Long ownership is useful, but JJ will not calculate seller equity until a mortgage/refinance/lien chain or payoff evidence exists.</div>` : ''}
      ${foreclosure?.evidence_status === 'Unverified' ? `<div class="jj-dossier-callout"><strong>Pre-foreclosure is not confirmed yet.</strong> No current sheriff-sale match is different from no foreclosure complaint. The dossier keeps those two statuses separate.</div>` : ''}
      ${floorLow ? `<div class="jj-dossier-callout jj-dossier-good"><strong>Offer-law screen:</strong> even 82% of Zillow's public low range is ${esc(displayValue(floorLow))}. A $500K offer is therefore below that screen; actual applicability and FMV require counsel/appraisal.</div>` : ''}

      <div class="jj-dossier-section"><h4>Research completeness</h4>
        <div class="jj-dossier-grid">
          <div class="jj-dossier-card"><small>Verified facts</small><strong>${verified}</strong></div>
          <div class="jj-dossier-card"><small>Estimated facts</small><strong>${estimated}</strong></div>
          <div class="jj-dossier-card"><small>Conflicts caught</small><strong>${conflicts}</strong></div>
          <div class="jj-dossier-card"><small>Unresolved / not found</small><strong>${unresolved}</strong></div>
        </div>
      </div>

      ${Object.entries(grouped).map(([category, items]) => `
        <div class="jj-dossier-section">
          <h4>${esc(category)}</h4>
          <div style="overflow:auto"><table class="jj-dossier-table"><thead><tr><th>Answer</th><th>Value</th><th>Status</th><th>Source</th><th>Why it matters</th></tr></thead><tbody>
            ${items.map((r) => `<tr>
              <td><strong>${esc(r.label)}</strong></td>
              <td>${esc(displayValue(r))}</td>
              <td>${badge(r.evidence_status)}<br><small>${r.confidence ?? 0}% confidence</small></td>
              <td>${r.source_url ? `<a href="${esc(r.source_url)}" target="_blank" rel="noopener">${esc(r.source_org || 'Open source')}</a>` : esc(r.source_org || '—')}<br><small>${esc(r.source_as_of || '')}</small></td>
              <td>${esc(r.notes || '')}</td>
            </tr>`).join('')}
          </tbody></table></div>
        </div>`).join('')}

      ${bundle.sources.length ? `<div class="jj-dossier-section"><h4>Source trail</h4><div style="overflow:auto"><table class="jj-dossier-table"><thead><tr><th>Source</th><th>Status</th><th>Retrieved</th><th>Notes</th></tr></thead><tbody>${bundle.sources.map((s) => `<tr><td>${s.source_url ? `<a href="${esc(s.source_url)}" target="_blank" rel="noopener">${esc(s.source_org || s.source_type)}</a>` : esc(s.source_org || s.source_type)}</td><td>${esc(s.verification_status || '—')}</td><td>${esc(s.retrieved_at || '—')}</td><td>${esc(s.notes || '')}</td></tr>`).join('')}</tbody></table></div></div>` : ''}
    </section>`
}

let busy = false
let lastId = null

async function refresh() {
  const id = currentPropertyId()
  const detail = document.querySelector('.property-detail')
  if (!id || !detail || busy) return
  if (id === lastId && detail.querySelector('[data-jj-property-dossier]')) return
  busy = true
  try {
    const bundle = await load(id)
    let mount = detail.querySelector('[data-jj-dossier-mount]')
    if (!mount) {
      mount = document.createElement('div')
      mount.dataset.jjDossierMount = 'true'
      const servicer = detail.querySelector('[data-jj-servicer-mount]')
      if (servicer) servicer.insertAdjacentElement('afterend', mount)
      else detail.prepend(mount)
    }
    render(mount, bundle)
    lastId = id
  } catch (error) {
    console.warn('JJ property dossier:', error)
  } finally {
    busy = false
  }
}

styles()
new MutationObserver(() => queueMicrotask(refresh)).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-property-id'] })
refresh()
