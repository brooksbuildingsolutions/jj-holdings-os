import { supabase } from './supabase.js'

// Investor-truth guard.
// The legacy property renderer contains generic rehab/price placeholders.
// This layer prevents those placeholders from ever being presented as property-specific economics.

let busy = false

const currentPropertyId = () => document.querySelector('#refresh-intelligence[data-property-id]')?.dataset.propertyId || null
const findHeading = (labels) => [...document.querySelectorAll('.property-detail h3')]
  .find((h) => labels.includes(h.textContent.trim().toUpperCase()))

async function protectPropertyEconomics() {
  const propertyId = currentPropertyId()
  const detail = document.querySelector('.property-detail')
  if (!propertyId || !detail || busy) return
  if (detail.dataset.jjTruthGuarded === propertyId) return

  busy = true
  try {
    const [modelR, rehabR, intelR] = await Promise.all([
      supabase.from('acquisition_models').select('assumed_purchase_price,arv,underwriting_status').eq('property_id',propertyId).maybeSingle(),
      supabase.from('rehab_estimates').select('low_total,expected_total,heavy_total,estimate_status,confidence').eq('property_id',propertyId).order('updated_at',{ascending:false}).limit(1).maybeSingle(),
      supabase.from('property_intelligence').select('comp_analysis').eq('property_id',propertyId).maybeSingle(),
    ])

    const model = modelR.data || null
    const rehab = rehabR.data || null
    const comp = intelR.data?.comp_analysis || {}
    const modeled = Number(model?.assumed_purchase_price || 0) > 0 && Number(model?.arv || 0) > 0
    const scoped = Number(rehab?.expected_total || 0) > 0
    const acceptedComps = Array.isArray(comp.accepted_comps) ? comp.accepted_comps.length : 0

    const rehabHeading = findHeading(['BBS REHAB PLACEHOLDER'])
    if (rehabHeading) {
      const panel = rehabHeading.closest('.panel')
      panel.innerHTML = `<h3>BBS REHAB PLAN</h3><div class="jj-alert"><strong>${scoped ? 'Property-specific scope saved.' : 'NOT SCOPED.'}</strong> ${scoped ? 'The Decision Engine will show the saved BBS low / expected / heavy range.' : 'JJ will not display a canned rehab number. Add a property-specific BBS scope after inspection/review.'}</div>`
    }

    const priceHeading = findHeading(['ACQUISITION PRICE LADDER'])
    if (priceHeading) {
      const panel = priceHeading.closest('.panel')
      panel.innerHTML = `<h3>DEAL UNDERWRITING</h3><div class="jj-alert"><strong>${modeled ? 'Saved underwriting exists.' : 'NOT UNDERWRITTEN.'}</strong> ${modeled ? 'The Decision Engine will show the saved acquisition assumptions and return math.' : 'JJ will not calculate an offer from assessment value or a generic ARV percentage. Enter explicit ARV, purchase, rehab, financing, carry, selling costs, contingency and target profit.'}</div>`
    }

    const compsHeading = findHeading(['SMART COMPS V1'])
    if (compsHeading) {
      const panel = compsHeading.closest('.panel')
      panel.innerHTML = `<h3>COMPARABLE SALES</h3><div class="jj-alert"><strong>${acceptedComps ? `${acceptedComps} backend-accepted comp${acceptedComps===1?'':'s'} recorded.` : 'NO ACCEPTED COMP SET YET.'}</strong> JJ will not treat every nearby or same-town sale as a comp. Use the source-backed comp screen before entering ARV.</div>`
    }

    const warHeading = findHeading(['DEAL WAR ROOM'])
    if (warHeading && (!modeled || !scoped)) {
      const panel = warHeading.closest('.panel')
      panel.innerHTML = `<h3>DEAL WAR ROOM</h3><p class="sub">Use the Deal Summary, Comparable Sales, BBS Rehab Plan and Deal Underwriting sections for decision-grade economics.</p><div class="jj-alert"><strong>Truth check:</strong> ${!scoped ? 'BBS rehab is not scoped. ' : ''}${!modeled ? 'Acquisition economics are not underwritten. ' : ''}No generic fallback numbers are being presented.</div>`
    }

    // Set this only after all corrections are complete. A new property creates a new detail node.
    detail.dataset.jjTruthGuarded = propertyId
  } catch (error) {
    console.error('JJ truth guard', error)
  } finally {
    busy = false
  }
}

let queued = false
const queue = () => {
  if (queued) return
  queued = true
  queueMicrotask(async () => {
    queued = false
    await protectPropertyEconomics()
  })
}

const observer = new MutationObserver(queue)
observer.observe(document.documentElement,{childList:true,subtree:true})
queue()
