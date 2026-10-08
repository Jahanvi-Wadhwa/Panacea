import { redirect } from 'next/navigation'

import { LogoutButton } from '@/components/auth/logout-button'
import { Wordmark } from '@/components/brand/wordmark'
import { createClient } from '@/lib/supabase/server'

export default async function DashboardPage() {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    redirect('/sign-in')
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('full_name, email')
    .eq('id', user.id)
    .maybeSingle()

  const displayName = profile?.full_name?.trim() || 'there'
  const displayEmail = profile?.email || user.email || 'your account'

  return (
    <main className="min-h-screen bg-background text-foreground">
      <div className="flex min-h-screen flex-col md:flex-row">
        {/* Sidebar */}
        <aside className="border-b bg-muted/30 md:flex md:min-h-screen md:w-64 md:flex-col md:border-b-0 md:border-r">
          <div className="flex items-center justify-between px-6 py-5 md:block">
            <Wordmark />

            <div className="hidden md:mt-10 md:block">
              <p className="mb-3 text-xs font-medium uppercase tracking-[0.16em] text-muted-foreground">
                Workspace
              </p>

              <nav className="space-y-1">
                <a
                  href="/dashboard"
                  className="block rounded-md bg-foreground px-3 py-2.5 text-sm font-medium text-background"
                >
                  Dashboard
                </a>

                <a  href="/medicines"
                className="block rounded-md px-3 py-2.5 text-sm text-muted-foreground hover:bg-muted hover:text-foreground">
                  Medicines
                </a>

                <span className="block rounded-md px-3 py-2.5 text-sm text-muted-foreground">
                  Schedule
                </span>

                <span className="block rounded-md px-3 py-2.5 text-sm text-muted-foreground">
                  History
                </span>
              </nav>

              <p className="mb-3 mt-10 text-xs font-medium uppercase tracking-[0.16em] text-muted-foreground">
                Actions
              </p>

              <nav className="space-y-1">
                <span className="block rounded-md px-3 py-2.5 text-sm text-muted-foreground">
                  Add medicine
                </span>

                <span className="block rounded-md px-3 py-2.5 text-sm text-muted-foreground">
                  Scan medicine
                </span>
              </nav>
            </div>
          </div>

          <div className="hidden border-t p-6 md:mt-auto md:block">
            <p className="truncate text-sm font-medium">
              {displayName}
            </p>

            <p className="mt-1 truncate text-xs text-muted-foreground">
              {displayEmail}
            </p>

            <div className="mt-4">
              <LogoutButton />
            </div>
          </div>
        </aside>

        {/* Main content */}
        <section className="flex-1">
          {/* Mobile account area */}
          <div className="flex items-center justify-between border-b px-6 py-4 md:hidden">
            <div>
              <p className="text-sm font-medium">{displayName}</p>
              <p className="text-xs text-muted-foreground">
                {displayEmail}
              </p>
            </div>

            <LogoutButton />
          </div>

          <div className="mx-auto max-w-6xl px-6 py-10 lg:px-10 lg:py-12">
            {/* Header */}
            <div className="mb-10">
              <p className="mb-2 text-sm font-medium text-muted-foreground">
                Your medication overview
              </p>

              <h1 className="font-serif text-4xl font-normal tracking-tight sm:text-5xl">
                Good to see you, {displayName}.
              </h1>

              <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground sm:text-base">
                Keep track of your medicines, doses, and important
                medication information in one place.
              </p>
            </div>

            {/* Overview cards */}
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div className="border bg-card p-5">
                <p className="text-sm text-muted-foreground">
                  Today&apos;s doses
                </p>

                <p className="mt-3 font-serif text-4xl font-normal">
                  0
                </p>

                <p className="mt-2 text-sm text-muted-foreground">
                  No medications scheduled yet.
                </p>
              </div>

              <div className="border bg-card p-5">
                <p className="text-sm text-muted-foreground">
                  Active medicines
                </p>

                <p className="mt-3 font-serif text-4xl font-normal">
                  0
                </p>

                <p className="mt-2 text-sm text-muted-foreground">
                  Your medicine library is empty.
                </p>
              </div>

              <div className="border bg-card p-5">
                <p className="text-sm text-muted-foreground">
                  Expiring soon
                </p>

                <p className="mt-3 font-serif text-4xl font-normal">
                  0
                </p>

                <p className="mt-2 text-sm text-muted-foreground">
                  No expiry alerts right now.
                </p>
              </div>
            </div>

            {/* Today's medication */}
            <div className="mt-10 border bg-card">
              <div className="border-b px-6 py-5">
                <p className="text-lg font-medium">
                  Today&apos;s medications
                </p>

                <p className="mt-1 text-sm text-muted-foreground">
                  Your scheduled doses will appear here.
                </p>
              </div>

              <div className="px-6 py-12 text-center">
                <div className="mx-auto max-w-md">
                  <p className="font-serif text-2xl font-normal">
                    Nothing scheduled yet
                  </p>

                  <p className="mt-2 text-sm leading-6 text-muted-foreground">
                    Once you add a medicine and create a schedule,
                    your upcoming doses will appear here.
                  </p>
                </div>
              </div>
            </div>

            {/* Quick actions */}
            <div className="mt-10">
              <div className="mb-4">
                <p className="text-lg font-medium">Quick actions</p>

                <p className="mt-1 text-sm text-muted-foreground">
                  Manage your medication from one place.
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="border bg-card p-6">
                  <p className="font-medium">Add a medicine</p>

                  <p className="mt-2 text-sm leading-6 text-muted-foreground">
                    Add medication details, dosage, frequency, and
                    expiry information.
                  </p>

                  <div className="mt-5">
                    <span className="inline-flex border px-4 py-2 text-sm text-muted-foreground">
                      Coming next
                    </span>
                  </div>
                </div>

                <div className="border bg-card p-6">
                  <p className="font-medium">Scan a medicine</p>

                  <p className="mt-2 text-sm leading-6 text-muted-foreground">
                    Use a barcode or DataMatrix code to identify a
                    medicine quickly.
                  </p>

                  <div className="mt-5">
                    <span className="inline-flex border px-4 py-2 text-sm text-muted-foreground">
                      Coming next
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Safety note */}
            <div className="mt-10 border-l-2 px-5 py-4">
              <p className="text-sm font-medium">
                Panacea is a medication management tool.
              </p>

              <p className="mt-1 text-sm leading-6 text-muted-foreground">
                Medication information is provided for organization
                and educational purposes and does not replace advice
                from a qualified healthcare professional.
              </p>
            </div>
          </div>
        </section>
      </div>
    </main>
  )
}