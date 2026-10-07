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

  return (
    <main className="min-h-screen bg-background">
      <Container className="flex min-h-screen max-w-3xl flex-col justify-center py-12">
        <div className="mb-8">
          <Wordmark />
        </div>
        <Card>
          <CardHeader className="gap-2 p-6">
            <CardTitle className="font-serif text-3xl font-normal tracking-tight">
              Protected area
            </CardTitle>
            <CardDescription>
              This temporary page confirms that Panacea authentication is
              working.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-6 px-6 pb-6">
            <div className="rounded-md border bg-muted px-4 py-3 text-sm text-muted-foreground">
              Signed in as{' '}
              <span className="font-medium text-foreground">
                {user.email || 'an authenticated user'}
              </span>
              .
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
