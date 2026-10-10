import Link from 'next/link'

import { AuthShell } from '@/components/auth/auth-shell'
import { SignUpForm } from '@/components/auth/sign-up-form'

export default function SignUpPage() {
  return (
    <AuthShell
      title="Create your account"
      description="Start managing your medicines with Panacea."
    >
      <SignUpForm />

      <p className="mt-4 text-center text-xs text-muted-foreground">
        Panacea supports medication organization and reminders. It does not
        replace advice from your healthcare professional.
      </p>

      <p className="mt-3 text-center text-sm text-muted-foreground">
        <Link
          href="/"
          className="underline-offset-4 hover:text-foreground hover:underline"
        >
          Back to home
        </Link>
      </p>
    </AuthShell>
  )
}