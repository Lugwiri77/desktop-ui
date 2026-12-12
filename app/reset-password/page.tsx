'use client'

import { Suspense, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { CheckCircleIcon } from '@heroicons/react/16/solid'
import { AuthLayout } from '../components/auth-layout'
import { Button } from '../components/button'
import { Description, Field, Label } from '../components/fieldset'
import { Input } from '../components/input'
import { TextLink } from '../components/text'
import { Logo } from '../components/logo'
import { Notice } from '../components/kastaem-kit'
import { post } from '@/lib/api'

const MIN_LENGTH = 8

function ResetPasswordForm() {
  const router = useRouter()
  // Read once: the token comes in the link and doesn't change on this page
  const token = useSearchParams().get('token') ?? ''
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [loading, setLoading] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState('')

  const mismatch = confirm.length > 0 && password !== confirm
  const valid = !!token && password.length >= MIN_LENGTH && password === confirm

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!valid) return
    setLoading(true)
    setError('')
    try {
      const response = await post<{ status: string; message?: string }>('/auth/password/reset', { token, new_password: password }, { skipAuth: true, skipRefresh: true })
      if (response.status === 'success') {
        setDone(true)
        setTimeout(() => router.push('/login'), 2000)
      } else {
        setError(response.message || 'The password wasn’t changed. The link may have expired.')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The password wasn’t changed. The link may have expired.')
    } finally {
      setLoading(false)
    }
  }

  return (
      <form onSubmit={submit} className="w-full max-w-sm space-y-8">
        <Logo className="h-10 text-primary lg:hidden" />
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-ink">Choose a new password</h1>
          <p className="mt-1.5 text-sm text-ink-muted">At least {MIN_LENGTH} characters.</p>
        </div>

        {!token ? (
            <Notice tone="error">
              This link has no reset code in it. Ask for a new one from{' '}
              <TextLink href="/forgot-password" className="font-medium">
                Forgot password
              </TextLink>
              .
            </Notice>
        ) : done ? (
            <div className="flex items-start gap-3 rounded-xl bg-success-soft p-4 ring-1 ring-success/15">
              <CheckCircleIcon className="mt-0.5 size-5 shrink-0 text-success" />
              <p className="text-sm text-ink">Password changed. Taking you to sign in…</p>
            </div>
        ) : (
            <>
              <div className="space-y-5">
                <Field>
                  <Label>New password</Label>
                  <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoFocus autoComplete="new-password" />
                </Field>
                <Field>
                  <Label>Type it again</Label>
                  <Input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required autoComplete="new-password" invalid={mismatch} />
                  {mismatch && <Description className="!text-danger">The two don’t match.</Description>}
                </Field>
              </div>
              {error && <Notice tone="error">{error}</Notice>}
              <Button type="submit" className="btn-primary w-full justify-center" disabled={!valid || loading}>
                {loading ? 'Saving…' : 'Save password'}
              </Button>
            </>
        )}

        <p className="text-sm text-ink-muted">
          <TextLink href="/login" className="!text-primary !decoration-primary/40">
            Back to sign in
          </TextLink>
        </p>
      </form>
  )
}

export default function ResetPasswordPage() {
  return (
      <AuthLayout>
        <Suspense fallback={<span className="size-8 animate-spin rounded-full border-4 border-primary border-t-transparent" aria-label="Loading" />}>
          <ResetPasswordForm />
        </Suspense>
      </AuthLayout>
  )
}


