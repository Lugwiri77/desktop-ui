'use client'

import { useState } from 'react'
import { CheckCircleIcon } from '@heroicons/react/16/solid'
import { AuthLayout } from '../components/auth-layout'
import { Button } from '../components/button'
import { Field, Label } from '../components/fieldset'
import { Input } from '../components/input'
import { TextLink } from '../components/text'
import { Logo } from '../components/logo'
import { Notice } from '../components/kastaem-kit'
import { post } from '@/lib/api'

/**
 * Asks for a reset link. On success it shows the same sentence for any address, so the
 * page itself never says whether someone has an account.
 */
export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [loading, setLoading] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState('')

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!email.trim()) return
    setLoading(true)
    setError('')
    try {
      const response = await post<{ status: string; message?: string }>('/auth/password/forgot', { email: email.trim() }, { skipAuth: true, skipRefresh: true })
      if (response.status === 'success') setSent(true)
      else setError(response.message || 'The link wasn’t sent. Please try again.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The link wasn’t sent. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
      <AuthLayout>
        <form onSubmit={submit} className="w-full max-w-sm space-y-8">
          <Logo className="h-10 text-primary lg:hidden" />
          <div>
            <h1 className="font-display text-2xl font-semibold tracking-tight text-ink">Reset your password</h1>
            <p className="mt-1.5 text-sm text-ink-muted">We’ll email you a link to choose a new one.</p>
          </div>

          {sent ? (
              <div className="flex items-start gap-3 rounded-xl bg-success-soft p-4 ring-1 ring-success/15">
                <CheckCircleIcon className="mt-0.5 size-5 shrink-0 text-success" />
                <p className="text-sm text-ink">
                  If <strong>{email.trim()}</strong> has a Kastaem account, a reset link is on its way. Check your inbox and spam folder.
                </p>
              </div>
          ) : (
              <>
                <Field>
                  <Label>Work email</Label>
                  <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@organisation.co.ke" required autoFocus autoComplete="email" />
                </Field>
                {error && <Notice tone="error">{error}</Notice>}
                <Button type="submit" className="btn-primary w-full justify-center" disabled={loading}>
                  {loading ? 'Sending…' : 'Send reset link'}
                </Button>
              </>
          )}

          <p className="text-sm text-ink-muted">
            Remembered it?{' '}
            <TextLink href="/login" className="!text-primary !decoration-primary/40">
              Sign in
            </TextLink>
          </p>
        </form>
      </AuthLayout>
  )
}


