import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  createScheduledAppointment,
  getAppointmentWorkspace,
  updateQueueEntry,
} from '@/lib/services/scheduling'
import { dataMode } from '@/lib/services/result'
import { getStaffActor, hasStaffPermission } from '@/lib/services/staff'

vi.mock('server-only', () => ({}))
vi.mock('@/lib/services/result', () => ({
  backendNotReady: vi.fn((entity: string) => ({
    data: null,
    error: { code: 'BACKEND_NOT_READY', message: `${entity} unavailable` },
  })),
  dataMode: vi.fn(() => 'supabase'),
}))
vi.mock('@/lib/services/staff', () => ({
  getStaffActor: vi.fn(),
  hasStaffPermission: vi.fn(),
}))

const facilityId = '11111111-1111-4111-8111-111111111111'
const patientId = '22222222-2222-4222-8222-222222222222'
const departmentId = '33333333-3333-4333-8333-333333333333'
const appointmentId = '44444444-4444-4444-8444-444444444444'
const actorId = '55555555-5555-4555-8555-555555555555'

function createSupabaseMock({ ready = true, rpcError = false }: { ready?: boolean; rpcError?: boolean } = {}) {
  const rpc = vi.fn(async (procedure: string, _args: Record<string, unknown>) => {
    if (procedure === 'scheduling_module_ready') {
      return rpcError ? { data: null, error: { code: '42883' } } : { data: ready, error: null }
    }
    if (procedure === 'create_appointment') return { data: appointmentId, error: null }
    if (procedure === 'update_queue_entry') return { data: appointmentId, error: null }
    return { data: [], error: null }
  })
  const facilities = [{ id: facilityId, code: 'CGC-FRE', name: 'City Garden Clinic' }]
  const from = vi.fn(() => ({
    select: vi.fn(() => ({
      eq: vi.fn(() => ({
        order: vi.fn().mockResolvedValue({ data: facilities, error: null }),
      })),
    })),
  }))
  return { rpc, from }
}

describe('scheduling services', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(dataMode).mockReturnValue('supabase')
    vi.mocked(hasStaffPermission).mockResolvedValue(true)
  })

  function useActor(supabase: ReturnType<typeof createSupabaseMock>) {
    vi.mocked(getStaffActor).mockResolvedValue({ ok: true, supabase: supabase as never, userId: actorId })
  }

  it('fails closed before querying schedule data if the migration is not installed', async () => {
    const supabase = createSupabaseMock({ ready: false })
    useActor(supabase)

    const result = await getAppointmentWorkspace({ facilityId, date: '2026-12-07' })

    expect(result.error?.code).toBe('BACKEND_NOT_READY')
    expect(supabase.rpc).toHaveBeenCalledWith('scheduling_module_ready')
    expect(supabase.from).not.toHaveBeenCalled()
    expect(supabase.rpc.mock.calls.some(([procedure]) => procedure === 'list_appointments')).toBe(false)
  })

  it('fails closed if the readiness RPC is missing', async () => {
    const supabase = createSupabaseMock({ rpcError: true })
    useActor(supabase)

    const result = await getAppointmentWorkspace()

    expect(result.error?.code).toBe('BACKEND_NOT_READY')
    expect(supabase.from).not.toHaveBeenCalled()
  })

  it('does not query appointments when the staff member lacks facility permissions', async () => {
    const supabase = createSupabaseMock()
    useActor(supabase)
    vi.mocked(hasStaffPermission).mockResolvedValue(false)

    const result = await getAppointmentWorkspace({ facilityId, date: '2026-12-07' })

    expect(result.error?.message).toContain('permission')
    expect(supabase.rpc.mock.calls.some(([procedure]) => procedure === 'list_appointments')).toBe(false)
  })

  it('checks facility-scoped appointment permission before booking', async () => {
    const supabase = createSupabaseMock()
    useActor(supabase)
    vi.mocked(hasStaffPermission).mockResolvedValue(false)

    const result = await createScheduledAppointment({
      requestId: '66666666-6666-4666-8666-666666666666',
      facilityId,
      patientId,
      departmentId,
      staffId: null,
      scheduledAt: '2026-12-10T09:00:00.000Z',
      appointmentType: 'consultation',
    })

    expect(result.error?.message).toContain('permission')
    expect(hasStaffPermission).toHaveBeenCalledWith(supabase, 'appointments.create', facilityId)
    expect(supabase.rpc.mock.calls.some(([procedure]) => procedure === 'create_appointment')).toBe(false)
  })

  it('passes only validated booking fields to the secure RPC', async () => {
    const supabase = createSupabaseMock()
    useActor(supabase)

    const result = await createScheduledAppointment({
      requestId: '66666666-6666-4666-8666-666666666666',
      facilityId,
      patientId,
      departmentId,
      staffId: null,
      scheduledAt: '2026-12-10T09:00:00.000Z',
      appointmentType: 'consultation',
    })

    expect(result.error).toBeNull()
    expect(supabase.rpc).toHaveBeenCalledWith('create_appointment', {
      p_facility_id: facilityId,
      p_patient_id: patientId,
      p_department_id: departmentId,
      p_staff_id: null,
      p_scheduled_at: '2026-12-10T09:00:00.000Z',
      p_appointment_type: 'consultation',
      p_request_id: '66666666-6666-4666-8666-666666666666',
    })
  })

  it('rejects client-supplied appointment status and creator fields', async () => {
    const supabase = createSupabaseMock()
    useActor(supabase)

    const result = await createScheduledAppointment({
      requestId: '66666666-6666-4666-8666-666666666666',
      facilityId,
      patientId,
      departmentId,
      staffId: null,
      scheduledAt: '2026-12-10T09:00:00.000Z',
      appointmentType: 'consultation',
      status: 'completed',
      createdBy: actorId,
    })

    expect(result.error?.code).toBe('VALIDATION_ERROR')
    expect(supabase.rpc.mock.calls.some(([procedure]) => procedure === 'create_appointment')).toBe(false)
  })

  it('requires queue-management permission before sending queue updates', async () => {
    const supabase = createSupabaseMock()
    useActor(supabase)
    vi.mocked(hasStaffPermission).mockResolvedValue(false)

    const result = await updateQueueEntry({
      queueEntryId: appointmentId,
      facilityId,
      status: 'completed',
    })

    expect(result.error?.message).toContain('permission')
    expect(hasStaffPermission).toHaveBeenCalledWith(supabase, 'queue.manage', facilityId)
    expect(supabase.rpc.mock.calls.some(([procedure]) => procedure === 'update_queue_entry')).toBe(false)
  })

  it('keeps all scheduling writes read-only in Demo mode', async () => {
    const supabase = createSupabaseMock()
    useActor(supabase)
    vi.mocked(dataMode).mockReturnValue('demo')

    const result = await createScheduledAppointment({
      requestId: '66666666-6666-4666-8666-666666666666',
      facilityId,
      patientId,
      departmentId,
      staffId: null,
      scheduledAt: '2026-12-10T09:00:00.000Z',
      appointmentType: 'consultation',
    })

    expect(result.error?.code).toBe('DEMO_READ_ONLY')
    expect(supabase.rpc).not.toHaveBeenCalled()
  })
})
