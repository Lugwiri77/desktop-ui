/**
 * Setting a new password for a hired (external) security account. They can't reset it
 * themselves, so a department head or administrator does, and hands it over.
 *
 * The password is never logged or kept: it lives in this dialog's state until it closes.
 * No 'use client': only opened from client components.
 */

import { useState } from 'react'
import { CheckIcon, ClipboardDocumentIcon, EyeIcon, EyeSlashIcon, KeyIcon, SparklesIcon } from '@heroicons/react/16/solid'
import { Button } from '../button'
import { Dialog, DialogActions, DialogBody, DialogDescription, DialogTitle } from '../dialog'
import { Description, Field, Label } from '../fieldset'
import { Input } from '../input'
import { Notice } from '../kastaem-kit'
import { PasswordStrengthIndicator } from './PasswordStrengthIndicator'
import { useResetExternalStaffPassword } from '@/hooks/use-security-department'
import { generateStrongPassword, copyToClipboard, isPasswordValid } from '@/lib/password-generator'

interface ResetPasswordModalProps {
  isOpen: boolean
  onClose: () => void
  staffId: string
  staffName: string
}

export function ResetPasswordModal({ isOpen, onClose, staffId, staffName }: ResetPasswordModalProps) {
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [show, setShow] = useState(false)
  const [reason, setReason] = useState('')
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState('')

  const { mutate: reset, isPending, isSuccess, error: failure } = useResetExternalStaffPassword()

  const good = isPasswordValid(password)
  const mismatch = confirm.length > 0 && password !== confirm

  const generate = () => {
    const p = generateStrongPassword(16)
    setPassword(p)
    setConfirm(p)
    setShow(true)
    setError('')
  }

  const copy = async () => {
    if (await copyToClipboard(password)) {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    }
  }

  const submit = () => {
    if (!good) return setError('The password doesn’t meet the requirements below.')
    if (password !== confirm) return setError('The two passwords don’t match.')
    setError('')
    reset({ staffId, newPassword: password, resetReason: reason.trim() || undefined })
  }

  const close = () => {
    setPassword('')
    setConfirm('')
    setShow(false)
    setReason('')
    setError('')
    setCopied(false)
    onClose()
  }

  return (
      <Dialog open={isOpen} onClose={close} size="xl">
        <DialogTitle>New password for {staffName}</DialogTitle>
        <DialogDescription>Hired security can’t reset their own password. Set one here and give it to them in person or by phone.</DialogDescription>

        <DialogBody className="space-y-5">
          {isSuccess ? (
              <Notice tone="success">
                Password changed. Make sure {staffName} has it before you close this; it isn’t shown again.
              </Notice>
          ) : (
              <>
                {(error || failure) && <Notice tone="error">{error || (failure instanceof Error ? failure.message : 'The password wasn’t changed.')}</Notice>}

                <Field>
                  <Label>Why (optional)</Label>
                  <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Forgot it, left the company, …" />
                </Field>

                <Field>
                  <Label>New password</Label>
                  <div className="mt-3 flex gap-2">
                    <Input
                        type={show ? 'text' : 'password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        autoComplete="new-password"
                        className="flex-1"
                        aria-label="New password"
                    />
                    <Button outline type="button" onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide password' : 'Show password'}>
                      {show ? <EyeSlashIcon data-slot="icon" className="size-4" /> : <EyeIcon data-slot="icon" className="size-4" />}
                    </Button>
                    <Button outline type="button" onClick={generate}>
                      <SparklesIcon data-slot="icon" className="size-4" />
                      Make one
                    </Button>
                  </div>
                </Field>

                <Field>
                  <Label>Type it again</Label>
                  <Input type={show ? 'text' : 'password'} value={confirm} onChange={(e) => setConfirm(e.target.value)} invalid={mismatch} autoComplete="new-password" />
                  {mismatch && <Description className="!text-danger">The two don’t match.</Description>}
                </Field>

                {password && <PasswordStrengthIndicator password={password} />}
              </>
          )}

          {good && (
              <div className="flex items-center gap-2 rounded-xl bg-canvas p-3 ring-1 ring-line-soft">
                <code className="flex-1 truncate font-mono text-sm text-ink">{show ? password : '•'.repeat(Math.min(password.length, 16))}</code>
                <Button outline type="button" onClick={copy}>
                  {copied ? <CheckIcon data-slot="icon" className="size-4" /> : <ClipboardDocumentIcon data-slot="icon" className="size-4" />}
                  {copied ? 'Copied' : 'Copy'}
                </Button>
              </div>
          )}
        </DialogBody>

        <DialogActions>
          <Button plain onClick={close} disabled={isPending}>
            {isSuccess ? 'Done' : 'Cancel'}
          </Button>
          {!isSuccess && (
              <Button className="btn-danger" onClick={submit} disabled={!password || isPending}>
                <KeyIcon data-slot="icon" className="size-4" />
                {isPending ? 'Changing…' : 'Change password'}
              </Button>
          )}
        </DialogActions>
      </Dialog>
  )
}


