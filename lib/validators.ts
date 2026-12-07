import { z } from 'zod'

export const PatientInsertSchema = z.object({
  facilityId: z.string().uuid(),
  firstName: z.string().trim().min(1).max(100),
  middleName: z.string().trim().max(100).nullable().optional(),
  lastName: z.string().trim().min(1).max(100),
  dateOfBirth: z.string().date().nullable().optional(),
  dateOfBirthEstimated: z.boolean().default(false),
  gender: z.enum(['Male', 'Female', 'Other']).nullable().optional(),
  phonePrimary: z.string().trim().max(40).nullable().optional(),
  phoneSecondary: z.string().trim().max(40).nullable().optional(),
  email: z.string().trim().max(254).email().nullable().optional(),
  addressLine1: z.string().trim().max(200).nullable().optional(),
  addressLine2: z.string().trim().max(200).nullable().optional(),
  city: z.string().trim().max(120).nullable().optional(),
  region: z.string().trim().max(120).nullable().optional(),
  country: z.string().trim().min(1).max(100).default('Sierra Leone'),
  status: z.enum(['active', 'admitted', 'discharged', 'inactive']).default('active'),
}).strict()

export const AppointmentInsertSchema = z.object({
  patientId: z.string().uuid(),
  facilityId: z.string().uuid(),
  departmentId: z.string().uuid(),
  staffId: z.string().uuid().nullable().optional(),
  scheduledAt: z.string().datetime(),
  status: z.enum(['scheduled', 'checked-in', 'completed', 'cancelled']).default('scheduled'),
})

export const AppointmentCreateSchema = z.object({
  requestId: z.string().uuid(),
  facilityId: z.string().uuid(),
  patientId: z.string().uuid(),
  departmentId: z.string().uuid(),
  staffId: z.string().uuid().nullable(),
  scheduledAt: z.string().datetime(),
  appointmentType: z.enum(['consultation', 'follow_up', 'new_patient', 'procedure', 'telemedicine', 'walk_in']),
}).strict()

export const AppointmentRescheduleSchema = z.object({
  appointmentId: z.string().uuid(),
  facilityId: z.string().uuid(),
  scheduledAt: z.string().datetime(),
}).strict()

export const AppointmentActionSchema = z.object({
  appointmentId: z.string().uuid(),
  facilityId: z.string().uuid(),
}).strict()

export const QueueUpdateSchema = z.object({
  queueEntryId: z.string().uuid(),
  facilityId: z.string().uuid(),
  status: z.enum(['in_consultation', 'completed', 'cancelled', 'no_show']).nullable().optional(),
  priority: z.enum(['normal', 'urgent', 'emergency']).nullable().optional(),
}).strict().refine((value) => value.status != null || value.priority != null, {
  message: 'Choose a queue status or priority update.',
})

export const EncounterInsertSchema = z.object({
  patientId: z.string().uuid(),
  facilityId: z.string().uuid(),
  appointmentId: z.string().uuid().nullable().optional(),
  departmentId: z.string().uuid().nullable().optional(),
  staffId: z.string().uuid().nullable().optional(),
  encounterType: z.enum(['consultation', 'follow-up', 'emergency', 'inpatient']),
  status: z.enum(['open', 'draft', 'completed', 'cancelled']).default('open'),
})

export const StartEncounterSchema = z.object({
  facilityId: z.string().uuid(),
  appointmentId: z.string().uuid(),
  queueEntryId: z.string().uuid().nullable().optional(),
}).strict()

const vitalField = (minimum: number, maximum: number) =>
  z.number().finite().min(minimum).max(maximum).nullable().optional()

export const EncounterAssessmentSchema = z.object({
  encounterId: z.string().uuid(),
  facilityId: z.string().uuid(),
  systolicBloodPressure: vitalField(40, 300),
  diastolicBloodPressure: vitalField(20, 200),
  temperatureCelsius: vitalField(25, 45),
  pulseBpm: vitalField(20, 300),
  respiratoryRateBpm: vitalField(5, 80),
  oxygenSaturationPercent: vitalField(0, 100),
  weightKg: vitalField(0.2, 500),
  heightCm: vitalField(20, 250),
  painScore: z.number().int().min(0).max(10).nullable().optional(),
  presentingComplaint: z.string().trim().max(2000).optional(),
  nursingObservations: z.string().trim().max(5000).optional(),
}).strict().refine((value) => Object.entries(value).some(([key, field]) =>
  key !== 'encounterId' && key !== 'facilityId' && field !== undefined && field !== null && field !== ''), {
  message: 'Record at least one vital sign, complaint, or observation.',
})

export const ClinicalNoteSchema = z.object({
  encounterId: z.string().uuid(),
  facilityId: z.string().uuid(),
  historyOfPresentIllness: z.string().trim().max(5000).optional(),
  medicalHistory: z.string().trim().max(5000).optional(),
  surgicalHistory: z.string().trim().max(5000).optional(),
  clinicalExamination: z.string().trim().max(5000).optional(),
  clinicalFindings: z.string().trim().max(5000).optional(),
  diagnosis: z.string().trim().max(1000).optional(),
  differentialDiagnosis: z.string().trim().max(2000).optional(),
  treatmentPlan: z.string().trim().max(5000).optional(),
  clinicalNotes: z.string().trim().max(10000).optional(),
  followUpInstructions: z.string().trim().max(3000).optional(),
}).strict().refine((value) => Object.entries(value).some(([key, field]) =>
  key !== 'encounterId' && key !== 'facilityId' && field !== undefined && field !== ''), {
  message: 'Add clinical content before saving a draft.',
})

const orderCommonSchema = z.object({
  encounterId: z.string().uuid(),
  facilityId: z.string().uuid(),
  orderName: z.string().trim().min(1).max(160),
})

export const EncounterOrderSchema = z.discriminatedUnion('orderType', [
  orderCommonSchema.extend({
    orderType: z.literal('lab_test'),
    details: z.object({
      testCode: z.string().trim().min(1).max(80),
      priority: z.enum(['routine', 'urgent']).default('routine'),
      instructions: z.string().trim().max(1000).optional(),
    }).strict(),
  }).strict(),
  orderCommonSchema.extend({
    orderType: z.literal('medication'),
    details: z.object({
      medicineName: z.string().trim().min(1).max(160),
      strength: z.string().trim().max(80).optional(),
      dose: z.string().trim().min(1).max(120),
      route: z.string().trim().min(1).max(80),
      frequency: z.string().trim().min(1).max(120),
      duration: z.string().trim().max(120).optional(),
      instructions: z.string().trim().max(1000).optional(),
    }).strict(),
  }).strict(),
  orderCommonSchema.extend({
    orderType: z.literal('referral'),
    details: z.object({
      service: z.string().trim().min(1).max(160),
      reason: z.string().trim().min(1).max(1000),
    }).strict(),
  }).strict(),
  orderCommonSchema.extend({
    orderType: z.literal('follow_up'),
    details: z.object({
      recommendedDate: z.string().date().nullable().optional(),
      instructions: z.string().trim().max(1000).optional(),
    }).strict(),
  }).strict(),
])

export const EncounterWorkspaceQuerySchema = z.object({
  facilityId: z.string().uuid().optional(),
  date: z.string().date().optional(),
  appointmentId: z.string().uuid().optional(),
  queueEntryId: z.string().uuid().optional(),
  encounterId: z.string().uuid().optional(),
}).strict().refine((value) => Number(Boolean(value.appointmentId)) + Number(Boolean(value.queueEntryId)) + Number(Boolean(value.encounterId)) <= 1, {
  message: 'Select one appointment, queue entry, or encounter.',
})

export const EncounterIdActionSchema = z.object({
  encounterId: z.string().uuid(),
  facilityId: z.string().uuid(),
}).strict()

export const EncounterCancellationSchema = EncounterIdActionSchema.extend({
  reason: z.string().trim().min(5).max(1000),
}).strict()

export const EncounterAddendumSchema = EncounterIdActionSchema.extend({
  content: z.string().trim().min(1).max(5000),
}).strict()

export const PrescriptionInsertSchema = z.object({
  encounterId: z.string().uuid(),
  patientId: z.string().uuid(),
  prescribedByStaffId: z.string().uuid(),
  status: z.enum(['draft', 'active', 'dispensed', 'cancelled']).default('draft'),
})

export const InvoiceInsertSchema = z.object({
  patientId: z.string().uuid(),
  encounterId: z.string().uuid().nullable().optional(),
  amountDue: z.number().min(0),
  amountPaid: z.number().min(0).default(0),
  currency: z.literal('SLE').default('SLE'),
  status: z.enum(['draft', 'issued', 'partially-paid', 'paid', 'void']).default('draft'),
})

export const PaymentInsertSchema = z.object({
  invoiceId: z.string().uuid(),
  amount: z.number().min(0),
  method: z.enum(['cash', 'orange-money', 'afrimoney', 'vult', 'bank-transfer', 'insurance', 'corporate-account']),
  reference: z.string().nullable().optional(),
})

export const PatientDemographicsSchema = PatientInsertSchema.omit({ facilityId: true, status: true }).strict()

export const PatientContactSchema = z.object({
  patientId: z.string().uuid(),
  contactId: z.string().uuid().nullable().optional(),
  contactType: z.enum(['emergency', 'next_of_kin', 'guardian', 'other']),
  fullName: z.string().trim().min(1).max(160),
  relationship: z.string().trim().max(100).nullable().optional(),
  phone: z.string().trim().min(1).max(40),
  address: z.string().trim().max(500).nullable().optional(),
  isPrimary: z.boolean().default(false),
}).strict()

export const PatientIdentifierSchema = z.object({
  patientId: z.string().uuid(),
  identifierId: z.string().uuid().nullable().optional(),
  identifierType: z.enum(['national_id', 'passport', 'insurance', 'legacy_folder', 'other']),
  identifierValue: z.string().trim().min(1).max(160),
  issuedBy: z.string().trim().max(120).nullable().optional(),
}).strict()

export const PatientAllergySchema = z.object({
  patientId: z.string().uuid(),
  allergyId: z.string().uuid().nullable().optional(),
  allergen: z.string().trim().min(1).max(160),
  reaction: z.string().trim().max(500).nullable().optional(),
  severity: z.enum(['mild', 'moderate', 'severe', 'unknown']).default('unknown'),
  status: z.enum(['active', 'resolved', 'entered_in_error']).default('active'),
}).strict()

export const PatientRegistrationSchema = PatientInsertSchema.extend({
  requestId: z.string().uuid(),
  confirmPossibleDuplicate: z.boolean().default(false),
  allergies: z.array(z.string().trim().min(1).max(160)).max(20).default([]),
  emergencyContact: z.object({
    fullName: z.string().trim().min(1).max(160),
    relationship: z.string().trim().max(100).nullable().optional(),
    phone: z.string().trim().min(1).max(40),
  }).strict().optional(),
  nextOfKin: z.object({
    fullName: z.string().trim().min(1).max(160),
    relationship: z.string().trim().max(100).nullable().optional(),
    phone: z.string().trim().min(1).max(40),
  }).strict().optional(),
}).strict()

export type PatientContactInput = z.infer<typeof PatientContactSchema>
export type PatientIdentifierInput = z.infer<typeof PatientIdentifierSchema>
export type PatientAllergyInput = z.infer<typeof PatientAllergySchema>
export type PatientRegistrationInput = z.infer<typeof PatientRegistrationSchema>

export const StaffCreateSchema = z.object({
  employeeNumber: z.string().trim().min(1).max(50),
  firstName: z.string().trim().min(1).max(100),
  middleName: z.string().trim().max(100).nullable().optional(),
  lastName: z.string().trim().min(1).max(100),
  phone: z.string().trim().max(40).nullable().optional(),
  email: z.string().email(),
  departmentId: z.string().uuid().nullable().optional(),
  jobTitle: z.string().trim().max(120).nullable().optional(),
  professionalLicenseNumber: z.string().trim().max(100).nullable().optional(),
})

export const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
})

export const PasswordResetRequestSchema = z.object({ email: z.string().email() })

export const PasswordResetSchema = z.object({
  password: z.string().min(12).max(128),
  confirmPassword: z.string().min(12).max(128),
}).refine((values) => values.password === values.confirmPassword, {
  message: 'Passwords do not match.',
  path: ['confirmPassword'],
})

export type PatientInsert = z.infer<typeof PatientInsertSchema>
export type PatientDemographics = z.infer<typeof PatientDemographicsSchema>
export type StaffCreate = z.infer<typeof StaffCreateSchema>
export type LoginInput = z.infer<typeof LoginSchema>
export type PasswordResetRequest = z.infer<typeof PasswordResetRequestSchema>
export type PasswordReset = z.infer<typeof PasswordResetSchema>
export type AppointmentInsert = z.infer<typeof AppointmentInsertSchema>
export type AppointmentCreate = z.infer<typeof AppointmentCreateSchema>
export type AppointmentReschedule = z.infer<typeof AppointmentRescheduleSchema>
export type AppointmentAction = z.infer<typeof AppointmentActionSchema>
export type QueueUpdate = z.infer<typeof QueueUpdateSchema>
export type EncounterInsert = z.infer<typeof EncounterInsertSchema>
export type PrescriptionInsert = z.infer<typeof PrescriptionInsertSchema>
export type InvoiceInsert = z.infer<typeof InvoiceInsertSchema>
export type PaymentInsert = z.infer<typeof PaymentInsertSchema>
