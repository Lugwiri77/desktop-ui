'use client'

/**
 * Security incidents for the department's manager and the administrator: what guards reported, and closing them
 * with a note of what was done. The manager can report one too.
 *
 * Fixed here: severity and status filters used lowercase values the server rejects, the
 * reporter's name came from a field the server can't fill (it failed the whole list), and
 * resolving sent an input type that doesn't exist. Another organisation's incident can no
 * longer be resolved by id (server).
 */

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { PlusIcon } from '@heroicons/react/16/solid'
import { CheckCircleIcon } from '@heroicons/react/24/outline'
import { GATE_KINDS, gateLabel, getIncidents, reportIncident, resolveIncident, type IncidentSeverity, type SecurityIncident } from '@/lib/security-department-api'
import { Button } from '../../../../components/button'
import { Dialog, DialogActions, DialogBody, DialogTitle } from '../../../../components/dialog'
import { Description, Field, Label } from '../../../../components/fieldset'
import { Input } from '../../../../components/input'
import { Select } from '../../../../components/select'
import { Textarea } from '../../../../components/textarea'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../../../components/table'
import { DesktopPage } from '../../../../components/desktop-page'
import { EmptyState, LoadingRows, Notice, PageHeader, Panel, StatGrid, Tabs } from '../../../../components/kastaem-kit'
import { addDays, localDate, message } from '../../../../payments/payments-ui'
import { ago, BY_KIND, dayAndTime, firstUp, isSecurityManager, SEVERITY, SeverityBadge, useStaffNames } from '../security-ui'

export default function IncidentsPage() {
    return <DesktopPage allow={isSecurityManager}>{() => <Incidents />}</DesktopPage>
}

type View = 'open' | 'resolved'
type Period = '7' | '30' | '90'

const TYPES = ['Trespassing', 'Theft', 'Fight or assault', 'Suspicious person', 'Damage to property', 'Fire or smoke', 'Medical emergency', 'Unauthorised vehicle', 'Lost or found item']

function Incidents() {
    const [view, setView] = useState<View>('open')
    const [severity, setSeverity] = useState<IncidentSeverity | ''>('')
    const [period, setPeriod] = useState<Period>('30')
    const [resolving, setResolving] = useState<SecurityIncident | null>(null)
    const [reporting, setReporting] = useState(false)
    const { names } = useStaffNames()

    // Open ones whenever they happened; resolved ones over the chosen period
    const open = useQuery({ queryKey: ['security-incidents', 'open'], queryFn: () => getIncidents({ resolved: false }), refetchInterval: 60_000 })
    const resolved = useQuery({
        queryKey: ['security-incidents', 'resolved', period],
        queryFn: () => getIncidents({ resolved: true, startDate: addDays(-Number(period)), endDate: localDate() }),
        enabled: view === 'resolved',
    })
    const list = view === 'open' ? open : resolved
    const shown = (list.data ?? []).filter((i) => !severity || i.severity === severity)
    const openList = open.data ?? []

    return (
        <div className="space-y-6">
            <PageHeader
                eyebrow="Security department"
                title="Incidents"
                description="What guards reported at the gates. Resolve each with a note of what was done."
                actions={
                    <Button className="btn-primary" onClick={() => setReporting(true)}>
                        <PlusIcon data-slot="icon" className="size-4" />
                        Report incident
                    </Button>
                }
            />

            {list.error && <Notice tone="error">{message(list.error, 'Couldn’t load incidents.')}</Notice>}

            <StatGrid
                loading={open.isLoading}
                items={[
                    { label: 'Open', value: openList.length, tone: openList.length ? 'warning' : undefined, onClick: () => setView('open') },
                    { label: 'Critical open', value: openList.filter((i) => i.severity === 'CRITICAL').length, tone: openList.some((i) => i.severity === 'CRITICAL') ? 'danger' : undefined },
                    { label: 'High open', value: openList.filter((i) => i.severity === 'HIGH').length },
                    { label: 'Reported today', value: openList.filter((i) => localDate(new Date(i.incidentTime)) === localDate()).length },
                ]}
            />

            <Panel>
                <div className="flex flex-wrap items-end justify-between gap-4">
                    <Tabs<View>
                        value={view}
                        onChange={setView}
                        tabs={[
                            { id: 'open', label: 'Open', count: openList.length },
                            { id: 'resolved', label: 'Resolved' },
                        ]}
                    />
                    <div className="flex gap-3">
                        <Select aria-label="Severity" value={severity} onChange={(e) => setSeverity(e.target.value as IncidentSeverity | '')} className="w-40">
                            <option value="">Any severity</option>
                            {(Object.keys(SEVERITY) as IncidentSeverity[]).map((s) => (
                                <option key={s} value={s}>
                                    {SEVERITY[s].label}
                                </option>
                            ))}
                        </Select>
                        {view === 'resolved' && (
                            <Select aria-label="Period" value={period} onChange={(e) => setPeriod(e.target.value as Period)} className="w-40">
                                <option value="7">Last 7 days</option>
                                <option value="30">Last 30 days</option>
                                <option value="90">Last 90 days</option>
                            </Select>
                        )}
                    </div>
                </div>

                <div className="mt-4">
                    {list.isLoading ? (
                        <LoadingRows />
                    ) : !shown.length ? (
                        !list.error && (
                            <EmptyState
                                icon={CheckCircleIcon}
                                title={view === 'open' ? 'Nothing open' : 'Nothing resolved in this period'}
                                text={view === 'open' ? 'Incidents guards report appear here until someone resolves them.' : undefined}
                            />
                        )
                    ) : (
                        <Table bleed className="[--gutter:--spacing(6)]">
                            <TableHead>
                                <TableRow>
                                    <TableHeader>Incident</TableHeader>
                                    <TableHeader>Where</TableHeader>
                                    <TableHeader>When</TableHeader>
                                    <TableHeader>Severity</TableHeader>
                                    <TableHeader>{view === 'open' ? <span className="sr-only">Resolve</span> : 'Outcome'}</TableHeader>
                                </TableRow>
                            </TableHead>
                            <TableBody>
                                {shown.map((i) => (
                                    <TableRow key={i.id}>
                                        <TableCell className="max-w-md">
                                            <p className="font-medium text-ink">{i.incidentType}</p>
                                            <p className="line-clamp-2 whitespace-normal text-sm text-ink-muted">{i.description}</p>
                                            <p className="text-xs text-ink-faint">Reported by {names.get(i.reportedByStaffId) ?? BY_KIND[i.reportedByKind] ?? 'a guard'}</p>
                                        </TableCell>
                                        <TableCell className="text-ink-muted">{gateLabel(i.location) || 'Not given'}</TableCell>
                                        <TableCell className="text-ink-muted" title={dayAndTime(i.incidentTime)}>
                                            {ago(i.incidentTime)}
                                        </TableCell>
                                        <TableCell>
                                            <SeverityBadge severity={i.severity} />
                                        </TableCell>
                                        <TableCell className={view === 'open' ? 'text-right' : 'max-w-xs'}>
                                            {view === 'open' ? (
                                                <Button outline onClick={() => setResolving(i)}>
                                                    Resolve
                                                </Button>
                                            ) : (
                                                <>
                                                    <p className="line-clamp-2 whitespace-normal text-sm text-ink">{i.resolutionNotes}</p>
                                                    <p className="text-xs text-ink-faint">
                                                        {i.resolvedByStaffId && `${names.get(i.resolvedByStaffId) ?? firstUp(BY_KIND[i.resolvedByKind ?? ''] ?? 'someone')} · `}
                                                        {i.resolvedAt && dayAndTime(i.resolvedAt)}
                                                    </p>
                                                </>
                                            )}
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    )}
                </div>
            </Panel>

            {resolving && <ResolveDialog incident={resolving} onClose={() => setResolving(null)} />}
            {reporting && <ReportDialog onClose={() => setReporting(false)} />}
        </div>
    )
}

function ResolveDialog({ incident, onClose }: { incident: SecurityIncident; onClose: () => void }) {
    const qc = useQueryClient()
    const [notes, setNotes] = useState('')
    const resolve = useMutation({
        mutationFn: () => {
            if (notes.trim().length < 5) throw new Error('Say what was done about it.')
            return resolveIncident(incident.id, notes.trim())
        },
        onSuccess: () => {
            qc.invalidateQueries({ queryKey: ['security-incidents'] })
            qc.invalidateQueries({ queryKey: ['security-overview'] })
            onClose()
        },
    })
    return (
        <Dialog open onClose={onClose}>
            <DialogTitle>Resolve: {incident.incidentType}</DialogTitle>
            <DialogBody className="space-y-4">
                {resolve.error && <Notice tone="error">{message(resolve.error, 'Couldn’t resolve it.')}</Notice>}
                <p className="text-sm text-ink-muted">{incident.description}</p>
                <Field>
                    <Label>What was done</Label>
                    <Textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} autoFocus placeholder="e.g. Intruder escorted out; police informed, OB number 12/10/2026" />
                    <Description>Kept with the incident. It can’t be reopened.</Description>
                </Field>
            </DialogBody>
            <DialogActions>
                <Button plain onClick={onClose}>
                    Cancel
                </Button>
                <Button className="btn-primary" onClick={() => resolve.mutate()} disabled={resolve.isPending}>
                    {resolve.isPending ? 'Saving…' : 'Resolve'}
                </Button>
            </DialogActions>
        </Dialog>
    )
}

function ReportDialog({ onClose }: { onClose: () => void }) {
    const qc = useQueryClient()
    const [type, setType] = useState(TYPES[0])
    const [other, setOther] = useState('')
    const [severity, setSeverity] = useState<IncidentSeverity>('MEDIUM')
    const [where, setWhere] = useState<string>(GATE_KINDS[0].value)
    const [description, setDescription] = useState('')

    const report = useMutation({
        mutationFn: () => {
            const incidentType = type === 'Other' ? other.trim() : type
            if (!incidentType) throw new Error('Say what kind of incident it was.')
            if (description.trim().length < 10) throw new Error('Describe what happened (at least 10 characters).')
            // The server stores the place only as a gate kind, in its lowercase form
            return reportIncident({ incidentType, severity, description: description.trim(), location: where.toLowerCase() })
        },
        onSuccess: () => {
            qc.invalidateQueries({ queryKey: ['security-incidents'] })
            qc.invalidateQueries({ queryKey: ['security-overview'] })
            onClose()
        },
    })

    return (
        <Dialog open onClose={onClose}>
            <DialogTitle>Report an incident</DialogTitle>
            <DialogBody className="space-y-4">
                {report.error && <Notice tone="error">{message(report.error, 'Couldn’t report it.')}</Notice>}
                <div className="grid gap-4 sm:grid-cols-2">
                    <Field>
                        <Label>What happened</Label>
                        <Select value={type} onChange={(e) => setType(e.target.value)}>
                            {TYPES.map((t) => (
                                <option key={t}>{t}</option>
                            ))}
                            <option>Other</option>
                        </Select>
                    </Field>
                    {type === 'Other' && (
                        <Field>
                            <Label>Kind of incident</Label>
                            <Input value={other} onChange={(e) => setOther(e.target.value)} maxLength={100} />
                        </Field>
                    )}
                    <Field>
                        <Label>Where</Label>
                        <Select value={where} onChange={(e) => setWhere(e.target.value)}>
                            {GATE_KINDS.map((g) => (
                                <option key={g.value} value={g.value}>
                                    {g.label}
                                </option>
                            ))}
                        </Select>
                    </Field>
                    <Field>
                        <Label>Severity</Label>
                        <Select value={severity} onChange={(e) => setSeverity(e.target.value as IncidentSeverity)}>
                            {(Object.keys(SEVERITY) as IncidentSeverity[]).map((s) => (
                                <option key={s} value={s}>
                                    {SEVERITY[s].label}
                                </option>
                            ))}
                        </Select>
                        {severity === 'CRITICAL' && <Description>Security managers are alerted at once.</Description>}
                    </Field>
                </div>
                <Field>
                    <Label>Details</Label>
                    <Textarea rows={4} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Who was involved, what happened, what was done so far" />
                </Field>
            </DialogBody>
            <DialogActions>
                <Button plain onClick={onClose}>
                    Cancel
                </Button>
                <Button className="btn-primary" onClick={() => report.mutate()} disabled={report.isPending}>
                    {report.isPending ? 'Reporting…' : 'Report'}
                </Button>
            </DialogActions>
        </Dialog>
    )
}
