# Implementation Status — Phase 2E in progress

Updated: 2026-12-07

## Current state

Phase 2D patient management is the parent implementation on `v0/phase-2d-patient-management` (PR #7). This dependent branch, `v0/phase-2e-appointments-queue`, carries a Phase 2D retry-safety improvement and implements the Phase 2E scheduling/queue code. The UI and SQL migration are local code only: no Supabase schema or data was changed.

Preview/Development remain on read-only Demo data. Live appointment and queue routes require an active staff session, the scheduling readiness RPC, facility-scoped permissions, and permission-checked database RPCs. They return a closed/unavailable state when the migration is absent or access is denied; they never fall back to Demo fixtures in Live mode.

## Implemented

### Phase 2D patient management

- Facility-scoped patient directory with server-side search, filters, and pagination.
- Idempotent registration, duplicate confirmation, database-generated MRNs, and atomic patient/contact/allergy insertion.
- Demographics, contacts, identifiers, allergies, and permission-gated audit history with server-side staff/facility/permission checks.
- The registration retry now checks the actor/request id before duplicate lookup, so a committed request can be safely recovered after a lost response. A private SHA-256 payload fingerprint prevents reusing a new request id with changed details. Legacy request rows without a fingerprint still replay without creating a duplicate, but cannot be checked for payload equality.
- Allergy permission is checked inside the registration RPC. The retry/fingerprint migration is additive and remains unapplied to Production.

### Phase 2E appointments and queue

- Replaced only the Live appointment and queue route implementation; the existing Demo screens/fixtures remain available and read-only with no database writes.
- Facility/day appointment listing, scheduling (including walk-in appointment type), clinician/department assignment, cancellation, rescheduling history, and check-in.
- Check-in creates one queue entry atomically with a facility/department/day token. Queue wait-time display, staff-selected priority, call-in, completion, cancellation, and no-show status are persisted through server RPCs.
- Security-definer RPCs use empty `search_path`, validate facility relationships and transitions, write append-only audit events, and are the only API path to the new tables. Direct API table grants are revoked and RLS is enabled.
- Permission matrix in the draft migration: hospital administrators manage scheduling and queue; receptionists view/create/manage appointments; doctors and nurses view appointments and manage queue; super administrators inherit the explicit scheduling permissions.

## Validation

- `pnpm test`: passed — 19 unit tests, including retry idempotency, changed-payload rejection, server-side permission checks, Demo read-only behavior, and fail-closed migration readiness.
- `pnpm typecheck`: passed after refreshing Next.js route types.
- `pnpm build`: passed; `/appointments` and `/queue` are dynamic routes alongside existing modules.
- Browser checks at 1600×851 confirmed the existing Demo appointment and queue screens still render. Authenticated Live-mode browser testing was not run because no isolated Supabase test environment is available.
- ESLint could not run because the repository does not include the ESLint package.
- Read-only Supabase inspection found no appointment/queue tables or development branches. No isolated free test project was identifiable; the only active candidate is the app's connected project and the other listed projects are paused. No project was created and no database migration, sample data, or account was changed.
- Authenticated RLS/role-matrix tests have not run. Unit tests mock Supabase and do not validate actual database grants, RPC behavior, or audit rows.

## Outstanding release gates

- Apply the pending retry-safety and scheduling migrations only to an explicitly authorized isolated Supabase test project/branch. Production remains untouched.
- Run authenticated allow/deny and cross-facility tests with approved synthetic staff identities for receptionist, nurse, doctor, administrator, and unauthorized roles; verify atomic queue-number allocation, retry behavior, and audit rows.
- Reconcile the approved role matrix before enabling the feature with real accounts; do not describe RLS or account authorization as validated until these tests pass.
- Phase 2D's allergy-permission migration remains unapplied to Production; its live registration RPC still needs the migration before the updated client contract can be used there.
- The previously reported credential exposure remains a Production blocker until the operator confirms coordinated credential rotation. Credentials were not read or rotated.
- Verify Supabase Auth public-signup/MFA settings and complete the account-based facility authorization matrix.
- No Production migration, merge to the base branch, deployment, or Super Administrator account change was performed.
