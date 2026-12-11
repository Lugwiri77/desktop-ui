'use client';

/**
 * The guard's gate screen: their shift, today's figures, the scanner and manual entry, who is
 * expected and who came through.
 *
 * Fixed here:
 *   - Guards couldn't check in to or out of their shift (the server had no working version),
 *     so no gate ever counted as covered. The shift is now at the top, with check in and out.
 *   - "View shift handover" did nothing, and "Avg. duration" was never calculated; both are gone.
 *   - Figures were fetched every 5 seconds; every 30 now, and straight after each scan.
 */

import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ExclamationTriangleIcon, MagnifyingGlassIcon } from '@heroicons/react/24/outline';
import QRScanner from './components/QRScanner';
import ManualEntry from './components/ManualEntry';
import RecentActivity from './components/RecentActivity';
import QuickSearch from './components/QuickSearch';
import ReportIncidentModal from './components/ReportIncidentModal';
import ExpectedToday from './components/ExpectedToday';
import EventDoor from './components/EventDoor';
import { listMyDoorAssignments } from '@/lib/ticketing-api';
import { checkInShift, checkOutShift, getMyShift, getSecurityGateStats, GuardShift } from '@/lib/security-gate';
import { gateLabel } from '@/lib/security-department-api';
import { Button } from '../components/button';
import { Notice, Panel, StatGrid, Tabs } from '../components/kastaem-kit';

type Tab = 'scan' | 'manual' | 'tickets';

export default function SecurityGatePage() {
  const [activeTab, setActiveTab] = useState<Tab>('scan');

  /**
   * Whether this guard is on an event door.
   *
   * The tab is hidden rather than disabled when they are not: a guard on a building gate
   * has no use for it, and a tab that only ever says "you are not on a door" is clutter on
   * the one screen an outsider gets.
   */
  const { data: doorAssignments = [] } = useQuery({
    queryKey: ['door-assignments'],
    queryFn: () => listMyDoorAssignments(false),
    refetchInterval: 120_000,
    staleTime: 0,
  });

  /**
   * Opens on the door tool when a door is open now.
   *
   * Somebody hired to work a tent for the evening lands on this page with the visitor
   * scanner showing, which is not their job and will refuse every code they point at it.
   * Switched once, not on every poll, so it never fights somebody who has deliberately
   * moved to another tab.
   */
  const [tabChosen, setTabChosen] = useState(false);
  useEffect(() => {
    if (tabChosen) return;
    if (doorAssignments.some((a) => a.isOpenNow)) {
      setActiveTab('tickets');
      setTabChosen(true);
    }
  }, [doorAssignments, tabChosen]);
  const [showSearch, setShowSearch] = useState(false);
  const [showIncidentModal, setShowIncidentModal] = useState(false);

  const { data: statsArray, isLoading: statsLoading, refetch: refetchStats } = useQuery({
    queryKey: ['securityGateStats'],
    queryFn: getSecurityGateStats,
    refetchInterval: 30_000,
  });
  const sum = (f: (g: NonNullable<typeof statsArray>[number]) => number) => (statsArray ?? []).reduce((n, g) => n + f(g), 0);

  const tabs: { id: Tab; label: string }[] = [
    { id: 'scan', label: 'Scan QR code' },
    { id: 'manual', label: 'Manual entry' },
    // Only for somebody actually on an event door (§19.2). An outsider hired for one evening
    // lands on this page and is offered no other, so this is where their tool has to be.
    ...(doorAssignments.length > 0 ? [{ id: 'tickets' as Tab, label: 'Event door' }] : []),
  ];

  return (
      <div className="mx-auto max-w-7xl space-y-6 p-4 sm:p-6">
        <ShiftCard />

        <StatGrid
            loading={statsLoading}
            items={[
              { label: 'Inside now', value: sum((g) => g.currentVisitorsInside), tone: 'primary' },
              { label: 'Checked in today', value: sum((g) => g.totalEntriesToday), tone: 'success' },
              { label: 'Checked out today', value: sum((g) => g.totalExitsToday) },
            ]}
        />

        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            <Tabs<Tab>
                value={activeTab}
                onChange={(t) => {
                  setActiveTab(t);
                  setTabChosen(true);
                }}
                tabs={tabs}
            />
            <div className="card p-6">
              {activeTab === 'scan' && <QRScanner onScanSuccess={() => refetchStats()} />}
              {activeTab === 'manual' && <ManualEntry onEntrySuccess={() => refetchStats()} />}
              {activeTab === 'tickets' && <EventDoor />}
            </div>
          </div>

          <div className="space-y-4">
            <div className="card space-y-3 p-4">
              <button
                  onClick={() => setShowIncidentModal(true)}
                  className="flex w-full items-center justify-center gap-2 rounded-lg bg-danger px-4 py-3 text-sm font-semibold text-white hover:opacity-90"
              >
                <ExclamationTriangleIcon className="size-5" />
                Report an incident
              </button>
              {showSearch ? (
                  <QuickSearch onClose={() => setShowSearch(false)} />
              ) : (
                  <Button outline className="w-full" onClick={() => setShowSearch(true)}>
                    <MagnifyingGlassIcon data-slot="icon" className="size-4" />
                    Find a visitor
                  </Button>
              )}
            </div>

            {/* Who is coming, above who already came: a guard plans forward. */}
            <ExpectedToday />
            <RecentActivity />
          </div>
        </div>

        <ReportIncidentModal
            isOpen={showIncidentModal}
            onClose={() => setShowIncidentModal(false)}
            onSuccess={() => refetchStats()}
        />
      </div>
  );
}

const time = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const dayTime = (iso: string) =>
    new Date(iso).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** The guard's shift, with check in and check out. The server enforces the same rules. */
function ShiftCard() {
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const { data: shift, isLoading } = useQuery({ queryKey: ['myShift'], queryFn: getMyShift, refetchInterval: 60_000 });

  const change = useMutation({
    mutationFn: (s: GuardShift) => (s.status === 'ACTIVE' ? checkOutShift(s.id) : checkInShift(s.id)),
    onSuccess: () => {
      setError(null);
      setConfirmEnd(false);
      qc.invalidateQueries({ queryKey: ['myShift'] });
    },
    onError: (e) => setError(e instanceof Error && e.message ? e.message : 'Couldn’t update your shift.'),
  });

  if (isLoading) return <div className="card h-20 animate-pulse" />;

  if (!shift) {
    return (
        <Panel>
          <p className="text-sm text-ink-muted">
            You have no shift in the next 24 hours. Your Security manager puts guards on shifts.
          </p>
        </Panel>
    );
  }

  const onDuty = shift.status === 'ACTIVE';
  const opensAt = new Date(shift.shiftStart).getTime() - 30 * 60_000;
  const canStart = !onDuty && Date.now() >= opensAt;

  return (
      <Panel>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-faint">{onDuty ? 'On duty' : 'Your next shift'}</p>
            <p className="mt-1 text-base font-semibold text-ink">
              {gateLabel(shift.gateLocation)} · {onDuty ? time(shift.shiftStart) : dayTime(shift.shiftStart)} – {time(shift.shiftEnd)}
            </p>
            <p className="mt-0.5 text-sm text-ink-muted">
              {onDuty && shift.actualCheckIn
                  ? `Checked in at ${time(shift.actualCheckIn)}`
                  : shift.isLateCheckIn
                      ? 'Your shift has started. Check in now.'
                      : canStart
                          ? 'You can check in now.'
                          : `You can check in from ${time(new Date(opensAt).toISOString())}.`}
            </p>
          </div>

          {onDuty ? (
              confirmEnd ? (
                  <span className="flex items-center gap-2 text-sm text-ink-muted">
                    End your shift?
                    <Button disabled={change.isPending} onClick={() => change.mutate(shift)}>Yes, check out</Button>
                    <Button outline onClick={() => setConfirmEnd(false)}>Not yet</Button>
                  </span>
              ) : (
                  <Button outline onClick={() => setConfirmEnd(true)}>Check out</Button>
              )
          ) : (
              <Button disabled={!canStart || change.isPending} onClick={() => change.mutate(shift)}>
                Check in
              </Button>
          )}
        </div>
        {error && <Notice tone="error" className="mt-4">{error}</Notice>}
      </Panel>
  );
}
