'use server'

import { revalidatePath } from 'next/cache'

import {
  cancelScheduledAppointment,
  checkInScheduledAppointment,
  createScheduledAppointment,
  rescheduleAppointment,
  updateQueueEntry,
} from '@/lib/services/scheduling'

export type SchedulingActionResult =
  | { ok: true; id: string; message: string }
  | { ok: false; message: string }

export async function createAppointmentAction(input: unknown): Promise<SchedulingActionResult> {
  const result = await createScheduledAppointment(input)
  if (result.error) return { ok: false, message: result.error.message }
  revalidatePath('/appointments')
  revalidatePath('/queue')
  return { ok: true, id: result.data.id, message: 'Appointment scheduled.' }
}

export async function rescheduleAppointmentAction(input: unknown): Promise<SchedulingActionResult> {
  const result = await rescheduleAppointment(input)
  if (result.error) return { ok: false, message: result.error.message }
  revalidatePath('/appointments')
  return { ok: true, id: result.data.id, message: 'Appointment rescheduled.' }
}

export async function cancelAppointmentAction(input: unknown): Promise<SchedulingActionResult> {
  const result = await cancelScheduledAppointment(input)
  if (result.error) return { ok: false, message: result.error.message }
  revalidatePath('/appointments')
  return { ok: true, id: result.data.id, message: 'Appointment cancelled.' }
}

export async function checkInAppointmentAction(input: unknown): Promise<SchedulingActionResult> {
  const result = await checkInScheduledAppointment(input)
  if (result.error) return { ok: false, message: result.error.message }
  revalidatePath('/appointments')
  revalidatePath('/queue')
  return { ok: true, id: result.data.id, message: 'Patient checked in and added to the outpatient queue.' }
}

export async function updateQueueEntryAction(input: unknown): Promise<SchedulingActionResult> {
  const result = await updateQueueEntry(input)
  if (result.error) return { ok: false, message: result.error.message }
  revalidatePath('/appointments')
  revalidatePath('/queue')
  return { ok: true, id: result.data.id, message: 'Queue updated.' }
}
