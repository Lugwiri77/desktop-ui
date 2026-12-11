/**
 * "← Back to …" above a sub-page's header, so a form or detail screen always has a way
 * back to the list it came from, even when it was opened from somewhere else.
 *
 *   <BackButton href="/staff">Staff</BackButton>
 *
 * With `href` it always goes to that screen: a sub-page opened from a notification or a
 * fresh window has no history to go back to. Without it, it goes back one step.
 *
 * No 'use client': only client pages import it.
 */

import { useRouter } from 'next/navigation'
import { ArrowLeftIcon } from '@heroicons/react/16/solid'
import { Link } from './link'

const CLASSES =
    'group inline-flex items-center gap-1.5 rounded-md text-sm font-medium text-ink-muted transition-colors hover:text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40'

export function BackButton({ href, children = 'Back' }: { href?: string; children?: React.ReactNode }) {
    const router = useRouter()
    const body = (
        <>
            <ArrowLeftIcon className="size-4 transition-transform group-hover:-translate-x-0.5" />
            {children}
        </>
    )

    return href ? (
        <Link href={href} className={CLASSES}>
            {body}
        </Link>
    ) : (
        <button type="button" onClick={() => router.back()} className={CLASSES}>
            {body}
        </button>
    )
}
