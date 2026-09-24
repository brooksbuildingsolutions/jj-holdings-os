# JJ Holdings OS — Ocean + Monmouth Acquisition Moat

## Product target

JJ Holdings OS is not a general New Jersey foreclosure list. Its primary acquisition territory is **residential houses in Monmouth County and Ocean County, New Jersey**. Individual towns such as Point Pleasant Beach are test cases inside that territory, not the product boundary.

The product goal is to convert fragmented public records into a defensible, executable acquisition file faster than a user working across generic national data platforms.

## Operator promise

The operator should normally see one simple flow:

**Opportunity queue → Promote + Analyze → Deal War Room → Underwrite → Act / Pass**

Backend complexity should stay hidden unless evidence, conflicts, or missing data need review.

## Durable moat

1. **County-first signal speed** — direct Monmouth/Ocean sheriff and public-notice monitoring rather than waiting for national aggregators.
2. **Change intelligence** — detect what changed, not only what the current record says.
3. **Property event timeline** — unify foreclosure events, source records, status changes, enrichment and material changes.
4. **Source consensus** — important facts show VERIFIED / LIKELY / CONFLICT / MISSING based on independent sources.
5. **Explainable Deal Radar** — timing, data confidence, economics, marketability, rehab confidence and title/due-diligence confidence are separate.
6. **Smart comps** — same municipality first, then distance and physical similarity; rejected comps keep a reason.
7. **Acquisition price ladder** — explicit ARV, rehab, carrying, financing, tax, insurance, sales-cost, contingency and target-profit assumptions.
8. **BBS rehab intelligence** — Brooks Building Solutions scope and production data calibrate rehab ranges.
9. **Live material pricing** — rehab scope lines can link to the current Lowe's observed-price book and retain source/freshness.
10. **Outcome learning** — promoted, passed, acquired, rehabbed and sold deals become proprietary feedback data.

## Primary data coverage

### Monmouth County
- Monmouth Sheriff foreclosure sales / CivilView
- Monmouth County public notices
- Monmouth County Clerk OPRS land records
- Monmouth consolidated property / tax-board records
- NJ Courts foreclosure case research where authorized
- NJGIN / MOD-IV parcel data
- NJ Treasury SR1A sales data
- NJDEP environmental data
- FEMA flood data when parcel-level integration is completed

### Ocean County
- Ocean Sheriff foreclosures
- Ocean County public notices
- Ocean County Clerk land records
- Ocean County Tax Board property and SR1A sales searches
- NJ Courts foreclosure case research where authorized
- NJGIN / MOD-IV parcel data
- NJ Treasury SR1A sales data
- NJDEP environmental data
- FEMA flood data when parcel-level integration is completed

## High-value county-clerk document classes

Research should prioritize records that can materially affect timing, title or economics, including lis pendens, mortgages and modifications, deeds, tax-sale certificates, municipal tax foreclosure records, writs/executions, satisfactions/releases and liens. Automated use must respect source terms, authentication and CAPTCHA/access controls. Final title conclusions require proper title work; public indexes are research evidence, not title insurance.

## Deal War Room

Each promoted property should organize information into:

- Foreclosure / public-event timeline
- Title and due diligence
- Valuation and smart comps
- Acquisition price ladder
- BBS rehab
- Capital
- Exit
- Tasks
- Sources / evidence / freshness

No fabricated payoff, debt, owner-contact or title information. Missing facts stay visibly missing.

## Explainable Deal Radar

The overall operational-priority score is not a valuation or guarantee. It is composed from visible components:

- Timing
- Data confidence
- Economics-data completeness
- Marketability / comp quality
- Rehab confidence
- Title / due-diligence confidence

Also display:
- Why JJ flagged this
- What could kill the deal
- Missing information
- Next best action

Properties outside Monmouth/Ocean should not outrank in-territory opportunities simply because they have more complete data.

## Smart comps rules

Do not treat every nearby sale as a comp. Rank using available public facts in this order:

1. Same municipality
2. Distance
3. Property class / use
4. Building description / type
5. Year built
6. Lot size / acreage
7. Sale recency
8. Usability indicators when reliably understood

Keep accepted comps and rejected candidates separate. A public-sale range is research context, not an appraisal or automatically adjusted ARV.

## Acquisition ladder

Use explicit user-editable assumptions. The maximum acquisition price is derived from:

**ARV − rehab − closing − financing − holding − taxes − insurance − sales costs − contingency − target profit**

The current backend exposes four scenario ceilings:
- Exceptional economics: additional 10% ARV safety buffer
- Strong economics: additional 5% ARV safety buffer
- Acceptable economics: meets explicit target-profit assumptions
- Thin economics: 5% ARV above the acceptable ceiling

These are scenario labels, not instructions to buy.

## BBS rehab model

Structured scopes should support demolition, cleanup, flooring, drywall, paint, kitchens, bathrooms, exterior, landscaping, roofing, electrical subcontracting, plumbing subcontracting, HVAC subcontracting, permits, disposal/dumpsters and contingency.

Where a scope line is linked to a material item, its current material component uses the latest observed Lowe's price. Labor and subcontract assumptions remain separate. Low / expected / heavy quantities are stored independently so ranges are not created from an arbitrary single multiplier.

Over time, completed BBS projects should feed actual labor, material, disposal, subcontract and duration results back into calibration.

## Current live backend contract

- `territory_preferences`
- `target_public_signals`
- `property_event_timeline`
- `meaningful_property_changes`
- `property_intelligence.marketability_score`
- `property_intelligence.rehab_confidence_score`
- `property_intelligence.title_confidence_score`
- `property_intelligence.territory_score`
- `property_intelligence.missing_information`
- `property_intelligence.kill_factors`
- `property_intelligence.source_consensus`
- `property_intelligence.comp_analysis`
- `property_intelligence.freshness`
- `refresh_property_consensus(property_id)`
- `calculate_acquisition_ladder(...)`
- `rehab_estimates`
- `rehab_scope_items`
- `rehab_scope_costs`
- `recompute_rehab_estimate(rehab_estimate_id)`
- `acquisition_models`
- `deal_outcomes`
- `enrich-property` v3 smart-comp enrichment

## Simplicity rule

Do not create a separate main-navigation page for every capability. The Command Center should answer **what changed and what needs attention**, while the property record should answer **what happened, what is verified, what is missing, what the economics look like, and what to do next**.
