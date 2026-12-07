/**
 * The host's door (§17.8).
 *
 * Two jobs in one panel, because they are one job in practice: deciding who comes in now,
 * and lining up who comes in later. An interviewer running ten candidates in a day does
 * both from the same screen — admit the 11:00, see that the 11:30 has arrived early, and
 * add the 12:00 whose CV just came through.
 *
 * Hosts only. Not because the *count* is secret — it is on every session summary — but
 * because the names and appointment notes are.
 */

import { useEffect, useState } from 'react';
import { Check, Clock, UserPlus, X } from 'lucide-react';
import {
  inviteGuest,
  listGuests,
  SessionGuest,
  uninviteGuest,
  WaitingParticipant,
} from '@/lib/sessions-api';

interface Props {
  sessionId: string;
  waiting: WaitingParticipant[];
  onAdmit: (userId: string) => Promise<void>;
  onDeny: (userId: string) => Promise<void>;
  onClose: () => void;
}

/** "in 25 min", "20 min ago", or nothing when there is no appointment. */
function relative(iso: string | null): string | null {
  if (!iso) return null;
  const minutes = Math.round((new Date(iso).getTime() - Date.now()) / 60000);
  if (minutes === 0) return 'now';
  if (minutes > 0) return minutes < 60 ? `in ${minutes} min` : `in ${Math.round(minutes / 60)} h`;
  const ago = -minutes;
  return ago < 60 ? `${ago} min ago` : `${Math.round(ago / 60)} h ago`;
}

export default function SessionWaitingRoom({
                                             sessionId,
                                             waiting,
                                             onAdmit,
                                             onDeny,
                                             onClose,
                                           }: Props) {
  const [guests, setGuests] = useState<SessionGuest[]>([]);
  const [email, setEmail] = useState('');
  const [expectedAt, setExpectedAt] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showInvite, setShowInvite] = useState(false);

  useEffect(() => {
    listGuests(sessionId).then(setGuests).catch(() => {
      // A non-host gets 403, which is expected rather than an error to show.
    });
  }, [sessionId]);

  const decide = async (userId: string, admit: boolean) => {
    setBusy(userId);
    setError(null);
    try {
      await (admit ? onAdmit(userId) : onDeny(userId));
      // Re-read so the guest list's state column follows the decision.
      setGuests(await listGuests(sessionId).catch(() => guests));
    } catch (e) {
      setError((e as Error)?.message ?? 'That did not go through');
    } finally {
      setBusy(null);
    }
  };

  const invite = async () => {
    const address = email.trim();
    if (!address) return;
    setBusy('invite');
    setError(null);
    try {
      setGuests(
          await inviteGuest(sessionId, {
            email: address,
            // datetime-local gives a value with no zone; the server wants an instant.
            expected_at: expectedAt ? new Date(expectedAt).toISOString() : undefined,
            note: note.trim() || undefined,
          })
      );
      setEmail('');
      setExpectedAt('');
      setNote('');
      setShowInvite(false);
    } catch (e) {
      // The two failures worth reading are "no account with that address" and "already in
      // the room", and the server's own wording says which, so it is passed through.
      setError((e as Error)?.message ?? 'Could not invite them');
    } finally {
      setBusy(null);
    }
  };

  const withdraw = async (userId: string) => {
    setBusy(userId);
    setError(null);
    try {
      setGuests(await uninviteGuest(sessionId, userId));
    } catch (e) {
      setError((e as Error)?.message ?? 'Could not withdraw that invitation');
    } finally {
      setBusy(null);
    }
  };

  // Everyone waiting is listed, but the ones expected around now are what a host is
  // looking for, so they keep the queue order the server sent — appointment, then arrival.
  return (
      <aside className="flex w-80 shrink-0 flex-col border-l border-white/10 bg-night">
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
          <div>
            <h3 className="text-sm font-semibold text-white">
              Waiting {waiting.length > 0 && `(${waiting.length})`}
            </h3>
            <p className="text-[11px] text-navy-300">Only you and other hosts see this</p>
          </div>
          <button
              onClick={onClose}
              className="rounded p-1 text-navy-200 hover:bg-white/10 hover:text-white"
              title="Hide"
          >
            <X className="size-4" />
          </button>
        </div>

        {error && (
            <p className="border-b border-danger/40 bg-danger/20 px-4 py-2 text-xs text-burgundy-100">
              {error}
            </p>
        )}

        <div className="flex-1 overflow-y-auto">
          {/* At the door */}
          <div className="px-4 py-3">
            {waiting.length === 0 ? (
                <p className="text-xs text-navy-300">Nobody is waiting.</p>
            ) : (
                <ul className="space-y-2">
                  {waiting.map((w) => {
                    const due = relative(w.expected_at);
                    return (
                        <li
                            key={w.user_id}
                            className="rounded-md border border-white/10 bg-navy-900 p-2.5"
                        >
                          <p className="truncate text-sm font-medium text-white">
                            {w.name || w.user_id.slice(0, 8)}
                          </p>
                          <p className="mt-0.5 flex items-center gap-1 text-[11px] text-navy-200">
                            {due && (
                                <>
                                  <Clock className="size-3" />
                                  {due}
                                  {' · '}
                                </>
                            )}
                            {w.is_guest ? 'Guest' : 'Colleague'}
                          </p>
                          {w.note && <p className="mt-1 text-[11px] text-navy-300">{w.note}</p>}

                          <div className="mt-2 flex gap-2">
                            <button
                                onClick={() => decide(w.user_id, true)}
                                disabled={busy === w.user_id}
                                className="flex flex-1 items-center justify-center gap-1 rounded bg-success px-2 py-1.5 text-xs font-medium text-white hover:brightness-110 disabled:opacity-40"
                            >
                              <Check className="size-3.5" />
                              Admit
                            </button>
                            {/* Denying is the smaller, quieter button. It is the rarer act and
                          the irreversible one — a denial is remembered, so the same
                          person knocking again is refused without asking again. */}
                            <button
                                onClick={() => decide(w.user_id, false)}
                                disabled={busy === w.user_id}
                                className="rounded border border-white/15 px-2 py-1.5 text-xs text-navy-100 hover:bg-white/10 disabled:opacity-40"
                            >
                              Deny
                            </button>
                          </div>
                        </li>
                    );
                  })}
                </ul>
            )}
          </div>

          {/* Expected later */}
          <div className="border-t border-white/10 px-4 py-3">
            <div className="flex items-center justify-between">
              <h4 className="text-[11px] font-semibold uppercase tracking-wide text-navy-300">
                Invited
              </h4>
              <button
                  onClick={() => setShowInvite((v) => !v)}
                  className="flex items-center gap-1 text-[11px] text-accent-on-dark hover:text-white"
              >
                <UserPlus className="size-3.5" />
                Invite
              </button>
            </div>

            {showInvite && (
                <div className="mt-2 space-y-2 rounded-md border border-white/10 bg-navy-900 p-2.5">
                  {/* Email, not a user picker. A host has the candidate's address off their
                  CV, not their account id — and the candidate is by definition not in any
                  list the organisation already has. */}
                  <input
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      type="email"
                      placeholder="Their email address"
                      className="w-full rounded border border-white/15 bg-night px-2 py-1.5 text-xs text-white placeholder:text-navy-300 focus:border-accent-on-dark focus:outline-none"
                  />
                  <label className="block text-[11px] text-navy-300">
                    Expected at
                    <input
                        value={expectedAt}
                        onChange={(e) => setExpectedAt(e.target.value)}
                        type="datetime-local"
                        className="mt-0.5 w-full rounded border border-white/15 bg-night [color-scheme:dark] px-2 py-1.5 text-xs text-white focus:border-accent-on-dark focus:outline-none"
                    />
                  </label>
                  <input
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      maxLength={500}
                      placeholder="Note for you — never shown to them"
                      className="w-full rounded border border-white/15 bg-night px-2 py-1.5 text-xs text-white placeholder:text-navy-300 focus:border-accent-on-dark focus:outline-none"
                  />
                  <button
                      onClick={invite}
                      disabled={busy === 'invite' || !email.trim()}
                      className="w-full rounded bg-navy-500 px-2 py-1.5 text-xs font-medium text-white hover:bg-navy-400 disabled:opacity-40"
                  >
                    {busy === 'invite' ? 'Inviting…' : 'Invite to this meeting only'}
                  </button>
                  <p className="text-[11px] text-navy-300">
                    They get this one meeting. They cannot see the room it is held in.
                  </p>
                </div>
            )}

            {guests.length === 0 ? (
                <p className="mt-2 text-xs text-navy-300">No guests invited.</p>
            ) : (
                <ul className="mt-2 space-y-1.5">
                  {guests.map((g) => (
                      <li key={g.user_id} className="flex items-start gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs text-navy-100">
                            {g.name || g.user_id.slice(0, 8)}
                          </p>
                          <p className="text-[11px] text-navy-300">
                            {relative(g.expected_at) ?? 'No time set'} · {g.state}
                          </p>
                        </div>
                        {/* Withdrawing an invitation does not remove somebody already in the
                      call: ejecting a participant is a different act. */}
                        {g.state !== 'admitted' && (
                            <button
                                onClick={() => withdraw(g.user_id)}
                                disabled={busy === g.user_id}
                                className="rounded p-0.5 text-navy-300 hover:bg-white/10 hover:text-navy-100 disabled:opacity-40"
                                title="Withdraw the invitation"
                            >
                              <X className="size-3.5" />
                            </button>
                        )}
                      </li>
                  ))}
                </ul>
            )}
          </div>
        </div>
      </aside>
  );
}



