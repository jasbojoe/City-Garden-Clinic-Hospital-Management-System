# Backend integration plan

| Module | Planned tables | Current status |
| --- | --- | --- |
| Staff and access | `staff_profiles`, `staff_facilities`, `roles`, `permissions`, `role_permissions`, `staff_roles` | Types, permission codes, and foundational RLS exist; invitations, role/facility administration, first-admin setup, MFA requirements, and account-based authorization tests remain pending |
| Patients | `patients`, `patient_identifiers`, `patient_contacts`, `patient_allergies`, `patient_registration_requests` | Phase 2D application workflows are implemented on the review branch: facility-scoped directory/search/pagination, idempotent registration, duplicate confirmation, profile/edit, contact/identifier/allergy management, and permission-gated audit history. A targeted migration guard for allergy inserts through registration is in the branch but unapplied. Authenticated role/facility tests and operator release checks remain pending |
| Appointments and queue | `appointments`, `appointment_events`, `appointment_requests`, `queue_entries`, `queue_token_counters` | Phase 2E services, route UI, role matrix, and local migration draft are implemented on `v0/phase-2e-appointments-queue`; the connected database has no such tables and no migration was applied. Live routes fail closed until the readiness RPC and facility-scoped permissions are present. Authenticated testing remains a release gate |
| Consultations | `encounters`, `vital_signs`, `clinical_notes` | Demo encounter history remains; no clinical writes |
| Laboratory | `lab_orders`, `lab_results` | Existing demo workflow only |
| Pharmacy | `prescriptions`, `dispenses`, `medication_stock` | Existing demo workflow only |
| Billing | `invoices`, `payments` | Existing demo workflow only; no payment integrations |
| Admissions | `admissions`, `wards`, `beds` | Existing demo workflow only |
| Record migration | `record_migrations`, `migration_documents` | Existing prototype only; no OCR or document storage integration |
| Audit | `audit_logs` | Display sample exists; no secure audit writer |

## Enablement sequence

1. Initial live Supabase schema, key grants, policies, security-definer RPCs, and security/performance advisor findings have been inspected; continue the review as features are added.
2. Agree on facility and staff provisioning policy, approved role matrix, and privacy rules; verify public Auth signup is disabled and document the MFA requirement.
3. Incremental patient-registry hardening and idempotency migrations were applied through MCP and are tracked in `supabase/migrations/`.
4. Provision approved synthetic staff identities, then test RLS as unauthenticated, receptionist, clinician, lab, pharmacy, billing, and facility administrator identities.
5. Implement server-side invitation, account provisioning, first-admin bootstrap operation, role/facility changes, and audit verification.
6. Review Phase 2D patient application changes; test idempotent registration, demographic edits, identifiers, contacts, allergies, audit visibility, and facility isolation with approved synthetic accounts in an isolated environment.
7. Phase 2E migrations are draft-only until an isolated Supabase test project/branch is explicitly authorized. Run synthetic authenticated role/facility tests and verify audit rows there before enabling the scheduling workflow for real accounts.
8. Migrate remaining clinical modules one at a time; never silently fall back to mock records after a backend failure.
