'use client';

/**
 * A provider's working week (§18).
 *
 * ---------------------------------------------------------------------------
 * Why the whole week is sent at once
 * ---------------------------------------------------------------------------
 *
 * `setProviderAvailability` **replaces** the pattern rather than appending to it, so this
 * screen sends exactly what it is showing and a row removed here is removed there. The
 * alternative — add and delete mutations against window ids — would need the user to think
 * about identifiers they never see, and leaves the obvious question of what happens when
 * the two disagree.
 *
 * The server applies the replacement in one transaction, which is what makes editing safe:
 * if the fifth window overlaps the second, nothing is written and the previous week stands.
 * That is the behaviour this screen relies on when it reports a refusal.
 *
 * ---------------------------------------------------------------------------
 * Breaks are two windows
 * ---------------------------------------------------------------------------
 *
 * There is no "lunch" field. A day with a break is 09:00–12:00 and 14:00–17:00, which is
 * both how the data is stored and the only representation that handles two breaks, or a
 * break of an unusual length, without another column.
 */

import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { Loader2, Plus, Trash2 } from 'lucide-react';
import { Button } from '../../components/button';
import {
  AvailabilityWindowInput,
  WEEKDAY_NAMES,
  listProviderAvailability,
  listProviderExceptions,
  setAvailabilityException,
  setProviderAvailability,
  shortTime,
} from '@/lib/appointments-api';

interface Props {
  providerId: string;
  providerName: string;
  /** False for a provider editing their own hours — the copy changes, the rules do not. */
  editingSomeoneElse: boolean;
}

interface Row extends AvailabilityWindowInput {
  key: string;
}

let nextKey = 0;
const makeKey = () => `w${nextKey++}`;

export default function AvailabilityEditor({
  providerId,
  providerName,
  editingSomeoneElse,
}: Props) {
  const qc = useQueryClient();
  const [rows, setRows] = useState<Row[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);

  const { data: windows = [], isLoading } = useQuery({
    queryKey: ['providerAvailability', providerId],
    queryFn: () => listProviderAvailability(providerId),
    enabled: !!providerId,
  });

  // The server's copy seeds the editor, and keeps seeding it until the user touches
  // something — after that their edits are the truth until they save or navigate away.
  useEffect(() => {
    if (dirty) return;
    setRows(
      windows
        .filter((w) => w.isActive)
        .map((w) => ({
          key: makeKey(),
          weekday: w.weekday,
          startsAt: shortTime(w.startsAt),
          endsAt: shortTime(w.endsAt),
          slotMinutes: w.slotMinutes ?? undefined,
          effectiveFrom: w.effectiveFrom ?? undefined,
          effectiveUntil: w.effectiveUntil ?? undefined,
        }))
    );
  }, [windows, dirty]);

  const save = useMutation({
    mutationFn: () =>
      setProviderAvailability(
        providerId,
        rows.map(({ key, ...w }) => ({
          ...w,
          slotMinutes: w.slotMinutes || undefined,
          effectiveFrom: w.effectiveFrom || undefined,
          effectiveUntil: w.effectiveUntil || undefined,
        }))
      ),
    onSuccess: (result) => {
      if (!result.success) {
        setError(result.message);
        setMessage(null);
        return;
      }
      setError(null);
      setMessage(result.message);
      setDirty(false);
      qc.invalidateQueries({ queryKey: ['providerAvailability', providerId] });
      // Hours changing changes what can be booked, so any slot grid on screen is stale.
      qc.invalidateQueries({ queryKey: ['appointmentSlots'] });
      // And the service list, which carries `hasAvailability` per provider and decides
      // whether to show "Cannot be booked". Leaving it out was a bug you could watch
      // happen: hours were saved, the server knew, and the badge above kept insisting the
      // service was unbookable because the list it was computed from was cached.
      qc.invalidateQueries({ queryKey: ['appointmentServices'] });
      qc.invalidateQueries({ queryKey: ['bookableOrganisations'] });
    },
    onError: (e: Error) => setError(e.message),
  });

  const update = (key: string, patch: Partial<Row>) => {
    setDirty(true);
    setMessage(null);
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  };

  const addRow = () => {
    setDirty(true);
    setMessage(null);
    setRows((rs) => [
      ...rs,
      { key: makeKey(), weekday: 1, startsAt: '09:00', endsAt: '17:00' },
    ]);
  };

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-sm font-medium text-zinc-900 dark:text-white">
          {editingSomeoneElse ? `${providerName}'s hours` : 'Your hours'}
        </h3>
        <p className="mt-0.5 text-xs text-zinc-500">
          A day with a break is two windows — 09:00 to 12:00 and 14:00 to 17:00. Saving
          replaces the whole week.
        </p>
      </div>

      {isLoading ? (
        <p className="text-sm text-zinc-500">Loading…</p>
      ) : (
        <>
          {rows.length === 0 && (
            <p className="rounded-md border border-dashed border-zinc-300 px-3 py-6 text-center text-sm text-zinc-500 dark:border-zinc-700">
              No hours set, so nothing can be booked. Add a window.
            </p>
          )}

          <div className="space-y-2">
            {rows.map((row) => (
              <div
                key={row.key}
                className="flex flex-wrap items-center gap-2 rounded-md border border-zinc-200 px-2 py-2 dark:border-zinc-800"
              >
                <select
                  value={row.weekday}
                  onChange={(e) => update(row.key, { weekday: Number(e.target.value) })}
                  className="rounded-md border border-zinc-300 px-2 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-900"
                >
                  {WEEKDAY_NAMES.map((name, index) => (
                    <option key={name} value={index}>
                      {name}
                    </option>
                  ))}
                </select>

                <input
                  type="time"
                  value={row.startsAt}
                  onChange={(e) => update(row.key, { startsAt: e.target.value })}
                  className="rounded-md border border-zinc-300 px-2 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-900"
                />
                <span className="text-xs text-zinc-500">to</span>
                <input
                  type="time"
                  value={row.endsAt}
                  onChange={(e) => update(row.key, { endsAt: e.target.value })}
                  className="rounded-md border border-zinc-300 px-2 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-900"
                />

                <label className="ml-auto flex items-center gap-1.5 text-xs text-zinc-500">
                  {/* Null means "step by the booked service's own length", which is the
                      sane default and the reason this is blank rather than pre-filled. */}
                  every
                  <input
                    type="number"
                    min={5}
                    step={5}
                    value={row.slotMinutes ?? ''}
                    placeholder="service"
                    onChange={(e) =>
                      update(row.key, {
                        slotMinutes: e.target.value ? Number(e.target.value) : undefined,
                      })
                    }
                    className="w-20 rounded-md border border-zinc-300 px-2 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-900"
                  />
                  min
                </label>

                <button
                  type="button"
                  onClick={() => {
                    setDirty(true);
                    setMessage(null);
                    setRows((rs) => rs.filter((r) => r.key !== row.key));
                  }}
                  className="rounded p-1.5 text-zinc-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                  aria-label="Remove this window"
                >
                  <Trash2 className="size-4" />
                </button>
              </div>
            ))}
          </div>

          {error && (
            <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">
              {error}
            </p>
          )}
          {message && <p className="text-sm text-green-700 dark:text-green-400">{message}</p>}

          <div className="flex items-center gap-2">
            <Button plain onClick={addRow}>
              <Plus className="size-4" /> Add a window
            </Button>
            <Button onClick={() => save.mutate()} disabled={!dirty || save.isPending}>
              {save.isPending ? <Loader2 className="size-4 animate-spin" /> : null}
              Save the week
            </Button>
          </div>

          <ExceptionList providerId={providerId} />
        </>
      )}
    </div>
  );
}

/**
 * Days that depart from the pattern.
 *
 * Kept beside the week rather than on a separate screen: "I am away on the 14th" is the
 * same thought as "I work Tuesdays", and splitting them means remembering which screen
 * holds which.
 */
function ExceptionList({ providerId }: { providerId: string }) {
  const qc = useQueryClient();
  const today = format(new Date(), 'yyyy-MM-dd');
  const horizon = format(
    new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
    'yyyy-MM-dd'
  );

  const [date, setDate] = useState('');
  const [reason, setReason] = useState('');
  const [note, setNote] = useState<string | null>(null);

  const { data: exceptions = [] } = useQuery({
    queryKey: ['providerExceptions', providerId, today],
    queryFn: () => listProviderExceptions(providerId, today, horizon),
    enabled: !!providerId,
  });

  const add = useMutation({
    mutationFn: () =>
      setAvailabilityException({
        providerId,
        exceptionDate: date,
        isAvailable: false,
        reason: reason.trim() || undefined,
      }),
    onSuccess: (result) => {
      // The message is worth showing even on success: the server counts the appointments
      // already booked that day and says so, because it deliberately leaves them alone.
      setNote(result.message);
      setDate('');
      setReason('');
      qc.invalidateQueries({ queryKey: ['providerExceptions', providerId] });
      qc.invalidateQueries({ queryKey: ['appointmentSlots'] });
      qc.invalidateQueries({ queryKey: ['appointmentServices'] });
      qc.invalidateQueries({ queryKey: ['bookableOrganisations'] });
    },
  });

  return (
    <div className="mt-6 border-t border-zinc-200 pt-4 dark:border-zinc-800">
      <h4 className="text-sm font-medium text-zinc-900 dark:text-white">Days off</h4>
      <p className="mt-0.5 text-xs text-zinc-500">
        Removes a date from the pattern. Appointments already booked that day are left alone
        — you will be told how many.
      </p>

      {exceptions.filter((e) => !e.isAvailable).length > 0 && (
        <ul className="mt-2 space-y-1">
          {exceptions
            .filter((e) => !e.isAvailable)
            .map((e) => (
              <li key={e.id} className="text-sm text-zinc-700 dark:text-zinc-300">
                {format(new Date(e.exceptionDate), 'EEE d MMM')}
                {e.reason ? <span className="text-zinc-500"> — {e.reason}</span> : null}
              </li>
            ))}
        </ul>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <input
          type="date"
          value={date}
          min={today}
          onChange={(e) => setDate(e.target.value)}
          className="rounded-md border border-zinc-300 px-2 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-900"
        />
        <input
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Reason (optional)"
          className="flex-1 rounded-md border border-zinc-300 px-3 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-900"
        />
        <Button plain onClick={() => add.mutate()} disabled={!date || add.isPending}>
          Take the day off
        </Button>
      </div>

      {note && <p className="mt-2 text-xs text-zinc-500">{note}</p>}
    </div>
  );
}
