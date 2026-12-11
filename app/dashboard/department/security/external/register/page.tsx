'use client'

/**
 * Add a guard: gives a hired guard a sign-in for the gate app. For the Security
 * department's manager.
 *
 * Fixed here: it called an operation the server doesn't have, so no guard could be added;
 * generated passwords used Math.random (now the browser's cryptographic generator); the
 * server accepted any password, even an empty one (now 10+ characters with letters and
 * numbers); "copy failed" used alert().
 */

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ArrowPathIcon, ClipboardDocumentIcon } from '@heroicons/react/16/solid'
import { GATE_KINDS, registerGuard, type GateLocation } from '@/lib/security-department-api'
import { Button } from '../../../../../components/button'
import { Description, Field, FieldGroup, Fieldset, Label, Legend } from '../../../../../components/fieldset'
import { Input } from '../../../../../components/input'
import { Select } from '../../../../../components/select'
import { DesktopPage } from '../../../../../components/desktop-page'
import { Notice, PageHeader, Panel } from '../../../../../components/kastaem-kit'
import { message } from '../../../../../payments/payments-ui'
import { isSecurityManager, newPassword, passwordOk as PASSWORD_OK } from '../../security-ui'

export default function AddGuardPage() {
    return <DesktopPage allow={isSecurityManager}>{() => <AddGuard />}</DesktopPage>
}

function AddGuard() {
    const router = useRouter()
    const qc = useQueryClient()
    const [f, setF] = useState({ firstName: '', lastName: '', phoneNumber: '', idNumber: '', workEmail: '', badgeNumber: '', username: '' })
    const [role, setRole] = useState<'SECURITY_GUARD' | 'TEAM_LEAD'>('SECURITY_GUARD')
    const [gate, setGate] = useState<GateLocation | ''>('')
    const [password, setPassword] = useState(newPassword)
    const [copied, setCopied] = useState('')
    const [usernameTouched, setUsernameTouched] = useState(false)

    const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => {
        const v = e.target.value
        setF((prev) => {
            const next = { ...prev, [k]: v }
            // Suggest a username from the name until it is typed in
            if (!usernameTouched && (k === 'firstName' || k === 'lastName')) {
                next.username = `${next.firstName}.${next.lastName}`.toLowerCase().replace(/[^a-z0-9.]/g, '').replace(/^\.|\.$/g, '')
            }
            return next
        })
    }

    const add = useMutation({
        mutationFn: async () => {
            const phone = f.phoneNumber.replace(/\s/g, '')
            if (!f.firstName.trim() || !f.lastName.trim()) throw new Error('Enter the guard’s first and last name.')
            if (!/^\+?\d{9,15}$/.test(phone)) throw new Error('Enter a valid phone number, e.g. +254712345678.')
            if (!f.idNumber.trim()) throw new Error('Enter the guard’s ID number.')
            if (!/^\S+@\S+\.\S+$/.test(f.workEmail.trim())) throw new Error('Enter a valid email address.')
            if (!f.badgeNumber.trim()) throw new Error('Enter the guard’s badge number.')
            if (!/^[a-z0-9._-]{3,50}$/i.test(f.username.trim())) throw new Error('The username needs 3 to 50 letters, numbers, dots, dashes or underscores.')
            if (!PASSWORD_OK(password)) throw new Error('The password needs at least 10 characters, with letters and numbers.')
            return registerGuard({
                firstName: f.firstName.trim(),
                lastName: f.lastName.trim(),
                phoneNumber: phone,
                idNumber: f.idNumber.trim(),
                workEmail: f.workEmail.trim().toLowerCase(),
                username: f.username.trim(),
                badgeNumber: f.badgeNumber.trim().toUpperCase(),
                password,
                role,
                assignedGate: gate || undefined,
            })
        },
        onSuccess: () => {
            qc.invalidateQueries({ queryKey: ['security-external-staff'] })
            qc.invalidateQueries({ queryKey: ['security-overview'] })
        },
    })

    const copy = async (text: string, what: string) => {
        try {
            await navigator.clipboard.writeText(text)
            setCopied(what)
        } catch {
            setCopied('')
        }
    }

    if (add.isSuccess) {
        return (
            <div className="space-y-6">
                <PageHeader eyebrow="Security department" title="Guard added" />
                <Panel>
                    <p className="text-sm text-ink">
                        {f.firstName} {f.lastName} can now sign in to the gate app. Give them these details in person; the password isn’t shown again.
                    </p>
                    <dl className="mt-4 grid grid-cols-[8rem_1fr] gap-y-2 text-sm">
                        <dt className="text-ink-faint">Username</dt>
                        <dd className="font-mono text-ink">{f.username.trim()}</dd>
                        <dt className="text-ink-faint">Password</dt>
                        <dd className="flex items-center gap-2 font-mono text-ink">
                            {password}
                            <Button plain onClick={() => copy(password, 'password')}>
                                <ClipboardDocumentIcon data-slot="icon" className="size-4" />
                                {copied === 'password' ? 'Copied' : 'Copy'}
                            </Button>
                        </dd>
                    </dl>
                    <div className="mt-6 flex gap-2">
                        <Button className="btn-primary" href="/dashboard/department/security/gates">
                            Put them on a gate
                        </Button>
                        <Button plain onClick={() => router.push('/dashboard/department/security/external')}>
                            Back to guards
                        </Button>
                    </div>
                </Panel>
            </div>
        )
    }

    return (
        <div className="space-y-6">
            <PageHeader eyebrow="Security department" title="Add a guard" description="Gives a hired guard a sign-in for the gate app." />

            {add.error && <Notice tone="error">{message(add.error, 'Couldn’t add the guard.')}</Notice>}

            <Panel>
                <form
                    onSubmit={(e) => {
                        e.preventDefault()
                        add.mutate()
                    }}
                    className="space-y-8"
                >
                    <Fieldset>
                        <Legend>The guard</Legend>
                        <FieldGroup>
                            <div className="grid gap-6 sm:grid-cols-2">
                                <Field>
                                    <Label>First name</Label>
                                    <Input value={f.firstName} onChange={set('firstName')} autoFocus />
                                </Field>
                                <Field>
                                    <Label>Last name</Label>
                                    <Input value={f.lastName} onChange={set('lastName')} />
                                </Field>
                                <Field>
                                    <Label>Phone</Label>
                                    <Input type="tel" value={f.phoneNumber} onChange={set('phoneNumber')} placeholder="+254712345678" />
                                </Field>
                                <Field>
                                    <Label>ID number</Label>
                                    <Input value={f.idNumber} onChange={set('idNumber')} />
                                </Field>
                                <Field>
                                    <Label>Badge number</Label>
                                    <Input value={f.badgeNumber} onChange={set('badgeNumber')} placeholder="SG-014" />
                                </Field>
                                <Field>
                                    <Label>Role</Label>
                                    <Select value={role} onChange={(e) => setRole(e.target.value as 'SECURITY_GUARD' | 'TEAM_LEAD')}>
                                        <option value="SECURITY_GUARD">Guard: scans visitors in and out</option>
                                        <option value="TEAM_LEAD">Team lead: also resolves incidents</option>
                                    </Select>
                                </Field>
                                <Field>
                                    <Label>Usual gate</Label>
                                    <Select value={gate} onChange={(e) => setGate(e.target.value as GateLocation | '')}>
                                        <option value="">None</option>
                                        {GATE_KINDS.map((g) => (
                                            <option key={g.value} value={g.value}>
                                                {g.label}
                                            </option>
                                        ))}
                                    </Select>
                                    <Description>Where they work is set by their shifts.</Description>
                                </Field>
                            </div>
                        </FieldGroup>
                    </Fieldset>

                    <Fieldset>
                        <Legend>Sign-in</Legend>
                        <FieldGroup>
                            <div className="grid gap-6 sm:grid-cols-2">
                                <Field>
                                    <Label>Email</Label>
                                    <Input type="email" value={f.workEmail} onChange={set('workEmail')} />
                                </Field>
                                <Field>
                                    <Label>Username</Label>
                                    <Input
                                        value={f.username}
                                        onChange={(e) => {
                                            setUsernameTouched(true)
                                            set('username')(e)
                                        }}
                                    />
                                </Field>
                                <Field className="sm:col-span-2">
                                    <Label>Password</Label>
                                    <div className="flex gap-2">
                                        <Input value={password} onChange={(e) => setPassword(e.target.value)} className="font-mono" autoComplete="new-password" />
                                        <Button outline onClick={() => setPassword(newPassword())} aria-label="Make a new password">
                                            <ArrowPathIcon data-slot="icon" className="size-4" />
                                        </Button>
                                    </div>
                                    <Description>
                                        {PASSWORD_OK(password) ? 'You’ll see it once more after adding, to give to the guard.' : 'At least 10 characters, with letters and numbers.'}
                                    </Description>
                                </Field>
                            </div>
                        </FieldGroup>
                    </Fieldset>

                    <div className="flex justify-end gap-2">
                        <Button plain href="/dashboard/department/security/external">
                            Cancel
                        </Button>
                        <Button type="submit" className="btn-primary" disabled={add.isPending}>
                            {add.isPending ? 'Adding…' : 'Add guard'}
                        </Button>
                    </div>
                </form>
            </Panel>
        </div>
    )
}
