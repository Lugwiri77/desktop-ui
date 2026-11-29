'use client';

/**
 * Booking an appointment (§18).
 *
 * ---------------------------------------------------------------------------
 * Why it is a sequence and not a form
 * ---------------------------------------------------------------------------
 *
 * The old pre-visit form asked for a date and two times as free text, which is how you get
 * a request for 03:00 on a Sunday that somebody then has to refuse by hand. Here each
 * answer narrows the next: the service decides how long it takes and who can perform it,
 * the provider and dates decide which times exist, and the times offered are only ever
 * ones the server will accept.
 *
 * The slot list is still advice rather than a hold. Somebody else can take a time between
 * it being drawn and the booking being sent, and the server says so plainly when that
 * happens — see the `message` handling below. Reserving a slot while a receptionist thinks
 * would mean inventing an expiry and a release path for abandoned dialogs; the honest
 * alternative is to lose the race occasionally and say so.
 */

import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format, addDays } from 'date-fns';
import { CalendarClock, Check, Loader2, User } from 'lucide-react';
import { Dialog, DialogActions, DialogBody, DialogTitle } from '../../components/dialog';
import { Button } from '../../components/button';
import {
  AppointmentService,
  AppointmentSlot,
  BookableOrganisation,
  bookAppointment,
  listAppointmentServices,
  listAppointmentSlots,
  findVisitor,
  listBookableOrganisations,
  shortTime,
} from '@/lib/appointments-api';

interface Props {
  open: boolean;
  onClose: () => void;
  /**
   * True when a personal account is booking for itself. It changes three things: an
   * organisation has to be chosen first, only self-bookable services are offered (the
   * server enforces that too), and nobody is asked who the appointment is for.
   */
  bookingForSelf: boolean;
}

/** How many days of availability to draw at once. */
const WINDOW_DAYS = 14;

export default function BookAppointmentDialog({
  open,
  onClose,
  bookingForSelf,
}: Props) {
  const qc = useQueryClient();

  /**
   * Which organisation, for a personal account.
   *
   * Staff leave this null and the server uses their own, from the token — which is the
   * only side that reliably knows an organisation's polymorphic kind. A personal account
   * has no organisation of its own, so it picks one, and the list it picks from carries
   * the correct `business`/`institution` value.
   */
  const [org, setOrg] = useState<BookableOrganisation | null>(null);
  const [orgQuery, setOrgQuery] = useState('');

  const [serviceId, setServiceId] = useState<string>('');
  const [providerId, setProviderId] = useState<string>('');
  const [from, setFrom] = useState(() => format(new Date(), 'yyyy-MM-dd'));
  const [chosen, setChosen] = useState<AppointmentSlot | null>(null);

  // Who it is for. An account id is strongly preferred — it is the only thing that makes
  // the appointment appear in that person's own app and lets them confirm it — so the
  // contact fields are the fallback, not the default.
  const [visitorIdentifier, setVisitorIdentifier] = useState('');
  const [visitorName, setVisitorName] = useState('');
  const [visitorEmail, setVisitorEmail] = useState('');
  const [visitorPhone, setVisitorPhone] = useState('');
  const [notes, setNotes] = useState('');

  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  /**
   * Who the typed identifier belongs to.
   *
   * Debounced and exact: the field used to be a plain text box resolved only when Book was
   * pressed, so typing a username produced nothing and looked broken. Now it answers while
   * you type — and answers "nobody has that" just as clearly, which is a legitimate case
   * rather than an error.
   */
  const [debouncedIdentifier, setDebouncedIdentifier] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedIdentifier(visitorIdentifier.trim()), 350);
    return () => clearTimeout(timer);
  }, [visitorIdentifier]);

  const { data: match, isFetching: matching } = useQuery({
    queryKey: ['findVisitor', debouncedIdentifier],
    queryFn: () => findVisitor(debouncedIdentifier),
    enabled: !bookingForSelf && debouncedIdentifier.length >= 3,
  });

  const { data: organisations = [] } = useQuery({
    queryKey: ['bookableOrganisations', orgQuery],
    queryFn: () => listBookableOrganisations(orgQuery),
    enabled: open && bookingForSelf && !org,
  });

  useEffect(() => {
    if (!open) {
      setOrg(null);
      setOrgQuery('');
      setServiceId('');
      setProviderId('');
      setChosen(null);
      setVisitorIdentifier('');
      setVisitorName('');
      setVisitorEmail('');
      setVisitorPhone('');
      setNotes('');
      setError(null);
      setDone(null);
      setFrom(format(new Date(), 'yyyy-MM-dd'));
    }
  }, [open]);

  // Staff pass nothing and get their own organisation's services; a personal account
  // passes the organisation it chose.
  const { data: services = [], isLoading: loadingServices } = useQuery({
    queryKey: ['appointmentServices', org?.organizationId ?? 'own'],
    queryFn: () =>
      listAppointmentServices(org?.organizationId, org?.organizationType),
    enabled: open && (!bookingForSelf || !!org),
  });

  const service = useMemo(
    () => services.find((s) => s.id === serviceId) ?? null,
    [services, serviceId]
  );

  const to = useMemo(
    () => format(addDays(new Date(from), WINDOW_DAYS - 1), 'yyyy-MM-dd'),
    [from]
  );

  const {
    data: slots = [],
    isLoading: loadingSlots,
    isError: slotsFailed,
  } = useQuery({
    queryKey: ['appointmentSlots', serviceId, providerId, from, to],
    queryFn: () => listAppointmentSlots(serviceId, from, to, providerId || undefined),
    enabled: open && !!serviceId,
    // Times go as people book them, and a stale grid is how you offer one that is gone.
    refetchOnMount: 'always',
    staleTime: 0,
  });

  /** Slots grouped by day, because that is how somebody reads a diary. */
  const byDay = useMemo(() => {
    const groups = new Map<string, AppointmentSlot[]>();
    for (const slot of slots) {
      const list = groups.get(slot.date) ?? [];
      list.push(slot);
      groups.set(slot.date, list);
    }
    return Array.from(groups.entries());
  }, [slots]);

  const book = useMutation({
    mutationFn: () => {
      if (!chosen || !service) throw new Error('Choose a time first');
      return bookAppointment({
        serviceId: service.id,
        providerId: chosen.providerId,
        date: chosen.date,
        startsAt: shortTime(chosen.startsAt),
        // Only sent when it matched somebody; otherwise this is an account-less visitor
        // and the name and contact fields are what identify them.
        visitorIdentifier:
          !bookingForSelf && match?.found ? visitorIdentifier.trim() : undefined,
        visitorName: bookingForSelf ? undefined : visitorName.trim() || undefined,
        visitorEmail: bookingForSelf ? undefined : visitorEmail.trim() || undefined,
        visitorPhone: bookingForSelf ? undefined : visitorPhone.trim() || undefined,
        notes: notes.trim() || undefined,
      });
    },
    onSuccess: (result) => {
      if (!result.success) {
        // An ordinary refusal, not a failure: the slot went, the service is inactive, the
        // visitor has no way to be contacted. The sentence is the useful part, and the
        // slot list is redrawn so the taken time disappears.
        setError(result.message);
        setChosen(null);
        qc.invalidateQueries({ queryKey: ['appointmentSlots'] });
        return;
      }
      setError(null);
      setDone(result.message);
      qc.invalidateQueries({ queryKey: ['appointments'] });
      qc.invalidateQueries({ queryKey: ['appointmentSlots'] });
      qc.invalidateQueries({ queryKey: ['providerSchedule'] });
    },
    onError: (e: Error) => setError(e.message),
  });

  /**
   * Whether we know who this is for.
   *
   * An identifier only counts once it has *matched somebody*. Accepting one that matched
   * nobody would send a booking the server is bound to refuse, and the refusal would
   * arrive after the slot had been chosen.
   */
  const visitorIsNamed =
    bookingForSelf ||
    (match?.found ?? false) ||
    (visitorName.trim().length > 0 &&
      (visitorEmail.trim().length > 0 || visitorPhone.trim().length > 0));

  return (
    <Dialog open={open} onClose={onClose} size="2xl">
      <DialogTitle>{bookingForSelf ? 'Book an appointment' : 'Book somebody in'}</DialogTitle>

      <DialogBody>
        {done ? (
          <div className="flex flex-col items-center gap-3 py-8 text-center">
            <Check className="size-10 text-green-600" />
            <p className="text-sm font-medium text-zinc-900 dark:text-white">{done}</p>
            <p className="max-w-sm text-xs text-zinc-500">
              {bookingForSelf
                ? 'It is in your appointments now.'
                : 'They have been sent a notification, and an email if we have an address for them.'}
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            {error && (
              <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">
                {error}
              </p>
            )}

            {/* 1 — who with, for a personal account only */}
            {bookingForSelf && (
              <section>
                <label className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-zinc-500">
                  With
                </label>
                {org ? (
                  <div className="flex items-center justify-between rounded-md border border-zinc-300 px-3 py-2 dark:border-zinc-700">
                    <span className="text-sm text-zinc-900 dark:text-white">{org.name}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setOrg(null);
                        setServiceId('');
                        setChosen(null);
                      }}
                      className="text-xs text-zinc-500 hover:text-zinc-900 dark:hover:text-white"
                    >
                      Change
                    </button>
                  </div>
                ) : (
                  <>
                    <input
                      value={orgQuery}
                      onChange={(e) => setOrgQuery(e.target.value)}
                      placeholder="Search organisations"
                      className="w-full rounded-md border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
                    />
                    {organisations.length === 0 ? (
                      <p className="mt-2 text-sm text-zinc-500">
                        No organisations match that search.
                      </p>
                    ) : (
                      <ul className="mt-2 max-h-48 divide-y divide-zinc-200 overflow-y-auto rounded-md border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
                        {organisations.map((candidate) => (
                          <li key={candidate.organizationId}>
                            <button
                              type="button"
                              onClick={() => setOrg(candidate)}
                              className="w-full px-3 py-2 text-left text-sm hover:bg-zinc-50 dark:hover:bg-zinc-800"
                            >
                              {candidate.name}
                              <span className="ml-2 text-xs text-zinc-500">
                                {candidate.organizationType}
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </>
                )}
              </section>
            )}

            {/* 2 — what */}
            {(!bookingForSelf || org) && (
            <section>
              <label className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-zinc-500">
                Service
              </label>
              {loadingServices ? (
                <p className="text-sm text-zinc-500">Loading…</p>
              ) : services.length === 0 ? (
                <p className="text-sm text-zinc-500">
                  {bookingForSelf
                    ? 'This organisation does not offer anything you can book directly. Contact them to be given a time.'
                    : 'No services are set up yet. An administrator defines them under Services.'}
                </p>
              ) : (
                <select
                  value={serviceId}
                  onChange={(e) => {
                    setServiceId(e.target.value);
                    setProviderId('');
                    setChosen(null);
                    setError(null);
                  }}
                  className="w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
                >
                  <option value="">Choose a service…</option>
                  {services.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} · {s.durationMinutes} min
                    </option>
                  ))}
                </select>
              )}

              {service && <ServiceNote service={service} />}
            </section>
            )}

            {/* 2 — who with */}
            {service && service.providers.filter((p) => p.isActive).length > 1 && (
              <section>
                <label className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-zinc-500">
                  With
                </label>
                <select
                  value={providerId}
                  onChange={(e) => {
                    setProviderId(e.target.value);
                    setChosen(null);
                  }}
                  className="w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
                >
                  {/* Anyone is the default: naming a provider can only remove times, and
                      the server picks whoever is actually free at the chosen moment. */}
                  <option value="">Anyone available</option>
                  {service.providers
                    .filter((p) => p.isActive)
                    .map((p) => (
                      <option key={p.providerId} value={p.providerId}>
                        {p.providerName ?? p.providerId.slice(0, 8)}
                      </option>
                    ))}
                </select>
              </section>
            )}

            {/* 3 — when */}
            {service && (
              <section>
                <div className="mb-1.5 flex items-center justify-between">
                  <label className="text-xs font-medium uppercase tracking-wide text-zinc-500">
                    Time
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setFrom(format(addDays(new Date(from), -WINDOW_DAYS), 'yyyy-MM-dd'))}
                      className="rounded px-2 py-1 text-xs text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
                    >
                      ← earlier
                    </button>
                    <input
                      type="date"
                      value={from}
                      onChange={(e) => setFrom(e.target.value)}
                      className="rounded-md border border-zinc-300 px-2 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-900"
                    />
                    <button
                      type="button"
                      onClick={() => setFrom(format(addDays(new Date(from), WINDOW_DAYS), 'yyyy-MM-dd'))}
                      className="rounded px-2 py-1 text-xs text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
                    >
                      later →
                    </button>
                  </div>
                </div>

                {loadingSlots ? (
                  <p className="flex items-center gap-2 py-4 text-sm text-zinc-500">
                    <Loader2 className="size-4 animate-spin" /> Finding free times…
                  </p>
                ) : slotsFailed ? (
                  <p className="py-4 text-sm text-red-600">Could not read the free times.</p>
                ) : byDay.length === 0 ? (
                  <p className="py-4 text-sm text-zinc-500">
                    Nothing free in these two weeks. Try later dates, or ask an administrator
                    to check the provider&apos;s hours.
                  </p>
                ) : (
                  <div className="max-h-64 space-y-3 overflow-y-auto pr-1">
                    {byDay.map(([day, daySlots]) => (
                      <div key={day}>
                        <p className="mb-1 text-xs font-medium text-zinc-700 dark:text-zinc-300">
                          {format(new Date(day), 'EEEE d MMMM')}
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {daySlots.map((slot) => {
                            const picked =
                              chosen?.date === slot.date &&
                              chosen?.startsAt === slot.startsAt &&
                              chosen?.providerId === slot.providerId;
                            return (
                              <button
                                key={`${slot.providerId}-${slot.date}-${slot.startsAt}`}
                                type="button"
                                onClick={() => {
                                  setChosen(slot);
                                  setError(null);
                                }}
                                title={slot.providerName ?? undefined}
                                className={
                                  picked
                                    ? 'rounded-md bg-blue-600 px-2.5 py-1 text-xs font-medium text-white'
                                    : 'rounded-md border border-zinc-300 px-2.5 py-1 text-xs text-zinc-700 hover:border-blue-500 hover:text-blue-700 dark:border-zinc-700 dark:text-zinc-300'
                                }
                              >
                                {shortTime(slot.startsAt)}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* 4 — who for */}
            {service && !bookingForSelf && (
              <section className="space-y-2">
                <label className="block text-xs font-medium uppercase tracking-wide text-zinc-500">
                  Who it is for
                </label>
                <p className="text-xs text-zinc-500">
                  Their username, email address or phone number. Having an account puts the
                  appointment in their own app, where they can confirm it — without one they
                  can only be emailed or phoned.
                </p>
                <div className="flex items-center gap-2">
                  <User className="size-4 shrink-0 text-zinc-400" />
                  <input
                    value={visitorIdentifier}
                    onChange={(e) => setVisitorIdentifier(e.target.value)}
                    placeholder="Username, email or phone"
                    className="w-full rounded-md border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
                  />
                </div>
                {/* What the identifier landed on, while you type. */}
                {debouncedIdentifier.length >= 3 && (
                  <p className="text-xs">
                    {matching ? (
                      <span className="text-zinc-500">Looking…</span>
                    ) : match?.found ? (
                      <span className="text-green-700 dark:text-green-400">
                        ✓ {match.name}
                        {match.maskedEmail ? ` · ${match.maskedEmail}` : ''} — it will appear
                        in their app and they can confirm it
                      </span>
                    ) : (
                      <span className="text-amber-700 dark:text-amber-400">
                        Nobody has that username, email or phone. Fill in the name and
                        contact details below instead and they will be emailed.
                      </span>
                    )}
                  </p>
                )}

                {/* The fallback, for somebody with no account at all. Shown when the
                    identifier is empty or matched nobody — not hidden the moment anything
                    is typed, which left no way forward for a visitor who has no account. */}
                {(!visitorIdentifier.trim() ||
                  (debouncedIdentifier.length >= 3 && !matching && !match?.found)) && (
                  <div className="grid gap-2 sm:grid-cols-3">
                    <input
                      value={visitorName}
                      onChange={(e) => setVisitorName(e.target.value)}
                      placeholder="Full name"
                      className="rounded-md border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
                    />
                    <input
                      value={visitorEmail}
                      onChange={(e) => setVisitorEmail(e.target.value)}
                      placeholder="Email"
                      className="rounded-md border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
                    />
                    <input
                      value={visitorPhone}
                      onChange={(e) => setVisitorPhone(e.target.value)}
                      placeholder="Phone"
                      className="rounded-md border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
                    />
                  </div>
                )}
              </section>
            )}

            {service && (
              <section>
                <label className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-zinc-500">
                  Note (optional)
                </label>
                <input
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={service.name}
                  className="w-full rounded-md border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
                />
              </section>
            )}
          </div>
        )}
      </DialogBody>

      <DialogActions>
        {done ? (
          <Button onClick={onClose}>Close</Button>
        ) : (
          <>
            <Button plain onClick={onClose}>
              Cancel
            </Button>
            <Button
              onClick={() => book.mutate()}
              disabled={!chosen || !visitorIsNamed || book.isPending}
            >
              {book.isPending ? (
                <>
                  <Loader2 className="size-4 animate-spin" /> Booking…
                </>
              ) : chosen ? (
                <>
                  <CalendarClock className="size-4" />
                  Book {format(new Date(chosen.date), 'd MMM')} at {shortTime(chosen.startsAt)}
                </>
              ) : (
                'Choose a time'
              )}
            </Button>
          </>
        )}
      </DialogActions>
    </Dialog>
  );
}

/**
 * The two things about a service that change what the person booked should expect.
 *
 * Said here rather than discovered afterwards: whether they have to be cleared at a gate,
 * and whether anybody is going to ask them to confirm.
 */
function ServiceNote({ service }: { service: AppointmentService }) {
  const notes: string[] = [];
  if (service.requiresSecurityClearance) {
    notes.push('needs security clearance before it is confirmed');
  }
  if (service.requiresVisitorConfirmation) {
    notes.push('the person booked will be asked to confirm');
  }
  if (service.bufferMinutes > 0) {
    notes.push(`${service.bufferMinutes} min held after it`);
  }
  if (notes.length === 0) return null;

  return (
    <p className="mt-1.5 text-xs text-zinc-500">
      {service.durationMinutes} minutes · {notes.join(' · ')}
    </p>
  );
}
