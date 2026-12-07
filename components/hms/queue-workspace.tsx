'use client'

import Link from 'next/link'
import { useTransition, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowRight, Check, RefreshCw, Stethoscope, Timer, Users } from 'lucide-react'
import { toast } from 'sonner'

import { updateQueueEntryAction } from '@/app/(dashboard)/(operational)/actions'
import { PageHeader } from '@/components/hms/page-header'
import { StatusBadge } from '@/components/hms/status-badge'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import type { QueueEntry, QueueWorkspace } from '@/lib/services/scheduling'

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase()
}

export function QueueWorkspaceView({ workspace }: { workspace: QueueWorkspace }) {
  const router = useRouter()
  const waiting = workspace.entries.filter((entry) => entry.status === 'waiting')
  const inConsultation = workspace.entries.filter((entry) => entry.status === 'in_consultation')
  const completed = workspace.entries.filter((entry) => entry.status === 'completed')
  const closed = workspace.entries.filter((entry) => entry.status === 'cancelled' || entry.status === 'no_show')
  const averageWait = waiting.length
    ? Math.round(waiting.reduce((sum, entry) => sum + entry.waitMinutes, 0) / waiting.length)
    : 0

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Patient Queue"
        description="Facility- and department-scoped outpatient tokens with staff-controlled status and priority."
        breadcrumbs={[{ label: 'Queue' }]}
        actions={(
          <Button type="button" variant="outline" onClick={() => router.refresh()}>
            <RefreshCw data-icon="inline-start" />
            Refresh queue
          </Button>
        )}
      />

      <Card>
        <CardContent className="py-4">
          <form action="/queue" method="get" className="grid gap-4 sm:grid-cols-[minmax(12rem,1fr)_minmax(10rem,14rem)_auto] sm:items-end">
            <Field>
              <FieldLabel htmlFor="queue-facility">Facility</FieldLabel>
              <select id="queue-facility" name="facilityId" defaultValue={workspace.selectedFacilityId} className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground">
                {workspace.facilities.map((facility) => <option key={facility.id} value={facility.id}>{facility.name}</option>)}
              </select>
            </Field>
            <Field>
              <FieldLabel htmlFor="queue-date">Service date · Sierra Leone</FieldLabel>
              <Input id="queue-date" name="date" type="date" defaultValue={workspace.serviceDate} required />
            </Field>
            <Button type="submit" variant="secondary">Show queue</Button>
          </form>
        </CardContent>
      </Card>

      <div className="grid gap-4 sm:grid-cols-3">
        <SummaryCard title="Waiting" value={waiting.length} caption="Patients not yet called" icon={<Users aria-hidden="true" />} />
        <SummaryCard title="In consultation" value={inConsultation.length} caption="Currently being seen" icon={<ArrowRight aria-hidden="true" />} />
        <SummaryCard title="Average wait" value={`${averageWait} min`} caption="For patients still waiting" icon={<Timer aria-hidden="true" />} />
      </div>

      <div className="grid gap-6 xl:grid-cols-4">
        <QueueColumn title="Waiting" entries={waiting} facilityId={workspace.selectedFacilityId} serviceDate={workspace.serviceDate} canManage={workspace.canManageQueue} canStartEncounters={workspace.canStartEncounters} />
        <QueueColumn title="In consultation" entries={inConsultation} facilityId={workspace.selectedFacilityId} serviceDate={workspace.serviceDate} canManage={workspace.canManageQueue} canStartEncounters={workspace.canStartEncounters} />
        <QueueColumn title="Completed" entries={completed} facilityId={workspace.selectedFacilityId} serviceDate={workspace.serviceDate} canManage={false} canStartEncounters={false} />
        <QueueColumn title="Closed / no-show" entries={closed} facilityId={workspace.selectedFacilityId} serviceDate={workspace.serviceDate} canManage={false} canStartEncounters={false} />
      </div>
    </div>
  )
}

function SummaryCard({ title, value, caption, icon }: { title: string; value: number | string; caption: string; icon: ReactNode }) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm">{title}</CardTitle>
        <CardDescription>{caption}</CardDescription>
      </CardHeader>
      <CardContent className="flex items-center gap-3 pt-0">
        <div className="flex size-10 items-center justify-center rounded-lg bg-accent text-accent-foreground">{icon}</div>
        <p className="text-2xl font-semibold tabular-nums">{value}</p>
      </CardContent>
    </Card>
  )
}

function QueueColumn({
  title,
  entries,
  facilityId,
  serviceDate,
  canManage,
  canStartEncounters,
}: {
  title: string
  entries: QueueEntry[]
  facilityId: string
  serviceDate: string
  canManage: boolean
  canStartEncounters: boolean
}) {
  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-3">
          <CardTitle>{title}</CardTitle>
          <Badge variant="secondary">{entries.length}</Badge>
        </div>
        <CardDescription>{title === 'Waiting' ? 'Priority can be changed by authorized staff.' : 'Queue actions are saved with an audit event.'}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {entries.length ? entries.map((entry) => (
          <QueueCard key={entry.id} entry={entry} facilityId={facilityId} serviceDate={serviceDate} canManage={canManage} canStartEncounters={canStartEncounters} />
        )) : <p className="py-6 text-center text-sm text-muted-foreground">No patients</p>}
      </CardContent>
    </Card>
  )
}

function QueueCard({ entry, facilityId, serviceDate, canManage, canStartEncounters }: { entry: QueueEntry; facilityId: string; serviceDate: string; canManage: boolean; canStartEncounters: boolean }) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()

  function update(status: QueueEntry['status'] | null, priority: QueueEntry['priority'] | null) {
    startTransition(async () => {
      try {
        const result = await updateQueueEntryAction({
          queueEntryId: entry.id,
          facilityId,
          status,
          priority,
        })
        if (!result.ok) {
          toast.error('Queue update failed', { description: result.message })
          return
        }
        toast.success(result.message)
        router.refresh()
      } catch {
        toast.error('Queue update failed', { description: 'Refresh the queue before retrying.' })
      }
    })
  }

  return (
    <article className="flex flex-col gap-3 rounded-lg border border-border bg-card p-3">
      <div className="flex items-center gap-3">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-md bg-primary text-sm font-semibold text-primary-foreground tabular-nums">
          {entry.tokenNumber}
        </div>
        <Avatar className="size-9">
          <AvatarFallback>{initials(entry.patientName)}</AvatarFallback>
        </Avatar>
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{entry.patientName}</p>
          <p className="truncate text-xs text-muted-foreground">{entry.patientMrn}</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="truncate text-muted-foreground">{entry.departmentName} · {entry.staffName ?? 'Unassigned'}</span>
        <StatusBadge status={`${entry.priority[0].toUpperCase()}${entry.priority.slice(1)}`} />
      </div>
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-xs text-muted-foreground">Wait</p>
          <p className="font-medium tabular-nums">{entry.waitMinutes} min</p>
        </div>
        <Badge variant="outline">{entry.status.replaceAll('_', ' ')}</Badge>
      </div>
      {canStartEncounters && (entry.status === 'waiting' || entry.status === 'in_consultation') ? (
        <Button size="sm" variant="secondary" nativeButton={false} render={<Link href={`/consultations?facilityId=${facilityId}&date=${serviceDate}&appointmentId=${entry.appointmentId}&queueEntryId=${entry.id}`} />}>
          <Stethoscope data-icon="inline-start" />Open clinical workspace
        </Button>
      ) : null}
      {canManage ? (
        <div className="flex flex-col gap-3 border-t pt-3">
          <Field>
            <FieldLabel htmlFor={`priority-${entry.id}`} className="text-xs">Staff-set priority</FieldLabel>
            <select
              id={`priority-${entry.id}`}
              aria-label={`Staff-set priority for ${entry.patientName}`}
              value={entry.priority}
              disabled={isPending}
              onChange={(event) => update(null, event.target.value as QueueEntry['priority'])}
              className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground"
            >
              <option value="normal">Normal</option>
              <option value="urgent">Urgent</option>
              <option value="emergency">Emergency</option>
            </select>
          </Field>
          <div className="flex flex-wrap gap-2">
            {entry.status === 'waiting' && !canStartEncounters ? (
              <>
                <Button size="sm" disabled={isPending} onClick={() => update('in_consultation', null)}>
                  <ArrowRight data-icon="inline-start" />Call in
                </Button>
                <Button size="sm" variant="outline" disabled={isPending} onClick={() => {
                  if (window.confirm('Mark this appointment as a no-show? The change will be recorded.')) update('no_show', null)
                }}>Mark no-show</Button>
                <Button size="sm" variant="ghost" disabled={isPending} onClick={() => {
                  if (window.confirm('Cancel this queue entry? The appointment will be marked cancelled.')) update('cancelled', null)
                }}>Cancel entry</Button>
              </>
            ) : entry.status === 'in_consultation' && !canStartEncounters ? (
              <Button size="sm" disabled={isPending} onClick={() => update('completed', null)}>
                <Check data-icon="inline-start" />Complete visit
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
    </article>
  )
}
