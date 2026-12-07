"use client"

import { useTransition, type FormEvent } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"

import {
  savePatientAllergyAction,
  savePatientContactAction,
  savePatientIdentifierAction,
} from "@/app/(dashboard)/patients/actions"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import type {
  PatientAllergy,
  PatientContact,
  PatientIdentifier,
  PatientProfile,
} from "@/lib/services/patients"

type MutationAction = (input: unknown) => Promise<{ ok: boolean; message: string }>

export function PatientRecordManagement({ profile }: { profile: PatientProfile }) {
  const { permissions } = profile
  const hasAnyAccess = permissions.canReadContacts || permissions.canManageContacts ||
    permissions.canReadIdentifiers || permissions.canManageIdentifiers ||
    permissions.canReadAllergies || permissions.canManageAllergies

  if (!hasAnyAccess) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Additional patient records</CardTitle>
          <CardDescription>Your role does not have access to manage contacts, identifiers, or allergy details.</CardDescription>
        </CardHeader>
      </Card>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      {permissions.canReadContacts || permissions.canManageContacts ? (
        <Card>
          <CardHeader>
            <CardTitle>Emergency contacts &amp; next of kin</CardTitle>
            <CardDescription>Contact details are scoped to this patient and facility.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {permissions.canReadContacts && profile.contacts.length === 0 ? (
              <p className="text-sm text-muted-foreground">No contact records are on file.</p>
            ) : null}
            {permissions.canReadContacts ? profile.contacts.map((contact) => (
              <ContactForm key={contact.id} patientId={profile.patient.id} contact={contact} editable={permissions.canManageContacts} />
            )) : null}
            {permissions.canManageContacts ? (
              <ContactForm patientId={profile.patient.id} editable />
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {permissions.canReadIdentifiers || permissions.canManageIdentifiers ? (
        <Card>
          <CardHeader>
            <CardTitle>Patient identifiers</CardTitle>
            <CardDescription>External identifiers do not replace the hospital medical record number.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {permissions.canReadIdentifiers && profile.identifiers.length === 0 ? (
              <p className="text-sm text-muted-foreground">No additional identifiers are on file.</p>
            ) : null}
            {permissions.canReadIdentifiers ? profile.identifiers.map((identifier) => (
              <IdentifierForm key={identifier.id} patientId={profile.patient.id} identifier={identifier} editable={permissions.canManageIdentifiers} />
            )) : null}
            {permissions.canManageIdentifiers ? (
              <IdentifierForm patientId={profile.patient.id} editable />
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {permissions.canReadAllergies || permissions.canManageAllergies ? (
        <Card>
          <CardHeader>
            <CardTitle>Allergy records</CardTitle>
            <CardDescription>Changes are recorded through the patient-management RPC and database audit trigger.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {permissions.canReadAllergies && profile.allergies.length === 0 ? (
              <p className="text-sm text-muted-foreground">No allergy records are on file.</p>
            ) : null}
            {permissions.canReadAllergies ? profile.allergies.map((allergy) => (
              <AllergyForm key={allergy.id} patientId={profile.patient.id} allergy={allergy} editable={permissions.canManageAllergies} />
            )) : null}
            {permissions.canManageAllergies ? (
              <AllergyForm patientId={profile.patient.id} editable />
            ) : null}
          </CardContent>
        </Card>
      ) : null}
    </div>
  )
}

function useMutation(action: MutationAction) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()

  function submit(input: unknown) {
    startTransition(async () => {
      try {
        const result = await action(input)
        if (!result.ok) {
          toast.error("Patient record was not saved", { description: result.message })
          return
        }
        toast.success(result.message)
        router.refresh()
      } catch {
        toast.error("Patient record was not saved", { description: "The request could not be completed. Please retry." })
      }
    })
  }

  return { isPending, submit }
}

function ContactForm({ patientId, contact, editable }: { patientId: string; contact?: PatientContact; editable: boolean }) {
  const { isPending, submit } = useMutation(savePatientContactAction)
  const suffix = contact?.id ?? "new"

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!editable) return
    const form = new FormData(event.currentTarget)
    submit({
      patientId,
      contactId: String(form.get("contactId") ?? "") || null,
      contactType: String(form.get("contactType") ?? "emergency"),
      fullName: String(form.get("fullName") ?? ""),
      relationship: String(form.get("relationship") ?? ""),
      phone: String(form.get("phone") ?? ""),
      address: String(form.get("address") ?? ""),
      isPrimary: String(form.get("isPrimary") ?? "false") === "true",
    })
  }

  return (
    <form onSubmit={handleSubmit} className="rounded-lg border p-4">
      <input type="hidden" name="contactId" value={contact?.id ?? ""} />
      <input type="hidden" name="isPrimary" value={String(contact?.isPrimary ?? false)} />
      <FieldGroup>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor={`contact-name-${suffix}`}>Full name</FieldLabel>
            <Input id={`contact-name-${suffix}`} name="fullName" defaultValue={contact?.fullName ?? ""} maxLength={160} required disabled={!editable || isPending} />
          </Field>
          <Field>
            <FieldLabel htmlFor={`contact-type-${suffix}`}>Contact type</FieldLabel>
            <select id={`contact-type-${suffix}`} name="contactType" defaultValue={contact?.contactType ?? "emergency"} disabled={!editable || isPending} className="h-9 rounded-md border border-input bg-background px-3 text-sm text-foreground">
              <option value="emergency">Emergency contact</option>
              <option value="next_of_kin">Next of kin</option>
              <option value="guardian">Guardian</option>
              <option value="other">Other</option>
            </select>
          </Field>
          <Field>
            <FieldLabel htmlFor={`contact-relationship-${suffix}`}>Relationship</FieldLabel>
            <Input id={`contact-relationship-${suffix}`} name="relationship" defaultValue={contact?.relationship ?? ""} maxLength={100} disabled={!editable || isPending} />
          </Field>
          <Field>
            <FieldLabel htmlFor={`contact-phone-${suffix}`}>Phone number</FieldLabel>
            <Input id={`contact-phone-${suffix}`} name="phone" type="tel" defaultValue={contact?.phone ?? ""} maxLength={40} required disabled={!editable || isPending} />
          </Field>
        </div>
        <Field>
          <FieldLabel htmlFor={`contact-address-${suffix}`}>Address</FieldLabel>
          <Textarea id={`contact-address-${suffix}`} name="address" defaultValue={contact?.address ?? ""} maxLength={500} rows={2} disabled={!editable || isPending} />
        </Field>
      </FieldGroup>
      {editable ? <Button type="submit" className="mt-4" disabled={isPending}>{isPending ? "Saving…" : contact ? "Save contact" : "Add contact"}</Button> : null}
    </form>
  )
}

function IdentifierForm({ patientId, identifier, editable }: { patientId: string; identifier?: PatientIdentifier; editable: boolean }) {
  const { isPending, submit } = useMutation(savePatientIdentifierAction)
  const suffix = identifier?.id ?? "new"

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!editable) return
    const form = new FormData(event.currentTarget)
    submit({
      patientId,
      identifierId: String(form.get("identifierId") ?? "") || null,
      identifierType: String(form.get("identifierType") ?? "other"),
      identifierValue: String(form.get("identifierValue") ?? ""),
      issuedBy: String(form.get("issuedBy") ?? ""),
    })
  }

  return (
    <form onSubmit={handleSubmit} className="rounded-lg border p-4">
      <input type="hidden" name="identifierId" value={identifier?.id ?? ""} />
      <FieldGroup>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field>
            <FieldLabel htmlFor={`identifier-type-${suffix}`}>Identifier type</FieldLabel>
            <select id={`identifier-type-${suffix}`} name="identifierType" defaultValue={identifier?.identifierType ?? "national_id"} disabled={!editable || isPending} className="h-9 rounded-md border border-input bg-background px-3 text-sm text-foreground">
              <option value="national_id">National ID</option>
              <option value="passport">Passport</option>
              <option value="insurance">Insurance</option>
              <option value="legacy_folder">Legacy folder</option>
              <option value="other">Other</option>
            </select>
          </Field>
          <Field>
            <FieldLabel htmlFor={`identifier-value-${suffix}`}>Identifier value</FieldLabel>
            <Input id={`identifier-value-${suffix}`} name="identifierValue" defaultValue={identifier?.identifierValue ?? ""} maxLength={160} required disabled={!editable || isPending} />
          </Field>
          <Field>
            <FieldLabel htmlFor={`identifier-issued-${suffix}`}>Issued by</FieldLabel>
            <Input id={`identifier-issued-${suffix}`} name="issuedBy" defaultValue={identifier?.issuedBy ?? ""} maxLength={120} disabled={!editable || isPending} />
          </Field>
        </div>
      </FieldGroup>
      {editable ? <Button type="submit" className="mt-4" disabled={isPending}>{isPending ? "Saving…" : identifier ? "Save identifier" : "Add identifier"}</Button> : null}
    </form>
  )
}

function AllergyForm({ patientId, allergy, editable }: { patientId: string; allergy?: PatientAllergy; editable: boolean }) {
  const { isPending, submit } = useMutation(savePatientAllergyAction)
  const suffix = allergy?.id ?? "new"

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!editable) return
    const form = new FormData(event.currentTarget)
    submit({
      patientId,
      allergyId: String(form.get("allergyId") ?? "") || null,
      allergen: String(form.get("allergen") ?? ""),
      reaction: String(form.get("reaction") ?? ""),
      severity: String(form.get("severity") ?? "unknown"),
      status: String(form.get("status") ?? "active"),
    })
  }

  return (
    <form onSubmit={handleSubmit} className="rounded-lg border p-4">
      <input type="hidden" name="allergyId" value={allergy?.id ?? ""} />
      <FieldGroup>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field>
            <FieldLabel htmlFor={`allergen-${suffix}`}>Allergen</FieldLabel>
            <Input id={`allergen-${suffix}`} name="allergen" defaultValue={allergy?.allergen ?? ""} maxLength={160} required disabled={!editable || isPending} />
          </Field>
          <Field>
            <FieldLabel htmlFor={`reaction-${suffix}`}>Reaction</FieldLabel>
            <Input id={`reaction-${suffix}`} name="reaction" defaultValue={allergy?.reaction ?? ""} maxLength={500} disabled={!editable || isPending} />
          </Field>
          <Field>
            <FieldLabel htmlFor={`severity-${suffix}`}>Severity</FieldLabel>
            <select id={`severity-${suffix}`} name="severity" defaultValue={allergy?.severity ?? "unknown"} disabled={!editable || isPending} className="h-9 rounded-md border border-input bg-background px-3 text-sm text-foreground">
              <option value="mild">Mild</option>
              <option value="moderate">Moderate</option>
              <option value="severe">Severe</option>
              <option value="unknown">Unknown</option>
            </select>
          </Field>
          <Field>
            <FieldLabel htmlFor={`allergy-status-${suffix}`}>Status</FieldLabel>
            <select id={`allergy-status-${suffix}`} name="status" defaultValue={allergy?.status ?? "active"} disabled={!editable || isPending} className="h-9 rounded-md border border-input bg-background px-3 text-sm text-foreground">
              <option value="active">Active</option>
              <option value="resolved">Resolved</option>
              <option value="entered_in_error">Entered in error</option>
            </select>
          </Field>
        </div>
        <FieldDescription>Use “Entered in error” to preserve the record while correcting an erroneous entry.</FieldDescription>
      </FieldGroup>
      {editable ? <Button type="submit" className="mt-4" disabled={isPending}>{isPending ? "Saving…" : allergy ? "Save allergy" : "Add allergy"}</Button> : null}
    </form>
  )
}
