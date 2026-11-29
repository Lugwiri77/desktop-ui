'use client';

/**
 * What the organisation offers, and who can be booked for it (§18).
 *
 * Administrators only, enforced by the server. The reasoning is in the mutations: what an
 * organisation offers, how long it takes and whether it needs clearance is configuration,
 * not day-to-day work. A receptionist books into the diary; an administrator decides what
 * the diary contains.
 *
 * The one deliberate exception is availability — a provider may always set their own hours —
 * which is why `AvailabilityEditor` is reachable from here *and* from the provider's own
 * screen.
 */

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, ChevronRight, Loader2, Plus, UserPlus, X } from 'lucide-react';
import { Button } from '../../components/button';
import { Badge } from '../../components/badge';
import { get } from '@/lib/api';
import {
  AppointmentService,
  assignServiceProvider,
  createAppointmentService,
  listAppointmentServices,
  removeServiceProvider,
  updateAppointmentService,
} from '@/lib/appointments-api';
import AvailabilityEditor from './AvailabilityEditor';

interface Props {
  currentUserId: string;
}

/**
 * Whether a service can actually be booked.
 *
 * Mirrors the test `bookableOrganisations` applies on the server: an active provider who
 * has declared at least one window. Duplicated deliberately — the server decides what is
 * listed, and this screen has to be able to say *why* something is not, which it cannot do
 * from an absence.
 */
function canBeBooked(service: AppointmentService): boolean {
  return service.providers.some((p) => p.isActive && (p.hasAvailability ?? false));
}

/** `GET /auth/staff` — administrators only, which is exactly who reaches this screen. */
interface StaffMember {
  id: string;
  first_name: string;
  last_name: string;
  work_email: string;
  designation?: string | null;
  is_active: boolean;
}

async function listStaff(): Promise<StaffMember[]> {
  const res = await get<{ staff: StaffMember[] }>('/auth/staff');
  return (res.staff ?? []).filter((s) => s.is_active);
}

export default function ServiceManager({ currentUserId }: Props) {
  const qc = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // No organisation arguments: the server takes them from the token. See
  // `listAppointmentServices` for why asking the client to name its own organisation was
  // the bug.
  const { data: services = [], isLoading } = useQuery({
    queryKey: ['appointmentServices', 'own', 'all'],
    queryFn: () => listAppointmentServices(undefined, undefined, { includeInactive: true }),
  });

  const { data: staff = [] } = useQuery({
    queryKey: ['orgStaff'],
    queryFn: listStaff,
  });

  const invalidate = () => {
    setError(null);
    qc.invalidateQueries({ queryKey: ['appointmentServices'] });
    qc.invalidateQueries({ queryKey: ['appointmentSlots'] });
  };

  const retire = useMutation({
    mutationFn: (service: AppointmentService) =>
      updateAppointmentService({ serviceId: service.id, isActive: !service.isActive }),
    onSuccess: (r) => (r.success ? invalidate() : setError(r.message)),
    onError: (e: Error) => setError(e.message),
  });

  return (
    <div className="space-y-4">
      {error && (
        <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </p>
      )}

      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-semibold text-zinc-900 dark:text-white">Services</h2>
          <p className="text-xs text-zinc-500">
            What can be booked, how long it takes, and who provides it.
          </p>
        </div>
        <Button onClick={() => setShowForm((v) => !v)}>
          <Plus className="size-4" /> New service
        </Button>
      </div>

      {showForm && (
        <NewServiceForm
          onDone={() => {
            setShowForm(false);
            invalidate();
          }}
          onError={setError}
        />
      )}

      {isLoading ? (
        <p className="text-sm text-zinc-500">Loading…</p>
      ) : services.length === 0 ? (
        <p className="rounded-md border border-dashed border-zinc-300 px-3 py-8 text-center text-sm text-zinc-500 dark:border-zinc-700">
          Nothing is bookable yet. A service needs a name, a length, and at least one
          person to provide it, with hours set.
        </p>
      ) : (
        <ul className="divide-y divide-zinc-200 rounded-md border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
          {services.map((service) => {
            const open = expanded === service.id;
            const active = service.providers.filter((p) => p.isActive);
            return (
              <li key={service.id}>
                <div className="flex items-center gap-3 px-3 py-3">
                  <button
                    type="button"
                    onClick={() => setExpanded(open ? null : service.id)}
                    className="text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                    aria-label={open ? 'Collapse' : 'Expand'}
                  >
                    {open ? (
                      <ChevronDown className="size-4" />
                    ) : (
                      <ChevronRight className="size-4" />
                    )}
                  </button>

                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-zinc-900 dark:text-white">
                      {service.name}
                      {!service.isActive && (
                        <span className="ml-2 text-xs font-normal text-zinc-500">retired</span>
                      )}
                    </p>
                    <p className="truncate text-xs text-zinc-500">
                      {service.durationMinutes} min
                      {service.bufferMinutes > 0 && ` +${service.bufferMinutes} buffer`}
                      {' · '}
                      {active.length === 0
                        ? 'nobody assigned'
                        : `${active.length} provider${active.length === 1 ? '' : 's'}`}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    {/* Incomplete first, because it is the one that stops the service
                        working. A service with no provider — or whose providers have
                        declared no hours — offers no times, so it never appears in the
                        booking search at all. That silent absence is what made this look
                        like a broken search rather than an unfinished service. */}
                    {service.isActive && !canBeBooked(service) && (
                      <Badge color="red">Cannot be booked</Badge>
                    )}
                    {/* The two flags that decide which half of §18 applies. */}
                    {service.requiresSecurityClearance ? (
                      <Badge color="amber">Gate</Badge>
                    ) : (
                      <Badge color="zinc">No gate</Badge>
                    )}
                    {service.isSelfBookable && <Badge color="green">Self-bookable</Badge>}
                  </div>

                  <button
                    type="button"
                    onClick={() => retire.mutate(service)}
                    className="shrink-0 rounded px-2 py-1 text-xs text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                  >
                    {service.isActive ? 'Retire' : 'Restore'}
                  </button>
                </div>

                {open && (
                  <div className="space-y-5 border-t border-zinc-200 bg-zinc-50 px-4 py-4 dark:border-zinc-800 dark:bg-zinc-900/40">
                    {service.isActive && !canBeBooked(service) && (
                      <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/30 dark:text-red-300">
                        {active.length === 0
                          ? 'Nobody is assigned to this service, so it offers no times and nobody can find it. Assign somebody below.'
                          : 'Nobody assigned to this service has any hours set, so it offers no times. Set a week below.'}
                      </p>
                    )}

                    <ProviderList
                      service={service}
                      staff={staff}
                      onChanged={invalidate}
                      onError={setError}
                    />

                    {active.length > 0 && (
                      <div className="border-t border-zinc-200 pt-4 dark:border-zinc-800">
                        <AvailabilityEditor
                          providerId={active[0].providerId}
                          providerName={active[0].providerName ?? 'This provider'}
                          editingSomeoneElse={active[0].providerId !== currentUserId}
                        />
                        {active.length > 1 && (
                          <p className="mt-3 text-xs text-zinc-500">
                            Showing {active[0].providerName ?? 'the first provider'}&apos;s
                            hours. Hours belong to a person, not to a service, so each
                            provider&apos;s week is edited from the service they appear under —
                            or by themselves, under Diary.
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function ProviderList({
  service,
  staff,
  onChanged,
  onError,
}: {
  service: AppointmentService;
  staff: StaffMember[];
  onChanged: () => void;
  onError: (m: string) => void;
}) {
  const [adding, setAdding] = useState('');

  const assign = useMutation({
    mutationFn: (providerId: string) => assignServiceProvider(service.id, providerId),
    onSuccess: (r) => {
      if (!r.success) return onError(r.message);
      setAdding('');
      onChanged();
    },
    onError: (e: Error) => onError(e.message),
  });

  const remove = useMutation({
    mutationFn: (providerId: string) => removeServiceProvider(service.id, providerId),
    onSuccess: (r) => (r.success ? onChanged() : onError(r.message)),
    onError: (e: Error) => onError(e.message),
  });

  const active = service.providers.filter((p) => p.isActive);
  const assignedIds = new Set(active.map((p) => p.providerId));

  return (
    <div>
      {/* Not "who can be booked" — which reads as the patients — and not "who can book",
          which reads as whoever uses the diary. These are the people whose time is
          reserved, so they are named for what they do. */}
      <h3 className="text-sm font-medium text-zinc-900 dark:text-white">
        Who provides this service
      </h3>

      {active.length === 0 ? (
        <p className="mt-1 text-xs text-zinc-500">
          Nobody yet, so this service offers no times at all.
        </p>
      ) : (
        <ul className="mt-2 flex flex-wrap gap-1.5">
          {active.map((p) => (
            <li
              key={p.providerId}
              className="flex items-center gap-1.5 rounded-full border border-zinc-300 bg-white px-2.5 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-900"
            >
              {p.providerName ?? p.providerId.slice(0, 8)}
              <button
                type="button"
                onClick={() => remove.mutate(p.providerId)}
                className="text-zinc-400 hover:text-red-600"
                aria-label={`Remove ${p.providerName ?? 'this provider'}`}
              >
                <X className="size-3" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-3 flex items-center gap-2">
        <select
          value={adding}
          onChange={(e) => setAdding(e.target.value)}
          className="rounded-md border border-zinc-300 px-2 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-900"
        >
          <option value="">Add somebody…</option>
          {staff
            .filter((s) => !assignedIds.has(s.id))
            .map((s) => (
              <option key={s.id} value={s.id}>
                {s.first_name} {s.last_name}
                {s.designation ? ` — ${s.designation}` : ''}
              </option>
            ))}
        </select>
        <Button plain onClick={() => assign.mutate(adding)} disabled={!adding || assign.isPending}>
          <UserPlus className="size-4" /> Assign
        </Button>
      </div>

      {/* Removing somebody does not touch what is already booked with them. Stated here
          because the opposite would be a destructive surprise. */}
      <p className="mt-2 text-xs text-zinc-500">
        Removing somebody stops them being offered. Appointments already booked with them
        are left as they are.
      </p>
    </div>
  );
}

function NewServiceForm({
  onDone,
  onError,
}: {
  onDone: () => void;
  onError: (m: string) => void;
}) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [duration, setDuration] = useState(30);
  const [buffer, setBuffer] = useState(0);
  const [needsClearance, setNeedsClearance] = useState(true);
  const [needsConfirmation, setNeedsConfirmation] = useState(true);
  const [selfBookable, setSelfBookable] = useState(false);
  const [minNotice, setMinNotice] = useState<number | ''>('');

  const create = useMutation({
    mutationFn: () =>
      createAppointmentService({
        // The organisation is the caller's own, from the token.
        name: name.trim(),
        description: description.trim() || undefined,
        durationMinutes: duration,
        bufferMinutes: buffer || undefined,
        requiresSecurityClearance: needsClearance,
        requiresVisitorConfirmation: needsConfirmation,
        isSelfBookable: selfBookable,
        minNoticeHours: minNotice === '' ? undefined : Number(minNotice),
      }),
    onSuccess: (r) => (r.success ? onDone() : onError(r.message)),
    onError: (e: Error) => onError(e.message),
  });

  return (
    <div className="space-y-3 rounded-md border border-zinc-200 p-4 dark:border-zinc-800">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-zinc-500">Name</span>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Dental cleaning"
            className="w-full rounded-md border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-zinc-500">Description</span>
          <input
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Scale and polish"
            className="w-full rounded-md border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
          />
        </label>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-zinc-500">Minutes</span>
          <input
            type="number"
            min={5}
            step={5}
            value={duration}
            onChange={(e) => setDuration(Number(e.target.value))}
            className="w-full rounded-md border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-zinc-500">
            Buffer after
          </span>
          <input
            type="number"
            min={0}
            step={5}
            value={buffer}
            onChange={(e) => setBuffer(Number(e.target.value))}
            className="w-full rounded-md border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-zinc-500">
            Notice (hours)
          </span>
          <input
            type="number"
            min={0}
            value={minNotice}
            placeholder="org default"
            onChange={(e) => setMinNotice(e.target.value === '' ? '' : Number(e.target.value))}
            className="w-full rounded-md border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
          />
        </label>
      </div>

      <div className="space-y-2 pt-1">
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            checked={needsClearance}
            onChange={(e) => setNeedsClearance(e.target.checked)}
            className="mt-0.5"
          />
          <span>
            Arrives on site
            <span className="block text-xs text-zinc-500">
              Goes through the approval chain and gets a gate QR code. Turn it off for a
              phone or video consultation — otherwise it waits for a clearance nobody is
              going to give.
            </span>
          </span>
        </label>

        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            checked={needsConfirmation}
            onChange={(e) => setNeedsConfirmation(e.target.checked)}
            className="mt-0.5"
          />
          <span>
            The person booked must confirm
            <span className="block text-xs text-zinc-500">
              They are asked to agree to the time. Only possible for somebody with an
              account or an email address.
            </span>
          </span>
        </label>

        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            checked={selfBookable}
            onChange={(e) => setSelfBookable(e.target.checked)}
            className="mt-0.5"
          />
          <span>
            People can book this themselves
            <span className="block text-xs text-zinc-500">
              It appears in their app and they choose a free time. Their booking counts as
              their agreement, so nobody is asked to confirm it.
            </span>
          </span>
        </label>
      </div>

      <div className="flex justify-end gap-2 pt-1">
        <Button
          onClick={() => create.mutate()}
          disabled={!name.trim() || duration <= 0 || create.isPending}
        >
          {create.isPending ? <Loader2 className="size-4 animate-spin" /> : null}
          Create
        </Button>
      </div>
    </div>
  );
}
