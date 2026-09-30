import assert from 'node:assert/strict'
import { operatorReadiness } from '../src/operator-readiness.js'

const now = Date.parse('2026-09-29T20:00:00-04:00')
const property = { id: 'p1', verification_status: 'Verified' }
const baseSignal = {
  id: 's1', property_id: 'p1', signal_type: 'foreclosure_complaint', event_status: 'Active',
  source_url: 'https://www.njcourts.gov/example', source_published_at: '2026-09-27T12:00:00-04:00',
  first_seen_at: '2026-09-27T13:00:00-04:00', last_seen_at: '2026-09-29T12:00:00-04:00',
  acquisition_stage: 'FIRST_OFFER', facts: { official_source: true, complaint_filed: true, case_number: 'F-123' },
}

const real = operatorReadiness(property, [baseSignal], {}, now)
assert.equal(real.actionable, true)
assert.equal(real.status, 'REAL LEAD — FINISH DILIGENCE')
assert.equal(real.foreclosureStage, 'COMPLAINT FILED')
assert.ok(real.unknowns.length === 4)

const ready = operatorReadiness(property, [baseSignal], { ownerVerified:true, titleScreened:true, valueScreened:true, rehabScreened:true }, now)
assert.equal(ready.underwriteReady, true)
assert.equal(ready.status, 'UNDERWRITE / PURSUE')

const fake = operatorReadiness(property, [{ ...baseSignal, facts: { official_source:false } }], {}, now)
assert.equal(fake.actionable, false)
assert.equal(fake.status, 'DO NOT SPEND FIELD TIME')

const stale = operatorReadiness(property, [{ ...baseSignal, last_seen_at:'2026-09-01T12:00:00-04:00' }], {}, now)
assert.equal(stale.actionable, false)

console.log('Operator readiness tests passed')
