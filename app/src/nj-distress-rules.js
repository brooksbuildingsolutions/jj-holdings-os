// Verified NJ distressed-property research rules.
// These are product guardrails, not legal advice or a substitute for transaction counsel.

export const NJ_FORECLOSURE_STAGES = [
  'NOI / PRE-COMPLAINT',
  'COMPLAINT FILED',
  'DEFAULT ENTERED',
  'FINAL JUDGMENT',
  'WRIT OF EXECUTION',
  'SHERIFF SALE SCHEDULED',
  'SALE ADJOURNED / CANCELLED',
  'SOLD',
]

export const NJ_RESEARCH_RULES = Object.freeze({
  foreclosureIsJudicial: true,
  noiMinimumDaysBeforeAction: 30,
  noiMaximumDaysBeforeAction: 180,
  defaultIsFinalJudgment: false,
  codeViolationImpliesLien: false,
  distressSignalImpliesSellerMotivation: false,
  sheriffListingImpliesPrivatePurchaseRight: false,
  assignmentMustBeVerifiedFromContract: true,
  doubleCloseFundingMustBeVerified: true,
  buyerFundingMustBeVerified: true,
  privateCapitalMustBeClassified: true,
  youtubeIsAuthoritativeLegalSource: false,
  globalMinimumOfferPercentOfFmv: null,
})

export const NJ_LEGAL_WATCH = Object.freeze({
  wholesaleLicensingBill: {
    bill: 'A4278',
    introduced: '2026-02-19',
    statusAsResearched: 'PROPOSED / NOT TREATED AS ENACTED',
    source: 'https://pub.njleg.state.nj.us/Bills/2026/A4500/4278_I1.HTM',
    instruction: 'Re-check official Legislature status before relying on this bill in a live transaction.',
  },
  foreclosureRescueAct: {
    citation: 'N.J.S.A. 46:10B-53 et seq.',
    conditionalConveyanceCitation: 'N.J.S.A. 46:10B-63',
    instruction: 'Do not apply the 82% consideration provision as a blanket minimum purchase price. Determine statutory applicability with NJ counsel for the actual transaction structure.',
  },
})

export const OFFICIAL_NJ_RESEARCH_SOURCES = Object.freeze([
  { label: 'NJ Courts — Foreclosure', url: 'https://www.njcourts.gov/courts/superior-court-clerks-office/foreclosure' },
  { label: 'NJ Courts — Foreclosure FAQs', url: 'https://www.njcourts.gov/self-help/legal-reference-materials/foreclosure-faqs' },
  { label: 'NJ DCA — Notice of Intention to Foreclose', url: 'https://www.nj.gov/dca/home/foreclosure.shtml' },
  { label: 'NJ DCA — Codes and Standards', url: 'https://www.nj.gov/dca/codes/' },
  { label: 'NJ Legislature — A4278', url: 'https://pub.njleg.state.nj.us/Bills/2026/A4500/4278_I1.HTM' },
])

export function classifyForeclosureEvidence(evidence = {}) {
  if (evidence.saleCompleted) return 'SOLD'
  if (evidence.saleAdjourned || evidence.saleCancelled) return 'SALE ADJOURNED / CANCELLED'
  if (evidence.sheriffSaleDate) return 'SHERIFF SALE SCHEDULED'
  if (evidence.writOfExecution) return 'WRIT OF EXECUTION'
  if (evidence.finalJudgment) return 'FINAL JUDGMENT'
  if (evidence.defaultEntered) return 'DEFAULT ENTERED'
  if (evidence.complaintFiled) return 'COMPLAINT FILED'
  if (evidence.noi) return 'NOI / PRE-COMPLAINT'
  return 'UNVERIFIED'
}

export function evaluateMunicipalDistress(evidence = {}) {
  return {
    violation: Boolean(evidence.violation),
    penalty: Boolean(evidence.penalty),
    lien: Boolean(evidence.recordedLien || evidence.verifiedLien),
    warning: evidence.violation && !(evidence.recordedLien || evidence.verifiedLien)
      ? 'Violation verified; lien NOT established.'
      : null,
  }
}

export function wholesaleReadiness(input = {}) {
  const blockers = []
  if (!input.contractReviewed) blockers.push('Contract not reviewed')
  if (!input.assignmentRightVerified && input.strategy === 'assignment') blockers.push('Assignment right not verified from actual contract')
  if (!input.njAttorneyReviewed) blockers.push('NJ attorney review required')
  if (input.distressedProperty && !input.foreclosureRescueActScreened) blockers.push('Foreclosure Rescue Fraud Prevention Act applicability not screened')
  if (input.strategy === 'double-close' && !input.fundingPathVerified) blockers.push('Double-close funding path not verified')

  return {
    ready: blockers.length === 0,
    status: blockers.length === 0 ? 'LEGAL / CLOSING GATES CLEARED' : 'RESEARCH ONLY',
    blockers,
  }
}

export function buyerVerification(input = {}) {
  const verified = Boolean(input.proofOfFunds && input.authorityConfirmed && input.entityVerified)
  return {
    verified,
    status: verified ? 'VERIFIED BUYER' : 'UNVERIFIED BUYER',
    stale: input.proofOfFundsVerifiedAt
      ? (Date.now() - new Date(input.proofOfFundsVerifiedAt).getTime()) > 30 * 86400000
      : true,
  }
}

export function capitalVerification(input = {}) {
  const capitalType = ['debt', 'equity', 'joint-venture'].includes(input.capitalType) ? input.capitalType : 'unknown'
  const blockers = []
  if (capitalType === 'unknown') blockers.push('Capital structure not classified')
  if (!input.termsDocumented) blockers.push('Terms not documented')
  if (!input.sourceVerified) blockers.push('Capital source not verified')
  if ((capitalType === 'equity' || capitalType === 'joint-venture') && !input.securitiesReview) blockers.push('Securities-law review required before solicitation/acceptance where applicable')

  return {
    capitalType,
    ready: blockers.length === 0,
    status: blockers.length === 0 ? 'CAPITAL REVIEWED' : 'CAPITAL NOT READY',
    blockers,
  }
}
