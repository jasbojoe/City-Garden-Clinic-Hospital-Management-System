"use client"

import { useState, useTransition, type FormEvent } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ArrowLeft, Save } from "lucide-react"
import { toast } from "sonner"

import { updatePatientDemographicsAction } from "@/app/(dashboard)/patients/actions"
import { PageHeader } from "@/components/hms/page-header"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import type { PatientProfile } from "@/lib/services/patients"

export function PatientDemographicsForm({ profile }: { profile: PatientProfile }) {
  const patient = profile.patient
  const router = useRouter()
  const [gender, setGender] = useState(patient.gender)
  const [isSaving, startSaving] = useTransition()

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const input = {
      patientId: patient.id,
      firstName: String(form.get("firstName") ?? ""),
      middleName: String(form.get("middleName") ?? "").trim() || undefined,
      lastName: String(form.get("lastName") ?? ""),
      dateOfBirth: String(form.get("dateOfBirth") ?? "") || undefined,
      dateOfBirthEstimated: form.get("dateOfBirthEstimated") === "on",
      gender: gender === "Unknown" ? undefined : gender,
      phonePrimary: String(form.get("phonePrimary") ?? "").trim() || undefined,
      phoneSecondary: String(form.get("phoneSecondary") ?? "").trim() || undefined,
      email: String(form.get("email") ?? "").trim() || undefined,
      addressLine1: String(form.get("addressLine1") ?? "").trim() || undefined,
      addressLine2: String(form.get("addressLine2") ?? "").trim() || undefined,
      city: String(form.get("city") ?? "").trim() || undefined,
      region: String(form.get("region") ?? "").trim() || undefined,
      country: String(form.get("country") ?? "Sierra Leone").trim() || "Sierra Leone",
    }

    startSaving(async () => {
      try {
        const result = await updatePatientDemographicsAction(input)
        if (!result.ok) {
          toast.error("Patient details were not saved", { description: result.message })
          return
        }
        toast.success("Patient details updated")
        router.push(`/patients/${patient.id}`)
        router.refresh()
      } catch {
        toast.error("Patient details were not saved", { description: "The request could not be completed. Please retry." })
      }
    })
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-6">
      <PageHeader title="Edit patient demographics" description={`Update the demographic record for ${patient.name}.`}>
        <Button type="button" variant="outline" nativeButton={false} render={<Link href={`/patients/${patient.id}`} />}>
          <ArrowLeft data-icon="inline-start" />
          Cancel
        </Button>
        <Button type="submit" disabled={isSaving}>
          <Save data-icon="inline-start" />
          {isSaving ? "Saving…" : "Save changes"}
        </Button>
      </PageHeader>

      <Card>
        <CardHeader>
          <CardTitle>Identity</CardTitle>
          <CardDescription>The medical record number is permanent and cannot be edited here.</CardDescription>
        </CardHeader>
        <CardContent>
          <p className="font-mono text-sm">{patient.mrn}</p>
          <FieldGroup className="mt-5">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Field>
                <FieldLabel htmlFor="firstName">First name</FieldLabel>
                <Input id="firstName" name="firstName" defaultValue={patient.firstName ?? patient.name.split(" ")[0]} maxLength={100} autoComplete="given-name" required disabled={isSaving} />
              </Field>
              <Field>
                <FieldLabel htmlFor="middleName">Middle name</FieldLabel>
                <Input id="middleName" name="middleName" defaultValue={patient.middleName ?? ""} maxLength={100} autoComplete="additional-name" disabled={isSaving} />
              </Field>
              <Field>
                <FieldLabel htmlFor="lastName">Last name</FieldLabel>
                <Input id="lastName" name="lastName" defaultValue={patient.lastName ?? patient.name.split(" ").slice(1).join(" ")} maxLength={100} autoComplete="family-name" required disabled={isSaving} />
              </Field>
              <Field>
                <FieldLabel htmlFor="dateOfBirth">Date of birth</FieldLabel>
                <Input id="dateOfBirth" name="dateOfBirth" type="date" defaultValue={patient.dob} disabled={isSaving} />
              </Field>
              <Field>
                <FieldLabel htmlFor="gender">Gender</FieldLabel>
                <select id="gender" value={gender} onChange={(event) => setGender(event.target.value as typeof gender)} disabled={isSaving} className="h-9 rounded-md border border-input bg-background px-3 text-sm text-foreground">
                  <option value="Female">Female</option>
                  <option value="Male">Male</option>
                  <option value="Other">Other</option>
                  <option value="Unknown">Not recorded</option>
                </select>
              </Field>
              <Field className="justify-end">
                <FieldLabel htmlFor="dateOfBirthEstimated" className="flex items-center gap-2">
                  <input id="dateOfBirthEstimated" name="dateOfBirthEstimated" type="checkbox" defaultChecked={patient.dateOfBirthEstimated ?? false} disabled={isSaving} />
                  Date of birth is estimated
                </FieldLabel>
              </Field>
            </div>
          </FieldGroup>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Contact &amp; address</CardTitle>
          <CardDescription>Update the patient&apos;s current contact details.</CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field><FieldLabel htmlFor="phonePrimary">Primary phone</FieldLabel><Input id="phonePrimary" name="phonePrimary" type="tel" defaultValue={patient.phone} maxLength={40} autoComplete="tel" disabled={isSaving} /></Field>
              <Field><FieldLabel htmlFor="phoneSecondary">Secondary phone</FieldLabel><Input id="phoneSecondary" name="phoneSecondary" type="tel" defaultValue={patient.phoneSecondary ?? ""} maxLength={40} disabled={isSaving} /></Field>
              <Field><FieldLabel htmlFor="email">Email address</FieldLabel><Input id="email" name="email" type="email" defaultValue={patient.email} maxLength={254} autoComplete="email" disabled={isSaving} /></Field>
              <Field><FieldLabel htmlFor="country">Country</FieldLabel><Input id="country" name="country" defaultValue={patient.country ?? "Sierra Leone"} maxLength={100} disabled={isSaving} /></Field>
            </div>
            <Field><FieldLabel htmlFor="addressLine1">Address line 1</FieldLabel><Input id="addressLine1" name="addressLine1" defaultValue={patient.addressLine1 ?? patient.address} maxLength={200} autoComplete="address-line1" disabled={isSaving} /></Field>
            <Field><FieldLabel htmlFor="addressLine2">Address line 2</FieldLabel><Input id="addressLine2" name="addressLine2" defaultValue={patient.addressLine2 ?? ""} maxLength={200} autoComplete="address-line2" disabled={isSaving} /></Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field><FieldLabel htmlFor="city">City / town</FieldLabel><Input id="city" name="city" defaultValue={patient.city ?? ""} maxLength={120} autoComplete="address-level2" disabled={isSaving} /></Field>
              <Field><FieldLabel htmlFor="region">Region</FieldLabel><Input id="region" name="region" defaultValue={patient.region ?? ""} maxLength={120} autoComplete="address-level1" disabled={isSaving} /></Field>
            </div>
          </FieldGroup>
        </CardContent>
      </Card>
    </form>
  )
}
