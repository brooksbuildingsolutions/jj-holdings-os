# JJ Holdings OS — Product Moat and Phase 4 Direction

## Product goal

JJ Holdings OS should operate as a New Jersey distressed-property acquisition system, not a generic lead-list website. The product moat is not “more leads,” it is better operating intelligence on each property: timeliness, provenance, source consensus, realistic underwriting, and transparent deal discipline.

The mission is to help the operator answer four questions reliably:

1. Is this property real, current, and worth underwrite?
2. What changed since the last successful check?
3. Why is this deal attractive or risky?
4. What is the right acquisition range based on explicit assumptions?

## Core product principles

- Preserve authenticated access, RLS, source polling, signal ingestion, property intelligence, and provenance.
- Keep public-source signals, stewardship, and due-diligence context visible.
- Do not add private homeowner PII to the client app or repository.
- Do not silently resolve conflicts between official sources.
- Keep the UI simple; add clarity where it reduces operator risk.
- Score only what the data supports; never fabricate missing title, debt, owner, payoff, or contact information.

## Architecture fit for the current Phase 4 branch

The current branch already has the right foundation:

- authenticated app shell
- public-source feed health checks
- live signal ingestion
- property intelligence records
- source provenance records
- enrichment refresh workflow
- no broad frontend rewrite required

These features should remain intact. The new product direction should be layered on top of them with additive UI and derived calculations, not a reset of the data model or user flows.

## Product modules

### A. Property event timeline

Each property should maintain a chronological record of material moments:

- public signal detections
- source record refreshes
- foreclosure and sheriff-sale events
- status changes
- enrichment refreshes
- material changes

Each event should carry:

- source
- source URL
- observed timestamp
- effective date
- confidence
- previous value
- current value

This is a low-risk first implementation using the existing `source_records`, `public_signals`, and `property_intelligence` state instead of a new migration-heavy event table.

### B. What changed

The Command Center should surface only material changes since the last successful check, not every re-check.

Examples of meaningful changes:

- newly detected foreclosure
- auction scheduled or rescheduled
- cancelled/postponed/sold status
- official record added or refreshed
- parcel verification changed
- material valuation update or property-data change

This should suppress duplicate noise, formatting-only changes, and ephemeral status churn.

### C. Explainable deal radar

The single opaque opportunity score is replaced with a visible reasoning panel:

- timing
- data confidence
- economics
- marketability
- rehab confidence
- title/due-diligence confidence

The overall score remains useful as a summary but must be supported with visible rationale.

Add:

- Why JJ flagged this
- What could kill this deal
- Missing information

Missing information is never assumed or fabricated.

### D. Source consensus

For core facts such as address, municipality, block, lot, sale date, assessment, and taxes, the app should display how many independent sources support the value.

Status levels:

- VERIFIED
- LIKELY
- CONFLICT
- MISSING

Conflicting primary-source facts must remain visible and unresolved rather than silently overwritten.

### E. Smart comps V1

Public-sale comps must be ranked by evidence instead of treated as generic nearby sales.

Ranking order:

1. same municipality
2. distance
3. property class/type
4. building characteristics
5. lot size
6. year built
7. sale recency
8. arms-length indicators when available

The app should label:

- candidate sales
- accepted comps
- rejected comps and reason
- estimated range
- comp confidence

### F. Acquisition price ladder

The system should show scenarios based on explicit assumptions instead of a single buy/no-buy output.

Scenarios:

- Exceptional economics
- Strong economics
- Acceptable economics
- Thin economics

The labels are economic scenario categories, not legal or financial advice.

### G. BBS rehab placeholder

Brooks Building Solutions rehab entry should be represented as a structured placeholder so future actual job-cost history can calibrate assumptions.

Sections should include:

- demolition
- cleanup
- flooring
- drywall
- paint
- kitchen
- bathrooms
- exterior
- landscaping
- roofing
- electrical subcontract
- plumbing subcontract
- HVAC subcontract
- permits
- dumpster/disposal
- contingency

The first version calculates low / expected / heavy rehab scenarios without pretending to be a complete estimator.

### H. Deal war room

The property detail page should organize information into operational buckets:

- Foreclosure
- Title / due diligence
- Valuation
- Acquisition
- Rehab
- Capital
- Exit
- Tasks
- Sources

Provenance must remain visible and easy to follow.

### I. Freshness

Every externally sourced fact should be able to display:

- source
- retrieved at
- last verified
- stale/current state

This is an operational requirement for managing stale public-record risk.

### J. Testing

The system must validate critical property flows using real data and real browser checks without inventing missing title, owner, debt, payoff, or contact information.

## Implementation strategy for this branch

This branch should ship the first practical, additive version through the existing frontend and live data model.

Safe v1 approach:

- keep the existing working auth, RLS, source health, ingestion, and property intelligence flows
- add extra UI sections to the property detail page
- derive timeline and summary views from existing `source_records`, `public_signals`, and `property_intelligence`
- calculate scenario/radar values from current facts without new database migrations
- keep all new logic transparent and source-grounded

This is intentionally not a database rewrite or a new lead-gen product. It is a practical operating-system layer on top of the already-valid Phase 4 platform.

## Future migration plan

If product scope advances beyond this branch, the next migration should add explicit tables for:

- `property_event_log`
- `property_change_log`
- `scenario_assumptions`
- `price_ladder_scenarios`
- `rehab_estimate_lines`
- `comp_evidence`
- `source_consensus_facts`

These tables can be added later without disturbing the current live app and authenticated data model.

## Product moat summary

JJ Holdings OS becomes defensible when it demonstrates better operational insight than generic distressed-data marketplaces:

- live source provenance
- verified public-record intelligence
- timely change detection
- transparent deal reasoning
- disciplined underwriting assumptions
- rehab projection structure
- clear operator workflow without PII abuse

The moat is not volume; it is evidence, discipline, and judgment.
