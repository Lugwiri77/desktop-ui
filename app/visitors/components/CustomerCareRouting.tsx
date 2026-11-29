'use client';

/**
 * Reception's queue: everyone who has come through the gate and isn't with anybody yet.
 *
 *   - Arrivals: checked in (not yet routed, whether or not their code is verified) and
 *     waiting for routing, oldest first, with how long each has waited. Before, only
 *     "pending routing" was listed, so a visitor still at "checked in" waited unseen.
 *   - Sent, not picked up: routed or transferred but nobody has started with them after
 *     15 minutes. Reception can send them somewhere else.
 *
 * Destinations are chosen from the organisation's departments and their people (by name,
 * with who is online), not typed as an ID.
 */

import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/app/components/button';
import { Badge } from '@/app/components/badge';
import { Dialog, DialogActions, DialogBody, DialogDescription, DialogTitle } from '@/app/components/dialog';
import { ArrowRightIcon, ClockIcon } from '@heroicons/react/24/outline';
import {
  getActiveVisitors,
  getRoutingDestinations,
  routeVisitor,
  verifyVisitorOtp,
  VisitorLog,
} from '@/lib/visitor-management';
import { GranularPermissions } from '@/lib/graphql';

/** Not picked up after this long, a routed visitor comes back to reception's attention. */
const NOT_PICKED_UP_MINUTES = 15;

const minutesSince = (iso: string) => Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));

function waitColour(minutes: number): 'green' | 'amber' | 'red' {
  if (minutes >= 20) return 'red';
  if (minutes >= 10) return 'amber';
  return 'green';
}

const clockTime = (iso: string) =>
    new Date(iso).toLocaleTimeString('en-KE', { hour: 'numeric', minute: '2-digit', hour12: true });

const fieldClass =
    'mt-1 w-full rounded-md border border-zinc-950/10 bg-white px-3 py-2 text-sm text-zinc-950 dark:border-white/10 dark:bg-zinc-800 dark:text-white';

export default function CustomerCareRouting({ permissions }: { permissions: GranularPermissions | null }) {
  const queryClient = useQueryClient();
  const canRoute = !!permissions?.can_route_visitors;

  // Routers and anyone who may see visitor logs; nobody else asks
  const canSeeQueue = canRoute || !!permissions?.can_view_visitor_logs;
  const { data: visitors = [], isLoading } = useQuery({
    queryKey: ['activeVisitors'],
    queryFn: () => getActiveVisitors(),
    enabled: canSeeQueue,
    refetchInterval: 15_000,
  });
  const { data: destinations = [] } = useQuery({
    queryKey: ['routingDestinations'],
    queryFn: getRoutingDestinations,
    enabled: canRoute,
    staleTime: 60_000,
  });

  // Re-render every 30 s so waiting times move without a refetch
  const [, setTick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setTick((n) => n + 1), 30_000);
    return () => clearInterval(t);
  }, []);

  const arrivals = visitors
      .filter((v) => v.status === 'checked_in' || v.status === 'pending_routing')
      .sort((a, b) => a.entryTime.localeCompare(b.entryTime));
  const notPickedUp = visitors.filter(
      (v) =>
          (v.status === 'routed' || v.status === 'transferred') &&
          minutesSince(v.updatedAt ?? v.entryTime) >= NOT_PICKED_UP_MINUTES
  );

  const [routing, setRouting] = useState<VisitorLog | null>(null);

  return (
      <div className="space-y-6">
        <section className="rounded-lg border border-zinc-950/10 bg-white p-6 dark:border-white/10 dark:bg-zinc-900">
          <h3 className="text-lg font-semibold text-zinc-950 dark:text-white">
            Arrivals{arrivals.length > 0 && <span className="ml-2 text-sm font-normal text-zinc-500">({arrivals.length})</span>}
          </h3>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
            Checked in at the gate and waiting to be sent to someone, longest wait first.
          </p>
          <div className="mt-4 space-y-3">
            {isLoading && <p className="text-sm text-zinc-500">Loading…</p>}
            {!isLoading && arrivals.length === 0 && (
                <p className="rounded-md bg-zinc-50 p-6 text-center text-sm text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400">
                  Nobody is waiting.
                </p>
            )}
            {arrivals.map((v) => (
                <VisitorRow key={v.id} visitor={v} canRoute={canRoute} onRoute={() => setRouting(v)} />
            ))}
          </div>
        </section>

        {notPickedUp.length > 0 && (
            <section className="rounded-lg border border-amber-300 bg-amber-50 p-6 dark:border-amber-500/30 dark:bg-amber-500/10">
              <h3 className="text-lg font-semibold text-zinc-950 dark:text-white">Sent, not picked up</h3>
              <p className="mt-1 text-sm text-zinc-700 dark:text-zinc-300">
                Routed more than {NOT_PICKED_UP_MINUTES} minutes ago and nobody has started with them. Call the department,
                or send them elsewhere.
              </p>
              <div className="mt-4 space-y-3">
                {notPickedUp.map((v) => (
                    <VisitorRow key={v.id} visitor={v} canRoute={canRoute} onRoute={() => setRouting(v)} rerouting />
                ))}
              </div>
            </section>
        )}

        {routing && (
            <RouteDialog
                visitor={routing}
                destinations={destinations}
                onClose={() => setRouting(null)}
                onDone={() => {
                  setRouting(null);
                  queryClient.invalidateQueries({ queryKey: ['activeVisitors'] });
                  queryClient.invalidateQueries({ queryKey: ['visitorStats'] });
                }}
            />
        )}
      </div>
  );
}

function VisitorRow({
                      visitor: v,
                      canRoute,
                      onRoute,
                      rerouting = false,
                    }: {
  visitor: VisitorLog;
  canRoute: boolean;
  onRoute: () => void;
  rerouting?: boolean;
}) {
  const waited = minutesSince(rerouting ? v.updatedAt ?? v.entryTime : v.entryTime);
  const needsCode = v.status === 'checked_in' && !v.otpVerified;
  return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-zinc-200 bg-white p-4 dark:border-zinc-700 dark:bg-zinc-900">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-zinc-950 dark:text-white">{v.visitorFullName}</span>
            <Badge color={waitColour(waited)}>
              <ClockIcon className="h-3.5 w-3.5" />
              {waited} min
            </Badge>
            {needsCode && <Badge color="amber">Code not verified</Badge>}
            {v.preVisitRequestId && <Badge color="indigo">Booked</Badge>}
          </div>
          <p className="mt-1 truncate text-sm text-zinc-600 dark:text-zinc-400">
            {v.purposeOfVisit || 'Purpose not given'}
            {rerouting && v.destinationDepartment ? ` · sent to ${v.destinationDepartment.name}` : ''}
            {rerouting && v.destinationStaff ? ` (${v.destinationStaff.firstName} ${v.destinationStaff.lastName})` : ''}
          </p>
          <p className="mt-0.5 text-xs text-zinc-500">
            {v.visitorPhoneNumber} · in at {clockTime(v.entryTime)}
          </p>
        </div>
        <Button color="indigo" onClick={onRoute} disabled={!canRoute}>
          <ArrowRightIcon />
          {rerouting ? 'Send elsewhere' : 'Route'}
        </Button>
      </div>
  );
}

function RouteDialog({
                       visitor,
                       destinations,
                       onClose,
                       onDone,
                     }: {
  visitor: VisitorLog;
  destinations: Awaited<ReturnType<typeof getRoutingDestinations>>;
  onClose: () => void;
  onDone: () => void;
}) {
  const [purpose, setPurpose] = useState(visitor.purposeOfVisit ?? '');
  const [departmentId, setDepartmentId] = useState(visitor.destinationDepartment?.id ?? '');
  const [staffId, setStaffId] = useState('');
  const [office, setOffice] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);

  const needsCode = visitor.status === 'checked_in' && !visitor.otpVerified;
  const department = destinations.find((d) => d.id === departmentId);

  const submit = useMutation({
    mutationFn: async () => {
      if (needsCode) {
        if (!code.trim()) throw new Error('Enter the code sent to the visitor');
        const ok = await verifyVisitorOtp(visitor.id, code.trim());
        if (!ok) throw new Error('That code is wrong. Check it with the visitor.');
      }
      return routeVisitor({
        visitorLogId: visitor.id,
        destinationDepartmentId: departmentId || undefined,
        destinationStaffId: staffId || undefined,
        destinationOfficeLocation: office.trim() || undefined,
        purposeOfVisit: purpose.trim(),
      });
    },
    onSuccess: onDone,
    onError: (e: Error) => setError(e.message),
  });

  const ready = purpose.trim() && (departmentId || staffId || office.trim()) && (!needsCode || code.trim());

  return (
      <Dialog open onClose={onClose} size="xl">
        <DialogTitle>Route {visitor.visitorFullName}</DialogTitle>
        <DialogDescription>Choose where they are going. The person or department is told.</DialogDescription>
        <DialogBody>
          <div className="space-y-4">
            {needsCode && (
                <label className="block text-sm font-medium text-zinc-950 dark:text-white">
                  Code sent to the visitor
                  <input value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" className={fieldClass} />
                </label>
            )}
            <label className="block text-sm font-medium text-zinc-950 dark:text-white">
              Purpose of visit
              <input value={purpose} onChange={(e) => setPurpose(e.target.value)} className={fieldClass} />
            </label>
            <label className="block text-sm font-medium text-zinc-950 dark:text-white">
              Department
              <select
                  value={departmentId}
                  onChange={(e) => {
                    setDepartmentId(e.target.value);
                    setStaffId('');
                  }}
                  className={fieldClass}
              >
                <option value="">Choose a department…</option>
                {destinations.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                ))}
              </select>
            </label>
            {department && department.staff.length > 0 && (
                <label className="block text-sm font-medium text-zinc-950 dark:text-white">
                  Person (optional)
                  <select value={staffId} onChange={(e) => setStaffId(e.target.value)} className={fieldClass}>
                    <option value="">Anyone in {department.name}</option>
                    {department.staff.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                          {s.designation ? ` · ${s.designation}` : ''}
                          {s.isOnline ? ' · online' : ''}
                        </option>
                    ))}
                  </select>
                </label>
            )}
            <label className="block text-sm font-medium text-zinc-950 dark:text-white">
              Office or room (optional)
              <input
                  value={office}
                  onChange={(e) => setOffice(e.target.value)}
                  placeholder="e.g. Block A, 3rd floor, room 305"
                  className={fieldClass}
              />
            </label>
            {error && (
                <p className="rounded-md bg-red-50 p-3 text-sm text-red-800 dark:bg-red-900/20 dark:text-red-200">{error}</p>
            )}
          </div>
        </DialogBody>
        <DialogActions>
          <Button plain onClick={onClose}>
            Cancel
          </Button>
          <Button color="indigo" onClick={() => submit.mutate()} disabled={!ready || submit.isPending}>
            {submit.isPending ? 'Routing…' : 'Route'}
          </Button>
        </DialogActions>
      </Dialog>
  );
}

