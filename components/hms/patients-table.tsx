"use client"

import { useRef, useState, useTransition, type FormEvent } from "react"
import Link from "next/link"
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  MoreHorizontal,
  Pencil,
  Search,
} from "lucide-react"
import { toast } from "sonner"

import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { StatusBadge } from "@/components/hms/status-badge"
import { searchPatientsAction } from "@/app/(dashboard)/patients/actions"
import { initials, type Patient } from "@/lib/data"
import type { PatientDirectory, PatientSearch } from "@/lib/services/patients"

const PAGE_SIZE = 6

export function PatientsTable({ initialDirectory }: { initialDirectory: PatientDirectory }) {
  const [directory, setDirectory] = useState(initialDirectory)
  const [query, setQuery] = useState("")
  const [status, setStatus] = useState<PatientSearch["status"]>("all")
  const [facilityId, setFacilityId] = useState("all")
  const [isSearching, startSearch] = useTransition()
  const requestSequence = useRef(0)
  const pageCount = Math.max(1, Math.ceil(directory.total / PAGE_SIZE))

  function loadPage(page: number, nextStatus = status, nextFacilityId = facilityId) {
    const request = ++requestSequence.current
    startSearch(async () => {
      const result = await searchPatientsAction({
        query,
        status: nextStatus,
        facilityId: nextFacilityId,
        page,
        pageSize: PAGE_SIZE,
      })

      if (request !== requestSequence.current) return
      if (result.error || !result.data) {
        toast.error("Patient search failed", {
          description: result.error ?? "Patient records could not be loaded.",
        })
        return
      }
      setDirectory(result.data)
    })
  }

  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    loadPage(1)
  }

  function handleStatusChange(value: string | null) {
    if (!value) return
    setStatus(value as PatientSearch["status"])
    loadPage(1, value as PatientSearch["status"], facilityId)
  }

  function handleFacilityChange(value: string | null) {
    if (!value) return
    setFacilityId(value)
    loadPage(1, status, value)
  }

  return (
    <div className="flex flex-col gap-4" aria-busy={isSearching}>
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <form onSubmit={handleSearch} className="flex items-center gap-2">
          <InputGroup className="md:max-w-sm">
            <InputGroupInput
              aria-label="Search patients by name, phone, or medical record number"
              placeholder="Search name, phone, or MRN…"
              value={query}
              maxLength={100}
              onChange={(event) => setQuery(event.target.value)}
            />
            <InputGroupAddon>
              <Search aria-hidden="true" />
            </InputGroupAddon>
          </InputGroup>
          <Button type="submit" variant="outline" disabled={isSearching}>
            {isSearching ? "Searching…" : "Search"}
          </Button>
        </form>

        <div className="flex flex-wrap items-center gap-2 lg:ml-auto">
          <Select value={status ?? "all"} onValueChange={handleStatusChange}>
            <SelectTrigger className="w-36" aria-label="Filter patients by status">
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              <SelectItem value="active">Active</SelectItem>
              <SelectItem value="admitted">Admitted</SelectItem>
              <SelectItem value="discharged">Discharged</SelectItem>
              <SelectItem value="inactive">Inactive</SelectItem>
            </SelectContent>
          </Select>

          {directory.facilities.length > 1 ? (
            <Select value={facilityId} onValueChange={handleFacilityChange}>
              <SelectTrigger className="w-48" aria-label="Filter patients by facility">
                <SelectValue placeholder="Facility" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All facilities</SelectItem>
                {directory.facilities.map((facility) => (
                  <SelectItem key={facility.id} value={facility.id}>
                    {facility.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : null}
        </div>
      </div>

      <div className="flex flex-col gap-2 md:hidden" aria-live="polite">
        {directory.patients.map((patient) => (
          <PatientMobileCard key={patient.id} patient={patient} isDemo={directory.isDemo} />
        ))}
        {directory.patients.length === 0 ? (
          <p className="rounded-lg border p-6 text-center text-sm text-muted-foreground">No patients match these filters.</p>
        ) : null}
      </div>

      <div className="hidden overflow-hidden rounded-lg border border-border md:block" aria-live="polite">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/50">
              <TableHead>Patient</TableHead>
              <TableHead className="hidden sm:table-cell">MRN</TableHead>
              <TableHead className="hidden md:table-cell">{directory.isDemo ? "Department" : "Facility"}</TableHead>
              <TableHead className="hidden lg:table-cell">Age / Gender</TableHead>
              <TableHead className="hidden lg:table-cell">{directory.isDemo ? "Last Visit" : "Registered"}</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="w-10"><span className="sr-only">Actions</span></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {directory.patients.map((patient) => (
              <PatientRow key={patient.id} patient={patient} isDemo={directory.isDemo} />
            ))}
            {directory.patients.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="py-10 text-center text-sm text-muted-foreground">
                  No patients match these filters.
                </TableCell>
              </TableRow>
            ) : null}
          </TableBody>
        </Table>
      </div>

      <div className="flex flex-col items-center justify-between gap-3 sm:flex-row">
        <p className="text-sm text-muted-foreground" aria-live="polite">
          Showing {directory.patients.length} of {directory.total} patients
        </p>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={isSearching || directory.page <= 1}
            onClick={() => loadPage(directory.page - 1)}
          >
            <ChevronLeft data-icon="inline-start" />
            Previous
          </Button>
          <span className="text-sm text-muted-foreground" aria-live="polite">
            Page {directory.page} of {pageCount}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={isSearching || directory.page >= pageCount}
            onClick={() => loadPage(directory.page + 1)}
          >
            Next
            <ChevronRight data-icon="inline-end" />
          </Button>
        </div>
      </div>
    </div>
  )
}

function PatientMobileCard({ patient, isDemo }: { patient: Patient; isDemo: boolean }) {
  const location = isDemo ? patient.department : patient.facilityName ?? "Assigned facility"

  return (
    <article className="rounded-lg border bg-card p-3">
      <div className="flex min-w-0 items-start gap-3">
        <Avatar className="size-10 shrink-0">
          <AvatarFallback className="bg-accent text-accent-foreground text-xs">
            {initials(patient.name)}
          </AvatarFallback>
        </Avatar>
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-start justify-between gap-2">
            <Link href={`/patients/${patient.id}`} className="truncate text-sm font-medium text-foreground hover:text-primary hover:underline">
              {patient.name}
            </Link>
            <StatusBadge status={patient.status} />
          </div>
          <p className="mt-1 truncate font-mono text-xs text-muted-foreground">{patient.mrn}</p>
          <p className="mt-1 truncate text-xs text-muted-foreground">{location}</p>
          <p className="mt-1 text-xs text-muted-foreground">
            {patient.age === null ? "Age not recorded" : `${patient.age} years`} · {patient.gender}
            {patient.phone ? ` · ${patient.phone}` : ""}
          </p>
        </div>
      </div>
      {!isDemo ? (
        <div className="mt-3 flex gap-2 border-t pt-3">
          <Button variant="outline" size="sm" nativeButton={false} render={<Link href={`/patients/${patient.id}`} />}>View profile</Button>
          <Button variant="outline" size="sm" nativeButton={false} render={<Link href={`/patients/${patient.id}/edit`} />}>Edit demographics</Button>
        </div>
      ) : null}
    </article>
  )
}

function PatientRow({ patient, isDemo }: { patient: Patient; isDemo: boolean }) {
  const secondary = [
    patient.bloodGroup !== "Not recorded" ? patient.bloodGroup : null,
    patient.phone || null,
  ].filter(Boolean).join(" · ")

  return (
    <TableRow>
      <TableCell>
        <div className="flex items-center gap-3">
          <Avatar className="size-9">
            <AvatarFallback className="bg-accent text-accent-foreground text-xs">
              {initials(patient.name)}
            </AvatarFallback>
          </Avatar>
          <div className="flex min-w-0 flex-col">
            <Link
              href={`/patients/${patient.id}`}
              className="truncate text-sm font-medium text-foreground hover:text-primary hover:underline"
            >
              {patient.name}
            </Link>
            <span className="truncate text-xs text-muted-foreground">
              {secondary || "Contact details not recorded"}
            </span>
          </div>
        </div>
      </TableCell>
      <TableCell className="hidden font-mono text-xs text-muted-foreground sm:table-cell">
        {patient.mrn}
      </TableCell>
      <TableCell className="hidden text-sm md:table-cell">
        {isDemo ? patient.department : patient.facilityName ?? "Assigned facility"}
      </TableCell>
      <TableCell className="hidden text-sm text-muted-foreground lg:table-cell">
        {patient.age === null ? "—" : `${patient.age} yrs`} · {patient.gender}
      </TableCell>
      <TableCell className="hidden text-sm text-muted-foreground lg:table-cell">
        {isDemo ? patient.lastVisit : patient.registeredAt ?? "Not recorded"}
      </TableCell>
      <TableCell><StatusBadge status={patient.status} /></TableCell>
      <TableCell>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${patient.name}`}><MoreHorizontal /></Button>}
          />
          <DropdownMenuContent align="end">
            <DropdownMenuItem render={<Link href={`/patients/${patient.id}`} />}>
              <Eye />
              View profile
            </DropdownMenuItem>
            {!isDemo ? (
              <DropdownMenuItem render={<Link href={`/patients/${patient.id}/edit`} />}>
                <Pencil />
                Edit demographics
              </DropdownMenuItem>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      </TableCell>
    </TableRow>
  )
}
