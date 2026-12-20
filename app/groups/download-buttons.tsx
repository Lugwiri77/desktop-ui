'use client'

/** "PDF" and "CSV" buttons that save a chama statement or the books (lib/chamas-api.ts) */
import { useState } from 'react'
import { ArrowDownTrayIcon } from '@heroicons/react/16/solid'
import { Button } from '@/app/components/button'
import { downloadChamaFile, DownloadWhat } from '@/lib/chamas-api'

export function DownloadButtons({ g, what, member, label }: { g: string; what: DownloadWhat; member?: string; label?: string }) {
    const [busy, setBusy] = useState<string | null>(null)
    const [error, setError] = useState<string | null>(null)
    const get = async (format: 'pdf' | 'csv') => {
        setBusy(format)
        setError(null)
        try {
            await downloadChamaFile(g, what, format, member)
        } catch (e) {
            setError((e as Error).message)
        } finally {
            setBusy(null)
        }
    }
    return (
        <span className="inline-flex flex-wrap items-center gap-2">
            {label && <span className="text-sm text-ink-muted">{label}</span>}
            <Button outline disabled={busy !== null} onClick={() => get('pdf')}>
                <ArrowDownTrayIcon />
                {busy === 'pdf' ? 'Preparing…' : 'PDF'}
            </Button>
            <Button outline disabled={busy !== null} onClick={() => get('csv')}>
                <ArrowDownTrayIcon />
                {busy === 'csv' ? 'Preparing…' : 'CSV'}
            </Button>
            {error && <span className="text-xs text-danger">{error}</span>}
        </span>
    )
}
