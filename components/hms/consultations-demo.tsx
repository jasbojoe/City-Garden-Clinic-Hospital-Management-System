'use client'

import { useState } from 'react'
import { AlertCircle, ClipboardList, HeartPulse, Stethoscope } from 'lucide-react'

import { PageHeader } from '@/components/hms/page-header'
import { StatusBadge } from '@/components/hms/status-badge'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Separator } from '@/components/ui/separator'
import { getPatientEncounters } from '@/lib/hms-service'
import { initials, patients, queue } from '@/lib/data'

const demoVitals = [
  { label: 'Blood pressure', value: '128/82', unit: 'mmHg' },
  { label: 'Temperature', value: '37.1', unit: '°C' },
  { label: 'Pulse', value: '76', unit: 'bpm' },
  { label: 'Respiratory rate', value: '16', unit: '/min' },
  { label: 'Oxygen saturation', value: '98', unit: '%' },
  { label: 'Weight', value: '68.4', unit: 'kg' },
  { label: 'Height', value: '164', unit: 'cm' },
  { label: 'BMI', value: '25.4', unit: 'kg/m²' },
]

export function DemoConsultations() {
  const [activeId, setActiveId] = useState(queue.find((entry) => entry.status === 'in-consultation')?.id ?? queue[0]?.id)
  const active = queue.find((entry) => entry.id === activeId) ?? queue[0]
  const patient = patients.find((item) => item.mrn === active?.mrn)
  const priorEncounters = patient ? getPatientEncounters(patient.id) : []

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Clinical encounters"
        description="Nursing assessment and doctor consultation workspace."
        breadcrumbs={[{ label: 'Consultations' }]}
        actions={<Badge variant="outline">Read-only Demo</Badge>}
      />

      <Alert>
        <AlertCircle />
        <AlertTitle>Demo preview only</AlertTitle>
        <AlertDescription>Sample patient and clinical details are for interface review only. Editing, ordering, and finalization are disabled in Demo mode.</AlertDescription>
      </Alert>

      <div className="grid gap-6 xl:grid-cols-[19rem_minmax(0,1fr)]">
        <Card className="h-fit">
          <CardHeader>
            <CardTitle>Consultation queue</CardTitle>
            <CardDescription>Sample check-in list</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            {queue.filter((entry) => entry.status !== 'completed').map((entry) => (
              <button
                type="button"
                key={entry.id}
                onClick={() => setActiveId(entry.id)}
                aria-current={entry.id === active?.id ? 'true' : undefined}
                className={`flex items-center gap-3 rounded-md border p-3 text-left transition-colors ${entry.id === active?.id ? 'border-primary bg-accent' : 'border-border hover:bg-muted'}`}
              >
                <div className="flex size-9 shrink-0 items-center justify-center rounded-md bg-primary text-sm font-semibold text-primary-foreground tabular-nums">{entry.number}</div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{entry.patient}</p>
                  <p className="truncate text-xs text-muted-foreground">{entry.department} · {entry.waitMinutes} min</p>
                </div>
                <StatusBadge status={entry.priority} />
              </button>
            ))}
          </CardContent>
        </Card>

        {active && patient ? (
          <div className="flex min-w-0 flex-col gap-6">
            <Card>
              <CardHeader className="flex-row items-center gap-4">
                <Avatar className="size-12"><AvatarFallback>{initials(patient.name)}</AvatarFallback></Avatar>
                <div className="min-w-0 flex-1">
                  <CardTitle>{patient.name}</CardTitle>
                  <CardDescription>{patient.mrn} · {active.department} · {active.doctor}</CardDescription>
                </div>
                <StatusBadge status={active.status} />
              </CardHeader>
              <CardContent className="flex flex-col gap-5">
                <div className="flex flex-wrap gap-2">
                  {patient.allergies.length ? patient.allergies.map((allergy) => <Badge key={allergy} variant="destructive">Allergy: {allergy}</Badge>) : <Badge variant="secondary">No known allergies in this demo record</Badge>}
                </div>
                <Separator />
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {demoVitals.map((vital) => (
                    <div key={vital.label} className="rounded-md border p-3">
                      <p className="text-xs text-muted-foreground">{vital.label}</p>
                      <p className="mt-1 font-semibold tabular-nums">{vital.value} <span className="text-xs font-normal text-muted-foreground">{vital.unit}</span></p>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>

            <div className="grid gap-6 lg:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2"><HeartPulse className="size-5 text-primary" />Nursing assessment</CardTitle>
                  <CardDescription>Example readings only · no new observations saved</CardDescription>
                </CardHeader>
                <CardContent className="flex flex-col gap-4 text-sm">
                  <div><p className="text-xs text-muted-foreground">Presenting complaint</p><p className="mt-1">{priorEncounters[0]?.chiefComplaint ?? 'Follow-up assessment'}</p></div>
                  <div><p className="text-xs text-muted-foreground">Nursing observations</p><p className="mt-1">Sample assessment for layout preview. Verify all findings with the patient.</p></div>
                  <Badge variant="outline">Not recorded in a live chart</Badge>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2"><Stethoscope className="size-5 text-primary" />Consultation note</CardTitle>
                  <CardDescription>Prior demo history only</CardDescription>
                </CardHeader>
                <CardContent className="flex flex-col gap-4 text-sm">
                  {priorEncounters.slice(0, 2).map((encounter) => (
                    <div key={encounter.id} className="flex flex-col gap-1">
                      <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-medium">{encounter.chiefComplaint}</p><StatusBadge status={encounter.status} /></div>
                      <p className="text-xs text-muted-foreground">{encounter.date} · {encounter.doctor}</p>
                      <p className="text-muted-foreground">{encounter.diagnosis ?? 'No diagnosis recorded in this sample.'}</p>
                    </div>
                  ))}
                  <Separator />
                  <div className="flex items-center gap-2 text-muted-foreground"><ClipboardList className="size-4" />Orders and follow-up are disabled in Demo mode.</div>
                </CardContent>
              </Card>
            </div>
          </div>
        ) : (
          <Card><CardContent className="py-12 text-center text-sm text-muted-foreground">No sample patient is available.</CardContent></Card>
        )}
      </div>
    </div>
  )
}
