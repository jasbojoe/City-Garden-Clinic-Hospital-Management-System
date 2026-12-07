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

## Completed milestone — Phase 2E: Appointments and Queue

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

## Current milestone — Phase 2F: Encounter and Clinical Consultation Workspace

Implementation is on a dependent development branch based on `v0/phase-2e-appointments-queue`. The local draft `supabase/migrations/202612070004_clinical_encounters.sql` depends on the Phase 2E scheduling migration. It has not been applied to the connected Supabase project or Production, and no synthetic patient, staff account, paid infrastructure, or Super Administrator was created or modified.

### Implemented in code

- Encounter start from checked-in appointment or queue; unique database-generated reference; duplicate-safe start; waiting, in-progress, completed, and cancelled states.
- Nursing assessment with bounded vital validation, timestamp/author, missing-value labels, and server-generated BMI.
- Clinical notes with draft revisions, role-gated finalization, immutable finalized content, and permission-gated append-only addenda.
- Structured laboratory, medication, referral, and follow-up orders. The encounter layer records requested orders only; it does not claim laboratory results or medication dispensing.
- Atomic completion/cancellation of linked encounter, appointment, and queue state, with audit events. Direct queue completion is blocked while a clinical encounter is active.
- Facility- and permission-checked server services/RPC draft, read-only Demo UI, patient history/allergy context, and appointment/queue entry links.

### Phase 2F release gates

- Build and Demo browser checks passed; automated unit tests mock Supabase and do not validate actual database policies or transactions.
- Apply the draft migrations only to an explicitly authorized isolated Supabase test environment, in Phase 2E then Phase 2F order. Do not apply them to Production without explicit approval.
- Run authenticated role allow/deny, cross-facility, encounter-idempotency, concurrency, finalization/immutability, queue synchronization, audit, and order-payload tests with approved synthetic staff accounts.
- Keep the existing credential-rotation, Supabase Auth configuration, and account permission-matrix release gates in place.

## Subsequent modules

1. **Phase 2G — Laboratory and Pharmacy:** order fulfillment, results, verification, dispensing, inventory, and audit workflows.
2. **Phase 2H — Billing and Admissions:** invoices/payments, wards/beds, admissions, and transactional controls.
3. **Phase 2I — Records Migration:** migration tracking, document controls, and verification workflow.
4. **Phase 2J — Operational Readiness:** privacy review, monitoring, recovery, role-matrix regression, and release approvals.

## Global release constraints

- Never modify or recreate the existing Super Administrator account.
- Do not merge or deploy to Production without approval.
- Use synthetic test data only in an explicitly authorized isolated environment.
- Do not treat the application as ready for real patient data until credential rotation, migration approval, Auth configuration, and account-based RLS/permission tests are confirmed.
