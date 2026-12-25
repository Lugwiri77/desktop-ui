/**
 * Shared by the congregation pages. No 'use client': only client pages import it.
 */

export const OVERVIEW_KEY = ['faith', 'overview']

export const msg = (e: unknown) =>
    (e instanceof Error ? e.message : String(e)).replace(/^Request failed \(\d+[^)]*\):\s*/, '').replace(/^\{"error":"(.*)"\}$/, '$1')

export const when = (d: string | null | undefined) =>
    d ? new Date(d).toLocaleString('en-KE', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''

export const date = (d: string | null | undefined) => (d ? new Date(d.length === 10 ? `${d}T00:00:00` : d).toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' }) : '—')

export function Field({ label, hint, children, wide }: { label: string; hint?: string; children: React.ReactNode; wide?: boolean }) {
    return (
        <label className={wide ? 'col-span-2 block text-sm' : 'block text-sm'}>
            <span className="font-medium text-zinc-900 dark:text-white">{label}</span>
            {hint && <span className="block text-xs text-zinc-500">{hint}</span>}
            <div className="mt-1">{children}</div>
        </label>
    )
}
