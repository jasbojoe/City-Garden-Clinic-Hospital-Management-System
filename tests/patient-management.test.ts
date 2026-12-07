import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import RestrictedModuleLayout from '../app/(dashboard)/(restricted)/layout'
import { createPatient, updatePatientDemographics } from '@/lib/services/patients'
import { dataMode } from '@/lib/services/result'
import { getStaffActor, hasStaffPermission } from '@/lib/services/staff'

vi.mock('server-only', () => ({}))
vi.mock('@/lib/services/result', () => ({
  backendNotReady: vi.fn(),
  dataMode: vi.fn(() => 'supabase'),
}))
vi.mock('@/lib/services/staff', () => ({
  getStaffActor: vi.fn(),
  hasStaffPermission: vi.fn(),
}))

const facilityA = '11111111-1111-4111-8111-111111111111'
const facilityB = '22222222-2222-4222-8222-222222222222'
const patientId = '33333333-3333-4333-8333-333333333333'
const requestId = '44444444-4444-4444-8444-444444444444'
const actorId = '55555555-5555-4555-8555-555555555555'

type SupabaseMockOptions = {
  duplicateMatches?: Array<{ id: string }>
  existingRegistrationId?: string
  retryLookupError?: boolean
  patientFacilityId?: string
}

function createSupabaseMock({
  duplicateMatches = [],
  existingRegistrationId,
  retryLookupError = false,
  patientFacilityId = facilityA,
}: SupabaseMockOptions = {}) {
  const rpc = vi.fn(async (procedure: string, _args: Record<string, unknown>) => {
    if (procedure === 'get_patient_registration_result') {
      return retryLookupError
        ? { data: null, error: { code: '22023' } }
        : { data: existingRegistrationId ?? null, error: null }
    }
    if (procedure === 'register_patient') return { data: patientId, error: null }
    if (procedure === 'update_patient_demographics') return { data: patientId, error: null }
    return { data: null, error: null }
  })

  const from = vi.fn((table: string) => ({
    select: vi.fn((columns: string) => {
      if (table === 'patients' && columns === 'id') {
        return {
          eq: vi.fn(() => ({
            ilike: vi.fn(() => ({
              ilike: vi.fn(() => ({
                limit: vi.fn().mockResolvedValue({ data: duplicateMatches, error: null }),
              })),
            })),
          })),
        }
      }

      const data = columns === 'facility_id'
        ? { facility_id: patientFacilityId }
        : columns === 'mrn'
          ? { mrn: 'CGC-2026-0000001' }
          : null

      return {
        eq: vi.fn(() => ({
          maybeSingle: vi.fn().mockResolvedValue({ data, error: null }),
        })),
      }
    }),
  }))

  return { from, rpc }
}

describe('patient management services', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(dataMode).mockReturnValue('supabase')
    vi.mocked(hasStaffPermission).mockResolvedValue(true)
  })

  function useActor(supabase: ReturnType<typeof createSupabaseMock>) {
    vi.mocked(getStaffActor).mockResolvedValue({
      ok: true,
      supabase: supabase as never,
      userId: actorId,
    })
  }

  const registration = {
    requestId,
    confirmPossibleDuplicate: false,
    facilityId: facilityA,
    firstName: 'Amina',
    lastName: 'Kamara',
    country: 'Sierra Leone',
    allergies: [],
  }

  it('registers a patient and atomically includes next of kin under the same idempotency key', async () => {
    const supabase = createSupabaseMock()
    useActor(supabase)

    const input = {
      ...registration,
      allergies: ['Penicillin'],
      nextOfKin: {
        fullName: 'Musa Kamara',
        relationship: 'Brother',
        phone: '+232 76 000 000',
      },
    }

    const first = await createPatient(input)
    const retry = await createPatient(input)

    expect(first.error).toBeNull()
    expect(retry.error).toBeNull()
    const registrationCalls = supabase.rpc.mock.calls.filter(([procedure]) => procedure === 'register_patient')
    expect(registrationCalls).toHaveLength(2)
    expect(registrationCalls.map(([, args]) => args.p_request_id)).toEqual([requestId, requestId])
    expect(registrationCalls[0][1].p_patient).toMatchObject({
      next_of_kin: {
        full_name: 'Musa Kamara',
        relationship: 'Brother',
        phone: '+232 76 000 000',
      },
    })
    expect(supabase.rpc.mock.calls.some(([procedure]) => procedure === 'save_patient_contact')).toBe(false)
  })

  it('returns a committed registration before duplicate review on a safe retry', async () => {
    const supabase = createSupabaseMock({
      duplicateMatches: [{ id: patientId }],
      existingRegistrationId: patientId,
    })
    useActor(supabase)

    const result = await createPatient(registration)

    expect(result.error).toBeNull()
    expect(result.data).toMatchObject({
      requiresDuplicateConfirmation: false,
      patientId,
      possibleDuplicate: false,
    })
    expect(supabase.rpc.mock.calls.some(([procedure]) => procedure === 'register_patient')).toBe(false)
    expect(supabase.from).toHaveBeenCalledWith('patients')
  })

  it('rejects reuse of a registration key with changed details', async () => {
    const supabase = createSupabaseMock({ retryLookupError: true })
    useActor(supabase)

    const result = await createPatient({ ...registration, firstName: 'Different' })

    expect(result.error?.code).toBe('VALIDATION_ERROR')
    expect(result.error?.message).toContain('already used with different patient details')
    expect(supabase.from).not.toHaveBeenCalled()
    expect(supabase.rpc.mock.calls.some(([procedure]) => procedure === 'register_patient')).toBe(false)
  })

  it('returns duplicate confirmation without registering until staff confirms', async () => {
    const supabase = createSupabaseMock({ duplicateMatches: [{ id: patientId }] })
    useActor(supabase)

    const result = await createPatient(registration)

    expect(result.error).toBeNull()
    expect(result.data).toEqual({ requiresDuplicateConfirmation: true })
    expect(supabase.rpc.mock.calls.map(([procedure]) => procedure)).toEqual(['get_patient_registration_result'])
  })

  it('requires patient registration permission before duplicate lookup or mutation', async () => {
    const supabase = createSupabaseMock()
    useActor(supabase)
    vi.mocked(hasStaffPermission).mockResolvedValue(false)

    const result = await createPatient(registration)

    expect(result.error?.message).toContain('permission')
    expect(supabase.from).not.toHaveBeenCalled()
    expect(supabase.rpc).not.toHaveBeenCalled()
  })

  it('requires allergy permission before an allergy-bearing registration', async () => {
    const supabase = createSupabaseMock()
    useActor(supabase)
    vi.mocked(hasStaffPermission).mockImplementation(async (_client, permission) => permission !== 'patients.allergies.record')

    const result = await createPatient({ ...registration, allergies: ['Latex'] })

    expect(result.error?.message).toContain('allergy')
    expect(supabase.rpc.mock.calls.map(([procedure]) => procedure)).toEqual(['get_patient_registration_result'])
  })

  it('requires contact permission before registering next of kin', async () => {
    const supabase = createSupabaseMock()
    useActor(supabase)
    vi.mocked(hasStaffPermission).mockImplementation(async (_client, permission) => permission !== 'patients.contacts.manage')

    const result = await createPatient({
      ...registration,
      nextOfKin: { fullName: 'Musa Kamara', phone: '+232 76 000 000' },
    })

    expect(result.error?.message).toContain('contact-management permission')
    expect(supabase.rpc.mock.calls.map(([procedure]) => procedure)).toEqual(['get_patient_registration_result'])
  })

  it('updates demographics through the permission-checked RPC', async () => {
    const supabase = createSupabaseMock({ patientFacilityId: facilityA })
    useActor(supabase)

    const result = await updatePatientDemographics(patientId, {
      firstName: 'Amina',
      lastName: 'Kamara',
      country: 'Sierra Leone',
    })

    expect(result.error).toBeNull()
    expect(hasStaffPermission).toHaveBeenCalledWith(supabase, 'patients.update_demographics', facilityA)
    expect(supabase.rpc).toHaveBeenCalledWith('update_patient_demographics', expect.objectContaining({
      p_patient_id: patientId,
    }))
  })

  it('denies edits when the patient belongs to a facility outside the actor grant', async () => {
    const supabase = createSupabaseMock({ patientFacilityId: facilityB })
    useActor(supabase)
    vi.mocked(hasStaffPermission).mockImplementation(async (_client, _permission, targetFacilityId) => targetFacilityId === facilityA)

    const result = await updatePatientDemographics(patientId, {
      firstName: 'Amina',
      lastName: 'Kamara',
      country: 'Sierra Leone',
    })

    expect(result.error?.message).toContain('permission')
    expect(hasStaffPermission).toHaveBeenCalledWith(supabase, 'patients.update_demographics', facilityB)
    expect(supabase.rpc).not.toHaveBeenCalled()
  })
})

describe('live module route guard', () => {
  it('keeps unfinished module content out of live mode', () => {
    vi.mocked(dataMode).mockReturnValue('supabase')

    const markup = renderToStaticMarkup(RestrictedModuleLayout({
      children: createElement('p', null, 'Demo laboratory records'),
    }))

    expect(markup).toContain('Clinical modules are unavailable in live mode')
    expect(markup).not.toContain('Demo laboratory records')
  })

  it('preserves the existing Demo module rendering', () => {
    vi.mocked(dataMode).mockReturnValue('demo')

    const markup = renderToStaticMarkup(RestrictedModuleLayout({
      children: createElement('p', null, 'Demo laboratory records'),
    }))

    expect(markup).toContain('Demo laboratory records')
  })
})
