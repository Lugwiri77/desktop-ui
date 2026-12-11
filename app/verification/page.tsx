'use client'

/**
 * Verification: the organisation proves it is who it says it is, to raise its payment
 * limits. The administrator uploads the registration certificate, the KRA PIN
 * certificate and the ID of the person signing for the organisation, enters the
 * registration number and KRA PIN, and sends them. Kastaem checks them, usually within a
 * working day; approval gives tier 2 to the organisation and its locations. A rejection
 * comes back with the reason, and the documents can be sent again.
 */

import { useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircleIcon, DocumentArrowUpIcon } from '@heroicons/react/20/solid'
import { isAdministrator } from '@/lib/roles'
import {
    FileSlot,
    formatLimit,
    getOrgVerification,
    OrgVerification,
    submitOrgVerification,
    uploadOrgDocument,
    verificationError,
} from '@/lib/verification-api'
import { Button } from '../components/button'
import { DesktopPage } from '../components/desktop-page'
import { Field, Label, Description } from '../components/fieldset'
import { Input } from '../components/input'
import { LoadingRows, Notice, PageHeader, Panel } from '../components/kastaem-kit'

const TIER_TEXT: Record<string, string> = {
    unverified: 'Not verified',
    tier1: 'Tier 1',
    tier2: 'Verified (tier 2)',
    tier3: 'Fully verified (tier 3)',
}

const SLOTS: { slot: FileSlot; label: string; hint: string; has: (r: NonNullable<OrgVerification['request']>) => boolean }[] = [
    {
        slot: 'registration_certificate',
        label: 'Registration certificate',
        hint: 'Certificate of incorporation, business name or society registration. A scan or a clear photo of the whole page.',
        has: (r) => r.hasRegistrationCertificate,
    },
    {
        slot: 'kra_pin_certificate',
        label: 'KRA PIN certificate',
        hint: 'The organisation’s PIN certificate from iTax.',
        has: (r) => r.hasKraPinCertificate,
    },
    {
        slot: 'signatory_id',
        label: 'ID of the person signing',
        hint: 'National ID or passport of a director, trustee or official who signs for the organisation.',
        has: (r) => r.hasSignatoryId,
    },
]

const localDate = (iso: string | null) =>
    iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : ''

export default function VerificationPage() {
    return (
        <DesktopPage allow={(u) => isAdministrator(u.userRole)} elsewhere="/dashboard">
            {() => <Verification />}
        </DesktopPage>
    )
}

function Verification() {
    const { data: v, isLoading, error } = useQuery({ queryKey: ['orgVerification'], queryFn: getOrgVerification })

    return (
        <div className="space-y-6">
            <PageHeader
                title="Verification"
                description="Verified organisations can take and send larger payments. Send your registration documents once; Kastaem checks them, usually within a working day."
            />
            {isLoading ? (
                <LoadingRows />
            ) : error || !v ? (
                <Notice tone="error">{verificationError(error, 'Couldn’t load your verification.')}</Notice>
            ) : (
                <>
                    <Status v={v} />
                    {v.nextStep === 'send_documents' && <SendDocuments v={v} />}
                </>
            )}
        </div>
    )
}

function Status({ v }: { v: OrgVerification }) {
    const r = v.request
    return (
        <Panel title="Your organisation">
            <dl className="grid gap-4 text-sm sm:grid-cols-3">
                <div>
                    <dt className="text-ink-muted">Level</dt>
                    <dd className="mt-0.5 font-medium text-ink">{TIER_TEXT[v.tier] ?? v.tier}</dd>
                </div>
                <div>
                    <dt className="text-ink-muted">Largest single payment</dt>
                    <dd className="mt-0.5 font-medium text-ink">{formatLimit(v.limits.singlePaymentKes)}</dd>
                </div>
                <div>
                    <dt className="text-ink-muted">Spending a day</dt>
                    <dd className="mt-0.5 font-medium text-ink">{formatLimit(v.limits.dailyKes)}</dd>
                </div>
            </dl>

            <div className="mt-5">
                {v.nextStep === 'none' ? (
                    <Notice tone="success">Your organisation is verified.{r?.reviewedAt ? ` Approved on ${localDate(r.reviewedAt)}.` : ''}</Notice>
                ) : v.nextStep === 'in_review' ? (
                    <Notice tone="info">
                        Your documents are being checked (sent {localDate(r?.submittedAt ?? null)}). You’ll see the result here, usually within a
                        working day.
                    </Notice>
                ) : r?.status === 'rejected' ? (
                    <Notice tone="error">
                        <p className="font-medium">We couldn’t verify your organisation.</p>
                        <p className="mt-1">{r.rejectionReason}</p>
                        <p className="mt-1">Fix what’s described and send your documents again below.</p>
                    </Notice>
                ) : (
                    v.nextTierLimits && (
                        <Notice tone="attention">
                            Once verified, you can pay up to {formatLimit(v.nextTierLimits.singlePaymentKes)} at a time and{' '}
                            {formatLimit(v.nextTierLimits.dailyKes)} a day.
                        </Notice>
                    )
                )}
            </div>
        </Panel>
    )
}

function SendDocuments({ v }: { v: OrgVerification }) {
    const qc = useQueryClient()
    const draft = v.request?.status === 'draft' ? v.request : null
    const [registrationNumber, setRegistrationNumber] = useState(draft?.registrationNumber ?? v.onFile.registrationNumber ?? '')
    const [kraPin, setKraPin] = useState(v.onFile.kraPin ?? '')
    const [confirming, setConfirming] = useState(false)

    const submit = useMutation({
        mutationFn: () => submitOrgVerification(registrationNumber.trim(), kraPin.trim()),
        onSuccess: (next) => {
            qc.setQueryData(['orgVerification'], next)
            setConfirming(false)
        },
    })

    const allFiles = !!draft && SLOTS.every((s) => s.has(draft))
    const ready = allFiles && registrationNumber.trim().length >= 3 && /^[AP]\d{9}[A-Z]$/i.test(kraPin.trim())

    return (
        <Panel title="Send your documents">
            <div className="space-y-6">
                <div className="grid gap-4 md:grid-cols-3">
                    {SLOTS.map((s) => (
                        <Upload key={s.slot} slot={s.slot} label={s.label} hint={s.hint} done={!!draft && s.has(draft)} />
                    ))}
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                    <Field>
                        <Label>Registration number</Label>
                        <Input value={registrationNumber} maxLength={50} onChange={(e) => setRegistrationNumber(e.target.value)} />
                        <Description>As printed on the certificate, e.g. CPR/2015/123456.</Description>
                    </Field>
                    <Field>
                        <Label>KRA PIN</Label>
                        <Input value={kraPin} maxLength={11} onChange={(e) => setKraPin(e.target.value.toUpperCase())} />
                        <Description>A letter, 9 digits and a letter, e.g. P051234567X.</Description>
                    </Field>
                </div>

                {submit.error && <Notice tone="error">{verificationError(submit.error, 'Couldn’t send your documents.')}</Notice>}

                {confirming ? (
                    <Notice tone="attention">
                        <p>
                            Send these documents to Kastaem for checking? You can’t change them while they’re being checked. By sending, you confirm
                            they are genuine and that you may act for the organisation.
                        </p>
                        <div className="mt-3 flex gap-2">
                            <Button className="btn-primary" disabled={submit.isPending} onClick={() => submit.mutate()}>
                                {submit.isPending ? 'Sending…' : 'Send for checking'}
                            </Button>
                            <Button outline disabled={submit.isPending} onClick={() => setConfirming(false)}>
                                Not yet
                            </Button>
                        </div>
                    </Notice>
                ) : (
                    <div className="flex items-center justify-end gap-3">
                        {!allFiles && <p className="text-sm text-ink-muted">Add all three documents first.</p>}
                        <Button className="btn-primary" disabled={!ready} onClick={() => setConfirming(true)}>
                            Send for checking
                        </Button>
                    </div>
                )}
            </div>
        </Panel>
    )
}

function Upload({ slot, label, hint, done }: { slot: FileSlot; label: string; hint: string; done: boolean }) {
    const qc = useQueryClient()
    const input = useRef<HTMLInputElement>(null)
    const upload = useMutation({
        mutationFn: (file: File) => uploadOrgDocument(slot, file),
        onSuccess: (next) => qc.setQueryData(['orgVerification'], next),
    })

    return (
        <div className="flex flex-col rounded-xl p-4 ring-1 ring-line">
            <div className="flex items-start justify-between gap-2">
                <p className="font-medium text-ink">{label}</p>
                {done && <CheckCircleIcon className="size-5 shrink-0 text-success" aria-label="Added" />}
            </div>
            <p className="mt-1 flex-1 text-xs text-ink-muted">{hint}</p>
            <input
                ref={input}
                type="file"
                accept="image/jpeg,image/png,application/pdf"
                className="hidden"
                onChange={(e) => {
                    const f = e.target.files?.[0]
                    e.target.value = ''
                    if (f) upload.mutate(f)
                }}
            />
            <Button outline className="mt-3" disabled={upload.isPending} onClick={() => input.current?.click()}>
                <DocumentArrowUpIcon data-slot="icon" className="size-4" />
                {upload.isPending ? 'Uploading…' : done ? 'Replace' : 'Choose file'}
            </Button>
            {upload.error && <p className="mt-2 text-xs text-danger-text">{verificationError(upload.error, 'Couldn’t upload the file.')}</p>}
            <p className="mt-2 text-[11px] text-ink-muted">PDF, JPEG or PNG, up to 10 MB.</p>
        </div>
    )
}
