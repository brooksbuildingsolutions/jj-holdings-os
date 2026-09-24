# JJ Holdings OS — Phase 1 Data Model

This document defines the first secure-data model to implement after the static command-center prototype.

## Property

- Internal property ID
- Street / municipality / county / state / ZIP
- Block / lot / qualifier
- Property type
- Assessor identifiers
- Source records and retrieval timestamps
- Verification status

## Opportunity / Deal

- Internal deal ID
- Property ID
- Lead source
- Acquisition stage
- Current status
- Next action
- Deadline
- Assigned person
- Primary risk / hold reason
- Source-confidence level

Recommended stages:

1. Research
2. Underwriting
3. Due diligence
4. Offer preparation
5. Offer submitted
6. Under contract
7. Closing
8. Renovation
9. Listed
10. Sold / closed
11. Hold / passed

## Public-record / source record

Every material fact should preserve provenance rather than being copied into the system without context.

- Source type
- Source organization
- Source URL or document identifier
- Retrieved date/time
- Effective / filed / recorded date when available
- Raw reference number
- Property match confidence
- Notes
- Verification status

## Contact / homeowner record

Do not implement live private-contact storage until authentication, permissions, encryption, backups, retention rules, and privacy controls are in place.

When implemented:

- Contact ID
- Relationship to property
- Contact information
- Source / consent basis
- Communication preferences
- Contact restrictions
- Attorney / representative details when applicable

## Communication log

- Contact ID
- Property / deal ID
- Date/time
- Channel
- Initiator
- Summary
- Consent / opt-out status
- Follow-up date
- Attachment references

## Underwriting

- Estimated resale value / ARV
- Comparable-sale evidence
- Proposed purchase price
- Liens / payoff assumptions
- Taxes / assessments
- Renovation budget
- Contingency
- Financing costs
- Holding costs
- Buying costs
- Selling costs
- Other project costs
- Target profit
- Maximum purchase price
- Scenario version / date
- Reviewer

## Due-diligence gate

- Property identity verified
- Case / foreclosure status verified when applicable
- Title / lien review complete
- Tax status verified
- Inspection complete
- Repair scope complete
- Comparable-sale support complete
- Funding assumptions confirmed
- Attorney / title / professional review requirements satisfied

## BBS / renovation project

Brooks Building Solutions LLC should be represented as a separate service provider and project cost.

- BBS project ID
- Deal ID
- Written scope
- Base contract amount
- Budget by trade / category
- Subcontractor assignments
- Purchase orders
- Change orders
- Invoices
- Draws / payments
- Photo records
- Punch list
- Completion status
- Final cost variance

## Task

- Task ID
- Deal ID
- Type
- Priority
- Owner
- Due date/time
- Status
- Dependency
- Source / evidence needed
- Completion record

## Document

- Document ID
- Deal ID
- Document type
- Source
- File reference
- Date
- Version
- Reviewed by
- Retention category

## Audit log

The production system should record material changes.

- User
- Timestamp
- Object type / ID
- Action
- Previous value
- New value
- Source / reason

## Security requirements before real private data

- Authenticated users only
- Role-based permissions
- Encrypted transport and encrypted storage
- Secret management outside source code
- Database backups and tested restore process
- Audit logging
- Session expiration
- Access revocation
- Data retention / deletion policy
- Documented incident-response process
- No private homeowner information in client-side source code or static sample files
