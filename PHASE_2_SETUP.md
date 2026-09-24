# JJ Holdings OS — Phase 2 Setup

Phase 2 turns the static prototype into an authenticated, database-backed internal app while intentionally keeping homeowner/contact PII out of scope.

## Stack

- Vite frontend in `app/`
- Supabase Auth
- Supabase Postgres
- Row Level Security (RLS)
- Existing static Phase 1 prototype preserved in `dashboard/`

## Security boundary

Allowed in Phase 2:
- Property address and parcel facts
- Deal stage and operational status
- Public-record provenance
- Tasks
- Underwriting assumptions
- BBS / rehab budget data

Not allowed yet:
- Homeowner names
- Phone numbers
- Email addresses
- SSNs or financial-account data
- Uploaded legal documents containing personal information
- Private communications
- Service-role/API admin secrets in browser code

## One-time setup

1. Create a new Supabase project dedicated to JJ Holdings OS.
2. In Supabase SQL Editor, run `supabase/schema.sql` once.
3. Create or invite the owner user in Supabase Authentication.
4. Disable public sign-up after the required owner account exists.
5. In the local `app/` folder, copy `.env.example` to `.env`.
6. Put the project's public Supabase URL and public anon key in `.env`.
7. Never put the Supabase service-role key in `.env`, browser code, GitHub, or screenshots.

## Run locally

```powershell
cd app
npm install
npm run dev
```

Open the local URL printed by Vite.

## Expected first-run behavior

- With no `.env`, the app shows a safe configuration screen.
- With valid Supabase project settings but no session, the app shows a sign-in screen.
- After sign-in, it loads only records owned by that authenticated user under RLS.
- The Properties screen can create the first real property record.

## Before adding homeowner/contact records

Do a separate Phase 3 privacy/security review covering:
- role-based/team access
- MFA and recovery
- audit logging
- document storage and malware/file controls
- encryption and backups
- retention/deletion rules
- incident response
- consent/contact restrictions
- attorney review of any workflow involving foreclosure outreach or contracts
