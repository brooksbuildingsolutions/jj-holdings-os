# JJ Holdings OS — First-Offer Acquisition System

## Product objective

JJ is not a foreclosure-list website. The acquisition objective is to detect the earliest verifiable public signal that a Monmouth or Ocean County residential property may become actionable, verify the property, determine whether the economics work, establish a lawful owner/contact path, and prepare an offer before the property becomes ordinary auction-stage inventory.

The product must never describe late sheriff-sale inventory as a first-to-know advantage.

## Acquisition stages

### 1. FIRST-OFFER WINDOW
High-priority objective public signals before sheriff-sale exposure, including when lawfully and reliably available:
- foreclosure complaint / early court filing
- lis pendens or similar clerk filing
- tax delinquency / tax-sale certificate / municipal tax-sale signal
- vacant or abandoned-property registration
- code-enforcement signal
- public water/sewer or utility delinquency signal

Operator action:
1. match the exact parcel;
2. verify ownership / mailing record;
3. enrich a lawful contact path;
4. verify title/payoff/liens;
5. comp and scope the property;
6. underwrite a purchase ceiling;
7. prepare an offer quickly.

### 2. LATE PRE-SALE / AUCTION WINDOW
Sheriff foreclosure sale, foreclosure-sale publication, adjournment, reinstatement, bankruptcy/on-hold status tied to an existing sheriff file.

These can still be actionable before sale, but they are not a first-mover lead. Keep them in a separate queue.

### 3. POST-FORECLOSURE / REO
Completed sale, bank-owned/REO, deed transfer after foreclosure, or similar post-sale state.

Route primarily toward BBS renovation, preservation, disposition or REO relationships rather than the early owner-acquisition queue.

### 4. SUPPORTING INTELLIGENCE
Parcel, assessment, sales, environmental, flood, title-support and other records that improve a deal file but should not outrank a verified early distress signal.

## Current audit snapshot — 2026-09-24

Live Monmouth/Ocean `public_signals` are currently dominated by sheriff-stage inventory. The stage model classifies the current 149 target-county signals as `LATE_PRE_SALE`; 35 are linked to property records.

The 86-town early-signal catalog exists, but `municipality_source_registry` currently has 0 mapped town-level sources: 0/86 towns and 0/344 tax/vacancy/code/utility endpoints.

Therefore JJ cannot honestly claim the first-offer advantage yet. The UI must expose this gap instead of hiding it.

## Source build priority

1. County/court filing signals that appear before sheriff sale.
2. Municipal tax-sale and delinquency sources.
3. Vacant/abandoned property registries.
4. Code-enforcement sources.
5. Public water/sewer delinquency sources where available.
6. Owner/contact enrichment provider.

Sources requiring login, CAPTCHA, unstable interfaces or legal restrictions stay operator-assisted unless a permitted stable endpoint exists. Do not bypass access controls.

## Scoring rule

Stage outranks generic opportunity score.

- First-offer signal: highest acquisition queue priority.
- Late pre-sale: separate secondary queue.
- Post-foreclosure: REO/BBS queue.
- Supporting record: evidence only.

Within the same stage, use event timing, material changes, verification, economics, comp confidence and BBS scope to prioritize work.

## Investor-truth rules

- No canned rehab numbers.
- No ARV inferred from assessment alone.
- No generic 70/75/80/85% purchase-price ladder presented as property-specific underwriting.
- No first-mover claim for sheriff-sale inventory.
- No head-start claim until source and competitor timestamps support it.
- Missing data must display as missing, not clean/zero.

## End-to-end workflow

Early signal → parcel match → ownership/contact → due diligence → comps → BBS scope → explicit underwriting → offer → investor capital → closing → BBS rehab → disposition → outcome feedback.

The same live deal file powers Operator Mode and Investor Mode; only information density changes.
