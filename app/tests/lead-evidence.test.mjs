import { test } from 'node:test'
import assert from 'node:assert/strict'
import { assessProperty, assessSignal, safeSourceUrl } from '../src/lead-evidence.mjs'

const now = Date.parse('2026-09-25T20:00:00Z')
const property = {id:'p', verification_status:'Verified'}
const signal = {
  property_id:'p',
  signal_type:'foreclosure',
  acquisition_stage:'FIRST_OFFER',
  event_status:'Active',
  event_date:'2026-09-24T00:00:00Z',
  last_seen_at:'2026-09-25T19:00:00Z',
  source_url:'https://example.gov/record',
  facts:{official_source:true},
  review_status:'Promoted',
}

test('current sourced evidence passes without implying purchase readiness', () => assert.equal(assessProperty(property,[signal],now).eligible,true))
test('parcel-only 101 Parkway regression is blocked', () => assert.equal(assessProperty(property,[],now).eligible,false))

for (const [name, patch] of Object.entries({
  stale:{event_date:'2018-01-01'},
  invalid:{event_date:'garbage'},
  future:{event_date:'2026-12-01'},
  ignored:{review_status:'Ignored'},
  missingSource:{source_url:null},
  unsafeSource:{source_url:'javascript:alert(1)'},
  unofficial:{facts:{}},
  staleCheck:{last_seen_at:'2026-09-01'},
  unknownStatus:{event_status:''},
  cancelled:{event_status:'Cancelled'},
  pastSale:{acquisition_stage:'LATE_PRE_SALE'},
  postForeclosure:{acquisition_stage:'POST_FORECLOSURE'},
})) test(name,()=>assert.equal(assessSignal({...signal,...patch},now).eligible,false))

test('block and lot do not verify a parcel',()=>assert.equal(assessProperty({...property,verification_status:'Unverified',block:'1',lot:'2'},[signal],now).eligible,false))
test('contradictory sold record blocks an older active record',()=>assert.equal(assessProperty(property,[signal,{...signal,event_status:'Sold'}],now).eligible,false))
test('upcoming sourced sale passes',()=>assert.equal(assessSignal({...signal,acquisition_stage:'LATE_PRE_SALE',event_date:'2026-10-01'},now).eligible,true))

test('municipal tax sale is recognized as first-offer evidence without a precomputed stage',()=>assert.equal(assessSignal({
  property_id:'p',
  signal_type:'municipal_tax_sale',
  event_status:'Listed for municipal tax sale',
  event_date:'2026-11-18T16:00:00Z',
  first_seen_at:'2026-09-25T18:12:00Z',
  last_seen_at:'2026-09-25T19:00:00Z',
  source_url:'https://example.gov/tax-sale',
  facts:{official_source:true},
  review_status:'New',
},now).eligible,true))

test('freshly rechecked future municipal tax sale remains current even when publication is old',()=>assert.equal(assessSignal({
  property_id:'p',
  signal_type:'municipal_tax_sale',
  acquisition_stage:'FIRST_OFFER',
  event_status:'Listed for municipal tax sale',
  event_date:'2026-11-18T16:00:00Z',
  source_published_at:'2025-09-20T16:00:00Z',
  first_seen_at:'2026-09-25T18:12:00Z',
  last_seen_at:'2026-09-25T19:00:00Z',
  source_url:'https://example.gov/tax-sale',
  facts:{official_source:true},
  review_status:'New',
},now).eligible,true))

test('past municipal tax-sale date is blocked even when discovered recently',()=>assert.equal(assessSignal({
  property_id:'p',
  signal_type:'municipal_tax_sale',
  event_status:'Listed for municipal tax sale',
  event_date:'2026-09-15T14:00:00Z',
  source_published_at:'2026-08-24T16:00:00Z',
  first_seen_at:'2026-09-25T18:12:00Z',
  last_seen_at:'2026-09-25T19:00:00Z',
  source_url:'https://example.gov/historical-tax-sale',
  facts:{official_source:true},
  review_status:'New',
},now).eligible,false))

test('municipal tax-sale record without an official sale date is blocked',()=>assert.equal(assessSignal({
  property_id:'p',
  signal_type:'municipal_tax_sale',
  event_status:'Listed for municipal tax sale',
  source_published_at:'2026-09-20T16:00:00Z',
  first_seen_at:'2026-09-25T18:12:00Z',
  last_seen_at:'2026-09-25T19:00:00Z',
  source_url:'https://example.gov/tax-sale-no-date',
  facts:{official_source:true},
  review_status:'New',
},now).eligible,false))

test('explicit passed-sale status is blocked',()=>assert.equal(assessSignal({
  ...signal,
  event_status:'Scheduled tax-sale date passed; current redemption/status not verified',
},now).eligible,false))

test('safe URL parser rejects executable protocols',()=>assert.equal(safeSourceUrl('data:text/html,test'),null))