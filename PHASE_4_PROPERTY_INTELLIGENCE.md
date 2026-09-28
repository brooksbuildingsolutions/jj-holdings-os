# Phase 4: Property Intelligence

Goal: keep the operator experience simple while moving complexity into the backend.

## One-click workflow
Public signal -> Promote + analyze -> Property intelligence page -> Underwrite -> Act or Pass.

## Backend behavior
- Promotion is transactional through `promote_public_signal` so records are created consistently.
- `property_intelligence` stores one current intelligence record per promoted property.
- `enrich-property` runs under the signed-in user's JWT and pulls public property facts from official NJ GIS services.
- NJ parcel enrichment intentionally excludes owner-name fields.
- NJDEP screening checks for known contaminated sites within 0.25 miles and treats results as due-diligence flags, not conclusions.
- Nearby public sale records are context for comp research, not an appraisal.
- A transparent opportunity score prioritizes public-event timing, data confidence and economics-data completeness. It is not a valuation or profit prediction.
- `deal_outcomes` captures future results so the scoring system can later be calibrated from JJ Holdings' own outcomes.

## Operator view
Keep the existing navigation. The Properties screen becomes the intelligence workspace: select one property and see why it matters, the next action, parcel and assessment facts, risk flags, nearby public-sale context, and source provenance. A single `Refresh intelligence` action reruns enrichment.
