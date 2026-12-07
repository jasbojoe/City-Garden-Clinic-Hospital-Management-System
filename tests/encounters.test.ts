import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  getEncounterWorkspace,
  saveClinicalNote,
  saveEncounterAssessment,
  startClinicalEncounter,
} from '@/lib/services/encounters'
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
const appointmentId = '33333333-3333-4333-8333-333333333333'
const queueEntryId = '44444444-4444-4444-8444-444444444444'
const encounterId = '55555555-5555-4555-8555-555555555555'
const actorId = '66666666-6666-4666-8666-666666666666'

function createSupabaseMock({ ready = true }: { ready?: boolean } = {}) {
  const rpc = vi.fn(async (procedure: string, _args?: Record<string, unknown>) => {
    if (procedure === 'encounter_module_ready') return { data: ready, error: null }
    if (procedure === 'start_clinical_encounter') return { data: encounterId, error: null }
    if (procedure === 'save_encounter_assessment') return { data: '77777777-7777-4777-8777-777777777777', error: null }
    if (procedure === 'save_clinical_note') return { data: '88888888-8888-4888-8888-888888888888', error: null }
    if (procedure === 'list_encounter_candidates') return { data: [], error: null }
    return { data: null, error: null }
  })
  const facilities = [{ id: facilityId, name: 'City Garden Clinic' }]
  const from = vi.fn(() => ({
    select: vi.fn(() => ({
      eq: vi.fn(() => ({
        order: vi.fn().mockResolvedValue({ data: facilities, error: null }),
      })),
    })),
  }))
  return { rpc, from }
}

describe('clinical encounter services', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(dataMode).mockReturnValue('supabase')
    vi.mocked(hasStaffPermission).mockResolvedValue(true)
  })

  function useActor(supabase: ReturnType<typeof createSupabaseMock>) {
    vi.mocked(getStaffActor).mockResolvedValue({ ok: true, supabase: supabase as never, userId: actorId })
  }

  it('fails closed before loading clinical data when the migration is missing', async () => {
    const supabase = createSupabaseMock({ ready: false })
    useActor(supabase)

    const result = await getEncounterWorkspace({ facilityId, date: '2026-12-07' })

    expect(result.error?.code).toBe('BACKEND_NOT_READY')
    expect(supabase.rpc).toHaveBeenCalledWith('encounter_module_ready')
    expect(supabase.from).not.toHaveBeenCalled()
    expect(supabase.rpc.mock.calls.some(([procedure]) => procedure === 'list_encounter_candidates')).toBe(false)
  })

  it('keeps encounter writes read-only in Demo mode', async () => {
    const supabase = createSupabaseMock()
    useActor(supabase)
    vi.mocked(dataMode).mockReturnValue('demo')

    const result = await startClinicalEncounter({ facilityId, appointmentId, queueEntryId })

    expect(result.error?.code).toBe('DEMO_READ_ONLY')
    expect(supabase.rpc).not.toHaveBeenCalled()
  })

  it('rejects out-of-range vital signs before contacting the database', async () => {
    const supabase = createSupabaseMock()
    useActor(supabase)

    const result = await saveEncounterAssessment({
      facilityId,
      encounterId,
      temperatureCelsius: 68,
    })

    expect(result.error?.code).toBe('VALIDATION_ERROR')
    expect(hasStaffPermission).not.toHaveBeenCalled()
    expect(supabase.rpc).not.toHaveBeenCalled()
  })

  it('checks clinical.write before saving a nursing assessment', async () => {
    const supabase = createSupabaseMock()
    useActor(supabase)
    vi.mocked(hasStaffPermission).mockResolvedValue(false)

    const result = await saveEncounterAssessment({
      facilityId,
      encounterId,
      pulseBpm: 74,
      presentingComplaint: 'Dizziness since yesterday',
    })

    expect(result.error?.message).toContain('permission')
    expect(hasStaffPermission).toHaveBeenCalledWith(supabase, 'clinical.write', facilityId)
    expect(supabase.rpc).not.toHaveBeenCalled()
  })

  it('sends only validated assessment fields to the protected RPC', async () => {
    const supabase = createSupabaseMock()
    useActor(supabase)

    const result = await saveEncounterAssessment({
      facilityId,
      encounterId,
      pulseBpm: 74,
      weightKg: 68.4,
      heightCm: 164,
      presentingComplaint: 'Routine review',
    })

    expect(result.error).toBeNull()
    expect(supabase.rpc).toHaveBeenCalledWith('save_encounter_assessment', {
      p_encounter_id: encounterId,
      p_assessment: {
        pulseBpm: 74,
        weightKg: 68.4,
        heightCm: 164,
        presentingComplaint: 'Routine review',
      },
    })
  })

  it('uses consultation permission rather than clinical.write for doctor notes', async () => {
    const supabase = createSupabaseMock()
    useActor(supabase)
    vi.mocked(hasStaffPermission).mockResolvedValue(false)

    const result = await saveClinicalNote({
      facilityId,
      encounterId,
      diagnosis: 'Clinician-entered diagnosis',
    })

    expect(result.error?.message).toContain('permission')
    expect(hasStaffPermission).toHaveBeenCalledWith(supabase, 'clinical.consult', facilityId)
    expect(supabase.rpc).not.toHaveBeenCalled()
  })

  it('starts an encounter only through the permission-checked RPC', async () => {
    const supabase = createSupabaseMock()
    useActor(supabase)

    const result = await startClinicalEncounter({ facilityId, appointmentId, queueEntryId })

    expect(result.error).toBeNull()
    expect(supabase.rpc).toHaveBeenCalledWith('start_clinical_encounter', {
      p_facility_id: facilityId,
      p_appointment_id: appointmentId,
      p_queue_entry_id: queueEntryId,
    })
  })
})
