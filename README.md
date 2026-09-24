# JJ Holdings OS

A transparent, homeowner-centered operating system for ethically acquiring, renovating, and reselling distressed residential properties in New Jersey.

## Purpose

This project is intended to support a fair alternative to opaque foreclosure and pre-foreclosure transactions. The goal is to give homeowners clear information, reasonable options, documented disclosures, and an opportunity to avoid avoidable credit damage or loss of equity where possible.

## Principles

- Homeowner-first communication and informed consent
- Written, plain-language disclosures
- Independent legal and financial advice encouraged
- No pressure, deception, or misleading promises
- Transparent purchase, repair, holding, and resale records
- Fair treatment of investors, contractors, buyers, and sellers
- Compliance review before using any workflow in a live transaction

## Current product structure

### Phase 1 prototype

`dashboard/` contains the local command-center prototype with fictional/sample data.

### Phase 2 secure app

`app/` contains the authenticated Vite application and `supabase/schema.sql` contains the first database schema with Row Level Security.

Phase 2 supports:
- Property facts and parcel identifiers
- Deal stages and next actions
- Tasks
- Public-record/source provenance
- Underwriting data model
- BBS / rehab project data model

Private homeowner/contact information remains intentionally excluded until a later privacy/security review.

See `PHASE_2_SETUP.md` for setup instructions.

## Planned modules

- Lead intake and consent tracking
- Homeowner options and referral checklist
- Deal underwriting and repair scope
- Property preservation work orders
- Investor matching and disclosure tracking
- Renovation budget, draw, and change-order tracking
- Buyer-facing property history and transparency packet

## Status

Phase 2 secure-app foundation in development. This software is not legal, tax, lending, credit-repair, or foreclosure advice.
