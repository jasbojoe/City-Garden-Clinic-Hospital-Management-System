# Implementation Status — Phase 2D

Updated: 2026-12-07

## Current milestone

Phase 2D application changes are implemented on `v0/phase-2d-patient-management`. Typecheck, build, and browser smoke checks are complete; review, authorized account-level tests, and merge are pending. The existing environment split is preserved: Production uses Supabase, Preview and Development use read-only Demo. This work did not change deployment configuration, apply a database migration, or write patient data to Supabase.

## Implemented in this branch

- Paginated patient directory with server-side search by name, MRN, and phone; status and authorized-facility filters.
- Patient registration through the existing `register_patient` RPC. The database continues to generate unique MRNs and enforce idempotency by actor/request ID.
- Duplicate check by exact first/last name within the selected facility. A confirmation prompt appears before registration; no duplicate candidate details are exposed.
- Demographic profile and editing through `update_patient_demographics`.
- Emergency contact/next-of-kin management, identifiers, and allergy entry/edit through the existing permission-checked RPCs.
- Registration and modification timeline using the existing `audit_logs` table and database triggers. Audit events are displayed only when `audit.read` is granted.
- Server-side active-staff verification, facility-scoped permission checks, input validation, and generic service errors. RLS and the database RPC permission checks remain authoritative.
- Demo-mode mutation guards. Preview/Development stay read-only and do not call patient mutation RPCs.
- Permission constants aligned with the live database codes (`patients.read_demographics`, `patients.register`, `patients.allergies.read`, `audit.read`, etc.).

## Existing database foundations reused

The app uses the existing patient tables and RPCs: idempotent `register_patient`, MRN generation, patient-registration requests, demographic/contact/identifier/allergy RPCs, and existing audit triggers. A narrowly scoped migration, `202612070001_patient_registration_allergy_permission.sql`, is included in this review branch to require `patients.allergies.record` when `register_patient` receives allergy rows. It has not been applied to the connected Production database; apply it only after review/approval.

Read-only schema/policy/grant inspection confirmed authenticated table access is SELECT-only for the patient registry and that patient mutations are routed through the existing RPCs. No patient rows or credentials were inspected.

## Verification

- `pnpm typecheck`: passed after final code edits.
- `pnpm build`: passed; Next.js generated `/patients`, `/patients/[id]`, `/patients/[id]/edit`, and `/patients/new`.
- Browser smoke checks passed in Demo mode: search by name, active status filtering, page 2 navigation, patient profile rendering, registration read-only guard, and responsive cards at 390×844. A hydration mismatch in the existing Demo QR payload was corrected; a fresh profile session showed no browser errors.
- Authenticated authorized/denied CRUD and facility-isolation tests: not run. No approved isolated Supabase test account/environment was available; no synthetic identities or patient rows were created in Production.
- Supabase schema and permission metadata were inspected read-only. The migration exists only in the branch; no DDL was applied and no database writes were issued.

## Release blockers and known limitations

- The previously reported credential exposure remains a release blocker until an operator confirms rotation. This implementation neither reads nor rotates credentials.
- Account-level RLS and role-matrix tests must be run with approved synthetic accounts in an isolated environment before Production use. The existing Super Administrator account was not modified or recreated.
- The Auth public-signup and MFA settings still require operator verification.
- Next-of-kin registration is a follow-up `save_patient_contact` RPC after atomic patient registration. If that second operation fails, the patient remains registered and the UI reports the incomplete contact so it can be added from the profile.
- Duplicate matching is intentionally a possible-duplicate warning based on exact first/last name, not a hard uniqueness constraint or automated merge.
- Appointments, encounters, laboratory, pharmacy, billing, admissions, and migration documents remain unconnected to the live registry; their Demo data is not shown in the Supabase-backed patient profile.

## Next milestone

Phase 2E — connect facility-scoped appointments and queue workflows, beginning with schema/permission review and synthetic authorization testing in an isolated Supabase environment.
