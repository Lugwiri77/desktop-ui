/**
 * Who is expected at this gate today (§18).
 *
 * ---------------------------------------------------------------------------
 * Why this screen did not exist
 * ---------------------------------------------------------------------------
 *
 * The gate had a scanner, a manual entry form, stats and recent activity — everything for
 * somebody who has *already arrived*. `expectedVisitorsToday` existed on the server and no
 * client called it, so a guard could only ever react: scan a code, or search a name they
 * had been told. Nothing answered "who is coming".
 *
 * Two bugs were hiding behind that absence, found when this was built:
 *
 *   * the query filtered `status IN ('approved','checked_in')`, so a **confirmed**
 *     appointment — cleared internally *and* agreed by the visitor, the most settled
 *     arrival of the day — never appeared at all
 *   * it had no organisation filter, so it would have handed every caller every
 *     organisation's visitor list
 *
 * ---------------------------------------------------------------------------
 * Arrivals, not requests
 * ---------------------------------------------------------------------------
 *
 * Pre-visits and appointments are the same row and belong in one list: a guard does not
 * care which half of §18 produced it, only that somebody is due at ten past two. What they
 * do care about is vehicle, escort and group size, so those are surfaced on the row rather
 * than behind a tap.
 */

import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Car, Clock, ShieldAlert, UserCheck, Users } from 'lucide-react';
import { Badge } from '../../components/badge';
import { listExpectedToday, ExpectedVisitor } from '@/lib/security-gate';

/** `14:40:00` → `14:40`. */
const hhmm = (t: string) => t.slice(0, 5);

export default function ExpectedToday() {
  /**
   * Arrivals that appeared since this screen was opened.
   *
   * The reason the gate gets a notification at all: a guard who last looked at nine
   * o'clock has a stale list and no reason to suspect it. Highlighting what is new makes
   * the refresh visible without making the guard re-read the whole list.
   */
  const seen = useRef<Set<string> | null>(null);
  const [fresh, setFresh] = useState<Set<string>>(new Set());

  const { data: expected = [], isLoading, isError } = useQuery({
    queryKey: ['expectedToday'],
    queryFn: listExpectedToday,
    // A gate screen is left open all day on a desk. Thirty seconds is the shortest
    // interval that is still cheap, and it is the difference between a guard seeing an
    // arrival added at 13:55 for 14:00 and not seeing it.
    refetchInterval: 30_000,
    refetchOnMount: 'always',
    staleTime: 0,
  });

  useEffect(() => {
    if (expected.length === 0) return;
    const ids = new Set(expected.map((v) => v.id));

    // The first load is the baseline, not a pile of "new" arrivals.
    if (seen.current === null) {
      seen.current = ids;
      return;
    }

    const added = new Set([...ids].filter((id) => !seen.current!.has(id)));
    seen.current = ids;
    if (added.size > 0) {
      setFresh((prev) => new Set([...prev, ...added]));
      // Long enough to be noticed on a screen nobody is staring at, short enough that the
      // list is not permanently decorated.
      const timer = setTimeout(() => setFresh(new Set()), 60_000);
      return () => clearTimeout(timer);
    }
  }, [expected]);

  const arrived = expected.filter((v) => v.status === 'checked_in');
  const due = expected.filter((v) => v.status !== 'checked_in');

  return (
    <section className="rounded-lg border border-line bg-surface">
      <header className="flex items-center justify-between border-b border-line px-4 py-3">
        <div className="flex items-center gap-2">
          <Clock className="size-4 text-ink-muted" />
          <h2 className="text-sm font-semibold text-ink">
            Expected today
          </h2>
        </div>
        <span className="text-xs text-ink-faint">
          {due.length} due · {arrived.length} arrived
        </span>
      </header>

      {isLoading ? (
        <p className="px-4 py-8 text-center text-sm text-ink-faint">Loading…</p>
      ) : isError ? (
        <p className="px-4 py-8 text-center text-sm text-danger">
          Could not read today&apos;s arrivals.
        </p>
      ) : expected.length === 0 ? (
        <p className="px-4 py-10 text-center text-sm text-ink-faint">
          Nobody is expected today. Anyone who turns up is a walk-in — use Manual entry.
        </p>
      ) : (
        <ul className="divide-y divide-line-soft">
          {[...due, ...arrived].map((visitor) => (
            <li
              key={visitor.id}
              className={
                fresh.has(visitor.id)
                  ? 'flex items-start gap-3 bg-primary-soft px-4 py-3'
                  : 'flex items-start gap-3 px-4 py-3'
              }
            >
              <span className="w-12 shrink-0 pt-0.5 text-sm font-medium tabular-nums text-ink">
                {hhmm(visitor.scheduledTimeStart)}
              </span>

              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-ink">
                  {visitor.visitorName}
                  {visitor.numberOfVisitors > 1 && (
                    <span className="ml-1.5 text-xs font-normal text-ink-faint">
                      +{visitor.numberOfVisitors - 1}
                    </span>
                  )}
                  {fresh.has(visitor.id) && (
                    <span className="ml-2 text-xs font-normal text-primary">
                      just added
                    </span>
                  )}
                </p>
                <p className="truncate text-xs text-ink-faint">
                  {visitor.purposeOfVisit}
                  {visitor.hostName && ` · to see ${visitor.hostName}`}
                  {visitor.visitorOrganization && ` · ${visitor.visitorOrganization}`}
                </p>

                {/* What changes what the guard has to do, rather than what is merely
                    true about the booking. */}
                {(visitor.hasVehicle || visitor.requiresEscort || visitor.requiresParking) && (
                  <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-ink-faint">
                    {visitor.hasVehicle && (
                      <span className="inline-flex items-center gap-1">
                        <Car className="size-3" />
                        {visitor.vehicleRegistration ?? 'vehicle'}
                      </span>
                    )}
                    {visitor.requiresParking && <span>needs parking</span>}
                    {visitor.requiresEscort && (
                      <span className="inline-flex items-center gap-1 text-accent-text">
                        <ShieldAlert className="size-3" /> escort required
                      </span>
                    )}
                  </p>
                )}
              </div>

              <div className="shrink-0">
                {visitor.status === 'checked_in' ? (
                  <Badge color="green">
                    <UserCheck className="size-3" /> In
                  </Badge>
                ) : visitor.status === 'confirmed' ? (
                  <Badge color="blue">Confirmed</Badge>
                ) : (
                  <Badge color="zinc">Approved</Badge>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {expected.length > 0 && (
        <p className="border-t border-line px-4 py-2 text-xs text-ink-faint">
          <Users className="mr-1 inline size-3" />
          Updates every thirty seconds. Somebody booked in this afternoon appears here
          without reloading.
        </p>
      )}
    </section>
  );
}
