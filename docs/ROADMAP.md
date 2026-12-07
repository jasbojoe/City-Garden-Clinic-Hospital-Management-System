# City Garden Clinic HMS Roadmap

Updated: 2026-12-07

## Phase 2D — Complete Patient Management

Phase 2D implementation is the parent branch `v0/phase-2d-patient-management` (PR #7). The dependent Phase 2E branch adds a safe retry improvement without changing the parent branch or Production.

### Completed in code

- Facility-scoped patient directory, server-side name/MRN/phone search, status/facility filters, and pagination.
- Registration through the database-generated MRN and actor/request-idempotent `register_patient` RPC, with duplicate review before confirmed registration.
- Demographic profile/editing, contacts, identifiers, allergies, and permission-gated audit history.
- Next of kin is inserted in the same transaction as the patient. The dependent branch adds a private payload fingerprint and a request lookup before duplicate detection, so an identical retry after a lost response returns the committed patient, while changed details cannot reuse that request id.
- Allergy permission is checked inside the registration RPC. The retry-safety migration is additive; the pending registration migrations have not been applied to Production.
- Authenticated patient routes use active-staff and facility/operation permission checks. Preview/Development stay on Demo data.

### Phase 2D release gates

- Run authenticated allow/deny and cross-facility tests with approved synthetic accounts in an isolated environment; existing unit tests mock Supabase.
- Apply pending patient migrations only to an explicitly authorized test environment. Do not apply them to Production without explicit approval.
- Confirm coordinated credential rotation for the previously reported exposure, verify Supabase Auth public-signup/MFA settings, and complete the role/facility authorization matrix.

## Current milestone — Phase 2E: Appointments and Queue

Implementation is on the dependent branch `v0/phase-2e-appointments-queue`. The connected database schema was inspected read-only and has no appointment or queue tables. A local migration draft, server services/actions, permission checks, and Live route UI are implemented. **No Supabase migration, synthetic data, account, or project was created or changed.**

### Implemented in code

- Live appointment and queue routes are separate from the generic restricted module group. The existing Demo screens and fixtures remain in place and make no database writes.
- Date/facility-filtered daily appointment list and counts; create appointment, cancel, reschedule with append-only history, and check-in operations.
- Walk-in appointment type, patient/department/clinician selectors, facility ownership checks, and manual staff-selected queue priority.
- Atomic queue tokens by facility, department, and Sierra Leone service day; waiting, in-consultation, completed, cancelled, and no-show states; elapsed wait time and daily queue counts.
- Permission-checked server services and `SECURITY DEFINER` RPCs with fixed empty `search_path`. New tables enable RLS, revoke direct API grants, and are accessed only through the functions. Mutations and appointment history produce minimal audit events.
- Retry-safe appointment creation binds an actor/request id to the submitted booking fields. Replayed check-in returns the existing queue entry rather than allocating another token.
- A readiness RPC makes the UI fail closed if the scheduling migration is absent. Permissions are checked again at the database boundary; a session or client-provided facility id alone cannot authorize a mutation.

### Test and release gates

- Automated unit tests and TypeScript checks pass; they mock Supabase and are not authenticated database tests.
- No isolated free Supabase test project or development branch was identifiable. The app's connected project is the only active candidate; other listed projects are paused. Do not use the connected project for synthetic data or migration tests.
- Before enabling this workflow for real accounts, apply the draft migrations only to an explicitly authorized isolated test project/branch; verify role grants, RLS/direct grants, cross-facility denial, concurrent token allocation, replay, state transitions, and audit rows with synthetic authenticated accounts.
- Do not mark account-level RLS/permission behavior as verified until those tests pass. Production schema/data remain untouched, and no Production deployment or merge was performed.

## Subsequent modules

1. **Phase 2F — Encounter workspace:** encounters, vitals, notes, diagnoses, orders, and follow-up; clinical access remains permission-scoped.
2. **Phase 2G — Laboratory and pharmacy:** orders, results, verification, dispensing, inventory, and audit workflows.
3. **Phase 2H — Billing and admissions:** invoices/payments, wards/beds, admissions, and transactional controls.
4. **Phase 2I — Records migration:** migration tracking, document controls, and verification workflow.
5. **Phase 2J — Operational readiness:** privacy review, monitoring, recovery, role-matrix regression, and release approvals.

## Global release constraints

- Never modify or recreate the existing Super Administrator account.
- Do not merge or deploy to Production without approval.
- Use synthetic test data only in an explicitly authorized isolated environment.
- Do not treat the application as ready for real patient data until credential rotation, migration approval, Auth configuration, and account-based RLS/permission tests are confirmed.
