import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { AppointmentWorkspaceView } from '@/components/hms/appointment-workspace'
import DemoAppointments from '@/components/hms/demo-appointments'
import { PageHeader } from '@/components/hms/page-header'
import { dataMode } from '@/lib/services/result'
import { getAppointmentWorkspace } from '@/lib/services/scheduling'

export default async function AppointmentsPage({
  searchParams,
}: {
  searchParams: Promise<{ facilityId?: string; date?: string }>
}) {
  if (dataMode() !== 'supabase') return <DemoAppointments />

  const workspace = await getAppointmentWorkspace(await searchParams)
  if (workspace.error) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title="Appointments" description="Facility-scoped outpatient scheduling." breadcrumbs={[{ label: 'Appointments' }]} />
        <Alert role="status">
          <AlertTitle>{workspace.error.code === 'BACKEND_NOT_READY' ? 'Scheduling is not enabled yet' : 'Appointment workspace unavailable'}</AlertTitle>
          <AlertDescription>{workspace.error.message}</AlertDescription>
        </Alert>
      </div>
    )
  }

  return <AppointmentWorkspaceView workspace={workspace.data} />
}
