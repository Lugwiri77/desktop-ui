import type React from 'react'
import { Logo } from './logo'

/**
 * Sign-in screens: a navy brand panel on the left (wide windows only) and the form on the
 * right.
 */
export function AuthLayout({ children }: { children: React.ReactNode }) {
    return (
        <main className="flex min-h-dvh bg-canvas">
            <aside className="relative hidden w-[42%] max-w-xl flex-col justify-between overflow-hidden bg-night p-10 text-white lg:flex">
                <div className="dot-grid absolute inset-0 opacity-50" aria-hidden="true" />
                <div className="absolute -bottom-40 -left-24 size-[32rem] rounded-full bg-navy-600/30 blur-3xl" aria-hidden="true" />
                <Logo onDark className="relative h-11 self-start text-white" />
                <div className="relative">
                    <p className="eyebrow !text-accent-on-dark">Kastaem desktop</p>
                    <p className="mt-3 font-display text-3xl font-semibold leading-tight">
                        Your gates, your people and your payments, in one place.
                    </p>
                    <p className="mt-3 max-w-sm text-sm text-navy-200">For business and institution administrators, their staff and security teams.</p>
                </div>
                <p className="relative text-xs text-white/40">© {new Date().getFullYear()} Kastaem</p>
            </aside>

            <div className="flex flex-1 items-center justify-center p-6 sm:p-10">{children}</div>
        </main>
    )
}

