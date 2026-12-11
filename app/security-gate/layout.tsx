'use client';

/**
 * The frame of the guard's gate screen: guards only, with their name, the time and sign-out.
 *
 * Fixed here:
 *   - Someone signed in who isn't a guard waited on "Loading…" forever; they go to the dashboard.
 *   - A notification bell with a permanent red dot, and a floating emergency button, did nothing.
 *     A guard pressing that button in an emergency raised no alarm. Incidents are reported from
 *     the page, where it reaches the Security manager.
 *   - The "badge number" was the first half of the guard's email address.
 */

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRightStartOnRectangleIcon, ShieldCheckIcon } from '@heroicons/react/24/outline';
import { isAuthenticated } from '@/lib/api';
import { useSignOut } from '../components/desktop-page';
import { FullPageSpinner } from '../components/kastaem-kit';

interface Guard {
  firstName: string;
  lastName: string;
  securityRole?: string;
}

const ROLE: Record<string, string> = {
  security_manager: 'Security manager',
  team_lead: 'Team lead',
  security_guard: 'Guard',
};

function readGuard(): Guard | null {
  try {
    const raw = localStorage.getItem('security_staff_info');
    return raw ? (JSON.parse(raw) as Guard) : null;
  } catch {
    return null;
  }
}

export default function SecurityGateLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const signOut = useSignOut();
  const [guard, setGuard] = useState<Guard | null>(null);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    if (!isAuthenticated()) return router.replace('/login');
    const info = readGuard();
    if (!info) return router.replace('/dashboard');
    setGuard(info);
    // The clock shows minutes, so a few updates a minute keep it right
    const timer = setInterval(() => setNow(new Date()), 10_000);
    return () => clearInterval(timer);
  }, [router]);

  if (!guard) return <FullPageSpinner />;

  const name = `${guard.firstName} ${guard.lastName}`.trim();
  const initials = `${guard.firstName?.[0] ?? ''}${guard.lastName?.[0] ?? ''}`.toUpperCase() || 'G';

  return (
      <div className="min-h-screen bg-canvas">
        <header className="sticky top-0 z-40 border-b border-line bg-surface">
          <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4">
            <div className="flex items-center gap-2">
              <ShieldCheckIcon className="size-6 text-primary" />
              <span className="text-lg font-semibold text-ink">Gate</span>
            </div>

            <div className="text-center">
              <div className="text-xl font-semibold tabular-nums text-ink">
                {now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}
              </div>
              <div className="text-xs text-ink-faint">
                {now.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}
              </div>
            </div>

            <div className="flex items-center gap-3">
              <div className="hidden text-right sm:block">
                <div className="text-sm font-medium text-ink">{name}</div>
                <div className="text-xs text-ink-faint">{ROLE[guard.securityRole ?? ''] ?? 'Guard'}</div>
              </div>
              <span className="flex size-9 items-center justify-center rounded-full bg-primary-soft text-sm font-semibold text-primary">
                {initials}
              </span>
              <button
                  onClick={signOut}
                  className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-ink-muted hover:bg-canvas hover:text-ink"
              >
                <ArrowRightStartOnRectangleIcon className="size-4" />
                Sign out
              </button>
            </div>
          </div>
        </header>
        <main>{children}</main>
      </div>
  );
}
