# JJ Holdings OS — Competitive Benchmark and Win Conditions

## Product boundary

JJ Holdings OS is optimized for **residential houses in Monmouth County and Ocean County, New Jersey**. Statewide NJ sources support enrichment, but the operator queue and acquisition workflow remain county-first.

The goal is not to become the largest national foreclosure database. The goal is to detect actionable property events earlier, prove what changed, match the correct parcel, underwrite the opportunity faster, and move the operator to the next useful action with less manual research.

## Competitive baseline

### Foreclosure.com
Current public positioning:
- nationwide distressed-property listings
- preforeclosure, auction, bank-owned and government inventory
- property/tax/location details
- database updates at least twice daily

JJ win condition:
- direct Monmouth/Ocean source polling measured in minutes, not twice-daily refreshes
- official-source first-seen timestamps
- material-change detection between refreshes
- property-level provenance and source consensus
- underwriting + BBS rehab workflow rather than listing discovery only

### ForeclosureRadar / PropertyRadar
Current public positioning:
- nationwide foreclosure search
- trustee-sale tracking in supported western states
- 15-minute auction-day updates in tracked markets
- opening bids, postponements, cancellations and sales
- auction calendar/workflow
- investment analysis and title checklist

JJ win condition:
- bring comparable change-tracking depth to Monmouth/Ocean sheriff sales
- detail-reader for docket, judgment/upset amount, adjournments, bankruptcy/status history and sale changes where public sources expose them
- 5-minute source checks for target-county feeds
- one NJ-specific Deal War Room combining foreclosure timing, parcel, tax, title research, comps, environment, flood and BBS rehab

### PropStream
Current public positioning:
- 160M+ properties
- 165+ filters and prebuilt lead lists
- foreclosure, liens, vacancy, tax delinquency, bankruptcy and other lead types
- property reports and comps
- AI property summaries
- skip tracing, dialer, direct mail and lead automation
- mobile/driving-for-dollars workflows

JJ win condition:
- do not compete on filter count or national breadth
- outperform on **local source speed, provenance and execution**
- explain why a Monmouth/Ocean property changed today
- show source conflicts instead of silently normalizing them
- calculate an acquisition ladder using explicit assumptions
- connect rehab directly to Brooks Building Solutions actual/observed costs
- measure real head-start versus aggregators

### PropertyReach
Current public positioning:
- 150M+ properties
- 130+ filters
- equity, mortgage, permit, foreclosure, tax-delinquency and lien data
- owner/contact information
- comps and property details
- sellability / AI scoring

JJ win condition:
- county-specific public-event intelligence rather than generic national scoring
- official-source event history and freshness
- better Monmouth/Ocean parcel matching
- transaction-specific next action
- smart comp acceptance/rejection logic
- BBS rehab integration and local execution economics

### ATTOM
Current public positioning:
- large nationwide property/foreclosure data infrastructure
- default, auction and REO stages
- broad county coverage and data distribution

JJ win condition:
- use primary public sources whenever practical for target counties
- preserve exact timestamps and evidence
- build a proprietary outcome/rehab feedback loop around the operator's actual acquisitions rather than trying to replicate ATTOM's national data scale

## The actual moat

JJ should compound five kinds of proprietary advantage:

1. **Source-speed history**
   - official source publication / observation time
   - JJ first seen time
   - source latency
   - later competitor-observed time when manually recorded
   - measurable head-start

2. **Change history**
   - prior sale date vs current sale date
   - prior status vs current status
   - new filing / reinstatement / adjournment / cancellation / sold state
   - source-specific historical values retained rather than overwritten

3. **Property graph**
   - signal → case/sheriff record → parcel → assessment/tax → deed/sales → environmental/flood → deal → rehab → exit

4. **BBS cost intelligence**
   - actual labor hours
   - actual material spend
   - disposal
   - subcontract cost
   - permit/municipal friction
   - duration
   - estimate vs actual variance

5. **Outcome feedback**
   - researched
   - promoted
   - passed
   - offer prepared
   - under contract
   - acquired
   - rehab completed
   - sold / held
   - actual profit and timing

The difficult-to-copy advantage is the accumulated history of source timing + property evidence + local execution + actual outcomes.

## Operator experience

JJ should not feel like a 165-filter data product.

The default screen should answer only:

### WHAT CHANGED TODAY
Meaningful Monmouth/Ocean events detected since the last successful check.

### BEST MONMOUTH OPPORTUNITIES
Residential target-county properties with the strongest current combination of timing, evidence and economics completeness.

### BEST OCEAN OPPORTUNITIES
Same logic for Ocean County.

### NEEDS ACTION
Properties where one concrete action would materially improve the decision:
- verify clerk/title evidence
- inspect property
- run/confirm comps
- obtain payoff/title work
- complete BBS rehab scope
- update offer assumptions

## Required property workflow

Every target property should move through this chain:

**Detect → Detail → Match → Verify → Compare → Cost → Underwrite → Act → Learn**

### Detect
Capture new/changed public source event.

### Detail
Pull the deepest allowed public detail from the original source: docket/reference, block/lot, sale amount/judgment/upset amount, event history, source timestamps and status history where available.

### Match
Resolve to the correct NJ parcel using address + municipality + county + block/lot + source consensus.

### Verify
Assessment, tax, deed/sale history, environment, flood, clerk/title research state.

### Compare
Rank actual comparable sales; reject weak candidates with reasons.

### Cost
BBS low/expected/heavy rehab using actual BBS history when available, current observed materials second, manual assumptions third.

### Underwrite
Editable ARV, rehab, financing, carrying, taxes, insurance, sales costs, contingency and target profit.

### Act
One next action; no vague dashboard clutter.

### Learn
Write actual result back to outcome history and cost calibration.

## Head Start scoreboard

Every target source should have measurable performance.

Minimum metrics:
- records checked
- new records detected
- material changes detected
- median source latency
- 95th percentile source latency
- parcel-match success rate
- detail-completeness rate
- enrichment success rate
- false/duplicate rate

For properties later seen on an outside platform, allow manual competitor observation:
- competitor name
- first observed date/time
- JJ first seen date/time
- head-start duration

Do not claim JJ is faster until the measured data proves it for that source and period.

## Target service levels

These are engineering targets, not claims until achieved:

- sheriff/public-notice median detection latency: **< 10 minutes**
- high-priority source failure visible to operator: **< 15 minutes**
- sheriff detail enrichment: **> 90% of records with all fields actually available from source**
- parcel matching: **> 95% high-confidence match on records with adequate address or block/lot evidence**
- duplicate rate: **< 2%**
- promoted property enrichment: **< 60 seconds** after operator action when upstream sources respond
- property page: **one-screen decision summary before deep evidence**
- accepted comps: reasons visible; weak candidates never silently treated as comps

## Priority build order

### P0 — reliability before more features
1. authenticated Phase 5 browser validation
2. fix all console/runtime errors
3. make source-health failures visible
4. prove no duplicate property creation
5. preserve source provenance through every transformation

### P1 — beat listing sites on speed and detail
1. Monmouth sheriff detail reader
2. Ocean sheriff detail/notice reader
3. block/lot population
4. docket/reference extraction
5. judgment/upset/opening amount where source exposes it
6. adjournment/bankruptcy/status history
7. automatic parcel match
8. source-latency + Head Start logging

### P2 — beat generic data sites on decision quality
1. smart comp scoring and explicit rejection
2. editable acquisition ladder
3. BBS low/expected/heavy rehab
4. current material price linkage
5. title/due-diligence state
6. FEMA parcel-level flood integration

### P3 — build the local early-signal network
For each Monmouth/Ocean municipality, track what is publicly available for:
- tax sale / tax-sale certificate activity
- public notices
- vacant / abandoned property registrations
- code / unsafe-building records
- municipal liens and utility delinquencies where legally/publicly available
- property/tax search
- OPRA request status where direct public data is not available

### P4 — proprietary learning loop
1. actual offer vs accepted price
2. BBS estimate vs actual cost
3. predicted duration vs actual duration
4. comp range vs exit price
5. reason for pass / loss / acquisition
6. source that first surfaced each acquired deal

## What not to build merely because competitors have it

Do not waste the moat on:
- hundreds of generic filters
- nationwide expansion before Monmouth/Ocean is excellent
- duplicate nationwide property search
- decorative AI summaries that do not change the next action
- large dashboards with no operational decision attached

Those can be added later if useful. The first objective is to become unusually fast and operationally complete in the two target counties.

## Money-making operating loop

The system should optimize operator time toward properties where the combination of **timing + verified evidence + acquisition economics + executable rehab** justifies deeper work.

The daily operator loop should become:

1. Open JJ.
2. Review What Changed.
3. Open the highest-priority Monmouth/Ocean property.
4. Complete the single missing fact that most changes the economics.
5. Update acquisition assumptions.
6. Prepare the next permitted business action.
7. Record outcome so JJ gets better.

The software does not guarantee profit. Its purpose is to reduce information lag, research time, stale-data errors and underwriting uncertainty so the operator can make faster, better-supported acquisition decisions.
