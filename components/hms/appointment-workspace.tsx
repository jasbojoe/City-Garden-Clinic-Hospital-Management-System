'use client'

import { useState, useTransition, type FormEvent, type KeyboardEvent, type ReactNode } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { CalendarPlus, Check, Clock3, History, RefreshCw, Stethoscope, UserRound } from 'lucide-react'
import { toast } from 'sonner'

import {
  cancelAppointmentAction,
  checkInAppointmentAction,
  createAppointmentAction,
  rescheduleAppointmentAction,
} from '@/app/(dashboard)/(operational)/actions'
import { PageHeader } from '@/components/hms/page-header'
import { StatusBadge } from '@/components/hms/status-badge'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Separator } from '@/components/ui/separator'
import type { AppointmentHistoryEvent, AppointmentWorkspace, SchedulingOption, ScheduledAppointment } from '@/lib/services/scheduling'

const appointmentTypes = [
  ['consultation', 'Consultation'],
  ['follow_up', 'Follow-up'],
  ['new_patient', 'New patient'],
  ['procedure', 'Procedure'],
  ['telemedicine', 'Telemedicine'],
  ['walk_in', 'Walk-in'],
] as const

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase()
}

function localDate(value: string) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Freetown',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(value))
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? ''
  return `${part('year')}-${part('month')}-${part('day')}`
}

function localTime(value: string) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Freetown',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(value))
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? ''
  return `${part('hour')}:${part('minute')}`
}

function formatTime(value: string) {
  return new Intl.DateTimeFormat('en-SL', {
    timeZone: 'Africa/Freetown',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(value))
}

function formatHistoryEvent(event: AppointmentHistoryEvent) {
  const labels: Record<string, string> = {
    created: 'Appointment created',
    rescheduled: 'Appointment rescheduled',
    cancelled: 'Appointment cancelled',
    checked_in: 'Patient checked in',
    completed: 'Visit completed',
    no_show: 'Marked as no-show',
  }
  return labels[event.eventType] ?? 'Appointment updated'
}

function appointmentTypeLabel(value: string) {
  return appointmentTypes.find(([key]) => key === value)?.[1] ?? value.replaceAll('_', ' ')
}

export function AppointmentWorkspaceView({ workspace }: { workspace: AppointmentWorkspace }) {
  const router = useRouter()
  const [filter, setFilter] = useState('all')
  const visibleAppointments = filter === 'all'
    ? workspace.appointments
    : workspace.appointments.filter((appointment) => appointment.status === filter)
  const scheduled = workspace.appointments.filter((appointment) => appointment.status === 'scheduled').length
  const checkedIn = workspace.appointments.filter((appointment) => appointment.status === 'checked_in').length
  const completed = workspace.appointments.filter((appointment) => appointment.status === 'completed').length

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Appointments"
        description="Facility-scoped outpatient scheduling and visit check-in. All displayed patient information is permission checked."
        breadcrumbs={[{ label: 'Appointments' }]}
        actions={(
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" onClick={() => router.refresh()}>
              <RefreshCw data-icon="inline-start" />
              Refresh
            </Button>
            {workspace.canCreateAppointments ? (
              <NewAppointmentDialog
                facilityId={workspace.selectedFacilityId}
                serviceDate={workspace.serviceDate}
                patients={workspace.patients}
                departments={workspace.departments}
                clinicians={workspace.clinicians}
              />
            ) : null}
          </div>
        )}
      />

      <Card>
        <CardContent className="py-4">
          <form action="/appointments" method="get" className="grid gap-4 sm:grid-cols-[minmax(12rem,1fr)_minmax(10rem,14rem)_auto] sm:items-end">
            <Field>
              <FieldLabel htmlFor="appointment-facility">Facility</FieldLabel>
              <select id="appointment-facility" name="facilityId" defaultValue={workspace.selectedFacilityId} className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground">
                {workspace.facilities.map((facility) => <option key={facility.id} value={facility.id}>{facility.name}</option>)}
              </select>
            </Field>
            <Field>
              <FieldLabel htmlFor="appointment-date">Service date · Sierra Leone</FieldLabel>
              <Input id="appointment-date" name="date" type="date" defaultValue={workspace.serviceDate} required />
            </Field>
            <Button type="submit" variant="secondary">Show schedule</Button>
          </form>
        </CardContent>
      </Card>

      <div className="grid gap-4 sm:grid-cols-3">
        <SummaryCard title="Scheduled" value={scheduled} caption="Awaiting check-in" icon={<Clock3 aria-hidden="true" />} />
        <SummaryCard title="Checked in" value={checkedIn} caption="Added to outpatient queue" icon={<UserRound aria-hidden="true" />} />
        <SummaryCard title="Completed" value={completed} caption="Visits closed today" icon={<Check aria-hidden="true" />} />
      </div>

      {!workspace.departments.length && workspace.canCreateAppointments ? (
        <Alert>
          <AlertTitle>No active departments at this facility</AlertTitle>
          <AlertDescription>Ask a facility administrator to configure an active department before booking appointments.</AlertDescription>
        </Alert>
      ) : null}

      <Card>
        <CardHeader className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div>
            <CardTitle>Daily schedule</CardTitle>
            <CardDescription>{new Intl.DateTimeFormat('en-SL', { timeZone: 'Africa/Freetown', dateStyle: 'full' }).format(new Date(`${workspace.serviceDate}T12:00:00+00:00`))}</CardDescription>
          </div>
          <div className="flex flex-wrap gap-2" aria-label="Filter appointments">
            {[
              ['all', 'All'],
              ['scheduled', 'Scheduled'],
              ['checked_in', 'Checked in'],
              ['completed', 'Completed'],
              ['cancelled', 'Cancelled'],
              ['no_show', 'No-show'],
            ].map(([value, label]) => (
              <Button key={value} size="sm" variant={filter === value ? 'secondary' : 'ghost'} onClick={() => setFilter(value)} aria-pressed={filter === value}>
                {label}
              </Button>
            ))}
          </div>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {visibleAppointments.length ? visibleAppointments.map((appointment) => (
            <AppointmentRow
              key={appointment.id}
              appointment={appointment}
              facilityId={workspace.selectedFacilityId}
              serviceDate={workspace.serviceDate}
              canManageAppointments={workspace.canManageAppointments}
              canStartEncounters={workspace.canStartEncounters}
            />
          )) : (
            <div className="rounded-lg border border-dashed p-8 text-center">
              <CalendarPlus className="mx-auto size-6 text-muted-foreground" aria-hidden="true" />
              <p className="mt-3 font-medium">No appointments for this view</p>
              <p className="mt-1 text-sm text-muted-foreground">Choose another date or schedule an appointment for this facility.</p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

function SummaryCard({ title, value, caption, icon }: { title: string; value: number; caption: string; icon: ReactNode }) {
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

function AppointmentRow({
  appointment,
  facilityId,
  serviceDate,
  canManageAppointments,
  canStartEncounters,
}: {
  appointment: ScheduledAppointment
  facilityId: string
  serviceDate: string
  canManageAppointments: boolean
  canStartEncounters: boolean
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const statusLabel = appointment.status.replaceAll('_', '-')

  function runAction(action: () => Promise<{ ok: boolean; message: string }>, title: string) {
    startTransition(async () => {
      try {
        const result = await action()
        if (!result.ok) {
          toast.error(title, { description: result.message })
          return
        }
        toast.success(result.message)
        router.refresh()
      } catch {
        toast.error(title, { description: 'The request could not be confirmed. Refresh before retrying.' })
      }
    })
  }

  return (
    <article className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4 md:flex-row md:items-center">
      <div className="flex min-w-24 flex-col rounded-md bg-muted px-3 py-2 text-center md:w-28">
        <span className="font-semibold tabular-nums">{formatTime(appointment.scheduledAt)}</span>
        <span className="text-xs text-muted-foreground">{appointmentTypeLabel(appointment.appointmentType)}</span>
      </div>
      <Avatar className="size-10">
        <AvatarFallback>{initials(appointment.patientName)}</AvatarFallback>
      </Avatar>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <p className="truncate font-medium">{appointment.patientName}</p>
          <Badge variant="outline" className="font-mono text-xs">{appointment.patientMrn}</Badge>
        </div>
        <p className="truncate text-sm text-muted-foreground">
          {appointment.staffName ?? 'Clinician unassigned'} <span aria-hidden="true">·</span> {appointment.departmentName}
        </p>
      </div>
      <StatusBadge status={statusLabel} />
      {canManageAppointments && appointment.status === 'scheduled' ? (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" disabled={isPending} onClick={() => runAction(
            () => checkInAppointmentAction({ appointmentId: appointment.id, facilityId }),
            'Check-in could not be completed',
          )}>
            <Check data-icon="inline-start" />
            Check in
          </Button>
          <RescheduleDialog appointment={appointment} facilityId={facilityId} disabled={isPending} onSaved={() => router.refresh()} />
          <Button size="sm" variant="outline" disabled={isPending} onClick={() => {
            if (!window.confirm('Cancel this appointment? This action will be recorded in the appointment history.')) return
            runAction(() => cancelAppointmentAction({ appointmentId: appointment.id, facilityId }), 'Appointment could not be cancelled')
          }}>
            Cancel
          </Button>
        </div>
      ) : null}
      {canStartEncounters && appointment.status === 'checked_in' ? (
        <Button size="sm" variant="secondary" nativeButton={false} render={<Link href={`/consultations?facilityId=${facilityId}&date=${serviceDate}&appointmentId=${appointment.id}`} />}>
          <Stethoscope data-icon="inline-start" />Open clinical workspace
        </Button>
      ) : null}
      {appointment.history.length ? (
        <details className="w-full md:w-auto">
          <summary className="flex cursor-pointer list-none items-center gap-2 text-sm text-muted-foreground">
            <History className="size-4" aria-hidden="true" />
            History ({appointment.history.length})
          </summary>
          <ol className="mt-3 flex flex-col gap-2 border-l pl-4 text-sm">
            {appointment.history.map((event, index) => (
              <li key={`${event.eventType}-${event.occurredAt}-${index}`}>
                <p className="font-medium">{formatHistoryEvent(event)}</p>
                <p className="text-xs text-muted-foreground">
                  {new Intl.DateTimeFormat('en-SL', { timeZone: 'Africa/Freetown', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(event.occurredAt))}
                  {event.previousScheduledAt && event.scheduledAt !== event.previousScheduledAt
                    ? ` · ${formatTime(event.previousScheduledAt)} → ${formatTime(event.scheduledAt)}`
                    : ''}
                </p>
              </li>
            ))}
          </ol>
        </details>
      ) : null}
    </article>
  )
}

function NewAppointmentDialog({
  facilityId,
  serviceDate,
  patients,
  departments,
  clinicians,
}: {
  facilityId: string
  serviceDate: string
  patients: SchedulingOption[]
  departments: SchedulingOption[]
  clinicians: SchedulingOption[]
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const [hasAttempted, setHasAttempted] = useState(false)
  const [requestId, setRequestId] = useState(() => crypto.randomUUID())

  function handleOpenChange(nextOpen: boolean) {
    if (isPending) return
    if (!nextOpen && hasAttempted) {
      setRequestId(crypto.randomUUID())
      setHasAttempted(false)
    }
    setOpen(nextOpen)
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (isPending) return
    setHasAttempted(true)
    const form = new FormData(event.currentTarget)
    const scheduledAt = `${String(form.get('date'))}T${String(form.get('time'))}:00+00:00`
    startTransition(async () => {
      try {
        const result = await createAppointmentAction({
          requestId,
          facilityId,
          patientId: String(form.get('patientId')),
          departmentId: String(form.get('departmentId')),
          staffId: String(form.get('staffId') ?? '') || null,
          scheduledAt: new Date(scheduledAt).toISOString(),
          appointmentType: String(form.get('appointmentType')),
        })
        if (!result.ok) {
          toast.error('Appointment was not scheduled', { description: result.message })
          return
        }
        toast.success(result.message)
        setOpen(false)
        setRequestId(crypto.randomUUID())
        setHasAttempted(false)
        router.refresh()
      } catch {
        toast.error('Appointment was not scheduled', { description: 'Retry safely without changing the submitted details. The same request id will be reused.' })
      }
    })
  }

  function stopEnterDuringComposition(event: KeyboardEvent<HTMLFormElement>) {
    if (event.key === 'Enter' && (event.nativeEvent.isComposing || event.keyCode === 229)) event.preventDefault()
  }

  const hasOptions = patients.length > 0 && departments.length > 0

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger render={<Button disabled={!hasOptions}><CalendarPlus data-icon="inline-start" />New appointment</Button>} />
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Schedule an appointment</DialogTitle>
          <DialogDescription>Book a facility-scoped visit. Times are entered in Sierra Leone local time (UTC).</DialogDescription>
        </DialogHeader>
        {!hasOptions ? (
          <Alert>
            <AlertTitle>Scheduling options are incomplete</AlertTitle>
            <AlertDescription>An active patient and department are required. Ask an administrator to configure the facility, then refresh this page.</AlertDescription>
          </Alert>
        ) : (
          <form onSubmit={handleSubmit} onKeyDown={stopEnterDuringComposition} className="flex flex-col gap-5">
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="appointment-patient">Patient</FieldLabel>
                <select id="appointment-patient" name="patientId" required disabled={isPending} className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground">
                  <option value="">Select patient</option>
                  {patients.map((patient) => <option key={patient.id} value={patient.id}>{patient.label} · {patient.secondaryLabel}</option>)}
                </select>
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="appointment-department">Department</FieldLabel>
                  <select id="appointment-department" name="departmentId" required disabled={isPending} className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground">
                    <option value="">Select department</option>
                    {departments.map((department) => <option key={department.id} value={department.id}>{department.label}</option>)}
                  </select>
                </Field>
                <Field>
                  <FieldLabel htmlFor="appointment-clinician">Clinician</FieldLabel>
                  <select id="appointment-clinician" name="staffId" defaultValue="" disabled={isPending} className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground">
                    <option value="">Unassigned</option>
                    {clinicians.map((clinician) => <option key={clinician.id} value={clinician.id}>{clinician.label}{clinician.secondaryLabel ? ` · ${clinician.secondaryLabel}` : ''}</option>)}
                  </select>
                </Field>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="appointment-date-new">Date</FieldLabel>
                  <Input id="appointment-date-new" name="date" type="date" min={serviceDate} max={`${Number(serviceDate.slice(0, 4)) + 1}${serviceDate.slice(4)}`} defaultValue={serviceDate} required disabled={isPending} />
                </Field>
                <Field>
                  <FieldLabel htmlFor="appointment-time-new">Time</FieldLabel>
                  <Input id="appointment-time-new" name="time" type="time" defaultValue="09:00" required disabled={isPending} />
                </Field>
              </div>
              <Field>
                <FieldLabel htmlFor="appointment-type-new">Visit type</FieldLabel>
                <select id="appointment-type-new" name="appointmentType" defaultValue="consultation" required disabled={isPending} className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground">
                  {appointmentTypes.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </Field>
            </FieldGroup>
            <DialogFooter>
              <DialogClose render={<Button type="button" variant="outline" disabled={isPending}>Cancel</Button>} />
              <Button type="submit" disabled={isPending || !patients.length || !departments.length}>
                <CalendarPlus data-icon="inline-start" />
                {isPending ? 'Scheduling…' : 'Schedule appointment'}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}

function RescheduleDialog({
  appointment,
  facilityId,
  disabled,
  onSaved,
}: {
  appointment: ScheduledAppointment
  facilityId: string
  disabled: boolean
  onSaved: () => void
}) {
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const [date, setDate] = useState(localDate(appointment.scheduledAt))
  const [time, setTime] = useState(localTime(appointment.scheduledAt))

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const scheduledAt = `${date}T${time}:00+00:00`
    startTransition(async () => {
      try {
        const result = await rescheduleAppointmentAction({
          appointmentId: appointment.id,
          facilityId,
          scheduledAt: new Date(scheduledAt).toISOString(),
        })
        if (!result.ok) {
          toast.error('Appointment was not rescheduled', { description: result.message })
          return
        }
        toast.success(result.message)
        setOpen(false)
        onSaved()
      } catch {
        toast.error('Appointment was not rescheduled', { description: 'Refresh and verify the schedule before retrying.' })
      }
    })
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button size="sm" variant="outline" disabled={disabled}>Reschedule</Button>} />
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Reschedule appointment</DialogTitle>
          <DialogDescription>Changes are recorded in the appointment history.</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="flex flex-col gap-5">
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor={`reschedule-date-${appointment.id}`}>Date · Sierra Leone</FieldLabel>
              <Input id={`reschedule-date-${appointment.id}`} type="date" value={date} onChange={(event) => setDate(event.target.value)} required disabled={isPending} />
            </Field>
            <Field>
              <FieldLabel htmlFor={`reschedule-time-${appointment.id}`}>Time</FieldLabel>
              <Input id={`reschedule-time-${appointment.id}`} type="time" value={time} onChange={(event) => setTime(event.target.value)} required disabled={isPending} />
            </Field>
          </FieldGroup>
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="outline" disabled={isPending}>Keep current time</Button>} />
            <Button type="submit" disabled={isPending}>{isPending ? 'Saving…' : 'Save new time'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
