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
        box: 'border-success/40 bg-success-soft',
        title: 'text-success',
        heading: 'Booked visit — let them in',
    },
    awaiting_approval: {
        box: 'border-accent/40 bg-accent-soft',
        title: 'text-accent-text',
        heading: 'Visit request not yet approved',
    },
    too_early: {
        box: 'border-accent/40 bg-accent-soft',
        title: 'text-accent-text',
        heading: 'Booked for later today',
    },
    ended: {
        box: 'border-line bg-canvas',
        title: 'text-ink',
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
    <p className="mt-0.5 text-sm text-ink-muted">{visit.message}</p>

        <p className="mt-2 text-sm text-ink">{visit.purposeOfVisit}</p>
    {(visit.departmentName || visit.hostName) && (
        <p className="text-xs text-ink-muted">
            {[visit.departmentName, visit.hostName && `to see ${visit.hostName}`]
    .filter(Boolean)
        .join(' · ')}
        </p>
    )}

    {/* What changes what the guard has to do */}
    {(visit.numberOfVisitors > 1 || visit.requiresEscort || visit.vehicleRegistration) && (
        <p className="mt-2 flex flex-wrap items-center gap-3 text-xs text-ink">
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
            <span className="inline-flex items-center gap-1 text-accent-text">
            <ShieldAlert className="h-3 w-3" /> escort required
        </span>
        )}
        </p>
    )}

    {visit.state === 'cleared' && (
        <p className="mt-2 text-xs text-ink-muted">
            No OTP needed — the visit was approved in advance. Still check their ID.
    </p>
    )}
    </div>
    </div>
    </div>
);
}