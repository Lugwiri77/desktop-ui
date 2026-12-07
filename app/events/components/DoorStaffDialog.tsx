/**
 * Who works the door of this event (§19.2).
 *
 * ---------------------------------------------------------------------------
 * Why this screen exists
 * ---------------------------------------------------------------------------
 *
 * Admitting used to mean being staff of the organisation holding the event, which is right
 * for a party in your own hall and wrong for a hired tent: the people on that gate are
 * whoever the organiser put there that night, and two of the three kinds cannot be "staff
 * at this gate" because the gate is not the organisation's.
 *
 * Naming somebody here grants them one thing — admitting for this event — and nothing
 * else. It does not reach the building, the visitor book, or next week.
 *
 * ---------------------------------------------------------------------------
 * The three kinds of person, and what each sees
 * ---------------------------------------------------------------------------
 *
 *   * **Your own staff or an administrator.** They already have the desktop; the Door tab
 *     on this page becomes useful to them and nothing else changes.
 *   * **An external security account.** Registered under Security → External staff. When
 *     they sign in, the desktop sends them to the gate screen and offers them no other
 *     page — which is exactly what an outsider hired for one evening should have.
 *   * **Somebody with no login at all** cannot be put on a door, and should not be: an
 *     unidentified person admitting a paying crowd leaves no record of who let whom in.
 *     Register them as external security first; it takes a name, a phone and an ID number.
 */

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Trash2, UserPlus } from 'lucide-react';
import { Dialog, DialogActions, DialogBody, DialogTitle } from '../../components/dialog';
import { Button } from '../../components/button';
import { Input } from '../../components/input';
import { Badge } from '../../components/badge';
import {
  assignEventDoorStaff,
  listEventDoorStaff,
  removeEventDoorStaff,
} from '@/lib/ticketing-api';

/** `external_security_staff` → "hired security". The table name is not the organiser's word. */
function describeKind(staffType: string): string {
  switch (staffType) {
    case 'external_security_staff':
      return 'hired security';
    case 'business_administrator':
    case 'institution_administrator':
      return 'administrator';
    default:
      return 'staff';
  }
}

export default function DoorStaffDialog({
                                          eventId,
                                          eventTitle,
                                          onClose,
                                        }: {
  eventId: string | null;
  eventTitle: string;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [identifier, setIdentifier] = useState('');
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const { data: staff = [], isLoading } = useQuery({
    queryKey: ['door-staff', eventId],
    queryFn: () => listEventDoorStaff(eventId!),
    enabled: !!eventId,
    staleTime: 0,
  });

  const assign = useMutation({
    mutationFn: () => assignEventDoorStaff(eventId!, identifier.trim()),
    onSuccess: (result) => {
      setNotice({ ok: result.success, text: result.message });
      if (result.success) {
        setIdentifier('');
        qc.invalidateQueries({ queryKey: ['door-staff', eventId] });
      }
    },
    onError: (err: any) =>
        setNotice({ ok: false, text: err?.message || 'Could not add them.' }),
  });

  const remove = useMutation({
    mutationFn: (staffId: string) => removeEventDoorStaff(eventId!, staffId),
    onSuccess: (result) => {
      setNotice({ ok: result.success, text: result.message });
      qc.invalidateQueries({ queryKey: ['door-staff', eventId] });
    },
  });

  const close = () => {
    setIdentifier('');
    setNotice(null);
    onClose();
  };

  return (
      <Dialog open={!!eventId} onClose={close} size="xl">
        <DialogTitle>Door staff — {eventTitle}</DialogTitle>

        <DialogBody>
          <p className="mb-4 text-sm text-zinc-500 dark:text-zinc-400">
            Anyone named here can admit ticket holders at this event, and only at this event.
            Your own staff see the scanner under <span className="font-medium">Events → Door</span>;
            a hired security account is taken straight to the gate screen when they sign in,
            and sees nothing else.
          </p>

          {notice && (
              <div
                  className={[
                    'mb-4 rounded-md px-3 py-2 text-sm',
                    notice.ok
                        ? 'bg-success-soft text-success dark:bg-green-950/40 dark:text-green-200'
                        : 'bg-danger-soft text-danger-text dark:bg-red-950/40 dark:text-red-300',
                  ].join(' ')}
              >
                {notice.text}
              </div>
          )}

          <form
              className="mb-5 flex items-end gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                if (identifier.trim().length >= 3) assign.mutate();
              }}
          >
            <div className="flex-1">
              <label className="mb-1 block text-sm font-medium text-zinc-900 dark:text-white">
                Username or work email
              </label>
              <Input
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="rita, or rita@red.com"
                  autoFocus
              />
            </div>
            <Button
                type="submit"
                disabled={assign.isPending || identifier.trim().length < 3}
            >
              {assign.isPending ? (
                  <Loader2 className="size-4 animate-spin" />
              ) : (
                  <UserPlus className="size-4" />
              )}
              Add
            </Button>
          </form>

          {isLoading ? (
              <p className="text-sm text-zinc-500">Loading…</p>
          ) : staff.length === 0 ? (
              <p className="rounded-md border border-dashed border-zinc-300 p-4 text-center text-sm text-zinc-500 dark:border-zinc-700">
                Nobody is on this door yet. Your own staff can already admit for it — this list
                is for naming a specific person, or for bringing in hired security.
              </p>
          ) : (
              <ul className="divide-y divide-zinc-200 dark:divide-zinc-700">
                {staff.map((person) => (
                    <li key={person.id} className="flex items-center justify-between gap-3 py-2.5">
                      <div>
                        <p className="text-sm font-medium text-zinc-900 dark:text-white">
                          {person.staffName || person.staffId}
                        </p>
                        <p className="text-xs text-zinc-500">
                          Added {new Date(person.assignedAt).toLocaleDateString('en-KE')}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge
                            color={person.staffType === 'external_security_staff' ? 'amber' : 'zinc'}
                        >
                          {describeKind(person.staffType)}
                        </Badge>
                        <Button
                            plain
                            disabled={remove.isPending}
                            onClick={() => remove.mutate(person.staffId)}
                            aria-label={`Take ${person.staffName ?? 'them'} off the door`}
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </div>
                    </li>
                ))}
              </ul>
          )}
        </DialogBody>

        <DialogActions>
          <Button plain onClick={close}>
            Done
          </Button>
        </DialogActions>
      </Dialog>
  );
}


