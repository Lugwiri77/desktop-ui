'use client'

/**
 * The switches for this organisation's optional features (§18, §19): visit requests and
 * appointments, and event ticketing, with the visit rules beneath.
 *
 * Each change saves the moment it's made (the mutation takes only what changed, and the
 * settings it returns replace local state). Administrators change them; staff see the same
 * switches read-only, because "your administrator hasn't switched this on" is a useful
 * answer and a blank panel isn't.
 */

import { useCallback, useEffect, useState } from 'react'
import { getOrganizationFeatures, updateOrganizationFeatures, OrganizationFeatures } from '@/lib/ticketing-api'
import { getDepartmentVisitSettings, setDepartmentTakesVisits, DepartmentVisitSetting } from '@/lib/visit-requests-api'
import { Checkbox, CheckboxField } from './checkbox'
import { Description, Field, Label } from './fieldset'
import { Select } from './select'
import { Switch } from './switch'
import { LoadingRows, Notice, Panel } from './kastaem-kit'

const message = (err: unknown, fallback: string) => (err instanceof Error && err.message) || fallback

export default function OrganizationFeaturesSettings() {
    const [features, setFeatures] = useState<OrganizationFeatures | null>(null)
    const [loading, setLoading] = useState(true)
    const [saving, setSaving] = useState<string | null>(null)
    const [error, setError] = useState('')
    const [saved, setSaved] = useState('')

    const load = useCallback(async () => {
        setLoading(true)
        try {
            setFeatures(await getOrganizationFeatures())
            setError('')
        } catch (err) {
            // A personal account, or a missing staff record, simply has nothing to configure
            setError(message(err, 'Couldn’t load your feature settings.'))
        } finally {
            setLoading(false)
        }
    }, [])

    useEffect(() => {
        void load()
    }, [load])

    const change = async (patch: Partial<OrganizationFeatures>, label: string) => {
        if (!features?.viewerCanEdit) return
        setSaving(label)
        setError('')
        setSaved('')
        try {
            setFeatures(await updateOrganizationFeatures(patch))
            setSaved(`${label} saved.`)
        } catch (err) {
            setError(message(err, `Couldn’t change ${label.toLowerCase()}.`))
        } finally {
            setSaving(null)
        }
    }

    if (loading) {
        return (
            <Panel title="Organisation features">
                <LoadingRows />
            </Panel>
        )
    }

    if (!features) {
        return (
            <Panel title="Organisation features">
                <Notice tone="error">
                    {error}{' '}
                    <button type="button" onClick={load} className="font-medium underline">
                        Try again
                    </button>
                </Notice>
            </Panel>
        )
    }

    const readOnly = !features.viewerCanEdit
    const select = (label: string) => ({ disabled: readOnly || saving === label })

    return (
        <Panel title="Organisation features">
            <p className="-mt-3 mb-6 text-sm text-ink-muted">
                Switch optional parts of Kastaem on for your organisation. Each stays hidden from your staff and customers until it’s on.
            </p>

            <div className="space-y-4">
                {error && <Notice tone="error" onDismiss={() => setError('')}>{error}</Notice>}
                {saved && <Notice tone="success" onDismiss={() => setSaved('')}>{saved}</Notice>}
                {readOnly && <Notice>Only an administrator can change these. This is how your organisation is set up.</Notice>}
            </div>

            <div className="mt-6 divide-y divide-line-soft">
                <FeatureToggle
                    title="Visit requests and appointments"
                    description="People can find your organisation by its username and ask to visit, your staff can offer bookable services, and your gate admits expected visitors on their own Kastaem QR code."
                    footnote="Turning this off deletes nothing. Existing appointments stay; new ones can’t be booked."
                    enabled={features.enablePreVisitRequests}
                    busy={saving === 'Appointments'}
                    readOnly={readOnly}
                    onChange={(v) => change({ enablePreVisitRequests: v }, 'Appointments')}
                />
                <FeatureToggle
                    title="Event ticketing"
                    description="Create events, sell tickets paid from buyers’ Kastaem wallets, and admit holders by QR code at the door."
                    footnote="Kastaem takes a commission on each sale. You see it before you price a ticket."
                    enabled={features.enableEventTicketing}
                    busy={saving === 'Ticketing'}
                    readOnly={readOnly}
                    onChange={(v) => change({ enableEventTicketing: v }, 'Ticketing')}
                />
            </div>

            {features.enablePreVisitRequests && (
                <div className="mt-6 space-y-6 rounded-xl bg-canvas p-5 ring-1 ring-line-soft">
                    <p className="eyebrow">Visit rules</p>

                    <Field>
                        <Label>Who approves a visit</Label>
                        <Description>
                            The host is the person or department being visited (customer care for general reception). Administrators can always override.
                            Gate guards never approve: they see who’s expected and scan them in.
                        </Description>
                        <Select
                            {...select('Approvals')}
                            value={String(Math.min(features.preVisitApprovalLevels, 2))}
                            onChange={(e) => change({ preVisitApprovalLevels: parseInt(e.target.value, 10) }, 'Approvals')}
                        >
                            <option value="1">The host or department (recommended)</option>
                            <option value="2">The host, then security</option>
                        </Select>
                    </Field>

                    <VisitDepartments readOnly={readOnly} />

                    <div className="grid gap-6 sm:grid-cols-2">
                        <Field>
                            <Label>Notice needed before a visit</Label>
                            <Select
                                {...select('Minimum notice')}
                                value={String(features.minAdvanceBookingHours)}
                                onChange={(e) => change({ minAdvanceBookingHours: parseInt(e.target.value, 10) }, 'Minimum notice')}
                            >
                                <option value="0">None: later today is fine</option>
                                <option value="2">2 hours (recommended)</option>
                                <option value="12">12 hours</option>
                                <option value="24">A day</option>
                                <option value="48">Two days</option>
                            </Select>
                        </Field>
                        <Field>
                            <Label>How far ahead people can book</Label>
                            <Select
                                {...select('Booking window')}
                                value={String(features.maxAdvanceBookingDays)}
                                onChange={(e) => change({ maxAdvanceBookingDays: parseInt(e.target.value, 10) }, 'Booking window')}
                            >
                                <option value="7">A week</option>
                                <option value="30">A month (recommended)</option>
                                <option value="90">Three months</option>
                                <option value="365">A year</option>
                            </Select>
                        </Field>
                    </div>

                    <div className="divide-y divide-line">
                        <FeatureToggle
                            title="Skip the host for returning visitors"
                            description="Someone who has visited before under an approved booking is approved without asking the host again. Security, if on, still checks every visit."
                            enabled={features.autoApproveReturningVisitors}
                            busy={saving === 'Returning visitors'}
                            readOnly={readOnly}
                            onChange={(v) => change({ autoApproveReturningVisitors: v }, 'Returning visitors')}
                        />
                        <FeatureToggle
                            title="Tell the host when their visitor arrives"
                            description="A notification the moment the gate lets their visitor in."
                            enabled={features.notifyOnArrival}
                            busy={saving === 'Arrival notices'}
                            readOnly={readOnly}
                            onChange={(v) => change({ notifyOnArrival: v }, 'Arrival notices')}
                        />
                        <FeatureToggle
                            title="Let other organisations book visits here"
                            description="A supplier can register its own courier as your visitor, instead of the courier arriving unannounced."
                            enabled={features.allowInterOrgRequests}
                            busy={saving === 'Inter-organisation requests'}
                            readOnly={readOnly}
                            onChange={(v) => change({ allowInterOrgRequests: v }, 'Inter-organisation requests')}
                        />
                    </div>
                </div>
            )}
        </Panel>
    )
}

/** One switch, saved the moment it moves. */
function FeatureToggle({
                           title,
                           description,
                           footnote,
                           enabled,
                           busy,
                           readOnly,
                           onChange,
                       }: {
    title: string
    description: string
    footnote?: string
    enabled: boolean
    busy: boolean
    readOnly: boolean
    onChange: (value: boolean) => void
}) {
    return (
        <div className="flex items-start justify-between gap-6 py-4 first:pt-0 last:pb-0">
            <div className="min-w-0 flex-1">
                <h3 className="text-sm font-semibold text-ink">{title}</h3>
                <p className="mt-1 text-sm text-ink-muted">{description}</p>
                {footnote && <p className="mt-1 text-xs text-ink-faint">{footnote}</p>}
            </div>
            <Switch checked={enabled} disabled={readOnly || busy} onChange={onChange} color="blue" aria-label={title} className="mt-0.5 shrink-0" />
        </div>
    )
}

/**
 * Which departments visitors can pick by name. An unticked one is still reachable through
 * "general reception"; this only decides the list. Each tick saves at once.
 */
function VisitDepartments({ readOnly }: { readOnly: boolean }) {
    const [departments, setDepartments] = useState<DepartmentVisitSetting[] | null>(null)
    const [busy, setBusy] = useState<string | null>(null)
    const [error, setError] = useState('')

    useEffect(() => {
        getDepartmentVisitSettings()
            .then(setDepartments)
            .catch((err: unknown) => setError(message(err, 'Couldn’t load your departments.')))
    }, [])

    const toggle = async (dept: DepartmentVisitSetting, takesVisits: boolean) => {
        setBusy(dept.departmentId)
        setError('')
        try {
            const saved = await setDepartmentTakesVisits(dept.departmentId, takesVisits)
            setDepartments((list) => (list ?? []).map((d) => (d.departmentId === saved.departmentId ? saved : d)))
        } catch (err) {
            setError(message(err, `Couldn’t change ${dept.name}.`))
        } finally {
            setBusy(null)
        }
    }

    return (
        <div>
            <h3 className="text-sm font-medium text-ink">Departments visitors can choose</h3>
            <p className="mt-1 text-sm text-ink-muted">
                Visitors always see “Not sure / general reception” first. Tick the departments they may also ask for by name; those requests go to the
                department’s manager.
            </p>
            {error && <Notice tone="error" className="mt-3">{error}</Notice>}
            {departments === null ? (
                !error && <p className="mt-3 text-sm text-ink-faint">Loading departments…</p>
            ) : departments.length === 0 ? (
                <p className="mt-3 text-sm text-ink-faint">You have no departments yet. Visitors can still ask for general reception.</p>
            ) : (
                <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {departments.map((d) => (
                        <CheckboxField key={d.departmentId} disabled={readOnly || busy === d.departmentId}>
                            <Checkbox color="blue" checked={d.takesVisits} onChange={(v: boolean) => toggle(d, v)} />
                            <Label>{d.name}</Label>
                        </CheckboxField>
                    ))}
                </div>
            )}
        </div>
    )
}

