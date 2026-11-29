'use client';

/**
 * Admitting ticket holders from the gate screen (§19.2).
 *
 * ---------------------------------------------------------------------------
 * Why this lives here as well as on the Events page
 * ---------------------------------------------------------------------------
 *
 * An outsider hired to work a tent for one evening is an `external_security_staff`
 * account, and the desktop sends that role straight to this page and offers it no other —
 * no sidebar, no dashboard, no events list. So the door tool has to be reachable *here*,
 * or the people most likely to be using it cannot reach it at all.
 *
 * It is the same two calls as the Events page's Door tab, in the gate's own dark styling
 * rather than the Catalyst components the rest of the product uses. Forcing one component
 * into two visual languages would have cost more than the duplication does.
 *
 * ---------------------------------------------------------------------------
 * One box, two kinds of code
 * ---------------------------------------------------------------------------
 *
 * A guard is handed either a ticket or a person. A ticket code admits; a person's account
 * code does not — it is a lookup that finds what they are here for, and the ticket it
 * turns up is what gets stamped. The box tries the ticket first and falls back to the
 * lookup when the server says it never issued that code, so there is no mode to remember
 * to switch while a queue waits.
 */

import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { AlertCircle, Check, Loader2, ScanLine, Ticket } from 'lucide-react';
import {
  admissionsFor,
  listMyDoorAssignments,
  scanTicket,
  formatEventWhen,
  AccountLookupResult,
  TicketScanResult,
} from '@/lib/ticketing-api';

type Outcome =
  | { kind: 'ticket'; result: TicketScanResult }
  | { kind: 'account'; result: AccountLookupResult };

export default function EventDoor() {
  const [code, setCode] = useState('');
  const [last, setLast] = useState<Outcome | null>(null);
  const [admittedCount, setAdmittedCount] = useState(0);
  const [refusedCount, setRefusedCount] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const { data: assignments = [] } = useQuery({
    queryKey: ['door-assignments'],
    queryFn: () => listMyDoorAssignments(false),
    refetchInterval: 120_000,
    staleTime: 0,
  });

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const refocus = () => {
    setCode('');
    inputRef.current?.focus();
  };

  const check = useMutation({
    mutationFn: async (value: string): Promise<Outcome> => {
      const ticket = await scanTicket(value);
      // "Not a ticket we issued" is the server's answer for a code from another system,
      // an account code among them. Any other refusal is a real verdict about a real
      // ticket and must not be second-guessed by a lookup.
      if (!ticket.admitted && /not a ticket/i.test(ticket.message)) {
        return { kind: 'account', result: await admissionsFor(value) };
      }
      return { kind: 'ticket', result: ticket };
    },
    onSuccess: (outcome) => {
      setLast(outcome);
      const good =
        outcome.kind === 'ticket'
          ? outcome.result.admitted
          : outcome.result.admissions.some((a) => a.admitsNow);
      good ? setAdmittedCount((n) => n + 1) : setRefusedCount((n) => n + 1);
      refocus();
    },
    onError: (err: any) => {
      setLast({
        kind: 'ticket',
        result: {
          admitted: false,
          message: err?.message || 'That code could not be read.',
          ticket: null,
          previouslyCheckedInAt: null,
        },
      });
      setRefusedCount((n) => n + 1);
      refocus();
    },
  });

  const admitFound = useMutation({
    mutationFn: (token: string) => scanTicket(token),
    onSuccess: (result) => {
      setLast({ kind: 'ticket', result });
      result.admitted ? setAdmittedCount((n) => n + 1) : setRefusedCount((n) => n + 1);
      refocus();
    },
  });

  if (assignments.length === 0) {
    return (
      <div className="rounded-lg border border-white/10 bg-white/5 p-4 text-sm text-zinc-400">
        You are not on any event door at the moment. An administrator puts people on a door
        from Events → Our events → Door.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {assignments.map((a) => (
        <div
          key={a.eventId}
          className={`rounded-lg border p-3 text-sm ${
            a.isOpenNow
              ? 'border-green-500/30 bg-green-500/10 text-green-200'
              : 'border-white/10 bg-white/5 text-zinc-400'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-medium text-white">{a.eventTitle}</p>
              <p className="text-xs opacity-80">
                {formatEventWhen(a.startsAt)}
                {a.venueName ? ` · ${a.venueName}` : ''} ·{' '}
                {a.isOpenNow ? 'door open' : 'door not open yet'}
              </p>
            </div>
            <p className="text-xs opacity-80">
              {a.admitted} of {a.ticketsSold} in
            </p>
          </div>
        </div>
      ))}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          const value = code.trim();
          if (value) check.mutate(value);
        }}
        className="flex items-end gap-3"
      >
        <div className="flex-1">
          <label className="mb-1 block text-xs font-medium text-zinc-400">
            Scan a ticket — or the person&apos;s Kastaem code
          </label>
          <input
            ref={inputRef}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="Point the reader at the ticket"
            autoComplete="off"
            className="w-full rounded-lg border border-white/10 bg-zinc-800 px-4 py-3 text-white placeholder-zinc-500 focus:border-blue-400 focus:outline-none"
            // Refocused after every blur that is not a move to another control, so a
            // reader's keystrokes never land somewhere else.
            onBlur={(e) => {
              const next = e.relatedTarget as HTMLElement | null;
              if (next && ['INPUT', 'BUTTON', 'SELECT'].includes(next.tagName)) return;
              setTimeout(() => inputRef.current?.focus(), 0);
            }}
          />
        </div>
        <button
          type="submit"
          disabled={check.isPending || !code.trim()}
          className="flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-3 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-50"
        >
          {check.isPending ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <ScanLine className="h-4 w-4" />
          )}
          Check
        </button>
      </form>

      <p className="text-xs text-zinc-500">
        Admitted {admittedCount} · refused {refusedCount} this session. A ticket admits once;
        a person&apos;s own code does not admit on its own — it finds what they are here for.
      </p>

      {last && <Verdict outcome={last} busy={admitFound.isPending} onAdmit={(t) => admitFound.mutate(t)} />}
    </div>
  );
}

function Verdict({
  outcome,
  busy,
  onAdmit,
}: {
  outcome: Outcome;
  busy: boolean;
  onAdmit: (token: string) => void;
}) {
  const good =
    outcome.kind === 'ticket'
      ? outcome.result.admitted
      : outcome.result.admissions.some((a) => a.admitsNow);

  return (
    <div
      className={`rounded-xl border p-5 ${
        good
          ? 'border-green-500/30 bg-green-500/10'
          : 'border-red-500/30 bg-red-500/10'
      }`}
    >
      <div className="flex items-start gap-3">
        {good ? (
          <Check className="mt-0.5 h-6 w-6 flex-shrink-0 text-green-400" />
        ) : (
          <AlertCircle className="mt-0.5 h-6 w-6 flex-shrink-0 text-red-400" />
        )}

        <div className="min-w-0 flex-1">
          {outcome.kind === 'ticket' ? (
            <>
              <div className="flex items-start justify-between gap-3">
                <p className={`text-lg font-semibold ${good ? 'text-green-200' : 'text-red-200'}`}>
                  {good ? 'Let them in' : 'Do not admit'}
                </p>
                {/* The tier, large, beside the verdict. At a tiered event "let them in"
                    is only half the decision — the other half is which door, and a guard
                    reading "VVIP" out of a detail line will eventually wave somebody into
                    the wrong room. */}
                {good && outcome.result.ticket?.ticketTypeName && (
                  <span className="flex-shrink-0 rounded-md bg-white/15 px-3 py-1.5 text-base font-bold tracking-wide text-white uppercase">
                    {outcome.result.ticket.ticketTypeName}
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-sm text-zinc-300">{outcome.result.message}</p>
              {outcome.result.ticket && (
                <p className="mt-2 text-sm text-zinc-400">
                  <span className="font-medium text-white">
                    {outcome.result.ticket.holderName || 'No name given'}
                  </span>
                  {' · '}
                  {outcome.result.ticket.eventTitle}
                </p>
              )}
            </>
          ) : (
            <>
              <p className={`text-lg font-semibold ${good ? 'text-green-200' : 'text-red-200'}`}>
                {!outcome.result.found
                  ? 'Not recognised'
                  : good
                    ? 'Found them'
                    : 'Nothing admits them'}
              </p>
              <p className="mt-0.5 text-sm text-zinc-300">
                {outcome.result.name ? `${outcome.result.name} — ` : ''}
                {outcome.result.message}
              </p>

              {outcome.result.admissions.length > 0 && (
                <ul className="mt-3 space-y-2">
                  {outcome.result.admissions.map((a) => (
                    <li
                      key={`${a.kind}-${a.id}`}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-black/20 p-3"
                    >
                      <div>
                        <p className="text-sm font-medium text-white">
                          {a.title}
                          <span className="ml-2 text-xs font-normal text-zinc-400">
                            {a.kind === 'pre_visit' ? 'visit' : a.kind}
                          </span>
                        </p>
                        <p className="text-xs text-zinc-400">
                          {[a.detail, a.startsAt ? formatEventWhen(a.startsAt) : null]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                        <p className="text-xs font-medium text-zinc-300">{a.statusLabel}</p>
                      </div>
                      {a.admitsNow && a.qrCodeToken && (
                        <button
                          disabled={busy}
                          onClick={() => onAdmit(a.qrCodeToken!)}
                          className="flex items-center gap-2 rounded-lg bg-green-600 px-4 py-2 text-sm font-medium text-white hover:bg-green-500 disabled:opacity-50"
                        >
                          {busy ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Ticket className="h-4 w-4" />
                          )}
                          Admit
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
