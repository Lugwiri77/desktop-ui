'use client'

/**
 * The first screen. It isn't a fake progress bar: it shows the brand for a moment while
 * it decides where to go, then goes there.
 *
 *   Signed in already  → the gate scanner for security staff, the dashboard for everyone else
 *   Not signed in      → the sign-in screen
 *
 * The dashboard still does the role checks; this only saves a needless trip to /login.
 */

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { isAuthenticated } from '@/lib/api'
import { Logo } from './logo'

// Long enough to register the brand, short enough not to be in the way
const MIN_SHOWN_MS = 1400

function destination(): string {
    try {
        if (!isAuthenticated()) return '/login'
        return localStorage.getItem('security_staff_info') ? '/security-gate' : '/dashboard'
    } catch {
        return '/login'
    }
}

export default function SplashScreen() {
    const router = useRouter()

    useEffect(() => {
        const to = destination()
        router.prefetch(to)
        const t = setTimeout(() => router.replace(to), MIN_SHOWN_MS)
        return () => clearTimeout(t)
    }, [router])

    return (
        <div className="relative flex min-h-dvh select-none flex-col items-center justify-center overflow-hidden bg-night text-white">
            {/* Background: dots and a soft navy glow */}
            <div className="dot-grid absolute inset-0 opacity-60" aria-hidden="true" />
            <div
                className="absolute left-1/2 top-1/2 size-[42rem] -translate-x-1/2 -translate-y-1/2 rounded-full bg-navy-600/30 blur-3xl"
                aria-hidden="true"
            />

            <div className="relative flex flex-col items-center">
                {/* The rings draw themselves in, then the name rises */}
                <Logo mark onDark animate className="size-32" />

                <h1 className="mt-8" style={{ animation: 'splash-rise 0.5s 0.45s ease-out both' }}>
                    <Logo word className="h-11 text-white" />
                </h1>
                <p className="mt-2 text-sm text-navy-200" style={{ animation: 'splash-rise 0.5s 0.5s ease-out both' }}>
                    For organisations
                </p>

                {/* Indeterminate bar: honest about not knowing how long */}
                <div className="mt-10 h-1 w-48 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-label="Starting">
                    <div className="h-full w-1/3 rounded-full bg-accent-on-dark" style={{ animation: 'splash-sweep 1.1s ease-in-out infinite' }} />
                </div>
            </div>

            {/* The year is built into the page at build time and read again in the browser; on
          New Year's Day the two can differ, which is harmless. */}
            <p className="absolute bottom-6 text-xs text-white/40" suppressHydrationWarning>
                © {new Date().getFullYear()} Kastaem
            </p>
        </div>
    )
}

