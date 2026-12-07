/** Invite one person (a tenant, student, guardian, …) to register on the Kastaem app. */

import { useState } from 'react'
import { toast } from 'sonner'
import { CheckCircleIcon, ClipboardDocumentIcon, DevicePhoneMobileIcon, EnvelopeIcon } from '@heroicons/react/16/solid'
import { createInvitation, type CreateInvitationInput, type InviteeType } from '@/lib/invitation-api'
import { Button } from './button'
import { Checkbox, CheckboxField } from './checkbox'
import { Dialog, DialogActions, DialogBody, DialogDescription, DialogTitle } from './dialog'
import { Description, Field, Label } from './fieldset'
import { Input } from './input'
import { Textarea } from './textarea'
import { Notice } from './kastaem-kit'

interface InvitationDialogProps {
  isOpen: boolean
  onClose: () => void
  organizationType: 'business' | 'institution'
  organizationId: string
  inviteeType: InviteeType
  inviteeId: string
  inviteeTableName: string
  inviteeName: string
  inviteeEmail?: string
  inviteePhone: string
  onSuccess?: () => void
}

export function InvitationDialog({
                                   isOpen,
                                   onClose,
                                   organizationType,
                                   organizationId,
                                   inviteeType,
                                   inviteeId,
                                   inviteeTableName,
                                   inviteeName,
                                   inviteeEmail,
                                   inviteePhone,
                                   onSuccess,
                                 }: InvitationDialogProps) {
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [registrationUrl, setRegistrationUrl] = useState<string | null>(null)
  const [sent, setSent] = useState(false)

  const [sendEmail, setSendEmail] = useState(!!inviteeEmail)
  const [sendSms, setSendSms] = useState(true)
  const [customMessage, setCustomMessage] = useState('')
  const [validForDays, setValidForDays] = useState(7)

  const send = async () => {
    setSending(true)
    setError(null)
    try {
      const input: CreateInvitationInput = {
        organizationType,
        organizationId,
        inviteeType,
        inviteeId,
        inviteeTableName,
        inviteeName,
        inviteeEmail,
        inviteePhone,
        sendEmail,
        sendSms,
        customMessage: customMessage.trim() || undefined,
        validForDays,
        preferredLanguage: 'en',
      }
      const result = await createInvitation(input)
      setRegistrationUrl(result.registrationUrl)
      setSent(true)
      onSuccess?.()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The invitation wasn’t sent.')
    } finally {
      setSending(false)
    }
  }

  const close = () => {
    setSent(false)
    setError(null)
    setRegistrationUrl(null)
    setCustomMessage('')
    onClose()
  }

  const copy = async () => {
    if (!registrationUrl) return
    try {
      await navigator.clipboard.writeText(registrationUrl)
      toast.success('Link copied.')
    } catch {
      toast.error('Couldn’t copy. Select the link and copy it instead.')
    }
  }

  const via = sendEmail && sendSms ? 'email and SMS' : sendEmail ? 'email' : 'SMS'

  return (
      <Dialog open={isOpen} onClose={close} size="xl">
        <DialogTitle>{sent ? 'Invitation sent' : `Invite ${inviteeName} to the app`}</DialogTitle>
        {!sent && <DialogDescription>They get a link to download Kastaem and register, with their details filled in.</DialogDescription>}

        <DialogBody className="space-y-6">
          {sent ? (
              <>
                <div className="flex items-start gap-3 rounded-xl bg-success-soft p-4 ring-1 ring-success/15">
                  <CheckCircleIcon className="mt-0.5 size-5 shrink-0 text-success" />
                  <p className="text-sm text-ink">
                    <strong>{inviteeName}</strong> will get the invitation by {via}. Once they register, their account is linked to this record.
                  </p>
                </div>
                {registrationUrl && (
                    <Field>
                      <Label>Registration link</Label>
                      <Description>To share yourself, if you need to.</Description>
                      <div className="mt-3 flex gap-2">
                        <Input value={registrationUrl} readOnly className="flex-1 font-mono" aria-label="Registration link" />
                        <Button outline onClick={copy}>
                          <ClipboardDocumentIcon data-slot="icon" className="size-4" />
                          Copy
                        </Button>
                      </div>
                    </Field>
                )}
              </>
          ) : (
              <>
                <dl className="space-y-2 rounded-xl bg-canvas p-4 text-sm ring-1 ring-line-soft">
                  <div className="flex items-center gap-2">
                    <EnvelopeIcon className="size-4 shrink-0 text-ink-faint" />
                    <dt className="sr-only">Email</dt>
                    <dd className={inviteeEmail ? 'text-ink' : 'text-ink-faint'}>{inviteeEmail || 'No email on record'}</dd>
                  </div>
                  <div className="flex items-center gap-2">
                    <DevicePhoneMobileIcon className="size-4 shrink-0 text-ink-faint" />
                    <dt className="sr-only">Phone</dt>
                    <dd className="text-ink">{inviteePhone}</dd>
                  </div>
                </dl>

                <fieldset className="space-y-3">
                  <legend className="text-sm font-medium text-ink">Send by</legend>
                  <CheckboxField>
                    <Checkbox color="blue" checked={sendSms} onChange={setSendSms} />
                    <Label>SMS</Label>
                  </CheckboxField>
                  <CheckboxField disabled={!inviteeEmail}>
                    <Checkbox color="blue" checked={sendEmail} onChange={setSendEmail} />
                    <Label>Email{!inviteeEmail && <span className="text-ink-faint"> (no email on record)</span>}</Label>
                  </CheckboxField>
                </fieldset>

                <Field>
                  <Label>Your message (optional)</Label>
                  <Textarea rows={2} value={customMessage} onChange={(e) => setCustomMessage(e.target.value)} placeholder="A line from you, added to the invitation" />
                </Field>

                <Field>
                  <Label>Link works for</Label>
                  <div className="mt-3 flex items-center gap-3">
                    <Input
                        type="number"
                        min={1}
                        max={30}
                        value={validForDays}
                        onChange={(e) => setValidForDays(Math.min(30, Math.max(1, parseInt(e.target.value) || 7)))}
                        className="w-24"
                        aria-label="Days"
                    />
                    <span className="text-sm text-ink-muted">{validForDays === 1 ? 'day' : 'days'}</span>
                  </div>
                </Field>

                {error && <Notice tone="error">{error}</Notice>}
              </>
          )}
        </DialogBody>

        <DialogActions>
          {sent ? (
              <Button className="btn-primary" onClick={close}>
                Done
              </Button>
          ) : (
              <>
                <Button plain onClick={close}>
                  Cancel
                </Button>
                <Button className="btn-primary" onClick={send} disabled={sending || (!sendEmail && !sendSms)}>
                  {sending ? 'Sending…' : 'Send invitation'}
                </Button>
              </>
          )}
        </DialogActions>
      </Dialog>
  )
}

