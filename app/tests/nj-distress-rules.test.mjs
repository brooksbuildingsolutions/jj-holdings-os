import assert from 'node:assert/strict'
import { buyerVerification, capitalVerification, classifyForeclosureEvidence, evaluateMunicipalDistress, wholesaleReadiness } from '../src/nj-distress-rules.js'

assert.equal(classifyForeclosureEvidence({ noi: true }), 'NOI / PRE-COMPLAINT')
assert.equal(classifyForeclosureEvidence({ complaintFiled: true, defaultEntered: true }), 'DEFAULT ENTERED')
assert.equal(classifyForeclosureEvidence({ finalJudgment: true, sheriffSaleDate: '2026-10-20' }), 'SHERIFF SALE SCHEDULED')

const violationOnly = evaluateMunicipalDistress({ violation: true })
assert.equal(violationOnly.violation, true)
assert.equal(violationOnly.lien, false)
assert.match(violationOnly.warning, /lien NOT established/)

const blockedAssignment = wholesaleReadiness({
  strategy: 'assignment',
  distressedProperty: true,
  contractReviewed: true,
  assignmentRightVerified: false,
  njAttorneyReviewed: false,
  foreclosureRescueActScreened: false,
})
assert.equal(blockedAssignment.ready, false)
assert.equal(blockedAssignment.status, 'RESEARCH ONLY')
assert.ok(blockedAssignment.blockers.length >= 3)

assert.equal(buyerVerification({ proofOfFunds: true, authorityConfirmed: true, entityVerified: true, proofOfFundsVerifiedAt: new Date().toISOString() }).verified, true)
assert.equal(buyerVerification({ proofOfFunds: false, authorityConfirmed: true, entityVerified: true }).verified, false)

const equity = capitalVerification({ capitalType: 'equity', termsDocumented: true, sourceVerified: true, securitiesReview: false })
assert.equal(equity.ready, false)
assert.ok(equity.blockers.some((item) => /Securities-law/.test(item)))

console.log('NJ distress rules tests passed')
