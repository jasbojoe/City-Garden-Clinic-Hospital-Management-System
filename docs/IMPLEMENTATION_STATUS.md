# Implementation Status — Phase 2D

Updated: 2026-12-07

## Current state

Phase 2D code is ready for review on `v0/phase-2d-patient-management`. Live patient routes are available behind the authenticated active-staff shell and patient-specific facility/permission checks. All unfinished operational modules remain restricted in live mode. Preview and Development continue to use read-only Demo data; the Live/Demo architecture is unchanged.

## Implemented

- Facility-scoped patient directory with server-side search, filters, and pagination.
- Idempotent registration, duplicate confirmation, database-generated MRNs, and atomic next-of-kin creation through `register_patient`.
- Demographics, contacts, identifiers, allergies, and audit history with server-side staff/facility/permission checks.
- Restricted live route group for unfinished appointment, queue, consultation, laboratory, pharmacy, billing, admissions, migration, reporting, scan, dashboard, and settings pages.
- The pending registration migration checks `patients.allergies.record` inside the database RPC and writes next-of-kin in the same transaction. A retry with the same request ID cannot create a duplicate patient or contact.
- Nine Vitest tests cover registration, idempotency payload, duplicate handling, permissions, editing, facility isolation, live-module blocking, and preserved Demo rendering.

## Validation

- `pnpm test`: passed — 9 tests.
- `pnpm typecheck`: passed.
- `pnpm build`: passed; all patient routes and existing module routes were generated.
- Browser smoke checks: `/patients` and `/appointments` displayed correctly in read-only Preview/Demo at 1600×851. Authenticated live browser checks were not run.
- Read-only Supabase review: migration-compatible patient/contact columns and permission codes exist; the live `register_patient` definition still lacks the allergy permission check, confirming the review migration is unapplied there. No data rows were inspected or changed, and no DDL was applied.
- Appointment/queue review: current UI uses Demo fixtures/local state; the connected database has no appointment/queue tables or policies. Existing permission constants cover appointment view/create, but queue permissions and a role matrix are not yet established.

## Outstanding release gates

- The connected Supabase target is Production and has no development branches. Authenticated functional testing requires the operator to provide/connect a dedicated isolated Supabase test project or approved development branch with the schema and reviewed migrations, two facilities, and synthetic staff identities covering permitted and denied roles. No test patients or staff were created in Production.
- Approve and apply the pending registration safety migration only to an explicitly authorized target; it has not been applied to Production.
- The previously reported credential exposure remains a Production blocker until the operator confirms coordinated credential rotation. Credentials were not read or rotated.
- Verify Supabase Auth public-signup/MFA settings and complete the account-based role/facility authorization matrix.
- No merge, Production deployment, Production migration, or Super Administrator account change was performed.

## Next milestone — Phase 2E

Build persisted, facility-scoped appointment scheduling and calendar views; walk-in registration and reception check-in; atomic queue-number generation; department/doctor assignment; queue status and waiting-time management; cancellation/rescheduling history; and daily appointment/queue summaries. First complete schema, RLS/RPC, audit, and role-permission design. Preserve the Demo fixtures and use synthetic data only in an isolated environment for authenticated acceptance tests.
