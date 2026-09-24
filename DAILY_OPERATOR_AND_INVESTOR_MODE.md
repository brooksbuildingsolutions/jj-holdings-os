# JJ Holdings OS — Daily Operator + Investor Presentation UX

## Product requirement

JJ Holdings OS must serve two audiences without becoming two separate products:

1. The operator using it every day to find, verify, underwrite, and act on Monmouth/Ocean residential opportunities.
2. An investor who needs to understand the opportunity, evidence, economics, risks, capital requirement, and execution plan quickly.

The system should therefore be designed once, with two views over the same live data.

## Daily Operator Mode

Default landing experience for routine use.

The first screen should answer, in under 30 seconds:
- What changed today?
- What needs action now?
- What are the strongest Monmouth opportunities?
- What are the strongest Ocean opportunities?
- What is waiting on missing information?

Recommended primary layout:
- WHAT CHANGED TODAY
- NEEDS ACTION
- BEST MONMOUTH OPPORTUNITIES
- BEST OCEAN OPPORTUNITIES
- SOURCE / DATA WARNINGS only when something is broken or stale

The operator should not need to understand ingestion architecture, source registries, migrations, or data pipelines to use the product.

Each opportunity card should show only the most decision-relevant facts:
- address
- county / municipality
- current stage
- event date / countdown where relevant
- Deal Radar summary
- estimated economics status
- BBS rehab confidence
- missing critical information
- next action
- freshness / first-seen timing

One click opens the Deal War Room.

## Investor Mode

Investor Mode is a simplified, presentation-ready view generated from the same live property/deal record.

It should not expose backend clutter, internal debugging controls, operator-only notes, or source-management interfaces.

The investor should be able to understand a deal in roughly 2–5 minutes.

Recommended structure:

### 1. Investment snapshot
- property address
- municipality / county
- property type
- current acquisition stage
- acquisition scenario / proposed price
- estimated ARV assumption
- expected rehab
- total capital required
- expected timeline
- modeled profit / return scenario
- confidence level

All economics must be labeled as assumptions or modeled scenarios unless actually verified.

### 2. Why this opportunity exists
Plain-English explanation:
- what public event or source caused JJ to surface the property
- when JJ first detected it
- current foreclosure / distress stage
- timing window
- what changed recently

### 3. JJ edge / source speed
Show, when data exists:
- official source publication / first-observed time
- JJ first-seen time
- elapsed detection latency
- competitor first-observed time when manually or automatically recorded
- JJ head-start

This should be concise enough to demonstrate why the system itself is valuable, not only the individual property.

### 4. Property evidence
- verified parcel
- block / lot / PAMS PIN
- assessment / tax facts
- prior public sale
- year built / acreage / building description
- source consensus
- source freshness

### 5. Valuation
- accepted comps
- rejected comps hidden by default
- comp confidence
- ARV assumption / range
- concise rationale

### 6. BBS execution plan
- low / expected / heavy rehab
- primary scope categories
- major subcontract requirements
- material-pricing basis
- estimated project duration when supported
- confidence / missing inspection information

BBS is presented as the execution advantage, not merely a contractor line item.

### 7. Capital stack / economics
Show a clean sources-and-uses style summary:
- acquisition
- closing
- rehab
- financing
- carrying costs
- taxes / insurance
- selling costs
- contingency
- total capital required
- modeled resale proceeds
- modeled profit

If investor contribution / split terms are eventually modeled, keep them in a separate clearly editable section.

### 8. Risks and deal killers
Plain English, maximum 3–6 major items:
- title / lien uncertainty
- payoff uncertainty
- condition uncertainty
- flood / environmental issue
- weak comp support
- timing / sale deadline
- financing risk

Do not bury risk. A credible investor presentation should make uncertainty visible.

### 9. Next milestones
- title verification
- property access / inspection
- final BBS scope
- funding commitment
- contract / closing target
- disposition target

## Design rule: same facts, different density

Do not maintain separate data models for operator and investor views.

Use the same underlying:
- property intelligence
- event timeline
- source consensus
- comps
- acquisition model
- rehab model
- source provenance
- tasks / milestones

Operator Mode exposes operational depth.
Investor Mode converts that same record into plain-English decision material.

## Presentation behavior

Investor Mode should support:
- full-screen presentation view
- print / PDF-ready layout later
- shareable read-only deal room later
- hidden edit controls
- clear source links in an evidence drawer
- one-page summary at the top

Avoid making the investor navigate raw tables.

## Daily-use behavior

The operator experience should optimize speed:
- minimal clicks
- keyboard-friendly where practical
- saved filters
- county-first queues
- automatic refresh / stale indicators
- one-click promote / analyze
- one-click open Deal War Room
- automatic calculations after assumption edits
- no repeated manual entry of facts already known by JJ

## Success test

Daily-use test:
The operator can log in and identify the 3 most important actions of the day in under 60 seconds.

Investor test:
A new investor can view one deal and explain back, without coaching:
- why the property surfaced
- what JJ knows
- what remains unknown
- how much capital is required
- what the expected rehab is
- what the modeled economics are
- what could kill the deal
- what happens next

If either audience needs a technical explanation of the backend to understand the opportunity, the UX is too complicated.

## Core principle

JJ Holdings OS should look sophisticated because the intelligence is sophisticated, not because the interface is complicated.
