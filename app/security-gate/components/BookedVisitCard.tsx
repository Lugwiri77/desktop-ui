'use client';

/**
 * What the person at the gate is booked for today, in the gate's dark styling.
 *
 * Shown after a QR scan or a manual lookup. A cleared booking is the guard's answer
 * ("let them in, they're going to Finance"); anything else is context for a normal
 * walk-in check-in.
 */

import { CalendarCheck, CalendarClock, Car, ShieldAlert, Users } from 'lucide-react';
import type { BookedVisit } from '@/lib/booked-visit';

const STYLES: Record<BookedVisit['state'], { box: string; title: string; heading: string }> = {
    cleared: {
        box: 'border-green-500/40 bg-green-500/10',
        title: 'text-green-300',
        heading: 'Booked visit — let them in',
    },
    awaiting_approval: {
        box: 'border-amber-500/40 bg-amber-500/10',
        title: 'text-amber-300',
        heading: 'Visit request not yet approved',
    },
    too_early: {
        box: 'border-amber-500/40 bg-amber-500/10',
        title: 'text-amber-300',
        heading: 'Booked for later today',
    },
    ended: {
        box: 'border-zinc-500/40 bg-zinc-500/10',
        title: 'text-zinc-300',
        heading: 'Booked time is over',
    },
};

export default function BookedVisitCard({ visit }: { visit: BookedVisit }) {
    const style = STYLES[visit.state] ?? STYLES.ended;
    const Icon = visit.state === 'cleared' ? CalendarCheck : CalendarClock;

    return (
        <div className={`rounded-lg border p-4 ${style.box}`}>
    <div className="flex items-start gap-3">
    <Icon className={`mt-0.5 h-5 w-5 flex-shrink-0 ${style.title}`} />
    <div className="min-w-0 flex-1">
    <p className={`font-semibold ${style.title}`}>{style.heading}</p>
    <p className="mt-0.5 text-sm text-zinc-200">{visit.message}</p>

        <p className="mt-2 text-sm text-zinc-300">{visit.purposeOfVisit}</p>
    {(visit.departmentName || visit.hostName) && (
        <p className="text-xs text-zinc-400">
            {[visit.departmentName, visit.hostName && `to see ${visit.hostName}`]
    .filter(Boolean)
        .join(' · ')}
        </p>
    )}

    {/* What changes what the guard has to do */}
    {(visit.numberOfVisitors > 1 || visit.requiresEscort || visit.vehicleRegistration) && (
        <p className="mt-2 flex flex-wrap items-center gap-3 text-xs text-zinc-300">
            {visit.numberOfVisitors > 1 && (
                    <span className="inline-flex items-center gap-1">
                    <Users className="h-3 w-3" /> group of {visit.numberOfVisitors}
                    </span>
    )}
        {visit.vehicleRegistration && (
            <span className="inline-flex items-center gap-1">
            <Car className="h-3 w-3" /> {visit.vehicleRegistration}
                </span>
        )}
        {visit.requiresEscort && (
            <span className="inline-flex items-center gap-1 text-amber-300">
            <ShieldAlert className="h-3 w-3" /> escort required
        </span>
        )}
        </p>
    )}

    {visit.state === 'cleared' && (
        <p className="mt-2 text-xs text-zinc-400">
            No OTP needed — the visit was approved in advance. Still check their ID.
    </p>
    )}
    </div>
    </div>
    </div>
);
}