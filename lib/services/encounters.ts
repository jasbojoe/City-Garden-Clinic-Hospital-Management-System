import 'server-only'

import { auditEvents, encounters } from '@/lib/hms-service'
import { backendNotReady, dataMode, type ServiceError, type ServiceResult } from '@/lib/services/result'
import { getStaffActor, hasStaffPermission } from '@/lib/services/staff'
import {
  ClinicalNoteSchema,
  EncounterAddendumSchema,
  EncounterAssessmentSchema,
  EncounterCancellationSchema,
  EncounterIdActionSchema,
  EncounterOrderSchema,
  EncounterWorkspaceQuerySchema,
  StartEncounterSchema,
} from '@/lib/validators'
import type { AuditEvent, Encounter } from '@/lib/hms-domain'

export type ClinicalFacility = {
  id: string
  name: string
  canWrite: boolean
  canConsult: boolean
  canFinalize: boolean
  canAmend: boolean
  canCancel: boolean
}

export type EncounterCandidate = {
  appointmentId: string
  queueEntryId: string | null
  patientId: string
  patientMrn: string
  patientName: string
  departmentId: string
  departmentName: string
  clinicianName: string | null
  scheduledAt: string
  appointmentType: string
  queueStatus: string | null
  queuePriority: string | null
  encounterId: string | null
  encounterReference: string | null
  encounterStatus: ClinicalEncounterStatus | null
}

export type ClinicalEncounterStatus = 'waiting' | 'in_progress' | 'completed' | 'cancelled'

export type PatientClinicalContext = {
  id: string
  facilityId: string
  mrn: string
  name: string
  dateOfBirth: string | null
  gender: string
  status: string
  allergies: Array<{ allergen: string; reaction: string | null; severity: string; recordedAt: string }>
  previousEncounters: Array<{
    id: string
    reference: string
    date: string
    status: ClinicalEncounterStatus
    chiefComplaint: string | null
    diagnosis: string | null
    medicalHistory: string | null
    surgicalHistory: string | null
  }>
}

export type EncounterAssessment = {
  id: string
  systolicBloodPressure: number | null
  diastolicBloodPressure: number | null
  temperatureCelsius: number | null
  pulseBpm: number | null
  respiratoryRateBpm: number | null
  oxygenSaturationPercent: number | null
  weightKg: number | null
  heightCm: number | null
  bmi: number | null
  painScore: number | null
  presentingComplaint: string
  nursingObservations: string
  recordedAt: string
  recordedBy: string
}

export type ClinicalNote = {
  id: string
  revision: number
  status: 'draft' | 'finalized' | 'addendum'
  parentNoteId: string | null
  historyOfPresentIllness: string
  medicalHistory: string
  surgicalHistory: string
  clinicalExamination: string
  clinicalFindings: string
  diagnosis: string
  differentialDiagnosis: string
  treatmentPlan: string
  clinicalNotes: string
  followUpInstructions: string
  author: string
  createdAt: string
  finalizedAt: string | null
}

export type ClinicalOrder = {
  id: string
  type: 'lab_test' | 'medication' | 'referral' | 'follow_up'
  name: string
  details: Record<string, string | null>
  status: 'draft' | 'ordered' | 'cancelled'
  orderedAt: string
  orderedBy: string
}

export type ClinicalEncounterRecord = {
  encounter: {
    id: string
    reference: string
    facilityId: string
    patientId: string
    departmentId: string
    assignedClinicianId: string
    appointmentId: string
    queueEntryId: string | null
    type: string
    status: ClinicalEncounterStatus
    createdAt: string
    startedAt: string | null
    completedAt: string | null
    cancellationReason: string | null
  }
  facilityName: string
  departmentName: string
  clinicianName: string
  patient: PatientClinicalContext
  assessments: EncounterAssessment[]
  notes: ClinicalNote[]
  orders: ClinicalOrder[]
  events: Array<{
    type: string
    previousStatus: string | null
    status: string
    metadata: Record<string, unknown>
    createdAt: string
    actor: string | null
  }>
}

export type EncounterWorkspace = {
  facilities: ClinicalFacility[]
  selectedFacilityId: string
  serviceDate: string
  candidates: EncounterCandidate[]
  selectedCandidate: EncounterCandidate | null
  patientContext: PatientClinicalContext | null
  record: ClinicalEncounterRecord | null
}

export type EncounterMutation = { id: string }

type CandidateRow = {
  appointment_id: string
  queue_entry_id: string | null
  patient_id: string
  patient_mrn: string
  patient_name: string
  department_id: string
  department_name: string
  clinician_name: string | null
  scheduled_at: string
  appointment_type: string
  queue_status: string | null
  queue_priority: string | null
  encounter_id: string | null
  encounter_reference: string | null
  encounter_status: ClinicalEncounterStatus | null
}

function serviceError(message: string, code: ServiceError['code'] = 'SERVICE_ERROR'): ServiceResult<never> {
  return { data: null, error: { code, message } }
}

function localServiceDate() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Freetown',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date())
  const part = (type: string) => parts.find((value) => value.type === type)?.value ?? ''
  return `${part('year')}-${part('month')}-${part('day')}`
}

function mapCandidate(row: CandidateRow): EncounterCandidate {
  return {
    appointmentId: row.appointment_id,
    queueEntryId: row.queue_entry_id,
    patientId: row.patient_id,
    patientMrn: row.patient_mrn,
    patientName: row.patient_name,
    departmentId: row.department_id,
    departmentName: row.department_name,
    clinicianName: row.clinician_name,
    scheduledAt: row.scheduled_at,
    appointmentType: row.appointment_type,
    queueStatus: row.queue_status,
    queuePriority: row.queue_priority,
    encounterId: row.encounter_id,
    encounterReference: row.encounter_reference,
    encounterStatus: row.encounter_status,
  }
}

function mapRecord(value: unknown): ClinicalEncounterRecord | null {
  if (!value || typeof value !== 'object') return null
  const record = value as ClinicalEncounterRecord
  if (!record.encounter?.id || !record.patient?.id) return null
  return record
}

export async function getEncounters(): Promise<ServiceResult<Encounter[]>> {
  if (dataMode() === 'supabase') return backendNotReady('Encounter history')
  return { data: encounters, error: null }
}

export async function getEncounterById(id: string): Promise<ServiceResult<Encounter | null>> {
  if (dataMode() === 'supabase') return backendNotReady('Encounter history')
  return { data: encounters.find((encounter) => encounter.id === id) ?? null, error: null }
}

export async function getAuditEventsForEntity(entityId: string): Promise<ServiceResult<AuditEvent[]>> {
  if (dataMode() === 'supabase') return backendNotReady('Audit history')
  return {
    data: auditEvents.filter((event) => event.entityId === entityId),
    error: null,
  }
}

export async function getEncounterWorkspace(input: unknown = {}): Promise<ServiceResult<EncounterWorkspace>> {
  const parsed = EncounterWorkspaceQuerySchema.safeParse(input ?? {})
  if (!parsed.success) return serviceError('The selected facility, date, or encounter is invalid.', 'VALIDATION_ERROR')
  if (dataMode() !== 'supabase') {
    return serviceError('The live encounter workspace is not available in read-only Demo mode.', 'DEMO_READ_ONLY')
  }

  const actor = await getStaffActor()
  if (!actor.ok) return serviceError(actor.message)

  try {
    const { data: ready, error: readinessError } = await actor.supabase.rpc('encounter_module_ready')
    if (readinessError || ready !== true) return backendNotReady('Clinical encounter')

    const { data: facilityRows, error: facilityError } = await actor.supabase
      .from('facilities')
      .select('id,name')
      .eq('is_active', true)
      .order('name')
    if (facilityError) return serviceError('Authorized clinical facilities could not be loaded.')

    const facilityCapabilities = await Promise.all((facilityRows ?? []).map(async (facility) => {
      const [canView, canReadAppointments, canReadDemographics] = await Promise.all([
        hasStaffPermission(actor.supabase, 'clinical.view', facility.id),
        hasStaffPermission(actor.supabase, 'appointments.view', facility.id),
        hasStaffPermission(actor.supabase, 'patients.read_demographics', facility.id),
      ])
      if (!canView || !canReadAppointments || !canReadDemographics) return null
      const [canWrite, canConsult, canFinalize, canAmend, canCancel] = await Promise.all([
        hasStaffPermission(actor.supabase, 'clinical.write', facility.id),
        hasStaffPermission(actor.supabase, 'clinical.consult', facility.id),
        hasStaffPermission(actor.supabase, 'clinical.finalize', facility.id),
        hasStaffPermission(actor.supabase, 'clinical.amend', facility.id),
        hasStaffPermission(actor.supabase, 'clinical.cancel', facility.id),
      ])
      return { ...facility, canWrite, canConsult, canFinalize, canAmend, canCancel }
    }))
    const facilities = facilityCapabilities.filter((facility): facility is ClinicalFacility => facility !== null)
    if (!facilities.length) return serviceError('You do not have permission to view clinical encounters at an assigned facility.')

    const selectedFacility = parsed.data.facilityId
      ? facilities.find((facility) => facility.id === parsed.data.facilityId)
      : facilities[0]
    if (!selectedFacility) return serviceError('You do not have permission to view the selected facility.')

    const serviceDate = parsed.data.date ?? localServiceDate()
    const { data: candidateRows, error: candidatesError } = await actor.supabase.rpc('list_encounter_candidates', {
      p_facility_id: selectedFacility.id,
      p_service_date: serviceDate,
    })
    if (candidatesError) return serviceError('The consultation queue could not be loaded. Verify the clinical migration and facility permissions.')
    const candidates = ((candidateRows ?? []) as CandidateRow[]).map(mapCandidate)

    let selectedCandidate = candidates.find((candidate) =>
      (parsed.data.appointmentId && candidate.appointmentId === parsed.data.appointmentId) ||
      (parsed.data.queueEntryId && candidate.queueEntryId === parsed.data.queueEntryId) ||
      (parsed.data.encounterId && candidate.encounterId === parsed.data.encounterId),
    ) ?? null
    let record: ClinicalEncounterRecord | null = null
    let patientContext: PatientClinicalContext | null = null

    const encounterId = parsed.data.encounterId ?? selectedCandidate?.encounterId
    if (encounterId) {
      const { data, error } = await actor.supabase.rpc('get_encounter_record', { p_encounter_id: encounterId })
      if (error) return serviceError('The selected encounter could not be loaded or is outside your facility permissions.')
      record = mapRecord(data)
      if (!record) return serviceError('The encounter record has an unexpected format.')
      if (record.encounter.facilityId !== selectedFacility.id) {
        return serviceError('You do not have permission to view the selected facility.')
      }
      patientContext = record.patient
      if (!selectedCandidate) {
        selectedCandidate = {
          appointmentId: record.encounter.appointmentId,
          queueEntryId: record.encounter.queueEntryId,
          patientId: record.patient.id,
          patientMrn: record.patient.mrn,
          patientName: record.patient.name,
          departmentId: record.encounter.departmentId,
          departmentName: record.departmentName,
          clinicianName: record.clinicianName,
          scheduledAt: record.encounter.createdAt,
          appointmentType: record.encounter.type,
          queueStatus: null,
          queuePriority: null,
          encounterId: record.encounter.id,
          encounterReference: record.encounter.reference,
          encounterStatus: record.encounter.status,
        }
      }
    } else if (selectedCandidate) {
      const { data, error } = await actor.supabase.rpc('get_patient_clinical_context', {
        p_patient_id: selectedCandidate.patientId,
        p_facility_id: selectedFacility.id,
      })
      if (error) return serviceError('Patient clinical history could not be loaded.')
      patientContext = data as PatientClinicalContext
    }

    return {
      data: {
        facilities,
        selectedFacilityId: selectedFacility.id,
        serviceDate,
        candidates,
        selectedCandidate,
        patientContext,
        record,
      },
      error: null,
    }
  } catch {
    return serviceError('The clinical encounter workspace could not be loaded.')
  }
}

async function authorizeMutation(facilityId: string, permission: 'clinical.write' | 'clinical.consult' | 'clinical.finalize' | 'clinical.amend' | 'clinical.cancel') {
  if (dataMode() !== 'supabase') {
    return { actor: null, error: serviceError('Demo mode is read-only. No clinical record was changed.', 'DEMO_READ_ONLY') }
  }
  const actor = await getStaffActor()
  if (!actor.ok) return { actor: null, error: serviceError(actor.message) }
  const allowed = await hasStaffPermission(actor.supabase, permission, facilityId)
  if (!allowed) return { actor: null, error: serviceError('You do not have permission to make this clinical change.') }
  return { actor, error: null }
}

function rpcMutationError(error: { code?: string } | null, fallback: string): ServiceResult<never> {
  if (error?.code === '42501') return serviceError('You do not have permission to make this clinical change.')
  if (error?.code === '22023' || error?.code === '23503' || error?.code === '23505' || error?.code === '23514') {
    return serviceError('The clinical change is invalid for the current encounter state or details.', 'VALIDATION_ERROR')
  }
  return serviceError(fallback)
}

export async function startClinicalEncounter(input: unknown): Promise<ServiceResult<EncounterMutation>> {
  const parsed = StartEncounterSchema.safeParse(input)
  if (!parsed.success) return serviceError('Choose a valid appointment or queue entry to start an encounter.', 'VALIDATION_ERROR')
  const authorization = await authorizeMutation(parsed.data.facilityId, 'clinical.write')
  if (authorization.error) return authorization.error
  try {
    const { data, error } = await authorization.actor!.supabase.rpc('start_clinical_encounter', {
      p_facility_id: parsed.data.facilityId,
      p_appointment_id: parsed.data.appointmentId,
      p_queue_entry_id: parsed.data.queueEntryId ?? null,
    })
    if (error || typeof data !== 'string') return rpcMutationError(error, 'The encounter could not be started.')
    return { data: { id: data }, error: null }
  } catch {
    return serviceError('The encounter could not be started. Refresh before retrying.')
  }
}

export async function beginClinicalEncounter(input: unknown): Promise<ServiceResult<EncounterMutation>> {
  const parsed = EncounterIdActionSchema.safeParse(input)
  if (!parsed.success) return serviceError('The encounter selection is invalid.', 'VALIDATION_ERROR')
  const authorization = await authorizeMutation(parsed.data.facilityId, 'clinical.write')
  if (authorization.error) return authorization.error
  try {
    const { data, error } = await authorization.actor!.supabase.rpc('begin_clinical_encounter', {
      p_encounter_id: parsed.data.encounterId,
    })
    if (error || typeof data !== 'string') return rpcMutationError(error, 'The encounter could not be started.')
    return { data: { id: data }, error: null }
  } catch {
    return serviceError('The encounter could not be started.')
  }
}

export async function saveEncounterAssessment(input: unknown): Promise<ServiceResult<EncounterMutation>> {
  const parsed = EncounterAssessmentSchema.safeParse(input)
  if (!parsed.success) return serviceError(parsed.error.issues[0]?.message ?? 'The nursing assessment is invalid.', 'VALIDATION_ERROR')
  const authorization = await authorizeMutation(parsed.data.facilityId, 'clinical.write')
  if (authorization.error) return authorization.error
  const { encounterId, facilityId: _facilityId, ...assessment } = parsed.data
  try {
    const { data, error } = await authorization.actor!.supabase.rpc('save_encounter_assessment', {
      p_encounter_id: encounterId,
      p_assessment: assessment,
    })
    if (error || typeof data !== 'string') return rpcMutationError(error, 'The nursing assessment could not be saved.')
    return { data: { id: data }, error: null }
  } catch {
    return serviceError('The nursing assessment could not be saved.')
  }
}

export async function saveClinicalNote(input: unknown): Promise<ServiceResult<EncounterMutation>> {
  const parsed = ClinicalNoteSchema.safeParse(input)
  if (!parsed.success) return serviceError(parsed.error.issues[0]?.message ?? 'The clinical note is invalid.', 'VALIDATION_ERROR')
  const authorization = await authorizeMutation(parsed.data.facilityId, 'clinical.consult')
  if (authorization.error) return authorization.error
  const { encounterId, facilityId: _facilityId, ...note } = parsed.data
  try {
    const { data, error } = await authorization.actor!.supabase.rpc('save_clinical_note', {
      p_encounter_id: encounterId,
      p_note: note,
    })
    if (error || typeof data !== 'string') return rpcMutationError(error, 'The consultation draft could not be saved.')
    return { data: { id: data }, error: null }
  } catch {
    return serviceError('The consultation draft could not be saved.')
  }
}

export async function createEncounterOrder(input: unknown): Promise<ServiceResult<EncounterMutation>> {
  const parsed = EncounterOrderSchema.safeParse(input)
  if (!parsed.success) return serviceError(parsed.error.issues[0]?.message ?? 'The clinical order is invalid.', 'VALIDATION_ERROR')
  const authorization = await authorizeMutation(parsed.data.facilityId, 'clinical.consult')
  if (authorization.error) return authorization.error
  try {
    const { data, error } = await authorization.actor!.supabase.rpc('create_encounter_order', {
      p_encounter_id: parsed.data.encounterId,
      p_order_type: parsed.data.orderType,
      p_order_name: parsed.data.orderName,
      p_details: parsed.data.details,
    })
    if (error || typeof data !== 'string') return rpcMutationError(error, 'The clinical order could not be saved.')
    return { data: { id: data }, error: null }
  } catch {
    return serviceError('The clinical order could not be saved.')
  }
}

export async function finalizeClinicalEncounter(input: unknown): Promise<ServiceResult<EncounterMutation>> {
  const parsed = EncounterIdActionSchema.safeParse(input)
  if (!parsed.success) return serviceError('The encounter selection is invalid.', 'VALIDATION_ERROR')
  const authorization = await authorizeMutation(parsed.data.facilityId, 'clinical.finalize')
  if (authorization.error) return authorization.error
  try {
    const { data, error } = await authorization.actor!.supabase.rpc('finalize_clinical_encounter', {
      p_encounter_id: parsed.data.encounterId,
    })
    if (error || typeof data !== 'string') return rpcMutationError(error, 'The encounter could not be finalized.')
    return { data: { id: data }, error: null }
  } catch {
    return serviceError('The encounter could not be finalized.')
  }
}

export async function cancelClinicalEncounter(input: unknown): Promise<ServiceResult<EncounterMutation>> {
  const parsed = EncounterCancellationSchema.safeParse(input)
  if (!parsed.success) return serviceError(parsed.error.issues[0]?.message ?? 'The cancellation details are invalid.', 'VALIDATION_ERROR')
  const authorization = await authorizeMutation(parsed.data.facilityId, 'clinical.cancel')
  if (authorization.error) return authorization.error
  try {
    const { data, error } = await authorization.actor!.supabase.rpc('cancel_clinical_encounter', {
      p_encounter_id: parsed.data.encounterId,
      p_reason: parsed.data.reason,
    })
    if (error || typeof data !== 'string') return rpcMutationError(error, 'The encounter could not be cancelled.')
    return { data: { id: data }, error: null }
  } catch {
    return serviceError('The encounter could not be cancelled.')
  }
}

export async function createClinicalAddendum(input: unknown): Promise<ServiceResult<EncounterMutation>> {
  const parsed = EncounterAddendumSchema.safeParse(input)
  if (!parsed.success) return serviceError(parsed.error.issues[0]?.message ?? 'The addendum is invalid.', 'VALIDATION_ERROR')
  const authorization = await authorizeMutation(parsed.data.facilityId, 'clinical.amend')
  if (authorization.error) return authorization.error
  try {
    const { data, error } = await authorization.actor!.supabase.rpc('create_clinical_addendum', {
      p_encounter_id: parsed.data.encounterId,
      p_content: parsed.data.content,
    })
    if (error || typeof data !== 'string') return rpcMutationError(error, 'The clinical addendum could not be saved.')
    return { data: { id: data }, error: null }
  } catch {
    return serviceError('The clinical addendum could not be saved.')
  }
}
