import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { EncounterWorkspaceView } from '@/components/hms/encounter-workspace'
import { DemoConsultations } from '@/components/hms/consultations-demo'
import { PageHeader } from '@/components/hms/page-header'
import { dataMode } from '@/lib/services/result'
import { getEncounterWorkspace } from '@/lib/services/encounters'

export default async function ConsultationsPage({
  searchParams,
}: {
  searchParams: Promise<{
    facilityId?: string
    date?: string
    appointmentId?: string
    queueEntryId?: string
    encounterId?: string
  }>
}) {
  if (dataMode() !== 'supabase') return <DemoConsultations />

  const workspace = await getEncounterWorkspace(await searchParams)
  if (workspace.error) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader
          title="Clinical encounters"
          description="Permission-scoped nursing assessment and doctor consultation workspace."
          breadcrumbs={[{ label: 'Consultations' }]}
        />
        <Alert role="status">
          <AlertTitle>{workspace.error.code === 'BACKEND_NOT_READY' ? 'Clinical workspace is not enabled yet' : 'Clinical workspace unavailable'}</AlertTitle>
          <AlertDescription>{workspace.error.message}</AlertDescription>
        </Alert>
      </div>
    )
  }

  return <EncounterWorkspaceView workspace={workspace.data} />
}
