/**
 * Admitting people at the door of an event (§19.2).
 *
 * ---------------------------------------------------------------------------
 * A focused text box, not a camera
 * ---------------------------------------------------------------------------
 *
 * The same shape as the Security Gate's visitor scanner, and for the same reason: a venue
 * uses a USB or Bluetooth barcode reader, which types the code and presses Enter. That
 * needs no camera permission, no library and no lighting, and it keeps working on a laptop
 * plugged in behind a desk. Phones use the app's camera; this is the door desk.
 *
 * The input refocuses itself after every scan, because a queue does not wait for somebody
 * to click back into the box.
 *
 * ---------------------------------------------------------------------------
 * One box, two kinds of code
 * ---------------------------------------------------------------------------
 *
 * A guard is handed either a **ticket** or a **person**. A ticket code admits; an account
 * code does not — it is a lookup that finds what the person is here for, and the ticket it
 * turns up is what gets stamped.
 *
 * Rather than a mode switch nobody would remember to flip in a queue, the box tries the
 * ticket first and falls back to the account lookup when the server says it never issued
 * that code. Two round trips in the uncommon case, no decision for the person holding the
 * queue up.
 */

import { PassHolderCard } from '@/components/door/PassHolderCard';
import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { AlertCircle, Check, Loader2, ScanLine, UserSearch } from 'lucide-react';
import { Button } from '../../components/button';
import { Input } from '../../components/input';
import {
  admissionsFor,
  scanTicket,
  listMyDoorAssignments,
  formatEventWhen,
  AccountLookupResult,
  TicketScanResult,
} from '@/lib/ticketing-api';

type Outcome =
    | { kind: 'ticket'; result: TicketScanResult }
    | { kind: 'account'; result: AccountLookupResult };

export default function DoorScanner() {
  const [token, setToken] = useState('');
  const [last, setLast] = useState<Outcome | null>(null);
  /** Kept so a door can see it is working, and how busy it has been. */
  const [admittedCount, setAdmittedCount] = useState(0);
  const [refusedCount, setRefusedCount] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  /**
   * Which events this account may admit for.
   *
   * Shown rather than assumed: an external guard has no dashboard and no sidebar, so this
   * is the only thing on screen telling them whose door they are on and whether it is
   * open yet. Refetched on a timer because a door opens four hours before the start and
   * nobody reloads a scanner.
   */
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
    setToken('');
    inputRef.current?.focus();
  };

  const scan = useMutation({
    mutationFn: async (value: string): Promise<Outcome> => {
      const ticket = await scanTicket(value);
      // "Not a ticket we issued" is the server's answer for a code from another system —
      // including an account code. Anything else is a real verdict about a real ticket and
      // must not be second-guessed by a lookup.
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
      if (good) setAdmittedCount((n) => n + 1);
      else setRefusedCount((n) => n + 1);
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

  /** Stamps a ticket the account lookup turned up. */
  const admitFound = useMutation({
    mutationFn: (qrToken: string) => scanTicket(qrToken),
    onSuccess: (result) => {
      setLast({ kind: 'ticket', result });
      if (result.admitted) setAdmittedCount((n) => n + 1);
      else setRefusedCount((n) => n + 1);
      refocus();
    },
  });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const value = token.trim();
    if (value.length > 0) scan.mutate(value);
  };

  const openNow = assignments.filter((a) => a.isOpenNow);

  return (
      <div className="space-y-5">
        {assignments.length === 0 ? (
            <div className="rounded-lg bg-amber-50 p-4 text-sm text-amber-900 ring-1 ring-amber-200 dark:bg-amber-950/30 dark:text-amber-100 dark:ring-amber-800">
              You are not on any door at the moment. An administrator puts people on an event&apos;s
              door from <span className="font-medium">Events → Our events</span>.
            </div>
        ) : (
            <div className="space-y-2">
              {assignments.map((a) => (
                  <div
                      key={a.eventId}
                      className={[
                        'flex flex-wrap items-center justify-between gap-3 rounded-lg p-3 text-sm ring-1',
                        a.isOpenNow
                            ? 'bg-success-soft text-green-900 ring-green-200 dark:bg-green-950/30 dark:text-green-100 dark:ring-green-800'
                            : 'bg-zinc-50 text-zinc-700 ring-zinc-200 dark:bg-zinc-800/60 dark:text-zinc-200 dark:ring-zinc-700',
                      ].join(' ')}
                  >
                    <div>
                      <p className="font-medium">{a.eventTitle}</p>
                      <p className="text-xs opacity-80">
                        {formatEventWhen(a.startsAt)}
                        {a.venueName ? ` · ${a.venueName}` : ''} ·{' '}
                        {a.isOpenNow
                            ? 'door open'
                            : `opens four hours before, closes ${formatEventWhen(a.admissionClosesAt)}`}
                      </p>
                    </div>
                    <p className="text-xs opacity-80">
                      {a.admitted} of {a.ticketsSold} in
                    </p>
                  </div>
              ))}
            </div>
        )}

        <div className="rounded-lg border border-zinc-200 p-4 dark:border-zinc-700">
          <form onSubmit={submit} className="flex items-end gap-3">
            <div className="flex-1">
              <label className="mb-1 block text-sm font-medium text-zinc-900 dark:text-white">
                Scan a ticket — or the person&apos;s Kastaem code
              </label>
              {assignments.length > 0 && openNow.length === 0 && (
                  <p className="mb-1 text-xs text-amber-700 dark:text-amber-400">
                    No door is open yet. Admission opens four hours before an event starts —
                    you can still check a code, and it will say when it is for.
                  </p>
              )}
              <Input
                  ref={inputRef}
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  placeholder="Point the reader at the ticket"
                  autoComplete="off"
                  // Never disabled, even before the doors open.
                  //
                  // It used to grey out until an event's admission window opened, which looked
                  // exactly like a broken page to somebody put on a door for next week — a
                  // dead box with no explanation. The server already answers a too-early scan
                  // with "That is for Sunday 23 November at 19:00", which tells the person
                  // holding the ticket something useful. A refusal that explains itself beats
                  // a control that cannot be pressed.
                  // Refocused after every blur that is not a deliberate move to another
                  // control, so a reader's keystrokes never land somewhere else.
                  onBlur={(e) => {
                    const next = e.relatedTarget as HTMLElement | null;
                    if (next && ['INPUT', 'BUTTON', 'SELECT'].includes(next.tagName)) return;
                    setTimeout(() => inputRef.current?.focus(), 0);
                  }}
              />
            </div>
            <Button type="submit" disabled={scan.isPending || token.trim().length === 0}>
              {scan.isPending ? (
                  <Loader2 className="size-4 animate-spin" />
              ) : (
                  <ScanLine className="size-4" />
              )}
              Check
            </Button>
          </form>

          <p className="mt-3 text-xs text-zinc-500">
            Admitted {admittedCount} · refused {refusedCount} this session. A ticket is good
            for one admission; a second scan of the same code is refused and says when it was
            first used. A person&apos;s own code does not admit on its own — it finds what
            they are here for.
          </p>
        </div>

        {last?.kind === 'ticket' && <TicketVerdict result={last.result} />}

        {last?.kind === 'account' && (
            <AccountVerdict
                result={last.result}
                busy={admitFound.isPending}
                onAdmit={(qrToken) => admitFound.mutate(qrToken)}
            />
        )}
      </div>
  );
}

function TicketVerdict({ result }: { result: TicketScanResult }) {
  return (
      <Verdict
          good={result.admitted}
          headline={result.admitted ? 'Let them in' : 'Do not admit'}
          // The tier, large, beside the verdict.
          //
          // At a tiered event "let them in" is only half the decision — the other half is
          // which door, and a guard reading "VVIP" out of a detail line under the holder's
          // name will eventually wave somebody into the wrong room.
          badge={result.admitted ? result.ticket?.ticketTypeName : undefined}
      >
        <p className="mt-0.5 text-sm">{result.message}</p>
        {result.passHolder && <PassHolderCard holder={result.passHolder} />}

        {result.ticket && (
            <dl className="mt-3 space-y-0.5 text-sm text-zinc-700 dark:text-zinc-200">
              <div className="font-medium">
                {result.ticket.holderName || 'No name given'}
              </div>
              <div className="text-zinc-500 dark:text-zinc-400">
                {result.ticket.eventTitle} · {formatEventWhen(result.ticket.eventStartsAt)}
              </div>
            </dl>
        )}

        {result.previouslyCheckedInAt && (
            <p className="mt-2 text-sm">
              Already used at{' '}
              {new Date(result.previouslyCheckedInAt).toLocaleTimeString('en-KE', { hour12: true,
                hour: '2-digit',
                minute: '2-digit',
              })}
              . Either this is a duplicate, or somebody is coming back in.
            </p>
        )}
      </Verdict>
  );
}

/**
 * What a scanned person turned out to be here for.
 *
 * A list rather than a verdict, deliberately: somebody can hold a ticket *and* have an
 * appointment, and a guard confirming which beats a machine guessing. Only a ticket that
 * still admits carries a button, because that is the only one there is anything to stamp.
 */
function AccountVerdict({
                          result,
                          busy,
                          onAdmit,
                        }: {
  result: AccountLookupResult;
  busy: boolean;
  onAdmit: (qrToken: string) => void;
}) {
  const good = result.admissions.some((a) => a.admitsNow);

  return (
      <Verdict
          good={good}
          headline={
            !result.found ? 'Not recognised' : good ? 'Found them' : 'Nothing admits them'
          }
          icon={<UserSearch className="mt-0.5 size-6 flex-shrink-0" />}
      >
        <p className="mt-0.5 text-sm">
          {result.name ? `${result.name} — ` : ''}
          {result.message}
        </p>

        {result.admissions.length > 0 && (
            <ul className="mt-3 space-y-2">
              {result.admissions.map((a) => (
                  <li
                      key={`${a.kind}-${a.id}`}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-md bg-white/70 p-2.5 text-sm dark:bg-zinc-900/50"
                  >
                    <div>
                      <p className="font-medium text-zinc-900 dark:text-white">
                        {a.title}
                        <span className="ml-2 text-xs font-normal text-zinc-500">
                    {a.kind === 'pre_visit' ? 'visit' : a.kind}
                  </span>
                      </p>
                      <p className="text-xs text-zinc-500">
                        {[a.detail, a.startsAt ? formatEventWhen(a.startsAt) : null]
                            .filter(Boolean)
                            .join(' · ')}
                      </p>
                      <p className="text-xs font-medium text-zinc-600 dark:text-zinc-300">
                        {a.statusLabel}
                      </p>
                    </div>

                    {a.admitsNow && a.qrCodeToken && (
                        <Button disabled={busy} onClick={() => onAdmit(a.qrCodeToken!)}>
                          {busy && <Loader2 className="size-4 animate-spin" />}
                          Admit
                        </Button>
                    )}
                  </li>
              ))}
            </ul>
        )}
      </Verdict>
  );
}

function Verdict({
                   good,
                   headline,
                   icon,
                   badge,
                   children,
                 }: {
  good: boolean;
  headline: string;
  icon?: React.ReactNode;
  /** The ticket tier, shown large on the right of the verdict. */
  badge?: string;
  children: React.ReactNode;
}) {
  return (
      <div
          className={[
            'rounded-lg p-5',
            good
                ? 'bg-success-soft text-green-900 ring-1 ring-green-200 dark:bg-green-950/30 dark:text-green-100 dark:ring-green-800'
                : 'bg-danger-soft text-red-900 ring-1 ring-red-200 dark:bg-red-950/30 dark:text-red-100 dark:ring-red-800',
          ].join(' ')}
      >
        <div className="flex items-start gap-3">
          {icon ??
              (good ? (
                  <Check className="mt-0.5 size-6 flex-shrink-0" />
              ) : (
                  <AlertCircle className="mt-0.5 size-6 flex-shrink-0" />
              ))}
          <div className="min-w-0 flex-1">
            <p className="text-lg font-semibold">{headline}</p>
            {children}
          </div>

          {badge && (
              <span className="flex-shrink-0 rounded-md bg-white/70 px-3 py-1.5 text-base font-bold tracking-wide uppercase dark:bg-black/30">
            {badge}
          </span>
          )}
        </div>
      </div>
  );
}


