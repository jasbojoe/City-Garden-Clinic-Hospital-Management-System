import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import DemoQueue from '@/components/hms/demo-queue'
import { PageHeader } from '@/components/hms/page-header'
import { QueueWorkspaceView } from '@/components/hms/queue-workspace'
import { dataMode } from '@/lib/services/result'
import { getQueueWorkspace } from '@/lib/services/scheduling'

export default async function QueuePage({
  searchParams,
}: {
  searchParams: Promise<{ facilityId?: string; date?: string }>
}) {
  if (dataMode() !== 'supabase') return <DemoQueue />

  const workspace = await getQueueWorkspace(await searchParams)
  if (workspace.error) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title="Patient Queue" description="Facility-scoped outpatient queue and visit status." breadcrumbs={[{ label: 'Queue' }]} />
        <Alert role="status">
          <AlertTitle>{workspace.error.code === 'BACKEND_NOT_READY' ? 'Scheduling is not enabled yet' : 'Queue unavailable'}</AlertTitle>
          <AlertDescription>{workspace.error.message}</AlertDescription>
        </Alert>
      </div>
    )
  }

  return <QueueWorkspaceView workspace={workspace.data} />
}
