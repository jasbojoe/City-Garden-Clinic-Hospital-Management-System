'use client'

import { useRef, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowLeft, Save } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { PageHeader } from '@/components/hms/page-header'
import { registerPatientAction } from '@/app/(dashboard)/patients/actions'
import type { RegistrationFacility } from '@/lib/services/patients'

export function PatientRegistrationForm({ facilities }: { facilities: RegistrationFacility[] }) {
  const router = useRouter()
  const formRef = useRef<HTMLFormElement>(null)
  const requestId = useRef<string | null>(null)
  const [facilityId, setFacilityId] = useState(facilities[0]?.id ?? '')
  const [gender, setGender] = useState<string>('')
  const [isSaving, setIsSaving] = useState(false)
  const [duplicateDialogOpen, setDuplicateDialogOpen] = useState(false)

  async function submitPatient(confirmPossibleDuplicate: boolean) {
    if (isSaving || !formRef.current) return
    setIsSaving(true)
    requestId.current ??= crypto.randomUUID()

    try {
      const form = new FormData(formRef.current)
      const allergies = String(form.get('allergies') ?? '')
        .split(',')
        .map((allergy) => allergy.trim())
        .filter(Boolean)
      const emergencyName = String(form.get('ecName') ?? '').trim()
      const emergencyPhone = String(form.get('ecPhone') ?? '').trim()
      const nextOfKinName = String(form.get('nokName') ?? '').trim()
      const nextOfKinPhone = String(form.get('nokPhone') ?? '').trim()

      const result = await registerPatientAction({
        requestId: requestId.current,
        confirmPossibleDuplicate,
        facilityId,
        firstName: form.get('firstName'),
        middleName: String(form.get('middleName') ?? '').trim() || undefined,
        lastName: form.get('lastName'),
        dateOfBirth: String(form.get('dob') ?? '') || undefined,
        dateOfBirthEstimated: form.get('dobEstimated') === 'on',
        gender: gender || undefined,
        phonePrimary: String(form.get('phone') ?? '').trim() || undefined,
        email: String(form.get('email') ?? '').trim() || undefined,
        addressLine1: String(form.get('address') ?? '').trim() || undefined,
        city: String(form.get('city') ?? '').trim() || undefined,
        region: String(form.get('region') ?? '').trim() || undefined,
        country: 'Sierra Leone',
        allergies,
        emergencyContact: emergencyName || emergencyPhone ? {
          fullName: emergencyName,
          relationship: String(form.get('ecRelationship') ?? '').trim() || undefined,
          phone: emergencyPhone,
        } : undefined,
        nextOfKin: nextOfKinName || nextOfKinPhone ? {
          fullName: nextOfKinName,
          relationship: String(form.get('nokRelationship') ?? '').trim() || undefined,
          phone: nextOfKinPhone,
        } : undefined,
      })

      if (!result.ok) {
        if ('needsDuplicateConfirmation' in result && result.needsDuplicateConfirmation) {
          setDuplicateDialogOpen(true)
          return
        }
        toast.error('Patient was not registered', { description: result.message })
        return
      }

      setDuplicateDialogOpen(false)
      if (result.warning) {
        toast.warning('Patient registered with a follow-up item', { description: result.warning })
      } else if (result.possibleDuplicate) {
        toast.warning('Patient registered after duplicate review', { description: 'Please verify the existing record before continuing care.' })
      } else {
        toast.success('Patient registered', { description: result.mrn ? `MRN ${result.mrn}` : 'Open the patient profile to confirm the MRN.' })
      }
      router.push(`/patients/${result.patientId}`)
      router.refresh()
    } catch {
      toast.error('Patient was not registered', { description: 'The request could not be completed. Retry safely using the same form.' })
    } finally {
      setIsSaving(false)
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void submitPatient(false)
  }

  return (
    <>
    <form ref={formRef} onSubmit={handleSubmit} className="flex flex-col gap-6">
      <PageHeader title="Register New Patient" description="Create a secure patient record for the selected facility.">
        <Button type="button" variant="outline" nativeButton={false} render={<Link href="/patients" />}>
          <ArrowLeft data-icon="inline-start" />
          Back
        </Button>
        <Button type="submit" disabled={isSaving || !facilityId}>
          <Save data-icon="inline-start" />
          {isSaving ? 'Saving…' : 'Save Patient'}
        </Button>
      </PageHeader>

      <Card>
        <CardHeader>
          <CardTitle>Registration facility</CardTitle>
          <CardDescription>Access and patient records are scoped to this facility.</CardDescription>
        </CardHeader>
        <CardContent>
          <Field>
            <FieldLabel htmlFor="facility">Facility</FieldLabel>
            <Select value={facilityId} onValueChange={(value) => value && setFacilityId(value)}>
              <SelectTrigger id="facility" className="w-full sm:max-w-md">
                <SelectValue placeholder="Select a facility" />
              </SelectTrigger>
              <SelectContent>
                {facilities.map((facility) => (
                  <SelectItem key={facility.id} value={facility.id}>{facility.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="flex flex-col gap-6 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle>Personal Information</CardTitle>
              <CardDescription>Basic identifying details.</CardDescription>
            </CardHeader>
            <CardContent>
              <FieldGroup>
                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                  <Field><FieldLabel htmlFor="firstName">First name</FieldLabel><Input id="firstName" name="firstName" autoComplete="given-name" maxLength={100} required /></Field>
                  <Field><FieldLabel htmlFor="middleName">Middle name</FieldLabel><Input id="middleName" name="middleName" autoComplete="additional-name" maxLength={100} /></Field>
                  <Field><FieldLabel htmlFor="lastName">Last name</FieldLabel><Input id="lastName" name="lastName" autoComplete="family-name" maxLength={100} required /></Field>
                  <Field><FieldLabel htmlFor="dob">Date of birth</FieldLabel><Input id="dob" name="dob" type="date" /></Field>
                  <Field className="justify-end"><FieldLabel htmlFor="dobEstimated" className="flex items-center gap-2"><input id="dobEstimated" name="dobEstimated" type="checkbox" /> Date of birth is estimated</FieldLabel></Field>
                  <Field>
                    <FieldLabel htmlFor="gender">Gender</FieldLabel>
                    <Select value={gender} onValueChange={(value) => value && setGender(value)}>
                      <SelectTrigger id="gender" className="w-full"><SelectValue placeholder="Select gender" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Female">Female</SelectItem>
                        <SelectItem value="Male">Male</SelectItem>
                        <SelectItem value="Other">Other</SelectItem>
                      </SelectContent>
                    </Select>
                  </Field>
                </div>
              </FieldGroup>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Contact &amp; Address</CardTitle><CardDescription>How to reach the patient.</CardDescription></CardHeader>
            <CardContent>
              <FieldGroup>
                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                  <Field><FieldLabel htmlFor="phone">Phone number</FieldLabel><Input id="phone" name="phone" type="tel" autoComplete="tel" maxLength={40} placeholder="+232 76 000 000" /></Field>
                  <Field><FieldLabel htmlFor="email">Email address</FieldLabel><Input id="email" name="email" type="email" autoComplete="email" maxLength={254} /></Field>
                </div>
                <Field><FieldLabel htmlFor="address">Residential address</FieldLabel><Textarea id="address" name="address" autoComplete="street-address" maxLength={500} rows={3} /></Field>
                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                  <Field><FieldLabel htmlFor="city">City / town</FieldLabel><Input id="city" name="city" autoComplete="address-level2" maxLength={120} /></Field>
                  <Field><FieldLabel htmlFor="region">Region</FieldLabel><Input id="region" name="region" autoComplete="address-level1" maxLength={120} /></Field>
                </div>
              </FieldGroup>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Medical &amp; Emergency</CardTitle><CardDescription>Allergy warnings and next-of-kin details.</CardDescription></CardHeader>
            <CardContent>
              <FieldGroup>
                {facilities.find((facility) => facility.id === facilityId)?.canRecordAllergies ? (
                  <Field>
                    <FieldLabel htmlFor="allergies">Known allergies</FieldLabel>
                    <Input id="allergies" name="allergies" maxLength={1200} placeholder="e.g. Penicillin, Latex (comma separated)" />
                    <FieldDescription>Leave blank if there are no known allergies. Allergy entry requires this facility&apos;s allergy-record permission.</FieldDescription>
                  </Field>
                ) : (
                  <p className="text-sm text-muted-foreground">Allergy entry is restricted to staff with allergy-record permission and can be added from an authorized clinical account.</p>
                )}
                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                  <Field><FieldLabel htmlFor="ecName">Emergency contact name</FieldLabel><Input id="ecName" name="ecName" autoComplete="off" maxLength={160} /></Field>
                  <Field><FieldLabel htmlFor="ecRelationship">Relationship</FieldLabel><Input id="ecRelationship" name="ecRelationship" maxLength={100} /></Field>
                  <Field><FieldLabel htmlFor="ecPhone">Emergency contact phone</FieldLabel><Input id="ecPhone" name="ecPhone" type="tel" maxLength={40} /></Field>
                </div>
                {facilities.find((facility) => facility.id === facilityId)?.canManageContacts ? (
                  <div className="flex flex-col gap-4 border-t pt-4">
                    <div><p className="text-sm font-medium">Next of kin</p><p className="text-sm text-muted-foreground">Optional. Saved as a separate contact record.</p></div>
                    <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                      <Field><FieldLabel htmlFor="nokName">Next-of-kin name</FieldLabel><Input id="nokName" name="nokName" autoComplete="off" maxLength={160} /></Field>
                      <Field><FieldLabel htmlFor="nokRelationship">Relationship</FieldLabel><Input id="nokRelationship" name="nokRelationship" maxLength={100} /></Field>
                      <Field><FieldLabel htmlFor="nokPhone">Next-of-kin phone</FieldLabel><Input id="nokPhone" name="nokPhone" type="tel" maxLength={40} /></Field>
                    </div>
                  </div>
                ) : null}
              </FieldGroup>
            </CardContent>
          </Card>
        </div>

        <div className="flex flex-col gap-6">
          <Card>
            <CardHeader><CardTitle>Patient record scope</CardTitle><CardDescription>Only fields connected to the patient registry are saved here.</CardDescription></CardHeader>
            <CardContent className="flex flex-col gap-2 text-sm text-muted-foreground">
              <p>Blood group, insurance, and department assignments are not saved by patient registration yet.</p>
              <p>Clinical records remain unavailable in backend mode until their database workflows are connected.</p>
            </CardContent>
          </Card>
          <Card className="bg-accent/40">
            <CardHeader><CardTitle className="text-base">Before you save</CardTitle></CardHeader>
            <CardContent className="flex flex-col gap-2 text-sm text-muted-foreground">
              <p>Verify the patient&apos;s identity and contact details.</p>
              <p>An MRN is generated securely by the database on save.</p>
              <p>Retrying this submission will not create a duplicate patient.</p>
            </CardContent>
          </Card>
        </div>
      </div>
    </form>
    <Dialog open={duplicateDialogOpen} onOpenChange={setDuplicateDialogOpen}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Possible duplicate patient</DialogTitle>
          <DialogDescription>A patient with the same first and last name is already registered at this facility. The system has not created another record yet. Review the existing chart before you continue.</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button type="button" variant="outline" disabled={isSaving} onClick={() => setDuplicateDialogOpen(false)}>Review details</Button>
          <Button type="button" disabled={isSaving} onClick={() => void submitPatient(true)}>{isSaving ? 'Checking…' : 'Confirm and register'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    </>
  )
}
