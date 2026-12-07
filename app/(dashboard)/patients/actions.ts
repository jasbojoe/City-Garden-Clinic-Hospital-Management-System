'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'

import {
  createPatient,
  getPatients,
  savePatientAllergy,
  savePatientContact,
  savePatientIdentifier,
  updatePatientDemographics,
  type PatientSearch,
} from '@/lib/services/patients'
import {
  PatientAllergySchema,
  PatientContactSchema,
  PatientDemographicsSchema,
  PatientIdentifierSchema,
  PatientRegistrationSchema,
} from '@/lib/validators'

const PatientSearchSchema = z.object({
  query: z.string().trim().max(100).optional(),
  status: z.enum(['active', 'admitted', 'discharged', 'inactive', 'all']).optional(),
  facilityId: z.union([z.string().uuid(), z.literal('all')]).optional(),
  page: z.number().int().min(1).max(100000).optional(),
  pageSize: z.number().int().min(1).max(50).optional(),
}).strict()

export type PatientMutationResult = { ok: true; message: string } | { ok: false; message: string }

export type PatientRegistrationResult =
  | { ok: true; patientId: string; mrn: string | null; possibleDuplicate: boolean; warning?: string }
  | { ok: false; needsDuplicateConfirmation: true; message: string }
  | { ok: false; message: string }

export async function searchPatientsAction(input: unknown) {
  const parsed = PatientSearchSchema.safeParse(input)
  if (!parsed.success) return { data: null, error: 'Search filters are invalid.' }

  const result = await getPatients(parsed.data as PatientSearch)
  return result.error
    ? { data: null, error: result.error.message }
    : { data: result.data, error: null }
}

export async function registerPatientAction(input: unknown): Promise<PatientRegistrationResult> {
  const parsed = PatientRegistrationSchema.safeParse(input)
  if (!parsed.success) return { ok: false, message: 'Check the patient details and try again.' }

  const result = await createPatient(parsed.data)
  if (result.error) return { ok: false, message: result.error.message }
  if (result.data.requiresDuplicateConfirmation) {
    return {
      ok: false,
      needsDuplicateConfirmation: true,
      message: 'A patient with the same name may already be registered at this facility. Confirm you checked for a duplicate before continuing.',
    }
  }

  revalidatePath('/patients')
  revalidatePath(`/patients/${result.data.patientId}`)
  return {
    ok: true,
    patientId: result.data.patientId,
    mrn: result.data.mrn,
    possibleDuplicate: result.data.possibleDuplicate,
    warning: result.data.warning,
  }
}

export async function updatePatientDemographicsAction(input: unknown): Promise<PatientMutationResult> {
  const parsed = PatientDemographicsSchema.extend({ patientId: z.string().uuid() }).strict().safeParse(input)
  if (!parsed.success) return { ok: false, message: 'Check the demographic details and try again.' }
  const { patientId, ...changes } = parsed.data
  const result = await updatePatientDemographics(patientId, changes)
  if (result.error) return { ok: false, message: result.error.message }
  revalidatePath(`/patients/${patientId}`)
  revalidatePath(`/patients/${patientId}/edit`)
  revalidatePath('/patients')
  return { ok: true, message: 'Patient demographics updated.' }
}

export async function savePatientContactAction(input: unknown): Promise<PatientMutationResult> {
  const parsed = PatientContactSchema.safeParse(input)
  if (!parsed.success) return { ok: false, message: 'Check the contact details and try again.' }
  const result = await savePatientContact(parsed.data)
  if (result.error) return { ok: false, message: result.error.message }
  revalidatePath(`/patients/${parsed.data.patientId}`)
  return { ok: true, message: 'Patient contact saved.' }
}

export async function savePatientIdentifierAction(input: unknown): Promise<PatientMutationResult> {
  const parsed = PatientIdentifierSchema.safeParse(input)
  if (!parsed.success) return { ok: false, message: 'Check the identifier details and try again.' }
  const result = await savePatientIdentifier(parsed.data)
  if (result.error) return { ok: false, message: result.error.message }
  revalidatePath(`/patients/${parsed.data.patientId}`)
  return { ok: true, message: 'Patient identifier saved.' }
}

export async function savePatientAllergyAction(input: unknown): Promise<PatientMutationResult> {
  const parsed = PatientAllergySchema.safeParse(input)
  if (!parsed.success) return { ok: false, message: 'Check the allergy details and try again.' }
  const result = await savePatientAllergy(parsed.data)
  if (result.error) return { ok: false, message: result.error.message }
  revalidatePath(`/patients/${parsed.data.patientId}`)
  return { ok: true, message: 'Patient allergy record saved.' }
}
