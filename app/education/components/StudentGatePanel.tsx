'use client'

/**
 * A student's gate settings (backend src/education/gate.rs): boarder, whether someone must
 * collect them, and the code to print on their card as a QR. A new card code stops the old
 * card working at the gate.
 */

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { gateApi, type StudentGate } from '@/lib/gate-api'
import { Button } from '../../components/button'
import { Select } from '../../components/select'
import { Switch } from '../../components/switch'
import { Notice } from '../../components/kastaem-kit'

const msg = (e: unknown, fallback: string) => (e instanceof Error && e.message) || fallback

type Collect = 'school' | 'yes' | 'no'
const collectOf = (g: StudentGate): Collect => (g.requiresGuardian === true ? 'yes' : g.canSelfCheckout === true ? 'no' : 'school')

export default function StudentGatePanel({ studentId }: { studentId: string }) {
    const qc = useQueryClient()
    const [error, setError] = useState<string | null>(null)
    const gate = useQuery({ queryKey: ['student-gate', studentId], queryFn: () => gateApi.studentGate(studentId) })
    const done = (g: StudentGate) => {
        qc.setQueryData(['student-gate', studentId], g)
        setError(null)
    }
    const save = useMutation({
        mutationFn: (body: Parameters<typeof gateApi.setStudentGate>[1]) => gateApi.setStudentGate(studentId, body),
        onSuccess: done,
        onError: (e) => setError(msg(e, 'Couldn’t save the gate settings.')),
    })
    const card = useMutation({ mutationFn: () => gateApi.newCard(studentId), onSuccess: done, onError: (e) => setError(msg(e, 'Couldn’t make a card code.')) })

    if (gate.isLoading) return null
    if (gate.error) return <Notice tone="error">{msg(gate.error, 'Couldn’t load the gate settings.')}</Notice>
    const g = gate.data!
    const busy = save.isPending || card.isPending

    return (
        <section className="space-y-3 rounded-lg border border-line p-4">
            <h3 className="font-display text-sm font-semibold text-ink">At the gate</h3>
            {error && (
                <Notice tone="error" onDismiss={() => setError(null)}>
                    {error}
                </Notice>
            )}
            <div className="flex flex-wrap items-center gap-x-8 gap-y-3 text-sm">
                <label className="flex items-center gap-3">
                    <Switch checked={g.isBoarder} disabled={busy} onChange={(v: boolean) => save.mutate({ isBoarder: v })} aria-label="Boarder" />
                    Boarder (leaves only on an approved leave-out)
                </label>
                <label className="flex items-center gap-3">
                    Must be collected
                    <Select
                        value={collectOf(g)}
                        disabled={busy}
                        onChange={(e) => {
                            const v = e.target.value as Collect
                            save.mutate(v === 'yes' ? { requiresGuardian: true, canSelfCheckout: false } : v === 'no' ? { requiresGuardian: false, canSelfCheckout: true } : { requiresGuardian: null, canSelfCheckout: null })
                        }}
                        className="w-56"
                    >
                        <option value="school">School rule (under {g.minorAge}: yes)</option>
                        <option value="yes">Yes, always</option>
                        <option value="no">No, may leave alone</option>
                    </Select>
                </label>
            </div>
            <p className="text-xs text-ink-faint">
                Age {g.age}: {g.mustBeCollected ? 'the gate lets them out only with someone allowed to collect them.' : 'they may leave on their own.'}
            </p>
            <div className="flex flex-wrap items-center gap-3 text-sm">
                <span className="text-ink-muted">Card code</span>
                {g.cardCode ? <code className="rounded bg-line-soft px-2 py-0.5 font-mono text-ink">{g.cardCode}</code> : <span className="text-ink-faint">None yet</span>}
                <Button outline disabled={busy} onClick={() => card.mutate()}>
                    {g.cardCode ? 'New card (old one stops working)' : 'Make card code'}
                </Button>
            </div>
        </section>
    )
}
