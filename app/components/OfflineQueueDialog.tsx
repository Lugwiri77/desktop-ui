/**
 * The list of changes waiting to be sent, where failed ones can be retried or removed.
 *
 * Confirmations use Catalyst's Alert rather than window.confirm, which the desktop
 * webview may not show at all. No 'use client': it is only opened from client components.
 */

import { useEffect, useState } from 'react'
import clsx from 'clsx'
import { toast } from 'sonner'
import { ArrowPathIcon } from '@heroicons/react/16/solid'
import { clearQueue, getQueuedMutations, getQueueStats, removeMutation, retryMutation, type QueuedMutation } from '@/lib/offline-queue'
import { triggerManualSync } from '@/lib/offline-sync-manager'
import { useNetworkStatus } from '@/lib/hooks/useNetworkStatus'
import { Alert, AlertActions, AlertDescription, AlertTitle } from './alert'
import { Badge } from './badge'
import { Button } from './button'
import { Dialog, DialogActions, DialogBody, DialogDescription, DialogTitle } from './dialog'

const when = (t: string | number | Date) => new Date(t).toLocaleString('en-KE', { dateStyle: 'medium', timeStyle: 'short' })

export function OfflineQueueDialog({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
    const [mutations, setMutations] = useState<QueuedMutation[]>([])
    const [progress, setProgress] = useState<{ current: number; total: number } | null>(null)
    const [confirm, setConfirm] = useState<{ kind: 'clear' } | { kind: 'remove'; id: string } | null>(null)
    const { isOnline } = useNetworkStatus()

    useEffect(() => {
        if (!isOpen) return
        const update = () => setMutations(getQueuedMutations())
        const onStart = (e: Event) => setProgress({ current: 0, total: (e as CustomEvent<{ total: number }>).detail.total })
        const onProgress = (e: Event) => setProgress((e as CustomEvent<{ current: number; total: number }>).detail)
        const onDone = () => setProgress(null)

        update()
        window.addEventListener('queueUpdated', update)
        window.addEventListener('syncStart', onStart)
        window.addEventListener('syncProgress', onProgress)
        window.addEventListener('syncComplete', onDone)
        return () => {
            window.removeEventListener('queueUpdated', update)
            window.removeEventListener('syncStart', onStart)
            window.removeEventListener('syncProgress', onProgress)
            window.removeEventListener('syncComplete', onDone)
        }
    }, [isOpen])

    const stats = getQueueStats()
    const failed = mutations.filter((m) => m.status === 'failed').length

    const confirmed = () => {
        if (!confirm) return
        if (confirm.kind === 'clear') {
            clearQueue()
            toast.success('The waiting changes were discarded.')
            onClose()
        } else {
            removeMutation(confirm.id)
            toast.success('Change removed.')
        }
        setConfirm(null)
    }

    return (
        <>
            <Dialog open={isOpen} onClose={onClose} size="2xl">
                <DialogTitle>Changes waiting to be sent</DialogTitle>
                <DialogDescription>Made while offline. They’re sent in order once you’re connected.</DialogDescription>

                <DialogBody className="space-y-5">
                    {progress && (
                        <div>
                            <div className="mb-1.5 flex items-center justify-between text-xs text-ink-muted">
                <span className="flex items-center gap-1.5">
                  <ArrowPathIcon className="size-3.5 animate-spin" />
                  Sending
                </span>
                                <span className="tabular-nums">
                  {progress.current} of {progress.total}
                </span>
                            </div>
                            <div className="h-1.5 overflow-hidden rounded-full bg-line-soft">
                                <div
                                    className="h-full rounded-full bg-primary transition-all duration-300"
                                    style={{ width: `${progress.total ? (progress.current / progress.total) * 100 : 0}%` }}
                                />
                            </div>
                        </div>
                    )}

                    <dl className="grid grid-cols-2 gap-3 rounded-xl bg-canvas p-4 ring-1 ring-line-soft sm:grid-cols-5">
                        {[
                            { label: 'Waiting', value: stats.total, tone: 'text-ink' },
                            { label: 'Failed', value: failed, tone: failed ? 'text-danger' : 'text-ink' },
                            { label: 'High priority', value: stats.byPriority.high, tone: 'text-ink' },
                            { label: 'Normal', value: stats.byPriority.normal, tone: 'text-ink' },
                            { label: 'Low', value: stats.byPriority.low, tone: 'text-ink' },
                        ].map((s) => (
                            <div key={s.label}>
                                <dt className="text-xs text-ink-faint">{s.label}</dt>
                                <dd className={clsx('font-display text-xl font-semibold tabular-nums', s.tone)}>{s.value}</dd>
                            </div>
                        ))}
                        {stats.oldest && <p className="col-span-full text-xs text-ink-faint">Oldest from {when(stats.oldest)}</p>}
                    </dl>

                    {Object.keys(stats.byModule).length > 0 && (
                        <div className="flex flex-wrap gap-2">
                            {Object.entries(stats.byModule).map(([module, count]) => (
                                <Badge key={module} color="zinc">
                                    {module}: {count}
                                </Badge>
                            ))}
                        </div>
                    )}

                    <ul className="max-h-96 space-y-2 overflow-y-auto">
                        {mutations.length === 0 ? (
                            <li className="py-8 text-center text-sm text-ink-faint">Nothing is waiting.</li>
                        ) : (
                            mutations.map((m, i) => (
                                <li
                                    key={m.id}
                                    className={clsx('rounded-xl p-3 ring-1', m.status === 'failed' ? 'bg-danger-soft ring-danger/20' : 'bg-white ring-line')}
                                    style={{ animation: `fadeInUp 0.3s ease-out ${i * 0.04}s both` }}
                                >
                                    <div className="flex items-start justify-between gap-3">
                                        <div className="min-w-0 flex-1">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <Badge color={m.priority === 'high' ? 'rose' : m.priority === 'normal' ? 'blue' : 'zinc'}>{m.priority}</Badge>
                                                {m.status === 'failed' && <Badge color="rose">Failed</Badge>}
                                                <span className="text-sm font-medium text-ink">{m.module}</span>
                                                <span className="text-sm text-ink-faint">→ {m.operation}</span>
                                            </div>
                                            <p className="mt-1 text-xs text-ink-faint">
                                                {when(m.timestamp)}
                                                {m.retryCount > 0 && m.status !== 'failed' && (
                                                    <span className="ml-2 text-accent-text">
                            (try {m.retryCount} of {m.maxRetries})
                          </span>
                                                )}
                                            </p>
                                            {m.lastError && <p className="mt-2 rounded-md bg-white/70 px-2 py-1 text-xs text-danger-text">{m.lastError}</p>}
                                            {m.status === 'failed' && (
                                                <div className="mt-2 flex gap-2">
                                                    <Button
                                                        outline
                                                        disabled={!isOnline}
                                                        onClick={() => {
                                                            retryMutation(m.id)
                                                            toast.success('Queued to try again.')
                                                            if (isOnline) setTimeout(() => triggerManualSync(), 500)
                                                        }}
                                                    >
                                                        Try again
                                                    </Button>
                                                    <Button plain onClick={() => setConfirm({ kind: 'remove', id: m.id })}>
                                                        Remove
                                                    </Button>
                                                </div>
                                            )}
                                        </div>
                                        <span className="shrink-0 font-mono text-xs text-ink-faint">{m.method}</span>
                                    </div>
                                </li>
                            ))
                        )}
                    </ul>
                </DialogBody>

                <DialogActions>
                    <Button plain onClick={onClose}>
                        Close
                    </Button>
                    {mutations.length > 0 && (
                        <>
                            <Button outline onClick={() => setConfirm({ kind: 'clear' })}>
                                Discard all
                            </Button>
                            <Button className="btn-primary" onClick={() => triggerManualSync()} disabled={!isOnline || !!progress}>
                                {isOnline ? 'Send now' : 'Offline'}
                            </Button>
                        </>
                    )}
                </DialogActions>
            </Dialog>

            <Alert open={!!confirm} onClose={() => setConfirm(null)}>
                <AlertTitle>{confirm?.kind === 'clear' ? 'Discard every waiting change?' : 'Remove this change?'}</AlertTitle>
                <AlertDescription>
                    {confirm?.kind === 'clear' ? 'They will never be sent. This can’t be undone.' : 'It will never be sent. This can’t be undone.'}
                </AlertDescription>
                <AlertActions>
                    <Button plain onClick={() => setConfirm(null)}>
                        Keep
                    </Button>
                    <Button className="btn-danger" onClick={confirmed}>
                        {confirm?.kind === 'clear' ? 'Discard all' : 'Remove'}
                    </Button>
                </AlertActions>
            </Alert>
        </>
    )
}

