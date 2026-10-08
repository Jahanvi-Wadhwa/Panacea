import { redirect } from 'next/navigation'

import { LogoutButton } from '@/components/auth/logout-button'
import { Wordmark } from '@/components/brand/wordmark'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Container } from '@/components/ui/container'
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

  const displayName =
    profile?.full_name?.trim() || 'there'

  const displayEmail =
    profile?.email || user.email || 'your account'

  return (
    <main className="min-h-screen bg-background">
      <Container className="flex min-h-screen max-w-3xl flex-col justify-center py-12">
        <div className="mb-8">
          <Wordmark />
        </div>

        <Card>
          <CardHeader className="gap-2 p-6">
            <CardTitle className="font-serif text-3xl font-normal tracking-tight">
              Welcome, {displayName}
            </CardTitle>

            <CardDescription>
              Your Panacea account is connected successfully.
            </CardDescription>
          </CardHeader>

          <CardContent className="flex flex-col gap-6 px-6 pb-6">
            <div className="rounded-md border bg-muted px-4 py-4 text-sm">
              <p className="text-muted-foreground">
                Signed in as
              </p>

              <p className="mt-1 font-medium text-foreground">
                {displayEmail}
              </p>
            </div>

            <div className="rounded-md border bg-muted px-4 py-4 text-sm">
              <p className="text-muted-foreground">
                Profile status
              </p>

              <p className="mt-1 font-medium text-foreground">
                Your Panacea profile is connected.
              </p>
            </div>

            <div>
              <LogoutButton />
            </div>
          </CardContent>
        </Card>
      </Container>
    </main>
  )
}
