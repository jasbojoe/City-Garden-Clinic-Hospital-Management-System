import 'server-only'

import { z } from 'zod'

import { getStaffActor, hasStaffPermission } from '@/lib/services/staff'
import { backendNotReady, dataMode, type ServiceError, type ServiceResult } from '@/lib/services/result'
import {
  AppointmentActionSchema,
  AppointmentCreateSchema,
  AppointmentRescheduleSchema,
  QueueUpdateSchema,
} from '@/lib/validators'

const WorkspaceQuerySchema = z.object({
  facilityId: z.string().uuid().optional(),
  date: z.string().date().optional(),
}).strict()

export type SchedulingFacility = {
  id: string
  code: string
  name: string
  canCreateAppointments: boolean
  canManageAppointments: boolean
  canManageQueue: boolean
  canStartEncounters: boolean
}

export type SchedulingOption = {
  id: string
  label: string
  secondaryLabel: string | null
  departmentId: string | null
}

export type AppointmentHistoryEvent = {
  eventType: string
  previousStatus: string | null
  status: string
  previousScheduledAt: string | null
  scheduledAt: string
  occurredAt: string
}

export type ScheduledAppointment = {
  id: string
  facilityId: string
  patientId: string
  patientMrn: string
  patientName: string
  departmentId: string
  departmentName: string
  staffId: string | null
  staffName: string | null
  scheduledAt: string
  appointmentType: string
  status: 'scheduled' | 'checked_in' | 'completed' | 'cancelled' | 'no_show'
  history: AppointmentHistoryEvent[]
}

export type QueueEntry = {
  id: string
  facilityId: string
  departmentId: string
  appointmentId: string
  patientId: string
  patientMrn: string
  patientName: string
  departmentName: string
  staffName: string | null
  tokenNumber: number
  priority: 'normal' | 'urgent' | 'emergency'
  status: 'waiting' | 'in_consultation' | 'completed' | 'cancelled' | 'no_show'
  enteredAt: string
  calledAt: string | null
  completedAt: string | null
  waitMinutes: number
}

export type AppointmentWorkspace = {
  facilities: SchedulingFacility[]
  selectedFacilityId: string
  serviceDate: string
  appointments: ScheduledAppointment[]
  patients: SchedulingOption[]
  departments: SchedulingOption[]
  clinicians: SchedulingOption[]
  canCreateAppointments: boolean
  canManageAppointments: boolean
  canManageQueue: boolean
  canStartEncounters: boolean
}

export type QueueWorkspace = {
  facilities: SchedulingFacility[]
  selectedFacilityId: string
  serviceDate: string
  entries: QueueEntry[]
  canManageQueue: boolean
  canStartEncounters: boolean
}

export type SchedulingMutation = { id: string }

type SchedulingAccess = {
  supabase: NonNullable<Extract<Awaited<ReturnType<typeof getStaffActor>>, { ok: true }>['supabase']>
  facilities: SchedulingFacility[]
}

type AppointmentRow = {
  appointment_id: string
  patient_id: string
  patient_mrn: string
  patient_name: string
  department_id: string
  department_name: string
  staff_id: string | null
  staff_name: string | null
  scheduled_at: string
  appointment_type: string
  status: ScheduledAppointment['status']
  history: AppointmentHistoryEvent[] | null
}

type QueueRow = {
  queue_entry_id: string
  appointment_id: string
  patient_id: string
  patient_mrn: string
  patient_name: string
  department_id: string
  department_name: string
  staff_name: string | null
  token_number: number
  priority: QueueEntry['priority']
  status: QueueEntry['status']
  entered_at: string
  called_at: string | null
  completed_at: string | null
  wait_minutes: number
}

type OptionRow = {
  option_type: 'patient' | 'department' | 'clinician'
  option_id: string
  label: string
  secondary_label: string | null
  department_id: string | null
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

function parseWorkspaceQuery(input: unknown): ServiceResult<{ facilityId?: string; serviceDate: string }> {
  const parsed = WorkspaceQuerySchema.safeParse(input ?? {})
  if (!parsed.success) {
    return serviceError('The selected facility or service date is invalid.', 'VALIDATION_ERROR')
  }
  return { data: { facilityId: parsed.data.facilityId, serviceDate: parsed.data.date ?? localServiceDate() }, error: null }
}

async function getSchedulingAccess(): Promise<ServiceResult<SchedulingAccess>> {
  if (dataMode() !== 'supabase') {
    return serviceError('Demo mode is read-only. Scheduling data is not loaded from the live database.', 'DEMO_READ_ONLY')
  }

  const actor = await getStaffActor()
  if (!actor.ok) return serviceError(actor.message)

  try {
    const { data: ready, error: readinessError } = await actor.supabase.rpc('scheduling_module_ready')
    if (readinessError || ready !== true) {
      return backendNotReady('Appointment and queue')
    }

    const { data: facilityRows, error: facilitiesError } = await actor.supabase
      .from('facilities')
      .select('id,code,name')
      .eq('is_active', true)
      .order('name')
    if (facilitiesError) return serviceError('Authorized scheduling facilities could not be loaded.')

    const facilities = await Promise.all((facilityRows ?? []).map(async (facility) => {
      const [canView, canReadPatients, canCreateAppointments, canManageAppointments, canManageQueue, canViewClinical, canWriteClinical] = await Promise.all([
        hasStaffPermission(actor.supabase, 'appointments.view', facility.id),
        hasStaffPermission(actor.supabase, 'patients.read_demographics', facility.id),
        hasStaffPermission(actor.supabase, 'appointments.create', facility.id),
        hasStaffPermission(actor.supabase, 'appointments.manage', facility.id),
        hasStaffPermission(actor.supabase, 'queue.manage', facility.id),
        hasStaffPermission(actor.supabase, 'clinical.view', facility.id),
        hasStaffPermission(actor.supabase, 'clinical.write', facility.id),
      ])

      if (!canView || !canReadPatients) return null
      return {
        ...facility,
        canCreateAppointments: canCreateAppointments && canReadPatients,
        canManageAppointments,
        canManageQueue,
        canStartEncounters: canViewClinical && canWriteClinical,
      }
    }))

    const authorizedFacilities = facilities.filter((facility): facility is SchedulingFacility => facility !== null)
    if (!authorizedFacilities.length) {
      return serviceError('Your role does not have permission to view appointments at an assigned facility.')
    }

    return { data: { supabase: actor.supabase, facilities: authorizedFacilities }, error: null }
  } catch {
    return serviceError('Scheduling access could not be verified.')
  }
}

function selectFacility(facilities: SchedulingFacility[], requestedId?: string) {
  if (!requestedId) return facilities[0]
  return facilities.find((facility) => facility.id === requestedId)
}

function mapAppointment(row: AppointmentRow, facilityId: string): ScheduledAppointment {
  return {
    id: row.appointment_id,
    facilityId,
    patientId: row.patient_id,
    patientMrn: row.patient_mrn,
    patientName: row.patient_name,
    departmentId: row.department_id,
    departmentName: row.department_name,
    staffId: row.staff_id,
    staffName: row.staff_name,
    scheduledAt: row.scheduled_at,
    appointmentType: row.appointment_type,
    status: row.status,
    history: row.history ?? [],
  }
}

export async function getAppointmentWorkspace(input: unknown = {}): Promise<ServiceResult<AppointmentWorkspace>> {
  const query = parseWorkspaceQuery(input)
  if (query.error) return query
  const access = await getSchedulingAccess()
  if (access.error) return access

  const facility = selectFacility(access.data.facilities, query.data.facilityId)
  if (!facility) return serviceError('You do not have access to the selected facility.')

  try {
    const { data: rows, error } = await access.data.supabase.rpc('list_appointments', {
      p_facility_id: facility.id,
      p_service_date: query.data.serviceDate,
    })
    if (error) return serviceError('Appointment data could not be loaded. Verify the scheduling migration and facility permissions.')

    let patients: SchedulingOption[] = []
    let departments: SchedulingOption[] = []
    let clinicians: SchedulingOption[] = []
    if (facility.canCreateAppointments) {
      const { data: options, error: optionsError } = await access.data.supabase.rpc('get_scheduling_options', {
        p_facility_id: facility.id,
      })
      if (optionsError) return serviceError('Scheduling options could not be loaded. Verify the scheduling migration and facility permissions.')
      const grouped = (options ?? []) as OptionRow[]
      const mapOption = (row: OptionRow): SchedulingOption => ({
        id: row.option_id,
        label: row.label,
        secondaryLabel: row.secondary_label,
        departmentId: row.department_id,
      })
      patients = grouped.filter((row) => row.option_type === 'patient').map(mapOption)
      departments = grouped.filter((row) => row.option_type === 'department').map(mapOption)
      clinicians = grouped.filter((row) => row.option_type === 'clinician').map(mapOption)
    }

    return {
      data: {
        facilities: access.data.facilities,
        selectedFacilityId: facility.id,
        serviceDate: query.data.serviceDate,
        appointments: ((rows ?? []) as AppointmentRow[]).map((row) => mapAppointment(row, facility.id)),
        patients,
        departments,
        clinicians,
        canCreateAppointments: facility.canCreateAppointments,
        canManageAppointments: facility.canManageAppointments,
        canManageQueue: facility.canManageQueue,
        canStartEncounters: facility.canStartEncounters,
      },
      error: null,
    }
  } catch {
    return serviceError('Appointment data could not be loaded.')
  }
}

export async function getQueueWorkspace(input: unknown = {}): Promise<ServiceResult<QueueWorkspace>> {
  const query = parseWorkspaceQuery(input)
  if (query.error) return query
  const access = await getSchedulingAccess()
  if (access.error) return access

  const facility = selectFacility(access.data.facilities, query.data.facilityId)
  if (!facility) return serviceError('You do not have access to the selected facility.')

  try {
    const { data: rows, error } = await access.data.supabase.rpc('list_queue_entries', {
      p_facility_id: facility.id,
      p_service_date: query.data.serviceDate,
    })
    if (error) return serviceError('Queue data could not be loaded. Verify the scheduling migration and facility permissions.')

    return {
      data: {
        facilities: access.data.facilities,
        selectedFacilityId: facility.id,
        serviceDate: query.data.serviceDate,
        entries: ((rows ?? []) as QueueRow[]).map((row) => ({
          id: row.queue_entry_id,
          facilityId: facility.id,
          departmentId: row.department_id,
          appointmentId: row.appointment_id,
          patientId: row.patient_id,
          patientMrn: row.patient_mrn,
          patientName: row.patient_name,
          departmentName: row.department_name,
          staffName: row.staff_name,
          tokenNumber: row.token_number,
          priority: row.priority,
          status: row.status,
          enteredAt: row.entered_at,
          calledAt: row.called_at,
          completedAt: row.completed_at,
          waitMinutes: row.wait_minutes,
        })),
        canManageQueue: facility.canManageQueue,
        canStartEncounters: facility.canStartEncounters,
      },
      error: null,
    }
  } catch {
    return serviceError('Queue data could not be loaded.')
  }
}

async function authorizeMutation(facilityId: string, permission: 'appointments.create' | 'appointments.manage' | 'queue.manage') {
  if (dataMode() !== 'supabase') {
    return { actor: null, error: serviceError('Demo mode is read-only. No scheduling data was changed.', 'DEMO_READ_ONLY') }
  }
  const actor = await getStaffActor()
  if (!actor.ok) return { actor: null, error: serviceError(actor.message) }
  const allowed = await hasStaffPermission(actor.supabase, permission, facilityId)
  if (!allowed) return { actor: null, error: serviceError('You do not have permission to make this scheduling change.') }
  return { actor, error: null }
}

function mapMutationError(error: { code?: string } | null, defaultMessage: string) {
  if (error?.code === '42501') return serviceError('You do not have permission to make this scheduling change.')
  if (error?.code === '22023' || error?.code === '23503' || error?.code === '23505') {
    return serviceError('The requested change is invalid for the current appointment or queue state.', 'VALIDATION_ERROR')
  }
  return serviceError(defaultMessage)
}

export async function createScheduledAppointment(input: unknown): Promise<ServiceResult<SchedulingMutation>> {
  const parsed = AppointmentCreateSchema.safeParse(input)
  if (!parsed.success) return serviceError('Check the appointment details and try again.', 'VALIDATION_ERROR')
  const authorization = await authorizeMutation(parsed.data.facilityId, 'appointments.create')
  if (authorization.error) return authorization.error

  try {
    const { data, error } = await authorization.actor!.supabase.rpc('create_appointment', {
      p_facility_id: parsed.data.facilityId,
      p_patient_id: parsed.data.patientId,
      p_department_id: parsed.data.departmentId,
      p_staff_id: parsed.data.staffId,
      p_scheduled_at: parsed.data.scheduledAt,
      p_appointment_type: parsed.data.appointmentType,
      p_request_id: parsed.data.requestId,
    })
    if (error || typeof data !== 'string') return mapMutationError(error, 'The appointment could not be scheduled.')
    return { data: { id: data }, error: null }
  } catch {
    return serviceError('The appointment could not be scheduled. Retry with the same request id.')
  }
}

export async function rescheduleAppointment(input: unknown): Promise<ServiceResult<SchedulingMutation>> {
  const parsed = AppointmentRescheduleSchema.safeParse(input)
  if (!parsed.success) return serviceError('Check the appointment date and time and try again.', 'VALIDATION_ERROR')
  const authorization = await authorizeMutation(parsed.data.facilityId, 'appointments.manage')
  if (authorization.error) return authorization.error

  try {
    const { data, error } = await authorization.actor!.supabase.rpc('reschedule_appointment', {
      p_appointment_id: parsed.data.appointmentId,
      p_scheduled_at: parsed.data.scheduledAt,
    })
    if (error || typeof data !== 'string') return mapMutationError(error, 'The appointment could not be rescheduled.')
    return { data: { id: data }, error: null }
  } catch {
    return serviceError('The appointment could not be rescheduled.')
  }
}

export async function cancelScheduledAppointment(input: unknown): Promise<ServiceResult<SchedulingMutation>> {
  const parsed = AppointmentActionSchema.safeParse(input)
  if (!parsed.success) return serviceError('The appointment selection is invalid.', 'VALIDATION_ERROR')
  const authorization = await authorizeMutation(parsed.data.facilityId, 'appointments.manage')
  if (authorization.error) return authorization.error

  try {
    const { data, error } = await authorization.actor!.supabase.rpc('cancel_appointment', {
      p_appointment_id: parsed.data.appointmentId,
    })
    if (error || typeof data !== 'string') return mapMutationError(error, 'The appointment could not be cancelled.')
    return { data: { id: data }, error: null }
  } catch {
    return serviceError('The appointment could not be cancelled.')
  }
}

export async function checkInScheduledAppointment(input: unknown): Promise<ServiceResult<SchedulingMutation>> {
  const parsed = AppointmentActionSchema.safeParse(input)
  if (!parsed.success) return serviceError('The appointment selection is invalid.', 'VALIDATION_ERROR')
  const authorization = await authorizeMutation(parsed.data.facilityId, 'appointments.manage')
  if (authorization.error) return authorization.error

  try {
    const { data, error } = await authorization.actor!.supabase.rpc('check_in_appointment', {
      p_appointment_id: parsed.data.appointmentId,
    })
    if (error || typeof data !== 'string') return mapMutationError(error, 'The appointment could not be checked in.')
    return { data: { id: data }, error: null }
  } catch {
    return serviceError('The appointment could not be checked in.')
  }
}

export async function updateQueueEntry(input: unknown): Promise<ServiceResult<SchedulingMutation>> {
  const parsed = QueueUpdateSchema.safeParse(input)
  if (!parsed.success) return serviceError('Check the queue change and try again.', 'VALIDATION_ERROR')
  const authorization = await authorizeMutation(parsed.data.facilityId, 'queue.manage')
  if (authorization.error) return authorization.error

  try {
    const { data, error } = await authorization.actor!.supabase.rpc('update_queue_entry', {
      p_queue_entry_id: parsed.data.queueEntryId,
      p_status: parsed.data.status ?? null,
      p_priority: parsed.data.priority ?? null,
    })
    if (error || typeof data !== 'string') return mapMutationError(error, 'The queue could not be updated.')
    return { data: { id: data }, error: null }
  } catch {
    return serviceError('The queue could not be updated.')
  }
}
