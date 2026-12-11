'use client'

/**
 * Giving funds (Tithe, Offering, Building fund…) and the QR code members scan to give.
 *
 * A fund that has received gifts can't be deleted, only switched off: past gifts keep
 * their fund, and members can't choose it any more.
 */

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowDownTrayIcon, ArrowPathIcon, PencilSquareIcon, PlusIcon, PrinterIcon } from '@heroicons/react/16/solid'
import { HeartIcon } from '@heroicons/react/24/outline'
import {
    createGivingFund,
    formatKes,
    getGivingFunds,
    getGivingQr,
    GivingFund,
    replaceGivingQr,
    updateGivingFund,
} from '@/lib/church-giving-api'
import { Alert, AlertActions, AlertDescription, AlertTitle } from '../../components/alert'
import { BackButton } from '../../components/back-button'
import { Badge } from '../../components/badge'
import { Button } from '../../components/button'
import { DesktopPage } from '../../components/desktop-page'
import { Dialog, DialogActions, DialogBody, DialogTitle } from '../../components/dialog'
import { Description, Field, Label } from '../../components/fieldset'
import { Input } from '../../components/input'
import { EmptyState, LoadingRows, Notice, PageHeader, Panel } from '../../components/kastaem-kit'
import { message } from '../../payments/payments-ui'
import { canManageGiving } from '../giving-ui'

export default function GivingFundsPage() {
    return (
        <DesktopPage allow={canManageGiving} elsewhere="/payments">
            {() => <Funds />}
        </DesktopPage>
    )
}

function Funds() {
    const qc = useQueryClient()
    const { data: funds, isLoading, error } = useQuery({ queryKey: ['givingFunds'], queryFn: getGivingFunds })
    const [editing, setEditing] = useState<GivingFund | 'new' | null>(null)
    const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null)

    const toggle = useMutation({
        mutationFn: (f: GivingFund) => updateGivingFund(f.id, { isActive: !f.isActive }),
        onSuccess: (f) => {
            setNotice({ text: f.isActive ? `${f.name} is open for gifts again.` : `${f.name} is switched off. Its past gifts are kept.` })
            qc.invalidateQueries({ queryKey: ['givingFunds'] })
        },
        onError: (e) => setNotice({ text: message(e, 'Couldn’t change the fund.'), error: true }),
    })

    return (
        <div className="space-y-6">
            <BackButton href="/church-giving">Giving</BackButton>
            <PageHeader
                title="Funds and QR code"
                description="The funds members choose from when they give, and the code they scan to start."
                actions={
                    <Button className="btn-primary" onClick={() => setEditing('new')}>
                        <PlusIcon data-slot="icon" className="size-4" />
                        Add a fund
                    </Button>
                }
            />

            {error && <Notice tone="error">{message(error, 'Couldn’t load the funds.')}</Notice>}
            {notice && (
                <Notice tone={notice.error ? 'error' : 'success'} onDismiss={() => setNotice(null)}>
                    {notice.text}
                </Notice>
            )}

            <div className="grid gap-6 lg:grid-cols-3">
                <div className="lg:col-span-2">
                    <Panel title="Funds">
                        {isLoading ? (
                            <LoadingRows />
                        ) : !funds || funds.length === 0 ? (
                            <EmptyState icon={HeartIcon} title="No funds yet" text="Set up giving from the Giving page, or add a fund." />
                        ) : (
                            <ul className="divide-y divide-line-soft">
                                {funds.map((f) => (
                                    <li key={f.id} className="flex flex-wrap items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
                                        <div className="min-w-0">
                                            <p className="flex items-center gap-2 text-sm font-medium text-ink">
                                                {f.name}
                                                {!f.isActive && <Badge color="zinc">Switched off</Badge>}
                                            </p>
                                            <p className="truncate text-sm text-ink-muted">
                                                {[f.description, `${formatKes(f.totalKes)} from ${f.giftCount} ${f.giftCount === 1 ? 'gift' : 'gifts'}`]
                                                    .filter(Boolean)
                                                    .join(' · ')}
                                            </p>
                                        </div>
                                        <div className="flex shrink-0 gap-2">
                                            <Button plain onClick={() => setEditing(f)}>
                                                <PencilSquareIcon data-slot="icon" className="size-4" />
                                                Edit
                                            </Button>
                                            <Button outline disabled={toggle.isPending} onClick={() => toggle.mutate(f)}>
                                                {f.isActive ? 'Switch off' : 'Switch on'}
                                            </Button>
                                        </div>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </Panel>
                </div>

                <QrPanel />
            </div>

            {editing && (
                <FundDialog
                    fund={editing === 'new' ? null : editing}
                    onClose={() => setEditing(null)}
                    onSaved={(text) => {
                        setEditing(null)
                        setNotice({ text })
                        qc.invalidateQueries({ queryKey: ['givingFunds'] })
                    }}
                />
            )}
        </div>
    )
}

function FundDialog({ fund, onClose, onSaved }: { fund: GivingFund | null; onClose: () => void; onSaved: (text: string) => void }) {
    const [name, setName] = useState(fund?.name ?? '')
    const [description, setDescription] = useState(fund?.description ?? '')
    const save = useMutation({
        mutationFn: () => (fund ? updateGivingFund(fund.id, { name, description }) : createGivingFund(name, description)),
        onSuccess: (f) => onSaved(fund ? `${f.name} saved.` : `${f.name} added. Members can choose it now.`),
    })

    return (
        <Dialog open onClose={onClose}>
            <DialogTitle>{fund ? `Edit ${fund.name}` : 'Add a fund'}</DialogTitle>
            <DialogBody className="space-y-4">
                <Field>
                    <Label>Name</Label>
                    <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="e.g. Youth ministry" autoFocus />
                </Field>
                <Field>
                    <Label>Description</Label>
                    <Description>Optional. Members see it when choosing.</Description>
                    <Input value={description} onChange={(e) => setDescription(e.target.value)} maxLength={200} />
                </Field>
                {save.error && <Notice tone="error">{message(save.error, 'Couldn’t save the fund.')}</Notice>}
            </DialogBody>
            <DialogActions>
                <Button plain onClick={onClose}>Cancel</Button>
                <Button className="btn-primary" disabled={!name.trim() || save.isPending} onClick={() => save.mutate()}>
                    {save.isPending ? 'Saving…' : fund ? 'Save' : 'Add fund'}
                </Button>
            </DialogActions>
        </Dialog>
    )
}

function QrPanel() {
    const qc = useQueryClient()
    const { data: qr, isLoading, error } = useQuery({ queryKey: ['givingQr'], queryFn: getGivingQr, staleTime: Infinity })
    const [confirmReplace, setConfirmReplace] = useState(false)
    const [replaced, setReplaced] = useState(false)
    const replace = useMutation({
        mutationFn: replaceGivingQr,
        onSuccess: (q) => {
            qc.setQueryData(['givingQr'], q)
            setConfirmReplace(false)
            setReplaced(true)
        },
    })
    // An image, not inline markup: the SVG is shown, never run
    const src = qr ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(qr.svg)}` : ''

    const download = () => {
        if (!qr) return
        const link = document.createElement('a')
        link.href = src
        link.download = `${qr.institutionName} giving QR.svg`
        link.click()
    }

    const print = () => {
        if (!qr) return
        const w = window.open('', '_blank', 'width=600,height=800')
        if (!w) return
        const doc = w.document
        doc.title = `${qr.institutionName}: give`
        const wrap = doc.createElement('div')
        wrap.style.cssText = 'font-family:system-ui,sans-serif;text-align:center;padding:48px'
        const h = doc.createElement('h1')
        h.textContent = qr.institutionName
        const p = doc.createElement('p')
        p.textContent = 'Scan with the Kastaem app to give'
        const img = doc.createElement('img')
        img.src = src
        img.style.cssText = 'width:320px;height:320px;margin:24px auto;display:block'
        const acc = doc.createElement('p')
        acc.textContent = `Or enter account number ${qr.accountNumber}`
        wrap.append(h, p, img, acc)
        doc.body.append(wrap)
        img.onload = () => w.print()
    }

    return (
        <Panel title="Giving QR code">
            {isLoading ? (
                <LoadingRows rows={2} />
            ) : error ? (
                <Notice tone="error">{message(error, 'Couldn’t make the QR code.')}</Notice>
            ) : (
                qr && (
                    <div className="space-y-4 text-center">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={src} alt={`QR code for giving to ${qr.institutionName}`} className="mx-auto size-48 rounded-lg ring-1 ring-line" />
                        <p className="text-sm text-ink-muted">
                            Members scan it in the Kastaem app, or enter account number{' '}
                            <span className="font-semibold tabular-nums text-ink">{qr.accountNumber}</span>.
                        </p>
                        {replaced && (
                            <Notice tone="success" onDismiss={() => setReplaced(false)}>
                                New code ready. Print it and take down the old posters: they no longer work.
                            </Notice>
                        )}
                        <div className="flex flex-wrap justify-center gap-2">
                            <Button outline onClick={print}>
                                <PrinterIcon data-slot="icon" className="size-4" />
                                Print
                            </Button>
                            <Button outline onClick={download}>
                                <ArrowDownTrayIcon data-slot="icon" className="size-4" />
                                Download
                            </Button>
                        </div>
                        <p className="text-xs text-ink-faint">
                            The code doesn’t expire, so posters keep working. If one may have been tampered with,{' '}
                            <button type="button" className="font-medium text-primary hover:underline" onClick={() => setConfirmReplace(true)}>
                                replace the code
                            </button>
                            .
                        </p>
                    </div>
                )
            )}
            <Alert open={confirmReplace} onClose={() => !replace.isPending && setConfirmReplace(false)}>
                <AlertTitle>Replace the giving QR code?</AlertTitle>
                <AlertDescription>
                    Every printed or shared copy of the current code stops working straight away. Members who scan an old poster are told the code
                    isn’t valid, so put the new one up as soon as you can. Your account number doesn’t change.
                </AlertDescription>
                {replace.error && <Notice tone="error" className="mt-4">{message(replace.error, 'Couldn’t replace the code.')}</Notice>}
                <AlertActions>
                    <Button plain disabled={replace.isPending} onClick={() => setConfirmReplace(false)}>Cancel</Button>
                    <Button color="red" disabled={replace.isPending} onClick={() => replace.mutate()}>
                        <ArrowPathIcon data-slot="icon" className="size-4" />
                        {replace.isPending ? 'Replacing…' : 'Replace code'}
                    </Button>
                </AlertActions>
            </Alert>
        </Panel>
    )
}
