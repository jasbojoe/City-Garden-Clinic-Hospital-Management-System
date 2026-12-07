import 'server-only'

import { patients as demoPatients, type Patient, type PatientStatus } from '@/lib/data'
import { PatientAllergySchema, PatientContactSchema, PatientDemographicsSchema, PatientIdentifierSchema, PatientRegistrationSchema } from '@/lib/validators'
import type { PatientInsert } from '@/lib/validators'
import { getStaffActor, hasStaffPermission } from '@/lib/services/staff'
import { backendNotReady, dataMode, type ServiceError, type ServiceResult } from '@/lib/services/result'

export type { ServiceResult } from '@/lib/services/result'

type PatientActor = Extract<Awaited<ReturnType<typeof getStaffActor>>, { ok: true }>
type ServerSupabaseClient = PatientActor['supabase']

const PAGE_SIZE = 6
const MAX_PAGE_SIZE = 50

export type RegistrationFacility = {
  id: string
  name: string
  canRegister: boolean
  canManageContacts: boolean
  canRecordAllergies: boolean
}

export type PatientSearch = {
  query?: string
  status?: PatientStatus | 'all'
  facilityId?: string | 'all'
  page?: number
  pageSize?: number
}

export type PatientDirectory = {
  patients: Patient[]
  total: number
  page: number
  pageSize: number
  facilities: RegistrationFacility[]
  isDemo: boolean
}

export type PatientContact = {
  id: string
  contactType: 'emergency' | 'next_of_kin' | 'guardian' | 'other'
  fullName: string
  relationship: string | null
  phone: string
  address: string | null
  isPrimary: boolean
}

export type PatientIdentifier = {
  id: string
  identifierType: 'national_id' | 'passport' | 'insurance' | 'legacy_folder' | 'other'
  identifierValue: string
  issuedBy: string | null
}

export type PatientAllergy = {
  id: string
  allergen: string
  reaction: string | null
  severity: 'mild' | 'moderate' | 'severe' | 'unknown'
  status: 'active' | 'resolved' | 'entered_in_error'
  recordedAt: string
}

export type PatientAuditEvent = {
  id: string
  summary: string
  occurredAt: string
  actorLabel: string
  changedFields: string[]
}

export type PatientProfilePermissions = {
  canEditDemographics: boolean
  canReadContacts: boolean
  canManageContacts: boolean
  canReadIdentifiers: boolean
  canManageIdentifiers: boolean
  canReadAllergies: boolean
  canManageAllergies: boolean
  canReadAudit: boolean
}

export type PatientProfile = {
  patient: Patient
  facilityName: string
  createdAt: string
  updatedAt: string
  contacts: PatientContact[]
  identifiers: PatientIdentifier[]
  allergies: PatientAllergy[]
  auditEvents: PatientAuditEvent[]
  permissions: PatientProfilePermissions
}

type PatientRow = {
  id: string
  facility_id: string
  mrn: string
  first_name: string
  middle_name: string | null
  last_name: string
  date_of_birth: string | null
  date_of_birth_estimated: boolean
  gender: string
  phone_primary: string | null
  phone_secondary: string | null
  email: string | null
  address_line_1: string | null
  address_line_2: string | null
  city: string | null
  region: string | null
  country: string
  status: PatientStatus
  created_at: string
  updated_at: string
}

function serviceError(message: string, code: ServiceError['code'] = 'SERVICE_ERROR'): ServiceResult<never> {
  return { data: null, error: { code, message } }
}

function validationError(message: string): ServiceResult<never> {
  return serviceError(message, 'VALIDATION_ERROR')
}

function normalizeSearch(value: string) {
  return value.trim().toLocaleLowerCase()
}

function mapGender(value: string): Patient['gender'] {
  if (value.toLowerCase() === 'male') return 'Male'
  if (value.toLowerCase() === 'female') return 'Female'
  if (value.toLowerCase() === 'other') return 'Other'
  return 'Unknown'
}

function calculateAge(dateOfBirth: string | null): number | null {
  if (!dateOfBirth) return null
  const parts = dateOfBirth.split('-').map(Number)
  if (parts.length !== 3 || parts.some((part) => !Number.isFinite(part))) return null
  const [year, month, day] = parts
  const today = new Date()
  let age = today.getUTCFullYear() - year
  const beforeBirthday = today.getUTCMonth() + 1 < month ||
    (today.getUTCMonth() + 1 === month && today.getUTCDate() < day)
  if (beforeBirthday) age -= 1
  return age >= 0 ? age : null
}

function formatTimestamp(value: string) {
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return 'Not recorded'
  return new Intl.DateTimeFormat('en-GB', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Africa/Freetown',
  }).format(date)
}

function mapPatient(row: PatientRow, facilityName: string): Patient {
  const address = [row.address_line_1, row.address_line_2, row.city, row.region]
    .filter(Boolean)
    .join(', ')

  return {
    id: row.id,
    mrn: row.mrn,
    name: [row.first_name, row.middle_name, row.last_name].filter(Boolean).join(' '),
    firstName: row.first_name,
    middleName: row.middle_name,
    lastName: row.last_name,
    gender: mapGender(row.gender),
    age: calculateAge(row.date_of_birth),
    dob: row.date_of_birth ?? '',
    dateOfBirthEstimated: row.date_of_birth_estimated,
    phone: row.phone_primary ?? '',
    phoneSecondary: row.phone_secondary,
    email: row.email ?? '',
    bloodGroup: 'Not recorded',
    status: row.status,
    lastVisit: 'Not recorded',
    department: 'Not recorded',
    address,
    addressLine1: row.address_line_1,
    addressLine2: row.address_line_2,
    city: row.city,
    region: row.region,
    country: row.country,
    allergies: [],
    insurance: 'Not recorded',
    emergencyContact: '',
    facilityId: row.facility_id,
    facilityName,
    registeredAt: formatTimestamp(row.created_at),
    updatedAt: formatTimestamp(row.updated_at),
  }
}

function filterLiteral(value: string) {
  const escaped = value
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/%/g, '\\%')
    .replace(/_/g, '\\_')
  return `"%${escaped}%"`
}

function searchExpression(query: string) {
  const words = query.trim().split(/\s+/).filter(Boolean)
  const pattern = (value: string) => filterLiteral(value)
  const conditions = [
    `first_name.ilike.${pattern(query)}`,
    `middle_name.ilike.${pattern(query)}`,
    `last_name.ilike.${pattern(query)}`,
    `mrn.ilike.${pattern(query)}`,
    `phone_primary.ilike.${pattern(query)}`,
  ]
  if (words.length > 1) {
    conditions.unshift(`and(first_name.ilike.${pattern(words[0])},last_name.ilike.${pattern(words.slice(1).join(' '))})`)
  }
  return conditions.join(',')
}

async function getPatientFacilities(
  supabase: ServerSupabaseClient,
  permissions: readonly ('patients.read_demographics' | 'patients.register' | 'patients.update_demographics')[],
): Promise<ServiceResult<RegistrationFacility[]>> {
  const { data: facilityRows, error } = await supabase
    .from('facilities')
    .select('id,name')
    .eq('is_active', true)
    .order('name')

  if (error) return serviceError('Authorized facilities could not be loaded.')

  const facilities = await Promise.all((facilityRows ?? []).map(async (facility) => {
    const [allowed, canRegister, canManageContacts, canRecordAllergies] = await Promise.all([
      Promise.all(permissions.map((permission) => hasStaffPermission(supabase, permission, facility.id))),
      hasStaffPermission(supabase, 'patients.register', facility.id),
      hasStaffPermission(supabase, 'patients.contacts.manage', facility.id),
      hasStaffPermission(supabase, 'patients.allergies.record', facility.id),
    ])
    return allowed.some(Boolean) ? { ...facility, canRegister, canManageContacts, canRecordAllergies } : null
  }))

  return { data: facilities.filter((facility): facility is RegistrationFacility => facility !== null), error: null }
}

export async function getPatients(filters: PatientSearch = {}): Promise<ServiceResult<PatientDirectory>> {
  const page = Number.isInteger(filters.page) && (filters.page ?? 0) > 0 ? filters.page! : 1
  const pageSize = Number.isInteger(filters.pageSize) && (filters.pageSize ?? 0) > 0
    ? Math.min(filters.pageSize!, MAX_PAGE_SIZE)
    : PAGE_SIZE
  const query = (filters.query ?? '').trim().slice(0, 100)

  if (dataMode() !== 'supabase') {
    const normalized = normalizeSearch(query)
    const filtered = demoPatients.filter((patient) => {
      const matchesQuery = !normalized || [patient.name, patient.mrn, patient.phone]
        .some((value) => normalizeSearch(value).includes(normalized))
      const matchesStatus = !filters.status || filters.status === 'all' || patient.status === filters.status
      return matchesQuery && matchesStatus
    })
    const start = (page - 1) * pageSize
    return {
      data: {
        patients: filtered.slice(start, start + pageSize),
        total: filtered.length,
        page,
        pageSize,
        facilities: [],
        isDemo: true,
      },
      error: null,
    }
  }

  const actor = await getStaffActor()
  if (!actor.ok) return serviceError(actor.message)

  try {
    const facilitiesResult = await getPatientFacilities(actor.supabase, [
      'patients.read_demographics',
      'patients.register',
      'patients.update_demographics',
    ])
    if (facilitiesResult.error) return facilitiesResult
    const facilities = facilitiesResult.data
    if (!facilities.length) return serviceError('You do not have permission to view patients at an assigned facility.')

    const selectedFacilities = filters.facilityId && filters.facilityId !== 'all'
      ? facilities.filter((facility) => facility.id === filters.facilityId)
      : facilities
    if (!selectedFacilities.length) return serviceError('You do not have access to the selected facility.')

    let request = actor.supabase
      .from('patients')
      .select('id,facility_id,mrn,first_name,middle_name,last_name,date_of_birth,date_of_birth_estimated,gender,phone_primary,phone_secondary,email,address_line_1,address_line_2,city,region,country,status,created_at,updated_at', { count: 'exact' })
      .in('facility_id', selectedFacilities.map((facility) => facility.id))

    if (filters.status && filters.status !== 'all') request = request.eq('status', filters.status)
    if (query) request = request.or(searchExpression(query))

    const start = (page - 1) * pageSize
    const { data, error, count } = await request
      .order('last_name', { ascending: true })
      .order('first_name', { ascending: true })
      .range(start, start + pageSize - 1)

    if (error) return serviceError('Patient records could not be loaded. Check your facility access and try again.')
    const facilityNames = new Map(facilities.map((facility) => [facility.id, facility.name]))
    const patients = ((data ?? []) as PatientRow[]).map((row) => mapPatient(row, facilityNames.get(row.facility_id) ?? 'Assigned facility'))

    return {
      data: { patients, total: count ?? 0, page, pageSize, facilities, isDemo: false },
      error: null,
    }
  } catch {
    return serviceError('Patient records could not be loaded.')
  }
}

export async function getRegistrationFacilities(): Promise<ServiceResult<RegistrationFacility[]>> {
  if (dataMode() !== 'supabase') {
    return serviceError('Demo mode is read-only. Patient registration is unavailable and no live database writes are made.', 'DEMO_READ_ONLY')
  }

  const actor = await getStaffActor()
  if (!actor.ok) return serviceError(actor.message)

  try {
    return await getPatientFacilities(actor.supabase, ['patients.register'])
  } catch {
    return serviceError('Authorized registration facilities could not be loaded.')
  }
}

export type CreatePatientOutcome =
  | { requiresDuplicateConfirmation: true }
  | { requiresDuplicateConfirmation: false; patientId: string; mrn: string | null; possibleDuplicate: boolean; warning?: string }

export async function createPatient(input: unknown): Promise<ServiceResult<CreatePatientOutcome>> {
  const parsed = PatientRegistrationSchema.safeParse(input)
  if (!parsed.success) {
    return validationError(parsed.error.issues[0]?.message ?? 'Patient information is invalid.')
  }
  if (dataMode() !== 'supabase') {
    return serviceError('Demo mode is read-only. No patient record was created.', 'DEMO_READ_ONLY')
  }

  const actor = await getStaffActor()
  if (!actor.ok) return serviceError(actor.message)

  try {
    const canRegister = await hasStaffPermission(actor.supabase, 'patients.register', parsed.data.facilityId)
    if (!canRegister) return serviceError('You do not have permission to register patients at this facility.')

    const firstName = parsed.data.firstName.trim()
    const lastName = parsed.data.lastName.trim()
    const patientPayload = {
      first_name: firstName,
      middle_name: parsed.data.middleName || null,
      last_name: lastName,
      date_of_birth: parsed.data.dateOfBirth || null,
      date_of_birth_estimated: parsed.data.dateOfBirthEstimated,
      gender: parsed.data.gender ?? 'Unknown',
      phone_primary: parsed.data.phonePrimary || null,
      phone_secondary: parsed.data.phoneSecondary || null,
      email: parsed.data.email || null,
      address_line_1: parsed.data.addressLine1 || null,
      address_line_2: parsed.data.addressLine2 || null,
      city: parsed.data.city || null,
      region: parsed.data.region || null,
      country: parsed.data.country,
      next_of_kin: parsed.data.nextOfKin ? {
        full_name: parsed.data.nextOfKin.fullName,
        relationship: parsed.data.nextOfKin.relationship || null,
        phone: parsed.data.nextOfKin.phone,
        address: null,
      } : null,
    }
    const emergencyContactPayload = parsed.data.emergencyContact ? {
      full_name: parsed.data.emergencyContact.fullName,
      relationship: parsed.data.emergencyContact.relationship || null,
      phone: parsed.data.emergencyContact.phone,
    } : null

    const { data: previousPatientId, error: retryLookupError } = await actor.supabase.rpc('get_patient_registration_result', {
      p_facility_id: parsed.data.facilityId,
      p_patient: patientPayload,
      p_emergency_contact: emergencyContactPayload,
      p_allergies: parsed.data.allergies,
      p_request_id: parsed.data.requestId,
    })
    if (retryLookupError) {
      if (retryLookupError.code === '22023') {
        return validationError('This request id was already used with different patient details. Restore the original details to retry, or start a new registration after reviewing possible duplicates.')
      }
      return serviceError('The registration retry could not be verified. No new patient was created.')
    }

    if (typeof previousPatientId === 'string') {
      const { data: savedPatient, error: readError } = await actor.supabase
        .from('patients')
        .select('mrn')
        .eq('id', previousPatientId)
        .maybeSingle()
      return {
        data: {
          requiresDuplicateConfirmation: false,
          patientId: previousPatientId,
          mrn: savedPatient?.mrn ?? null,
          possibleDuplicate: false,
          warning: readError || !savedPatient
            ? 'The patient was registered, but the medical record number could not be confirmed in this response. Open the patient profile before retrying.'
            : undefined,
        },
        error: null,
      }
    }

    if (parsed.data.nextOfKin) {
      const canManageContacts = await hasStaffPermission(actor.supabase, 'patients.contacts.manage', parsed.data.facilityId)
      if (!canManageContacts) return serviceError('You need patient contact-management permission to add next of kin during registration.')
    }
    if (parsed.data.allergies.length > 0) {
      const canRecordAllergies = await hasStaffPermission(actor.supabase, 'patients.allergies.record', parsed.data.facilityId)
      if (!canRecordAllergies) return serviceError('Your role cannot record allergy details during registration. No patient record was created.')
    }

    const { data: possibleMatches, error: duplicateError } = await actor.supabase
      .from('patients')
      .select('id')
      .eq('facility_id', parsed.data.facilityId)
      .ilike('first_name', firstName.replace(/[\\%_]/g, '\\$&'))
      .ilike('last_name', lastName.replace(/[\\%_]/g, '\\$&'))
      .limit(10)

    if (duplicateError) return serviceError('Duplicate checking could not be completed. No patient was registered.')
    const possibleDuplicate = (possibleMatches ?? []).length > 0
    if (possibleDuplicate && !parsed.data.confirmPossibleDuplicate) {
      return { data: { requiresDuplicateConfirmation: true }, error: null }
    }

    const { data: patientId, error: registrationError } = await actor.supabase.rpc('register_patient', {
      p_facility_id: parsed.data.facilityId,
      p_patient: patientPayload,
      p_emergency_contact: emergencyContactPayload,
      p_allergies: parsed.data.allergies,
      p_request_id: parsed.data.requestId,
    })

    if (registrationError || typeof patientId !== 'string') {
      return serviceError('Patient registration could not be completed. Check the details and your facility permissions before retrying.')
    }

    let warning: string | undefined
    const { data: savedPatient, error: readError } = await actor.supabase
      .from('patients')
      .select('mrn')
      .eq('id', patientId)
      .maybeSingle()
    if (readError || !savedPatient) {
      warning = [warning, 'The patient was registered, but the medical record number could not be confirmed in this response. Open the patient profile before retrying.']
        .filter(Boolean)
        .join(' ')
    }

    return {
      data: {
        requiresDuplicateConfirmation: false,
        patientId,
        mrn: savedPatient?.mrn ?? null,
        possibleDuplicate,
        warning,
      },
      error: null,
    }
  } catch {
    return serviceError('Patient registration could not be completed.')
  }
}

export async function getPatientProfile(id: string): Promise<ServiceResult<PatientProfile | null>> {
  if (dataMode() !== 'supabase') return backendNotReady('Patient profile')
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    return { data: null, error: null }
  }

  const actor = await getStaffActor()
  if (!actor.ok) return serviceError(actor.message)

  try {
    const { data: row, error: patientError } = await actor.supabase
      .from('patients')
      .select('id,facility_id,mrn,first_name,middle_name,last_name,date_of_birth,date_of_birth_estimated,gender,phone_primary,phone_secondary,email,address_line_1,address_line_2,city,region,country,status,created_at,updated_at')
      .eq('id', id)
      .maybeSingle()

    if (patientError) return serviceError('Patient record could not be loaded.')
    if (!row) return { data: null, error: null }
    const patientRow = row as PatientRow

    const [facilityResponse, canReadDemographics, canEditDemographics, canManageContacts,
      canReadIdentifiers, canManageIdentifiers, canReadAllergies, canManageAllergies, canReadAudit] = await Promise.all([
      actor.supabase.from('facilities').select('name').eq('id', patientRow.facility_id).maybeSingle(),
      hasStaffPermission(actor.supabase, 'patients.read_demographics', patientRow.facility_id),
      hasStaffPermission(actor.supabase, 'patients.update_demographics', patientRow.facility_id),
      hasStaffPermission(actor.supabase, 'patients.contacts.manage', patientRow.facility_id),
      hasStaffPermission(actor.supabase, 'patients.identifiers.read', patientRow.facility_id),
      hasStaffPermission(actor.supabase, 'patients.identifiers.manage', patientRow.facility_id),
      hasStaffPermission(actor.supabase, 'patients.allergies.read', patientRow.facility_id),
      hasStaffPermission(actor.supabase, 'patients.allergies.record', patientRow.facility_id),
      hasStaffPermission(actor.supabase, 'audit.read', patientRow.facility_id),
    ])

    const canReadContacts = canReadDemographics || canManageContacts
    const [contactResponse, identifierResponse, allergyResponse] = await Promise.all([
      canReadContacts
        ? actor.supabase.from('patient_contacts').select('id,contact_type,full_name,relationship,phone,address,is_primary').eq('patient_id', id).order('is_primary', { ascending: false })
        : Promise.resolve({ data: [], error: null }),
      canReadIdentifiers || canManageIdentifiers
        ? actor.supabase.from('patient_identifiers').select('id,identifier_type,identifier_value,issued_by').eq('patient_id', id)
        : Promise.resolve({ data: [], error: null }),
      canReadAllergies
        ? actor.supabase.from('patient_allergies').select('id,allergen,reaction,severity,status,recorded_at').eq('patient_id', id).order('recorded_at', { ascending: false })
        : Promise.resolve({ data: [], error: null }),
    ])

    if (contactResponse.error || identifierResponse.error || allergyResponse.error) {
      return serviceError('Patient contacts, identifiers, or allergy records could not be loaded.')
    }

    const contacts: PatientContact[] = (contactResponse.data ?? []).map((contact) => ({
      id: contact.id,
      contactType: contact.contact_type,
      fullName: contact.full_name,
      relationship: contact.relationship,
      phone: contact.phone,
      address: contact.address,
      isPrimary: contact.is_primary,
    }))
    const identifiers: PatientIdentifier[] = (identifierResponse.data ?? []).map((identifier) => ({
      id: identifier.id,
      identifierType: identifier.identifier_type,
      identifierValue: identifier.identifier_value,
      issuedBy: identifier.issued_by,
    }))
    const allergies: PatientAllergy[] = (allergyResponse.data ?? []).map((allergy) => ({
      id: allergy.id,
      allergen: allergy.allergen,
      reaction: allergy.reaction,
      severity: allergy.severity,
      status: allergy.status,
      recordedAt: formatTimestamp(allergy.recorded_at),
    }))

    const entityIds = [id, ...contacts.map((contact) => contact.id), ...identifiers.map((item) => item.id), ...allergies.map((item) => item.id)]
    let auditEvents: PatientAuditEvent[] = []
    if (canReadAudit && entityIds.length) {
      const { data: auditRows, error: auditError } = await actor.supabase
        .from('audit_logs')
        .select('id,actor_user_id,action,entity_type,entity_id,metadata,created_at')
        .in('entity_id', entityIds)
        .order('created_at', { ascending: false })
        .limit(50)
      if (auditError) return serviceError('Patient audit history could not be loaded.')
      auditEvents = (auditRows ?? []).map((event) => {
        const entityName = event.entity_type === 'patients' ? 'patient demographics'
          : event.entity_type === 'patient_contacts' ? 'patient contact'
            : event.entity_type === 'patient_identifiers' ? 'patient identifier'
              : event.entity_type === 'patient_allergies' ? 'allergy record' : 'patient record'
        const operation = event.action.charAt(0).toUpperCase() + event.action.slice(1)
        const fields = event.metadata && typeof event.metadata === 'object' && 'changed_fields' in event.metadata
          ? event.metadata.changed_fields
          : []
        return {
          id: event.id,
          summary: `${operation} ${entityName}`,
          occurredAt: formatTimestamp(event.created_at),
          actorLabel: event.actor_user_id === actor.userId ? 'You' : 'Authorized staff member',
          changedFields: Array.isArray(fields) ? fields.filter((field): field is string => typeof field === 'string').slice(0, 30) : [],
        }
      })
    }

    const facilityName = facilityResponse.data?.name ?? 'Assigned facility'
    const patient = mapPatient(patientRow, facilityName)
    const emergencyContact = contacts.find((contact) => contact.contactType === 'emergency') ?? contacts[0]
    patient.emergencyContact = emergencyContact ? `${emergencyContact.fullName} · ${emergencyContact.phone}` : ''
    patient.allergies = allergies.filter((allergy) => allergy.status === 'active').map((allergy) => allergy.allergen)

    return {
      data: {
        patient,
        facilityName,
        createdAt: formatTimestamp(patientRow.created_at),
        updatedAt: formatTimestamp(patientRow.updated_at),
        contacts,
        identifiers,
        allergies,
        auditEvents,
        permissions: {
          canEditDemographics,
          canReadContacts,
          canManageContacts,
          canReadIdentifiers: canReadIdentifiers || canManageIdentifiers,
          canManageIdentifiers,
          canReadAllergies,
          canManageAllergies,
          canReadAudit,
        },
      },
      error: null,
    }
  } catch {
    return serviceError('Patient profile could not be loaded.')
  }
}

async function getPatientFacility(
  supabase: ServerSupabaseClient,
  patientId: string,
): Promise<string | null> {
  const { data, error } = await supabase.from('patients').select('facility_id').eq('id', patientId).maybeSingle()
  return error ? null : data?.facility_id ?? null
}

export async function updatePatientDemographics(patientId: string, input: unknown): Promise<ServiceResult<null>> {
  const parsed = PatientDemographicsSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error.issues[0]?.message ?? 'Patient details are invalid.')
  if (dataMode() !== 'supabase') return serviceError('Demo mode is read-only. No patient details were changed.', 'DEMO_READ_ONLY')
  const actor = await getStaffActor()
  if (!actor.ok) return serviceError(actor.message)

  try {
    const facilityId = await getPatientFacility(actor.supabase, patientId)
    if (!facilityId || !await hasStaffPermission(actor.supabase, 'patients.update_demographics', facilityId)) {
      return serviceError('You do not have permission to update this patient at the selected facility.')
    }
    const changes = {
      first_name: parsed.data.firstName,
      middle_name: parsed.data.middleName ?? null,
      last_name: parsed.data.lastName,
      date_of_birth: parsed.data.dateOfBirth ?? null,
      date_of_birth_estimated: parsed.data.dateOfBirthEstimated,
      gender: parsed.data.gender ?? 'unknown',
      phone_primary: parsed.data.phonePrimary ?? null,
      phone_secondary: parsed.data.phoneSecondary ?? null,
      email: parsed.data.email ?? null,
      address_line_1: parsed.data.addressLine1 ?? null,
      address_line_2: parsed.data.addressLine2 ?? null,
      city: parsed.data.city ?? null,
      region: parsed.data.region ?? null,
      country: parsed.data.country,
    }
    const { error } = await actor.supabase.rpc('update_patient_demographics', {
      p_patient_id: patientId,
      p_changes: changes,
    })
    return error ? serviceError('Patient demographic changes could not be saved.') : { data: null, error: null }
  } catch {
    return serviceError('Patient demographic changes could not be saved.')
  }
}

export async function savePatientContact(input: unknown): Promise<ServiceResult<null>> {
  const parsed = PatientContactSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error.issues[0]?.message ?? 'Contact details are invalid.')
  if (dataMode() !== 'supabase') return serviceError('Demo mode is read-only. No patient contact was changed.', 'DEMO_READ_ONLY')
  const actor = await getStaffActor()
  if (!actor.ok) return serviceError(actor.message)

  try {
    const facilityId = await getPatientFacility(actor.supabase, parsed.data.patientId)
    if (!facilityId || !await hasStaffPermission(actor.supabase, 'patients.contacts.manage', facilityId)) {
      return serviceError('You do not have permission to manage contacts for this patient.')
    }
    const { error } = await actor.supabase.rpc('save_patient_contact', {
      p_patient_id: parsed.data.patientId,
      p_contact_id: parsed.data.contactId ?? null,
      p_contact_type: parsed.data.contactType,
      p_full_name: parsed.data.fullName,
      p_relationship: parsed.data.relationship ?? null,
      p_phone: parsed.data.phone,
      p_address: parsed.data.address ?? null,
      p_is_primary: parsed.data.isPrimary,
    })
    return error ? serviceError('Patient contact changes could not be saved.') : { data: null, error: null }
  } catch {
    return serviceError('Patient contact changes could not be saved.')
  }
}

export async function savePatientIdentifier(input: unknown): Promise<ServiceResult<null>> {
  const parsed = PatientIdentifierSchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error.issues[0]?.message ?? 'Identifier details are invalid.')
  if (dataMode() !== 'supabase') return serviceError('Demo mode is read-only. No patient identifier was changed.', 'DEMO_READ_ONLY')
  const actor = await getStaffActor()
  if (!actor.ok) return serviceError(actor.message)

  try {
    const facilityId = await getPatientFacility(actor.supabase, parsed.data.patientId)
    if (!facilityId || !await hasStaffPermission(actor.supabase, 'patients.identifiers.manage', facilityId)) {
      return serviceError('You do not have permission to manage identifiers for this patient.')
    }
    const { error } = await actor.supabase.rpc('save_patient_identifier', {
      p_patient_id: parsed.data.patientId,
      p_identifier_id: parsed.data.identifierId ?? null,
      p_identifier_type: parsed.data.identifierType,
      p_identifier_value: parsed.data.identifierValue,
      p_issued_by: parsed.data.issuedBy ?? null,
    })
    return error ? serviceError('Patient identifier changes could not be saved.') : { data: null, error: null }
  } catch {
    return serviceError('Patient identifier changes could not be saved.')
  }
}

export async function savePatientAllergy(input: unknown): Promise<ServiceResult<null>> {
  const parsed = PatientAllergySchema.safeParse(input)
  if (!parsed.success) return validationError(parsed.error.issues[0]?.message ?? 'Allergy details are invalid.')
  if (dataMode() !== 'supabase') return serviceError('Demo mode is read-only. No allergy record was changed.', 'DEMO_READ_ONLY')
  const actor = await getStaffActor()
  if (!actor.ok) return serviceError(actor.message)

  try {
    const facilityId = await getPatientFacility(actor.supabase, parsed.data.patientId)
    if (!facilityId || !await hasStaffPermission(actor.supabase, 'patients.allergies.record', facilityId)) {
      return serviceError('You do not have permission to manage allergy records for this patient.')
    }
    const { error } = await actor.supabase.rpc('save_patient_allergy', {
      p_patient_id: parsed.data.patientId,
      p_allergy_id: parsed.data.allergyId ?? null,
      p_allergen: parsed.data.allergen,
      p_reaction: parsed.data.reaction ?? null,
      p_severity: parsed.data.severity,
      p_status: parsed.data.status,
    })
    return error ? serviceError('Patient allergy changes could not be saved.') : { data: null, error: null }
  } catch {
    return serviceError('Patient allergy changes could not be saved.')
  }
}

export type { PatientInsert }
