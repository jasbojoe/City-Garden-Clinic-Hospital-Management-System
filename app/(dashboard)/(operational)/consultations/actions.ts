'use server'

import { revalidatePath } from 'next/cache'

import {
  beginClinicalEncounter,
  cancelClinicalEncounter,
  createClinicalAddendum,
  createEncounterOrder,
  finalizeClinicalEncounter,
  saveClinicalNote,
  saveEncounterAssessment,
  startClinicalEncounter,
} from '@/lib/services/encounters'

export type ClinicalActionResult =
  | { ok: true; id: string; message: string }
  | { ok: false; message: string }

async function completeMutation(
  operation: () => ReturnType<typeof startClinicalEncounter>,
  successMessage: string,
): Promise<ClinicalActionResult> {
  const result = await operation()
  if (result.error) return { ok: false, message: result.error.message }
  revalidatePath('/consultations')
  revalidatePath('/appointments')
  revalidatePath('/queue')
  revalidatePath('/patients')
  return { ok: true, id: result.data.id, message: successMessage }
}

export async function startClinicalEncounterAction(input: unknown) {
  return completeMutation(() => startClinicalEncounter(input), 'Encounter started and placed in the waiting stage.')
}

export async function beginClinicalEncounterAction(input: unknown) {
  return completeMutation(() => beginClinicalEncounter(input), 'Consultation started.')
}

export async function saveEncounterAssessmentAction(input: unknown) {
  return completeMutation(() => saveEncounterAssessment(input), 'Nursing assessment saved.')
}

export async function saveClinicalNoteAction(input: unknown) {
  return completeMutation(() => saveClinicalNote(input), 'Consultation draft saved as an auditable revision.')
}

export async function createEncounterOrderAction(input: unknown) {
  return completeMutation(() => createEncounterOrder(input), 'Clinical order recorded for downstream workflow.')
}

export async function finalizeClinicalEncounterAction(input: unknown) {
  return completeMutation(() => finalizeClinicalEncounter(input), 'Encounter finalized. Appointment and queue states were updated.')
}

export async function cancelClinicalEncounterAction(input: unknown) {
  return completeMutation(() => cancelClinicalEncounter(input), 'Encounter and linked visit cancelled.')
}

export async function createClinicalAddendumAction(input: unknown) {
  return completeMutation(() => createClinicalAddendum(input), 'Clinical addendum appended to the finalized record.')
}
