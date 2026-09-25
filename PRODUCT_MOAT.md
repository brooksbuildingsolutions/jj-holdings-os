# JJ Holdings OS — Ocean + Monmouth Acquisition Moat

## Product target

JJ Holdings OS is not a general New Jersey foreclosure list. Its primary acquisition territory is residential houses in Monmouth County and Ocean County, New Jersey. Individual towns such as Point Pleasant Beach are test cases inside that territory, not the product boundary.

Statewide NJ sources remain supporting enrichment only. The operator workflow should center Monmouth and Ocean first; statewide data should not outrank in-territory opportunities.

## Operator promise

The operator should normally see one simple flow:

Opportunity queue → Promote + Analyze → Deal War Room → Underwrite → Act / Pass

Backend complexity should stay hidden unless evidence, conflicts, or missing data require review.

## Durable moat

1. County-first signal speed — direct Monmouth/Ocean sheriff and public-notice monitoring rather than waiting for national aggregators.
2. Change intelligence — detect what changed, not only what the current record says.
3. Property event timeline — unify foreclosure events, source records, status changes, enrichment, and material changes.
4. Source consensus — important facts show VERIFIED / LIKELY / CONFLICT / MISSING based on independent sources.
5. Explainable Deal Radar — timing, data confidence, economics, marketability, rehab confidence, and title/due-diligence confidence are separate.
6. Smart comps — same municipality first, then distance and physical similarity; rejected comps keep a reason.
7. Acquisition price ladder — explicit ARV, rehab, carrying, financing, tax, insurance, sales-cost, contingency, and target-profit assumptions.
8. BBS rehab intelligence — Brooks Building Solutions scope and production data calibrate rehab ranges.
9. Live material pricing — rehab scope lines can link to the current Lowe's observed-price book and retain source/freshness.
10. Outcome learning — promoted, passed, acquired, rehabbed, and sold deals become proprietary feedback data.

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

## Product principles

- Preserve authenticated access, RLS, source polling, signal ingestion, property intelligence, and provenance.
- Keep public-source signals, stewardship, and due-diligence context visible.
- Do not add private homeowner PII to the client app or repository.
- Do not silently resolve conflicts between official sources.
- Keep the UI simple; add clarity where it reduces operator risk.
- Score only what the data supports; never fabricate missing title, debt, owner, payoff, or contact information.
- Do not broaden the product to all of New Jersey; Monmouth and Ocean are the primary territory, statewide sources are secondary support only.

## Deal War Room

Each promoted property should organize information into:

- What changed today
- Why JJ flagged this
- Next action
- Decision header
- Deal Radar
- Missing information
- What could kill this deal
- Foreclosure timeline
- Source consensus
- Valuation and smart comps
- Acquisition price ladder
- BBS rehab
- Property facts
- Risk / due diligence
- Sources and provenance

No fabricated payoff, debt, owner-contact, or title information. Missing facts stay visibly missing.

## Explainable Deal Radar

The overall operational-priority score is not a valuation or guarantee. It is composed from visible components:

- Timing
- Data confidence
- Economics
- Marketability
- BBS rehab confidence
- Title / due-diligence confidence
- Territory fit

Also display:
- Why JJ flagged this
- What could kill the deal
- Missing information
- Next best action

Properties outside Monmouth/Ocean should not outrank in-territory opportunities simply because they have more complete data.

## Meaningful changes and command center

The Command Center should answer: What changed today, what is best in Monmouth, what is best in Ocean, and what needs action.

Only show meaningful operational changes such as:
- new foreclosure signal
- sheriff sale scheduled
- sale date moved
- reinstated
- adjourned
- cancelled
- on hold
- sold
- new parcel match
- important verified property-data change

Suppress duplicate/noise formatting changes.

## Source consensus

For core facts such as address, municipality, block, lot, assessment, tax, and sale/event date, the app should display how many independent sources support the value.

Status levels:

- VERIFIED
- LIKELY
- CONFLICT
- MISSING

Conflicting primary-source facts must remain visible and unresolved rather than silently overwritten.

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

ARV − rehab − closing − financing − holding − taxes − insurance − sales costs − contingency − target profit

The current backend exposes four scenario ceilings:
- Exceptional economics: additional 10% ARV safety buffer
- Strong economics: additional 5% ARV safety buffer
- Acceptable economics: meets explicit target-profit assumptions
- Thin economics: 5% ARV above the acceptable ceiling

These are scenario labels, not instructions to buy.

## BBS rehab model

Structured scopes should support demolition, cleanup, flooring, drywall, paint, kitchens, bathrooms, exterior, landscaping, roofing, electrical subcontracting, plumbing subcontracting, HVAC subcontracting, permits, disposal/dumpsters, and contingency.

Where a scope line is linked to a material item, its current material component uses the latest observed Lowe's price. Labor and subcontract assumptions remain separate. Low / expected / heavy quantities are stored independently so ranges are not created from an arbitrary single multiplier.

Over time, completed BBS projects should feed actual labor, material, disposal, subcontract, and duration results back into calibration.

## Current live backend contract

The active Phase 5 backend already exposes the core tables and views used by the app:

- `territory_preferences`
- `target_public_signals`
- `property_event_timeline`
- `meaningful_property_changes`
- `property_intelligence`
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
- `current_material_prices`
- `deal_outcomes`
- `enrich-property` v3 smart-comp enrichment

## Simplicity rule

Do not create a separate main-navigation page for every capability. The Command Center should answer what changed and what needs attention, while the property record should answer what happened, what is verified, what is missing, what the economics look like, and what to do next.

## Implementation strategy

This branch should ship the first practical, additive version through the existing frontend and live data model.

Safe v1 approach:
- keep the existing working auth, RLS, source health, ingestion, and property-intelligence flows
- add UI sections to the property detail page
- derive timeline and summary views from existing `source_records`, `public_signals`, and `property_intelligence`
- calculate scenario and radar values from current facts without new database migrations
- keep all new logic transparent and source-grounded

This is intentionally not a database rewrite or a new lead-gen product. It is a practical operating-system layer on top of the already-valid platform.

## Phase 5 navigation and scope guardrails

Main operator navigation should be simple and county-first:
- Command Center
- Opportunities
- Properties

Secondary/admin navigation:
- Source Health
- Source Registry

Statewide NJ sources are supporting enrichment only. The user should not need to understand ingestion architecture to operate the system.

No extra all-NJ leaderboard or venue-wide dashboard should outrank Monmouth/Ocean good-fit properties.

## Testing

The system must validate critical property flows using real data and real browser checks without inventing missing title, owner, debt, payoff, or contact information.
