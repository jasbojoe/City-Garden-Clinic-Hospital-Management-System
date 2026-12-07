import Link from "next/link"
import { UserPlus } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { PageHeader } from "@/components/hms/page-header"
import { PatientsTable } from "@/components/hms/patients-table"
import { ErrorState } from "@/components/hms/workflow-states"
import { getPatients } from "@/lib/services/patients"

export const dynamic = "force-dynamic"

export default async function PatientsPage() {
  const result = await getPatients()

  return (
    <>
      <PageHeader
        title="Patients"
        description="Search, filter, and manage patient records across all departments."
      >
        {!result.error && !result.data.isDemo && result.data.facilities.some((facility) => facility.canRegister) ? (
          <Button nativeButton={false} render={<Link href="/patients/new" />}>
            <UserPlus data-icon="inline-start" />
            Add Patient
          </Button>
        ) : null}
      </PageHeader>

      {result.error ? (
        <ErrorState message={result.error.message} />
      ) : (
        <Card>
          <CardContent className="p-4 md:p-6">
            <PatientsTable initialDirectory={result.data} />
          </CardContent>
        </Card>
      )}
    </>
  )
}
