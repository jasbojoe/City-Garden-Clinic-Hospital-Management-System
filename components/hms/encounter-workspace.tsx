'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState, useTransition, type FormEvent } from 'react'
import { Activity, AlertTriangle, ArrowRight, Check, ClipboardList, HeartPulse, History, Plus, RefreshCw, Save, ShieldCheck, Stethoscope, UserRound } from 'lucide-react'
import { toast } from 'sonner'

import {
  beginClinicalEncounterAction,
  cancelClinicalEncounterAction,
  createClinicalAddendumAction,
  createEncounterOrderAction,
  finalizeClinicalEncounterAction,
  saveClinicalNoteAction,
  saveEncounterAssessmentAction,
  startClinicalEncounterAction,
} from '@/app/(dashboard)/(operational)/consultations/actions'
import { PageHeader } from '@/components/hms/page-header'
import { StatusBadge } from '@/components/hms/status-badge'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Separator } from '@/components/ui/separator'
import { Textarea } from '@/components/ui/textarea'
import type {
  ClinicalEncounterRecord,
  ClinicalNote,
  EncounterCandidate,
  EncounterWorkspace,
  PatientClinicalContext,
} from '@/lib/services/encounters'

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase()
}

function localTime(value: string) {
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return 'Time not recorded'
  return new Intl.DateTimeFormat('en-SL', {
    timeZone: 'Africa/Freetown',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date)
}

function candidateHref(candidate: EncounterCandidate, facilityId: string, serviceDate: string) {
  const params = new URLSearchParams({ facilityId, date: serviceDate })
  if (candidate.encounterId) params.set('encounterId', candidate.encounterId)
  else {
    params.set('appointmentId', candidate.appointmentId)
    if (candidate.queueEntryId) params.set('queueEntryId', candidate.queueEntryId)
  }
  return `/consultations?${params.toString()}`
}

export function EncounterWorkspaceView({ workspace }: { workspace: EncounterWorkspace }) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const selected = workspace.selectedCandidate

  function startEncounter() {
    if (!selected) return
    startTransition(async () => {
      const result = await startClinicalEncounterAction({
        facilityId: workspace.selectedFacilityId,
        appointmentId: selected.appointmentId,
        queueEntryId: selected.queueEntryId,
      })
      if (!result.ok) {
        toast.error('Encounter could not be started', { description: result.message })
        return
      }
      toast.success(result.message)
      router.push(`/consultations?facilityId=${workspace.selectedFacilityId}&date=${workspace.serviceDate}&encounterId=${result.id}`)
      router.refresh()
    })
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Clinical encounters"
        description="Facility-scoped assessment, consultation, orders, and follow-up. Clinical decisions remain with the treating clinician."
        breadcrumbs={[{ label: 'Consultations' }]}
        actions={(
          <Button type="button" variant="outline" onClick={() => router.refresh()}>
            <RefreshCw data-icon="inline-start" />Refresh
          </Button>
        )}
      />

      <Card>
        <CardContent className="py-4">
          <form action="/consultations" method="get" className="grid gap-4 sm:grid-cols-[minmax(12rem,1fr)_minmax(10rem,14rem)_auto] sm:items-end">
            <Field>
              <FieldLabel htmlFor="encounter-facility">Facility</FieldLabel>
              <select id="encounter-facility" name="facilityId" defaultValue={workspace.selectedFacilityId} className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground">
                {workspace.facilities.map((facility) => <option key={facility.id} value={facility.id}>{facility.name}</option>)}
              </select>
            </Field>
            <Field>
              <FieldLabel htmlFor="encounter-date">Service date · Sierra Leone</FieldLabel>
              <Input id="encounter-date" name="date" type="date" defaultValue={workspace.serviceDate} required />
            </Field>
            <Button type="submit" variant="secondary">Show queue</Button>
          </form>
        </CardContent>
      </Card>

      <div className="grid gap-6 xl:grid-cols-[19rem_minmax(0,1fr)]">
        <Card className="h-fit">
          <CardHeader>
            <div className="flex items-center justify-between gap-3">
              <CardTitle>Ready for consultation</CardTitle>
              <Badge variant="secondary">{workspace.candidates.length}</Badge>
            </div>
            <CardDescription>Checked-in patients at this facility</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            {workspace.candidates.map((candidate) => {
              const isSelected = candidate.appointmentId === selected?.appointmentId
              const label = candidate.encounterStatus === 'in_progress'
                ? 'In progress'
                : candidate.encounterStatus === 'waiting'
                  ? 'Waiting'
                  : candidate.encounterStatus === 'completed'
                    ? 'Completed'
                    : candidate.queueStatus?.replaceAll('_', ' ') ?? 'Checked in'
              return (
                <Link
                  key={candidate.appointmentId}
                  href={candidateHref(candidate, workspace.selectedFacilityId, workspace.serviceDate)}
                  aria-current={isSelected ? 'page' : undefined}
                  className={`flex items-center gap-3 rounded-md border p-3 transition-colors ${isSelected ? 'border-primary bg-accent' : 'border-border hover:bg-muted'}`}
                >
                  <div className="flex size-9 shrink-0 items-center justify-center rounded-md bg-primary text-sm font-semibold text-primary-foreground tabular-nums">
                    {candidate.queuePriority === 'emergency' ? <AlertTriangle className="size-4" aria-label="Emergency priority" /> : <UserRound className="size-4" aria-hidden="true" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{candidate.patientName}</p>
                    <p className="truncate text-xs text-muted-foreground">{candidate.patientMrn} · {candidate.departmentName}</p>
                  </div>
                  <Badge variant={candidate.encounterStatus === 'in_progress' ? 'default' : 'outline'}>{label}</Badge>
                </Link>
              )
            })}
            {!workspace.candidates.length ? (
              <div className="rounded-md border border-dashed p-6 text-center">
                <p className="font-medium">No checked-in patients</p>
                <p className="mt-1 text-sm text-muted-foreground">Patients appear here after appointment check-in.</p>
              </div>
            ) : null}
          </CardContent>
        </Card>

        {selected ? (
          <EncounterDetail
            key={workspace.record?.encounter.id ?? selected.appointmentId}
            workspace={workspace}
            candidate={selected}
            patient={workspace.record?.patient ?? workspace.patientContext}
            record={workspace.record}
            isPending={isPending}
            startEncounter={startEncounter}
          />
        ) : (
          <Card className="min-h-80">
            <CardContent className="flex min-h-80 flex-col items-center justify-center p-8 text-center">
              <Stethoscope className="size-8 text-muted-foreground" aria-hidden="true" />
              <p className="mt-4 font-medium">Select a patient from the queue</p>
              <p className="mt-1 max-w-md text-sm text-muted-foreground">Patient details and encounter history are loaded only after facility permissions are verified.</p>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  )
}

function EncounterDetail({
  workspace,
  candidate,
  patient,
  record,
  isPending,
  startEncounter,
}: {
  workspace: EncounterWorkspace
  candidate: EncounterCandidate
  patient: PatientClinicalContext | null
  record: ClinicalEncounterRecord | null
  isPending: boolean
  startEncounter: () => void
}) {
  const router = useRouter()
  const [isMutating, startTransition] = useTransition()
  const pending = isPending || isMutating
  const encounter = record?.encounter
  const status = encounter?.status
  const latestAssessment = record?.assessments[0] ?? null
  const latestNote = record?.notes.find((note) => note.status === 'draft')
    ?? record?.notes.find((note) => note.status === 'finalized')
    ?? record?.notes[0]
    ?? null
  const canRecord = Boolean(encounter && status === 'in_progress' && workspace.facilities.find((facility) => facility.id === workspace.selectedFacilityId)?.canWrite)
  const canConsult = Boolean(canRecord && workspace.facilities.find((facility) => facility.id === workspace.selectedFacilityId)?.canConsult)
  const canFinalize = Boolean(canRecord && workspace.facilities.find((facility) => facility.id === workspace.selectedFacilityId)?.canFinalize)
  const canCancel = Boolean(encounter && ['waiting', 'in_progress'].includes(status ?? '') && workspace.facilities.find((facility) => facility.id === workspace.selectedFacilityId)?.canCancel)
  const canAmend = Boolean(encounter && status === 'completed' && workspace.facilities.find((facility) => facility.id === workspace.selectedFacilityId)?.canAmend)

  function runMutation(
    operation: () => Promise<{ ok: boolean; message: string; id?: string }>,
    title: string,
  ) {
    startTransition(async () => {
      try {
        const result = await operation()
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

  function beginEncounter() {
    if (!encounter) return
    runMutation(
      () => beginClinicalEncounterAction({ encounterId: encounter.id, facilityId: workspace.selectedFacilityId }),
      'Consultation could not be started',
    )
  }

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <Card>
        <CardHeader className="flex-col gap-4 sm:flex-row sm:items-center">
          <Avatar className="size-12"><AvatarFallback>{initials(candidate.patientName)}</AvatarFallback></Avatar>
          <div className="min-w-0 flex-1">
            <CardTitle>{candidate.patientName}</CardTitle>
            <CardDescription>{candidate.patientMrn} · {candidate.departmentName} · {candidate.clinicianName ?? 'Clinician unassigned'}</CardDescription>
            <p className="mt-1 text-xs text-muted-foreground">Appointment {localTime(candidate.scheduledAt)} · {candidate.appointmentType.replaceAll('_', ' ')}</p>
          </div>
          {encounter ? <StatusBadge status={encounter.status.replaceAll('_', '-')} /> : <Badge variant="outline">Checked in</Badge>}
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-3">
          {encounter ? (
            <div className="flex min-w-0 flex-1 items-center gap-2 text-sm text-muted-foreground">
              <ShieldCheck className="size-4 text-primary" aria-hidden="true" />
              <span className="font-mono text-foreground">{encounter.reference}</span>
              <span>· Assigned to {record?.clinicianName ?? 'clinician'}</span>
            </div>
          ) : (
            <p className="min-w-0 flex-1 text-sm text-muted-foreground">Create a facility-scoped encounter record. Repeated starts return the same encounter.</p>
          )}
          {!encounter && workspace.facilities.find((facility) => facility.id === workspace.selectedFacilityId)?.canWrite ? (
            <Button type="button" disabled={pending} onClick={startEncounter}>
              <Plus data-icon="inline-start" />{isPending ? 'Starting…' : 'Start encounter'}
            </Button>
          ) : null}
          {encounter && status === 'waiting' && workspace.facilities.find((facility) => facility.id === workspace.selectedFacilityId)?.canWrite ? (
            <Button type="button" disabled={pending} onClick={beginEncounter}>
              <ArrowRight data-icon="inline-start" />Begin consultation
            </Button>
          ) : null}
        </CardContent>
      </Card>

      {patient ? <PatientSafetyContext patient={patient} /> : null}

      {record ? (
        <>
          <VitalsHistory assessments={record.assessments} />
          {canRecord && encounter ? (
            <NursingAssessmentForm
              key={`${encounter.id}-${latestAssessment?.id ?? 'empty'}`}
              encounterId={encounter.id}
              facilityId={workspace.selectedFacilityId}
              latestAssessment={latestAssessment}
              disabled={pending}
              onSave={(input) => runMutation(() => saveEncounterAssessmentAction(input), 'Nursing assessment could not be saved')}
            />
          ) : null}
          {canConsult && encounter ? (
            <ConsultationNoteForm
              key={`${encounter.id}-${latestNote?.id ?? 'empty'}`}
              encounterId={encounter.id}
              facilityId={workspace.selectedFacilityId}
              latestNote={latestNote}
              disabled={pending}
              canFinalize={canFinalize}
              onSave={(input) => runMutation(() => saveClinicalNoteAction(input), 'Consultation draft could not be saved')}
              onFinalize={() => runMutation(
                () => finalizeClinicalEncounterAction({ encounterId: encounter.id, facilityId: workspace.selectedFacilityId }),
                'Encounter could not be finalized',
              )}
            />
          ) : null}
          {canConsult && encounter && status === 'in_progress' ? (
            <OrderWorkspace
              encounterId={encounter.id}
              facilityId={workspace.selectedFacilityId}
              orders={record.orders}
              disabled={pending}
              onCreate={(input) => runMutation(() => createEncounterOrderAction(input), 'Clinical order could not be saved')}
            />
          ) : record.orders.length ? <OrdersReadOnly orders={record.orders} /> : null}
          <EncounterAuditTrail record={record} />
          {canCancel && encounter ? (
            <CancelEncounterForm
              disabled={pending}
              onCancel={(reason) => runMutation(
                () => cancelClinicalEncounterAction({ encounterId: encounter.id, facilityId: workspace.selectedFacilityId, reason }),
                'Encounter could not be cancelled',
              )}
            />
          ) : null}
          {canAmend && encounter ? (
            <AddendumForm
              disabled={pending}
              onSave={(content) => runMutation(
                () => createClinicalAddendumAction({ encounterId: encounter.id, facilityId: workspace.selectedFacilityId, content }),
                'Addendum could not be saved',
              )}
            />
          ) : null}
        </>
      ) : patient ? (
        <PatientHistory patient={patient} />
      ) : null}
    </div>
  )
}

function PatientSafetyContext({ patient }: { patient: PatientClinicalContext }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><AlertTriangle className="size-5 text-primary" />Patient summary & alerts</CardTitle>
        <CardDescription>{patient.gender} · {patient.dateOfBirth ? `DOB ${patient.dateOfBirth}` : 'Date of birth not recorded'} · {patient.status}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {patient.allergies.length ? (
          <Alert>
            <AlertTriangle />
            <AlertTitle>Recorded allergies</AlertTitle>
            <AlertDescription>
              <ul className="mt-2 flex flex-col gap-1">
                {patient.allergies.map((allergy, index) => (
                  <li key={`${allergy.allergen}-${index}`}><strong>{allergy.allergen}</strong>{allergy.reaction ? ` · ${allergy.reaction}` : ''} · {allergy.severity}</li>
                ))}
              </ul>
            </AlertDescription>
          </Alert>
        ) : <p className="text-sm text-muted-foreground">No active allergy records are available for this patient.</p>}
        {patient.previousEncounters.length ? (
          <div>
            <div className="mb-3 flex items-center gap-2 text-sm font-medium"><History className="size-4 text-muted-foreground" />Previous encounters</div>
            <div className="flex flex-col divide-y">
              {patient.previousEncounters.slice(0, 5).map((history) => (
                <div key={history.id} className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium">{history.chiefComplaint || 'Prior clinical encounter'}</span>
                    <span className="text-xs text-muted-foreground">{localTime(history.date)}</span>
                  </div>
                  <span className="text-sm text-muted-foreground">{history.reference} · {history.diagnosis || 'No diagnosis recorded'}</span>
                  {history.medicalHistory || history.surgicalHistory ? <p className="text-sm text-muted-foreground">{history.medicalHistory ? `Medical: ${history.medicalHistory}` : ''}{history.medicalHistory && history.surgicalHistory ? ' · ' : ''}{history.surgicalHistory ? `Surgical: ${history.surgicalHistory}` : ''}</p> : null}
                </div>
              ))}
            </div>
          </div>
        ) : <p className="text-sm text-muted-foreground">No previous completed encounters are available at this facility.</p>}
      </CardContent>
    </Card>
  )
}

function PatientHistory({ patient }: { patient: PatientClinicalContext }) {
  return (
    <Card>
      <CardHeader><CardTitle>Relevant medical history</CardTitle><CardDescription>Review this context before starting nursing assessment or consultation.</CardDescription></CardHeader>
      <CardContent>
        {patient.previousEncounters.length ? (
          <div className="flex flex-col divide-y">
            {patient.previousEncounters.map((history) => (
              <article key={history.id} className="flex flex-col gap-1 py-4 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-medium">{history.chiefComplaint || 'Prior encounter'}</h3><span className="text-xs text-muted-foreground">{localTime(history.date)}</span></div>
                <p className="text-sm text-muted-foreground">{history.reference} · {history.diagnosis || 'No diagnosis recorded'}</p>
                {history.medicalHistory ? <p className="text-sm"><span className="font-medium">Medical history:</span> {history.medicalHistory}</p> : null}
                {history.surgicalHistory ? <p className="text-sm"><span className="font-medium">Surgical history:</span> {history.surgicalHistory}</p> : null}
              </article>
            ))}
          </div>
        ) : <p className="text-sm text-muted-foreground">No previous completed encounters are available.</p>}
      </CardContent>
    </Card>
  )
}

function VitalsHistory({ assessments }: { assessments: ClinicalEncounterRecord['assessments'] }) {
  const latest = assessments[0]

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Activity className="size-5 text-primary" />Latest observations</CardTitle>
        <CardDescription>{latest ? `Recorded by ${latest.recordedBy} · ${localTime(latest.recordedAt)}` : 'Values are clearly marked when not yet recorded.'}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[
            ['Blood pressure', latest?.systolicBloodPressure != null && latest.diastolicBloodPressure != null ? `${latest.systolicBloodPressure}/${latest.diastolicBloodPressure}` : null, 'mmHg'],
            ['Temperature', latest?.temperatureCelsius ?? null, '°C'],
            ['Pulse', latest?.pulseBpm ?? null, 'bpm'],
            ['Respiratory rate', latest?.respiratoryRateBpm ?? null, '/min'],
            ['Oxygen saturation', latest?.oxygenSaturationPercent ?? null, '%'],
            ['Weight', latest?.weightKg ?? null, 'kg'],
            ['Height', latest?.heightCm ?? null, 'cm'],
            ['BMI', latest?.bmi ?? null, 'kg/m²'],
            ['Pain score', latest?.painScore ?? null, '/10'],
          ].map(([label, value, unit]) => (
            <div key={label} className="rounded-md border p-3">
              <p className="text-xs text-muted-foreground">{label}</p>
              <p className="mt-1 font-semibold tabular-nums">{value == null || value === '' ? 'Not recorded' : value} <span className="text-xs font-normal text-muted-foreground">{value == null || value === '' ? '' : unit}</span></p>
            </div>
          ))}
        </div>
        {latest?.presentingComplaint ? <p className="text-sm"><span className="font-medium">Presenting complaint:</span> {latest.presentingComplaint}</p> : null}
        {latest?.nursingObservations ? <p className="text-sm text-muted-foreground"><span className="font-medium text-foreground">Nursing observations:</span> {latest.nursingObservations}</p> : null}
        {assessments.length > 1 ? <details className="text-sm"><summary className="cursor-pointer font-medium">Earlier assessments ({assessments.length - 1})</summary><ol className="mt-3 flex flex-col gap-2 border-l pl-4">{assessments.slice(1).map((assessment) => <li key={assessment.id}><span className="font-medium">{localTime(assessment.recordedAt)}</span><span className="text-muted-foreground"> · {assessment.recordedBy} · {assessment.systolicBloodPressure ?? '—'}/{assessment.diastolicBloodPressure ?? '—'} mmHg · {assessment.temperatureCelsius ?? '—'} °C</span></li>)}</ol></details> : null}
      </CardContent>
    </Card>
  )
}

function NursingAssessmentForm({
  encounterId,
  facilityId,
  latestAssessment,
  disabled,
  onSave,
}: {
  encounterId: string
  facilityId: string
  latestAssessment: ClinicalEncounterRecord['assessments'][number] | null
  disabled: boolean
  onSave: (input: Record<string, unknown>) => void
}) {
  const [weight, setWeight] = useState(latestAssessment?.weightKg?.toString() ?? '')
  const [height, setHeight] = useState(latestAssessment?.heightCm?.toString() ?? '')
  const bmi = weight && height && Number(height) > 0 ? (Number(weight) / ((Number(height) / 100) ** 2)).toFixed(2) : null

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const numberValue = (name: string) => {
      const raw = form.get(name)?.toString().trim() ?? ''
      return raw === '' ? undefined : Number(raw)
    }
    onSave({
      encounterId,
      facilityId,
      systolicBloodPressure: numberValue('systolicBloodPressure'),
      diastolicBloodPressure: numberValue('diastolicBloodPressure'),
      temperatureCelsius: numberValue('temperatureCelsius'),
      pulseBpm: numberValue('pulseBpm'),
      respiratoryRateBpm: numberValue('respiratoryRateBpm'),
      oxygenSaturationPercent: numberValue('oxygenSaturationPercent'),
      weightKg: numberValue('weightKg'),
      heightCm: numberValue('heightCm'),
      painScore: numberValue('painScore'),
      presentingComplaint: form.get('presentingComplaint')?.toString().trim() || undefined,
      nursingObservations: form.get('nursingObservations')?.toString().trim() || undefined,
    })
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><HeartPulse className="size-5 text-primary" />Nursing assessment</CardTitle>
        <CardDescription>Each saved assessment is timestamped and attributed to the responsible staff member.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="flex flex-col gap-5">
          <FieldGroup>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <NumberField id="systolicBloodPressure" label="Systolic blood pressure" unit="mmHg" min={40} max={300} value={latestAssessment?.systolicBloodPressure} onChange={() => {}} />
              <NumberField id="diastolicBloodPressure" label="Diastolic blood pressure" unit="mmHg" min={20} max={200} value={latestAssessment?.diastolicBloodPressure} onChange={() => {}} />
              <NumberField id="temperatureCelsius" label="Temperature" unit="°C" min={25} max={45} step="0.1" value={latestAssessment?.temperatureCelsius} onChange={() => {}} />
              <NumberField id="pulseBpm" label="Pulse rate" unit="bpm" min={20} max={300} value={latestAssessment?.pulseBpm} onChange={() => {}} />
              <NumberField id="respiratoryRateBpm" label="Respiratory rate" unit="/min" min={5} max={80} value={latestAssessment?.respiratoryRateBpm} onChange={() => {}} />
              <NumberField id="oxygenSaturationPercent" label="Oxygen saturation" unit="%" min={0} max={100} value={latestAssessment?.oxygenSaturationPercent} onChange={() => {}} />
              <NumberField id="weightKg" label="Weight" unit="kg" min={0.2} max={500} step="0.1" value={latestAssessment?.weightKg} onChange={setWeight} />
              <NumberField id="heightCm" label="Height" unit="cm" min={20} max={250} step="0.1" value={latestAssessment?.heightCm} onChange={setHeight} />
              <NumberField id="painScore" label="Pain score" unit="/10" min={0} max={10} value={latestAssessment?.painScore} onChange={() => {}} />
            </div>
            <div aria-live="polite" className="rounded-md bg-muted/50 px-3 py-2 text-sm">
              <span className="font-medium">Calculated BMI:</span> {bmi ?? 'Not available'}{bmi ? ' kg/m²' : ' · record both weight and height'}
            </div>
            <Field>
              <FieldLabel htmlFor="presentingComplaint">Presenting complaint</FieldLabel>
              <Textarea id="presentingComplaint" name="presentingComplaint" rows={2} maxLength={2000} defaultValue={latestAssessment?.presentingComplaint ?? ''} disabled={disabled} />
            </Field>
            <Field>
              <FieldLabel htmlFor="nursingObservations">Nursing observations</FieldLabel>
              <Textarea id="nursingObservations" name="nursingObservations" rows={3} maxLength={5000} defaultValue={latestAssessment?.nursingObservations ?? ''} disabled={disabled} />
            </Field>
          </FieldGroup>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-muted-foreground">A new assessment is appended; earlier entries remain in encounter history.</p>
            <Button type="submit" disabled={disabled}><Save data-icon="inline-start" />Save assessment</Button>
          </div>
        </form>
      </CardContent>
    </Card>
  )
}

function NumberField({
  id,
  label,
  unit,
  min,
  max,
  step = '1',
  value,
  onChange,
}: {
  id: string
  label: string
  unit: string
  min: number
  max: number
  step?: string
  value?: number | null
  onChange: (value: string) => void
}) {
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label} <span className="font-normal text-muted-foreground">({unit})</span></FieldLabel>
      <Input id={id} name={id} type="number" min={min} max={max} step={step} defaultValue={value ?? ''} onChange={(event) => onChange(event.target.value)} />
    </Field>
  )
}

const noteFields = [
  ['historyOfPresentIllness', 'History of presenting illness', 3],
  ['medicalHistory', 'Relevant medical history', 2],
  ['surgicalHistory', 'Relevant surgical history', 2],
  ['clinicalExamination', 'Clinical examination', 3],
  ['clinicalFindings', 'Clinical findings', 3],
  ['diagnosis', 'Diagnosis / assessment', 2],
  ['differentialDiagnosis', 'Differential diagnosis', 2],
  ['treatmentPlan', 'Treatment plan', 3],
  ['clinicalNotes', 'Clinical notes', 3],
  ['followUpInstructions', 'Follow-up instructions', 2],
] as const

type NoteFormValues = Record<(typeof noteFields)[number][0], string>

function emptyNote(): NoteFormValues {
  return Object.fromEntries(noteFields.map(([key]) => [key, ''])) as NoteFormValues
}

function noteToForm(note: ClinicalNote | null): NoteFormValues {
  if (!note) return emptyNote()
  return Object.fromEntries(noteFields.map(([key]) => [key, note[key]])) as NoteFormValues
}

function ConsultationNoteForm({
  encounterId,
  facilityId,
  latestNote,
  disabled,
  canFinalize,
  onSave,
  onFinalize,
}: {
  encounterId: string
  facilityId: string
  latestNote: ClinicalNote | null
  disabled: boolean
  canFinalize: boolean
  onSave: (input: Record<string, unknown>) => void
  onFinalize: () => void
}) {
  const [note, setNote] = useState(() => noteToForm(latestNote))
  const isFinalized = latestNote?.status === 'finalized' || latestNote?.status === 'addendum'
  const canFinalizeSavedDraft = Boolean(canFinalize && latestNote?.status === 'draft' && latestNote.diagnosis.trim())

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    onSave({ encounterId, facilityId, ...note })
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Stethoscope className="size-5 text-primary" />Doctor consultation</CardTitle>
        <CardDescription>SOAP-style clinical documentation. Each save creates a revision; finalized notes cannot be overwritten.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        {latestNote ? <div className="flex flex-wrap items-center gap-2"><Badge variant={isFinalized ? 'default' : 'secondary'}>{isFinalized ? 'Finalized record' : `Draft revision ${latestNote.revision}`}</Badge><span className="text-xs text-muted-foreground">Saved by {latestNote.author} · {localTime(latestNote.createdAt)}</span></div> : null}
        {isFinalized ? (
          <div className="flex flex-col gap-4">
            {noteFields.map(([key, label]) => note[key] ? <div key={key}><p className="text-xs font-medium text-muted-foreground">{label}</p><p className="mt-1 whitespace-pre-wrap text-sm">{note[key]}</p></div> : null)}
            {latestNote?.status === 'addendum' ? <Alert><AlertTitle>Latest entry is an addendum</AlertTitle><AlertDescription>This addendum is appended to the original finalized consultation. Earlier note revisions remain unchanged.</AlertDescription></Alert> : null}
          </div>
        ) : (
          <form onSubmit={submit} className="flex flex-col gap-5">
            <FieldGroup>
              {noteFields.map(([key, label, rows]) => (
                <Field key={key}>
                  <FieldLabel htmlFor={`note-${key}`}>{label}{key === 'diagnosis' ? ' · required before finalization' : ''}</FieldLabel>
                  <Textarea
                    id={`note-${key}`}
                    rows={rows}
                    maxLength={key === 'clinicalNotes' ? 10000 : 5000}
                    value={note[key]}
                    onChange={(event) => setNote((current) => ({ ...current, [key]: event.target.value }))}
                    disabled={disabled}
                  />
                </Field>
              ))}
            </FieldGroup>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-muted-foreground">A diagnosis is entered by the treating clinician, never generated by the system.</p>
              <div className="flex flex-wrap gap-2">
                <Button type="submit" variant="outline" disabled={disabled}><Save data-icon="inline-start" />Save draft</Button>
                {canFinalize ? <Button type="button" disabled={disabled || !canFinalizeSavedDraft} onClick={onFinalize}><Check data-icon="inline-start" />Finalize encounter</Button> : null}
              </div>
            </div>
            {canFinalize && !canFinalizeSavedDraft ? <p className="text-right text-xs text-muted-foreground">Save a draft with a documented diagnosis before finalization.</p> : null}
          </form>
        )}
      </CardContent>
    </Card>
  )
}

function OrderWorkspace({
  encounterId,
  facilityId,
  orders,
  disabled,
  onCreate,
}: {
  encounterId: string
  facilityId: string
  orders: ClinicalEncounterRecord['orders']
  disabled: boolean
  onCreate: (input: Record<string, unknown>) => void
}) {
  const [orderType, setOrderType] = useState<'lab_test' | 'medication' | 'referral' | 'follow_up'>('lab_test')

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const orderName = String(form.get('orderName') ?? '').trim()
    let details: Record<string, string | null | undefined> = {}
    if (orderType === 'lab_test') {
      details = {
        testCode: String(form.get('testCode') ?? '').trim(),
        priority: String(form.get('priority') ?? 'routine'),
        instructions: String(form.get('instructions') ?? '').trim() || undefined,
      }
    } else if (orderType === 'medication') {
      details = {
        medicineName: String(form.get('medicineName') ?? '').trim(),
        strength: String(form.get('strength') ?? '').trim() || undefined,
        dose: String(form.get('dose') ?? '').trim(),
        route: String(form.get('route') ?? '').trim(),
        frequency: String(form.get('frequency') ?? '').trim(),
        duration: String(form.get('duration') ?? '').trim() || undefined,
        instructions: String(form.get('instructions') ?? '').trim() || undefined,
      }
    } else if (orderType === 'referral') {
      details = { service: String(form.get('service') ?? '').trim(), reason: String(form.get('reason') ?? '').trim() }
    } else {
      details = {
        recommendedDate: String(form.get('recommendedDate') ?? '').trim() || null,
        instructions: String(form.get('instructions') ?? '').trim() || undefined,
      }
    }
    onCreate({ encounterId, facilityId, orderType, orderName, details })
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><ClipboardList className="size-5 text-primary" />Clinical orders & follow-up</CardTitle>
        <CardDescription>Orders are structured for future Laboratory and Pharmacy workflows. Results and dispensing are not recorded here.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <form onSubmit={submit} className="flex flex-col gap-4 rounded-md border p-4">
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="encounter-order-type">Order type</FieldLabel>
              <select id="encounter-order-type" value={orderType} onChange={(event) => setOrderType(event.target.value as typeof orderType)} disabled={disabled} className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground">
                <option value="lab_test">Laboratory test order</option>
                <option value="medication">Medication prescription</option>
                <option value="referral">Referral</option>
                <option value="follow_up">Follow-up appointment request</option>
              </select>
            </Field>
            <Field><FieldLabel htmlFor="orderName">Order name</FieldLabel><Input id="orderName" name="orderName" maxLength={160} required disabled={disabled} /></Field>
            {orderType === 'lab_test' ? <>
              <div className="grid gap-4 sm:grid-cols-2"><Field><FieldLabel htmlFor="testCode">Test code</FieldLabel><Input id="testCode" name="testCode" maxLength={80} required disabled={disabled} /></Field><Field><FieldLabel htmlFor="priority">Priority</FieldLabel><select id="priority" name="priority" defaultValue="routine" disabled={disabled} className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground"><option value="routine">Routine</option><option value="urgent">Urgent</option></select></Field></div>
              <Field><FieldLabel htmlFor="labInstructions">Instructions</FieldLabel><Textarea id="labInstructions" name="instructions" maxLength={1000} rows={2} disabled={disabled} /></Field>
            </> : null}
            {orderType === 'medication' ? <>
              <div className="grid gap-4 sm:grid-cols-2"><Field><FieldLabel htmlFor="medicineName">Medicine name</FieldLabel><Input id="medicineName" name="medicineName" maxLength={160} required disabled={disabled} /></Field><Field><FieldLabel htmlFor="strength">Strength</FieldLabel><Input id="strength" name="strength" maxLength={80} disabled={disabled} /></Field></div>
              <div className="grid gap-4 sm:grid-cols-2"><Field><FieldLabel htmlFor="dose">Dose</FieldLabel><Input id="dose" name="dose" maxLength={120} required disabled={disabled} /></Field><Field><FieldLabel htmlFor="route">Route</FieldLabel><Input id="route" name="route" maxLength={80} placeholder="e.g. oral" required disabled={disabled} /></Field></div>
              <div className="grid gap-4 sm:grid-cols-2"><Field><FieldLabel htmlFor="frequency">Frequency</FieldLabel><Input id="frequency" name="frequency" maxLength={120} required disabled={disabled} /></Field><Field><FieldLabel htmlFor="duration">Duration</FieldLabel><Input id="duration" name="duration" maxLength={120} disabled={disabled} /></Field></div>
              <Field><FieldLabel htmlFor="medicationInstructions">Instructions</FieldLabel><Textarea id="medicationInstructions" name="instructions" maxLength={1000} rows={2} disabled={disabled} /></Field>
            </> : null}
            {orderType === 'referral' ? <>
              <Field><FieldLabel htmlFor="service">Referred service</FieldLabel><Input id="service" name="service" maxLength={160} required disabled={disabled} /></Field>
              <Field><FieldLabel htmlFor="reason">Reason for referral</FieldLabel><Textarea id="reason" name="reason" maxLength={1000} rows={2} required disabled={disabled} /></Field>
            </> : null}
            {orderType === 'follow_up' ? <>
              <Field><FieldLabel htmlFor="recommendedDate">Recommended date</FieldLabel><Input id="recommendedDate" name="recommendedDate" type="date" disabled={disabled} /></Field>
              <Field><FieldLabel htmlFor="followUpInstructions">Instructions</FieldLabel><Textarea id="followUpInstructions" name="instructions" maxLength={1000} rows={2} disabled={disabled} /></Field>
            </> : null}
          </FieldGroup>
          <div className="flex justify-end"><Button type="submit" variant="outline" disabled={disabled}><Plus data-icon="inline-start" />Add structured order</Button></div>
        </form>
        {orders.length ? <OrdersReadOnly orders={orders} /> : <p className="text-sm text-muted-foreground">No laboratory, medication, referral, or follow-up orders have been recorded.</p>}
      </CardContent>
    </Card>
  )
}

function OrdersReadOnly({ orders }: { orders: ClinicalEncounterRecord['orders'] }) {
  return (
    <div className="flex flex-col gap-2">
      {orders.map((order) => (
        <div key={order.id} className="flex flex-col gap-2 rounded-md border p-3 sm:flex-row sm:items-center">
          <div className="min-w-0 flex-1"><p className="font-medium">{order.name}</p><p className="text-xs text-muted-foreground">{order.type.replaceAll('_', ' ')} · {localTime(order.orderedAt)} · {order.orderedBy}</p><p className="mt-1 text-sm text-muted-foreground">{Object.entries(order.details).filter(([, value]) => value).map(([key, value]) => `${key.replaceAll(/([A-Z])/g, ' $1')}: ${value}`).join(' · ')}</p></div>
          <Badge variant={order.status === 'ordered' ? 'secondary' : 'outline'}>{order.status}</Badge>
        </div>
      ))}
    </div>
  )
}

function EncounterAuditTrail({ record }: { record: ClinicalEncounterRecord }) {
  return (
    <Card>
      <CardHeader><CardTitle className="flex items-center gap-2"><History className="size-5 text-primary" />Encounter history</CardTitle><CardDescription>Append-only workflow events and note revision history.</CardDescription></CardHeader>
      <CardContent className="flex flex-col gap-3">
        {record.events.map((event, index) => (
          <div key={`${event.type}-${event.createdAt}-${index}`} className="flex gap-3 border-b pb-3 last:border-0 last:pb-0">
            <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary" aria-hidden="true" />
            <div className="min-w-0 flex-1"><p className="text-sm font-medium">{event.type.replaceAll('_', ' ')}</p><p className="text-xs text-muted-foreground">{event.actor ?? 'Staff member'} · {localTime(event.createdAt)}{event.previousStatus ? ` · ${event.previousStatus} → ${event.status}` : ''}</p></div>
          </div>
        ))}
        {record.notes.map((note) => (
          <div key={note.id} className="flex gap-3 border-b pb-3 last:border-0 last:pb-0">
            <span className="mt-1.5 size-2 shrink-0 rounded-full bg-muted-foreground" aria-hidden="true" />
            <div><p className="text-sm font-medium">Consultation note revision {note.revision} · {note.status}</p><p className="text-xs text-muted-foreground">{note.author} · {localTime(note.createdAt)}{note.finalizedAt ? ` · finalized ${localTime(note.finalizedAt)}` : ''}</p>{note.status === 'addendum' ? <p className="mt-2 whitespace-pre-wrap text-sm">{note.clinicalNotes}</p> : null}</div>
          </div>
        ))}
      </CardContent>
    </Card>
  )
}

function CancelEncounterForm({ disabled, onCancel }: { disabled: boolean; onCancel: (reason: string) => void }) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const reason = new FormData(event.currentTarget).get('cancellationReason')?.toString().trim() ?? ''
    if (reason.length < 5) {
      toast.error('Add a cancellation reason of at least 5 characters.')
      return
    }
    if (window.confirm('Cancel this encounter and its linked appointment and queue entry? This cannot be undone.')) onCancel(reason)
  }

  return (
    <Card>
      <CardHeader><CardTitle>Cancel encounter</CardTitle><CardDescription>Cancellation closes the linked appointment and queue entry together and is recorded in the audit history.</CardDescription></CardHeader>
      <CardContent>
        <form onSubmit={submit} className="flex flex-col gap-4 sm:flex-row sm:items-end">
          <Field className="flex-1"><FieldLabel htmlFor="cancellationReason">Reason</FieldLabel><Input id="cancellationReason" name="cancellationReason" minLength={5} maxLength={1000} required disabled={disabled} /></Field>
          <Button type="submit" variant="outline" disabled={disabled}>Cancel encounter</Button>
        </form>
      </CardContent>
    </Card>
  )
}

function AddendumForm({ disabled, onSave }: { disabled: boolean; onSave: (content: string) => void }) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const content = new FormData(event.currentTarget).get('addendum')?.toString().trim() ?? ''
    if (!content) return
    if (window.confirm('Append this addendum to the finalized clinical record? Existing notes will not be changed.')) onSave(content)
  }

  return (
    <Card>
      <CardHeader><CardTitle>Controlled amendment</CardTitle><CardDescription>Finalized records are immutable. Authorized clinicians can append a dated addendum with a complete audit event.</CardDescription></CardHeader>
      <CardContent>
        <form onSubmit={submit} className="flex flex-col gap-4">
          <Field><FieldLabel htmlFor="addendum">Addendum</FieldLabel><Textarea id="addendum" name="addendum" rows={3} minLength={1} maxLength={5000} required disabled={disabled} /></Field>
          <div className="flex justify-end"><Button type="submit" variant="outline" disabled={disabled}><Plus data-icon="inline-start" />Append addendum</Button></div>
        </form>
      </CardContent>
    </Card>
  )
}
