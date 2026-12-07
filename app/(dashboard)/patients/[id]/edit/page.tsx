import { notFound } from "next/navigation"

import { PatientDemographicsForm } from "@/components/hms/patient-demographics-form"
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { getPatientProfile } from "@/lib/services/patients"
import { dataMode } from "@/lib/services/result"

export const dynamic = "force-dynamic"

export default async function EditPatientPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (dataMode() !== "supabase") {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Editing unavailable in Demo mode</CardTitle>
          <CardDescription>Demo data is read-only and no changes are sent to the live database.</CardDescription>
        </CardHeader>
      </Card>
    )
  }

  const result = await getPatientProfile(id)
  if (result.error) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Patient record unavailable</CardTitle>
          <CardDescription>{result.error.message}</CardDescription>
        </CardHeader>
      </Card>
    )
  }
  if (!result.data) notFound()
  if (!result.data.permissions.canEditDemographics) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Editing not permitted</CardTitle>
          <CardDescription>Your account does not have permission to update demographics at this facility.</CardDescription>
        </CardHeader>
      </Card>
    )
  }

  return <PatientDemographicsForm profile={result.data} />
}
