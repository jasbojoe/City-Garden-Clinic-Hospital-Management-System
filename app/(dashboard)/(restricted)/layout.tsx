import type { ReactNode } from "react"
import Link from "next/link"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { dataMode } from "@/lib/services/result"

export default function RestrictedModuleLayout({ children }: { children: ReactNode }) {
  if (dataMode() !== "supabase") return children

  return (
    <Alert role="status" className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-6 text-card-foreground md:p-8">
      <div>
        <AlertTitle className="text-xl">Clinical modules are unavailable in live mode</AlertTitle>
        <AlertDescription className="mt-2 leading-6">
          Laboratory, pharmacy, billing, admissions, migration, reporting, and other unfinished workflows remain disabled until their live services and permissions are implemented and verified. Appointments, queue, and clinical encounters use separate permission-checked live services. Demo records are never shown in the authenticated workspace.
        </AlertDescription>
      </div>
      <div>
        <Button variant="outline" render={<Link href="/staff" />}>
          Open staff management
        </Button>
      </div>
    </Alert>
  )
}
