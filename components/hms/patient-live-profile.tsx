import Link from "next/link"
import { ArrowLeft, CalendarClock, Mail, MapPin, Pencil, Phone, ShieldAlert, UserRound } from "lucide-react"

import { PatientRecordManagement } from "@/components/hms/patient-record-management"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { initials } from "@/lib/data"
import type { PatientProfile } from "@/lib/services/patients"

export function PatientLiveProfile({ profile }: { profile: PatientProfile }) {
  const patient = profile.patient
  const activeAllergies = profile.allergies.filter((allergy) => allergy.status === "active")

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <Button variant="outline" size="icon" nativeButton={false} render={<Link href="/patients" aria-label="Back to patients" />}>
            <ArrowLeft />
          </Button>
          <div className="min-w-0">
            <p className="truncate text-sm text-muted-foreground">Patients / {patient.name}</p>
            <p className="font-mono text-xs text-muted-foreground">{patient.mrn}</p>
          </div>
        </div>
        {profile.permissions.canEditDemographics ? (
          <Button variant="outline" nativeButton={false} render={<Link href={`/patients/${patient.id}/edit`} />}>
            <Pencil data-icon="inline-start" />
            Edit demographics
          </Button>
        ) : null}
      </div>

      <Card>
        <CardContent className="flex flex-col gap-5 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <Avatar className="size-14">
              <AvatarFallback className="bg-primary/10 text-primary">
                {initials(patient.name)}
              </AvatarFallback>
            </Avatar>
            <div className="flex min-w-0 flex-col gap-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-semibold text-foreground">{patient.name}</h1>
                <Badge variant="secondary">{patient.status}</Badge>
              </div>
              <p className="text-sm text-muted-foreground">
                {profile.facilityName} · {patient.age === null ? "Age not recorded" : `${patient.age} years`} · {patient.gender}
              </p>
            </div>
          </div>
          <p className="font-mono text-sm text-muted-foreground">{patient.mrn}</p>
        </CardContent>
      </Card>

      <Tabs defaultValue="overview">
        <TabsList className="flex h-auto flex-wrap justify-start">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="records">Contacts &amp; clinical safety</TabsTrigger>
          <TabsTrigger value="history">Registration history</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="mt-4">
          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle>Demographic information</CardTitle>
                <CardDescription>Protected patient details for this facility.</CardDescription>
              </CardHeader>
              <CardContent className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
                <InfoRow icon={UserRound} label="Date of birth" value={patient.dob || "Not recorded"} />
                <InfoRow icon={Phone} label="Primary phone" value={patient.phone || "Not recorded"} />
                <InfoRow icon={Mail} label="Email" value={patient.email || "Not recorded"} />
                <InfoRow icon={MapPin} label="Address" value={patient.address || "Not recorded"} />
                <InfoRow icon={CalendarClock} label="Registered" value={profile.createdAt} />
                <InfoRow icon={CalendarClock} label="Last modified" value={profile.updatedAt} />
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Allergy safety</CardTitle>
                <CardDescription>Active allergy information available to your role.</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                {!profile.permissions.canReadAllergies ? (
                  <p className="text-sm text-muted-foreground">Your role does not have access to view allergy details.</p>
                ) : activeAllergies.length ? (
                  activeAllergies.map((allergy) => (
                    <div key={allergy.id} className="flex flex-col gap-1 rounded-md border p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-medium">{allergy.allergen}</span>
                        <Badge variant={allergy.severity === "severe" ? "destructive" : "outline"}>
                          {allergy.severity}
                        </Badge>
                      </div>
                      <span className="text-sm text-muted-foreground">
                        {allergy.reaction || "Reaction not recorded"}
                      </span>
                    </div>
                  ))
                ) : (
                  <p className="text-sm text-muted-foreground">No active allergy records.</p>
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="records" className="mt-4">
          <PatientRecordManagement profile={profile} />
        </TabsContent>

        <TabsContent value="history" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle>Registration and modification history</CardTitle>
              <CardDescription>System-recorded changes; clinical notes and other clinical modules are not shown here.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <HistoryEntry title="Patient registered" date={profile.createdAt} actor="Authorized staff member" />
              {profile.permissions.canReadAudit ? (
                profile.auditEvents.length ? profile.auditEvents.map((event) => (
                  <HistoryEntry
                    key={event.id}
                    title={event.summary}
                    date={event.occurredAt}
                    actor={event.actorLabel}
                    detail={event.changedFields.length ? `Changed: ${event.changedFields.join(", ")}` : undefined}
                  />
                )) : (
                  <p className="text-sm text-muted-foreground">No additional audit events are available for this record.</p>
                )
              ) : (
                <p className="text-sm text-muted-foreground">Your role does not have access to audit history.</p>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  )
}

function InfoRow({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof Phone
  label: string
  value: string
}) {
  return (
    <div className="flex min-w-0 items-start gap-3">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
        <Icon aria-hidden="true" />
      </span>
      <div className="flex min-w-0 flex-col gap-1">
        <span className="text-xs text-muted-foreground">{label}</span>
        <span className="break-words text-sm text-foreground">{value}</span>
      </div>
    </div>
  )
}

function HistoryEntry({
  title,
  date,
  actor,
  detail,
}: {
  title: string
  date: string
  actor: string
  detail?: string
}) {
  return (
    <div className="flex gap-3">
      <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary" aria-hidden="true" />
      <div className="flex min-w-0 flex-1 flex-col gap-1 border-b pb-4 last:border-0 last:pb-0">
        <p className="text-sm font-medium">{title}</p>
        <p className="text-xs text-muted-foreground">{actor} · {date}</p>
        {detail ? <p className="text-sm text-muted-foreground">{detail}</p> : null}
      </div>
    </div>
  )
}
