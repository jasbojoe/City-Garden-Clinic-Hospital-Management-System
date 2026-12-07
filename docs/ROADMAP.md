# City Garden Clinic HMS Roadmap

Updated: 2026-12-07

## Current milestone — Phase 2D: Complete Patient Management

Phase 2D implementation is on `v0/phase-2d-patient-management`. Patient routes now render in live mode for authenticated active staff, with facility and operation authorization enforced by the patient services and database RPCs. Unfinished operational routes remain blocked in live mode; Demo and Development remain read-only sample environments. The application/data-mode architecture is unchanged.

### Completed

- Facility-scoped patient directory, server-side name/MRN/phone search, status/facility filters, and pagination.
- Registration through the existing database-generated MRN and actor/request-idempotent `register_patient` RPC, including duplicate review before confirmed registration.
- Demographic profile/editing, contacts, identifiers, allergies, and permission-gated audit history.
- Next-of-kin data is now included in the same registration RPC transaction as the patient. Retrying with the same request ID returns the same patient and cannot create a second patient/contact. The review migration adds this behavior plus the registration allergy-permission check.
- Live routes require an active staff account and role; patient operations check facility-scoped permissions. Unfinished appointments, queue, consultation, laboratory, pharmacy, billing, admissions, migration, reporting, scan, dashboard, and settings pages remain restricted in live mode.
- The existing read-only Demo behavior and fixture-based Preview/Development experience are preserved.

### Verification and release gates

- Nine automated tests cover registration, idempotent next-of-kin retry payload, duplicate confirmation, registration/allergy/contact permission checks, demographic editing, facility isolation, live-module blocking, and preserved Demo rendering. Service authorization tests mock Supabase; they are not authenticated database tests.
- `pnpm typecheck`, `pnpm build`, and the seven service tests pass. The build includes `/patients`, `/patients/[id]`, `/patients/[id]/edit`, and `/patients/new`; all existing Demo routes remain present.
- Browser smoke checks confirmed `/patients` and `/appointments` render in Preview/Demo at 1600×851. No authenticated Production-mode browser test was possible.
- Read-only schema review confirmed the pending migration's patient/contact columns and permission codes exist. The connected database is the Production target; the current registration RPC lacks the new allergy guard, confirming that the review migration is unapplied there. No migration, data write, or test record was applied to Production.
- The connected Supabase project has no development branches. No isolated authenticated test environment is currently available.

### Remaining Phase 2D release gates

- Run authenticated allow/deny and cross-facility tests against an isolated Supabase test project/branch using synthetic staff identities and records. Do not use Production for this.
- Approve and apply the registration safety migration to the intended environment before enabling the updated registration contract there; do not apply it to Production without explicit approval.
- The previously reported credential exposure remains a Production release blocker until the operator confirms coordinated rotation. No credentials were read or rotated.
- Verify Supabase Auth public-signup and MFA settings and complete the authorized role/facility matrix.
- Do not merge/deploy to Production, apply Production migrations, or change the existing Super Administrator account without approval.

## Next milestone — Phase 2E: Appointments and Queue

### Existing baseline

- The appointments screen reads in-memory Demo fixtures and its booking dialog only shows a success toast; it does not persist an appointment.
- The queue screen keeps status changes in component state and does not persist queue entries or calculate a database-backed wait time/token.
- `lib/services/appointments.ts` returns fixtures in Demo and `BACKEND_NOT_READY` in Supabase mode.
- Read-only inspection of the connected database found no appointment or queue tables/policies. Permission constants include `appointments.view` and `appointments.create`; queue check-in/status permissions and live role assignments still need design and database verification.

### Implementation scope

1. Define facility-scoped appointment and queue schemas, constraints, indexes, RLS, audit rules, and server RPC/service boundaries before enabling writes.
2. Implement appointment booking and a calendar/list view with patient, department, doctor/staff, type, date/time, and status assignment.
3. Support walk-ins and reception check-in, including validation that the patient and selected department/doctor belong to the selected facility.
4. Generate queue numbers atomically per facility/service day and department; connect scheduled appointments and walk-ins to queue entries without collisions.
5. Manage queue states (waiting, called/in service, completed, cancelled/no-show) and capture timestamps needed for patient waiting times.
6. Support appointment cancellation and rescheduling with an auditable history rather than overwriting prior events.
7. Provide daily appointment and queue summaries using persisted, facility-scoped data.
8. Define and enforce facility-scoped view/create/check-in/assignment/status permissions in server actions and RLS/RPCs; test authorized and denied roles plus cross-facility isolation using only synthetic data in an isolated environment.
9. Preserve read-only Demo fixtures and the current Live/Demo deployment split.

Phase 2E starts only after schema/permission review and an isolated test environment are available. No Production schema or data changes are included in this preparation.

## Subsequent modules

1. **Phase 2F — Encounter workspace:** encounters, vitals, notes, diagnoses, orders, and follow-up; clinical access remains permission-scoped.
2. **Phase 2G — Laboratory and pharmacy:** orders, results, verification, dispensing, inventory, and audit workflows.
3. **Phase 2H — Billing and admissions:** invoices/payments, wards/beds, admissions, and transactional controls.
4. **Phase 2I — Records migration:** migration tracking, document controls, and verification workflow.
5. **Phase 2J — Operational readiness:** privacy review, monitoring, recovery, role-matrix regression, and release approvals.

## Global release constraints

- Never modify or recreate the existing Super Administrator account.
- Do not deploy or merge to Production without approval.
- Use synthetic test data only in an explicitly authorized isolated environment.
- Do not treat the application as ready for real patient data until credential rotation, migration approval, Auth configuration, and account-based RLS/permission tests are confirmed.
