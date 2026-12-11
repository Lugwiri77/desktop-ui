'use client'

/**
 * One campaign: its story, progress and donations, and for the person who started it,
 * pausing, resuming or ending it.
 *
 * Fixed here:
 *   - Beneficiary, location, start date and donors' messages were shown from fields the
 *     query never asked for, so they were always blank. The query now fetches them.
 *   - Donors' names were shown even when the campaign hides them.
 *   - No more Donate form on the desktop. The server records a donation as completed
 *     without taking any payment, so the form let anyone add any amount to a campaign's
 *     total. Until donations go through a real payment, the desktop only reports them.
 */

import { useIdParam } from '@/app/components/use-id-param'
import { useState, Suspense } from 'react'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CalendarIcon, MapPinIcon, PauseIcon, PlayIcon, StopIcon, UserIcon } from '@heroicons/react/16/solid'
import { HeartIcon } from '@heroicons/react/24/outline'
import { graphql } from '@/lib/graphql'
import { formatCurrency } from '@/lib/formatting-utils'
import { CampaignStatus, CampaignVerificationStatus, getCampaign, getCampaignDonations, getCampaignStats } from '@/lib/groups-api'
import { isAdministrator, type UserInfo } from '@/lib/roles'
import { Alert, AlertActions, AlertDescription, AlertTitle } from '../../components/alert'
import { BackButton } from '../../components/back-button'
import { Button } from '../../components/button'
import { DesktopPage } from '../../components/desktop-page'
import { EmptyState, LoadingRows, Notice, Panel } from '../../components/kastaem-kit'
import { endsLabel, Progress, StatusBadge, VerificationBadge } from '../campaign-ui'

const message = (e: unknown, fallback: string) => (e instanceof Error && e.message) || fallback
const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true })

type Change = { status: CampaignStatus; title: string; text: string; button: string; done: string }

function CampaignPageBody() {
    return (
        <DesktopPage allow={(u) => isAdministrator(u.userRole) || u.staffRole === 'ITAdministrator'} elsewhere="/campaigns">
            {(user) => <Campaign user={user} />}
        </DesktopPage>
    )
}

function Campaign({ user }: { user: UserInfo }) {
    const id = useIdParam()
    const qc = useQueryClient()
    const [change, setChange] = useState<Change | null>(null)
    const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null)

    const campaign = useQuery({ queryKey: ['campaign', id], queryFn: () => getCampaign(id) })
    const stats = useQuery({ queryKey: ['campaign-stats', id], queryFn: () => getCampaignStats(id) })
    const donations = useQuery({ queryKey: ['campaign-donations', id], queryFn: () => getCampaignDonations(id, 50) })

    const update = useMutation({
        mutationFn: (c: Change) =>
            graphql<{ updateCampaign: { success: boolean; message: string } }>(
                `mutation Update($campaignId: String!, $input: UpdateCampaignInput!) { updateCampaign(campaignId: $campaignId, input: $input) { success message } }`,
                { campaignId: id, input: { status: c.status } },
            ).then((d) => {
                if (!d.updateCampaign.success) throw new Error(d.updateCampaign.message)
            }),
        onSuccess: (_, c) => {
            qc.invalidateQueries({ queryKey: ['campaign', id] })
            qc.invalidateQueries({ queryKey: ['campaigns'] })
            setNotice({ ok: true, text: c.done })
        },
        onError: (e) => setNotice({ ok: false, text: message(e, 'Couldn’t change the campaign.') }),
        onSettled: () => setChange(null),
    })

    if (campaign.isLoading)
        return (
            <Panel>
                <LoadingRows rows={5} />
            </Panel>
        )

    const c = campaign.data
    if (campaign.error || !c)
        return (
            <div className="space-y-6">
                <BackButton href="/campaigns">Fundraising</BackButton>
                <Panel>
                    <EmptyState icon={HeartIcon} title="This campaign isn’t available" text={message(campaign.error, 'It may have been removed, or be private.')} />
                </Panel>
            </div>
        )

    const currency = c.currency || 'KES'
    const s = stats.data
    const percent = s ? Number(s.progressPercentage) : Number(c.targetAmount) > 0 ? (Number(c.currentAmount) / Number(c.targetAmount)) * 100 : 0
    const mine = c.creatorId === user.userId
    const open = c.status === CampaignStatus.Active || c.status === CampaignStatus.Paused

    return (
        <div className="space-y-6">
            <BackButton href="/campaigns">Fundraising</BackButton>

            {notice && (
                <Notice tone={notice.ok ? 'success' : 'error'} onDismiss={() => setNotice(null)}>
                    {notice.text}
                </Notice>
            )}

            <div className="grid gap-6 lg:grid-cols-3">
                <div className="space-y-6 lg:col-span-2">
                    {c.coverImageUrl && (
                        // eslint-disable-next-line @next/next/no-img-element -- a URL the organiser typed, from any site
                        <img src={c.coverImageUrl} alt="" className="card aspect-video w-full object-cover" />
                    )}

                    <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                            <StatusBadge status={c.status} />
                            <VerificationBadge status={c.verificationStatus} />
                            {c.category && <span className="text-xs text-ink-faint">{c.category}</span>}
                        </div>
                        <h1 className="mt-3 font-display text-2xl font-semibold tracking-tight text-ink">{c.title}</h1>
                        <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink-muted">
                            {c.beneficiaryName && (
                                <span className="flex items-center gap-1.5">
                                    <UserIcon className="size-4 text-ink-faint" />
                                    For {c.beneficiaryName}
                                </span>
                            )}
                            {c.location && (
                                <span className="flex items-center gap-1.5">
                                    <MapPinIcon className="size-4 text-ink-faint" />
                                    {c.location}
                                </span>
                            )}
                            <span className="flex items-center gap-1.5">
                                <CalendarIcon className="size-4 text-ink-faint" />
                                Started {day(c.startDate || c.createdAt || '')}
                                {c.endDate && ` · ${endsLabel(c.endDate)}`}
                            </span>
                        </div>
                    </div>

                    <Panel title="About">
                        <p className="whitespace-pre-wrap text-sm text-ink">{c.description}</p>
                        {c.story && <p className="mt-4 whitespace-pre-wrap text-sm text-ink-muted">{c.story}</p>}
                    </Panel>

                    <Panel title="Donations">
                        {donations.error ? (
                            <Notice tone="error">{message(donations.error, 'Couldn’t load the donations.')}</Notice>
                        ) : donations.isLoading ? (
                            <LoadingRows />
                        ) : !donations.data?.length ? (
                            <p className="text-sm text-ink-muted">No donations yet.</p>
                        ) : (
                            <ul className="divide-y divide-line-soft">
                                {donations.data.map((d) => (
                                    <li key={d.id} className="flex items-start justify-between gap-4 py-3 first:pt-0 last:pb-0">
                                        <div className="min-w-0">
                                            <p className="text-sm font-medium text-ink">{d.isAnonymous || !c.showDonorNames || !d.donorName ? 'A donor' : d.donorName}</p>
                                            <p className="text-xs text-ink-faint">{when(d.donatedAt)}</p>
                                            {d.message && d.showMessagePublicly && <p className="mt-1 text-sm text-ink-muted">“{d.message}”</p>}
                                        </div>
                                        <p className="shrink-0 font-semibold text-ink tabular-nums">{formatCurrency(d.amount, d.currency || currency)}</p>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </Panel>
                </div>

                <div className="space-y-6">
                    <Panel>
                        <p className="font-display text-3xl font-semibold tracking-tight text-ink tabular-nums">{formatCurrency(c.currentAmount, currency)}</p>
                        <p className="mt-1 text-sm text-ink-muted">raised of {formatCurrency(c.targetAmount, currency)}</p>
                        <div className="mt-4">
                            <Progress percent={percent} />
                        </div>
                        <dl className="mt-5 grid grid-cols-2 gap-4 text-sm">
                            <div>
                                <dt className="text-ink-faint">Donors</dt>
                                <dd className="mt-0.5 text-lg font-semibold text-ink tabular-nums">{s?.totalDonors ?? c.totalDonors}</dd>
                            </div>
                            <div>
                                <dt className="text-ink-faint">Donations</dt>
                                <dd className="mt-0.5 text-lg font-semibold text-ink tabular-nums">{s?.totalDonations ?? c.totalDonations}</dd>
                            </div>
                            {s?.averageDonation && (
                                <div>
                                    <dt className="text-ink-faint">Average</dt>
                                    <dd className="mt-0.5 font-semibold text-ink tabular-nums">{formatCurrency(s.averageDonation, currency)}</dd>
                                </div>
                            )}
                            {c.endDate && s && s.daysRemaining > 0 && (
                                <div>
                                    <dt className="text-ink-faint">Days left</dt>
                                    <dd className="mt-0.5 font-semibold text-ink tabular-nums">{s.daysRemaining}</dd>
                                </div>
                            )}
                        </dl>
                    </Panel>

                    {c.verificationStatus === CampaignVerificationStatus.Pending && (
                        <Notice tone="attention">Kastaem is still checking this campaign. It can’t take donations until it’s verified.</Notice>
                    )}
                    {c.verificationStatus === CampaignVerificationStatus.Rejected && <Notice tone="error">Kastaem didn’t approve this campaign, so it can’t take donations.</Notice>}

                    {mine && open && (
                        <Panel title="Manage">
                            <div className="flex flex-col gap-2">
                                {c.status === CampaignStatus.Active ? (
                                    <Button
                                        outline
                                        onClick={() =>
                                            setChange({
                                                status: CampaignStatus.Paused,
                                                title: 'Pause this campaign?',
                                                text: 'It stops taking donations until you resume it. Money already given stays.',
                                                button: 'Pause',
                                                done: 'Campaign paused.',
                                            })
                                        }
                                    >
                                        <PauseIcon data-slot="icon" className="size-4" />
                                        Pause donations
                                    </Button>
                                ) : (
                                    <Button
                                        outline
                                        onClick={() =>
                                            setChange({
                                                status: CampaignStatus.Active,
                                                title: 'Resume this campaign?',
                                                text: 'It takes donations again.',
                                                button: 'Resume',
                                                done: 'Campaign resumed.',
                                            })
                                        }
                                    >
                                        <PlayIcon data-slot="icon" className="size-4" />
                                        Resume donations
                                    </Button>
                                )}
                                <Button
                                    plain
                                    onClick={() =>
                                        setChange({
                                            status: CampaignStatus.Completed,
                                            title: 'End this campaign?',
                                            text: 'It closes for good and can’t take donations again. Use this once you’ve reached the goal or stopped raising.',
                                            button: 'End campaign',
                                            done: 'Campaign ended.',
                                        })
                                    }
                                >
                                    <StopIcon data-slot="icon" className="size-4" />
                                    End campaign
                                </Button>
                            </div>
                        </Panel>
                    )}
                </div>
            </div>

            <Alert open={!!change} onClose={() => setChange(null)}>
                <AlertTitle>{change?.title}</AlertTitle>
                <AlertDescription>{change?.text}</AlertDescription>
                <AlertActions>
                    <Button plain onClick={() => setChange(null)}>
                        Cancel
                    </Button>
                    <Button
                        className={change?.status === CampaignStatus.Completed ? undefined : 'btn-primary'}
                        color={change?.status === CampaignStatus.Completed ? 'red' : undefined}
                        disabled={update.isPending}
                        onClick={() => change && update.mutate(change)}
                    >
                        {update.isPending ? 'Saving…' : change?.button}
                    </Button>
                </AlertActions>
            </Alert>
        </div>
    )
}

/** useIdParam reads the query string, which needs a Suspense boundary in the static export. */
export default function CampaignPage() {
    return (
        <Suspense>
            <CampaignPageBody />
        </Suspense>
    )
}
