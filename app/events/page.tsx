'use client';

/**
 * Events and tickets (§19).
 *
 * ---------------------------------------------------------------------------
 * Why this is not the Appointments screen
 * ---------------------------------------------------------------------------
 *
 * An appointment reserves **one provider's time**, generated from that person's weekly
 * hours, with an exclusion constraint forbidding two people the same slot. A ticket takes
 * **one unit from a pool**: two hundred seats, no provider, one fixed start every holder
 * shares. Reservations and table bookings are the same shape as tickets, which is why they
 * are one feature rather than three.
 *
 * What they share is only the end of the journey — a code scanned at a gate — which is why
 * tickets appear in the phone's Bookings list beside appointments while being managed here.
 *
 * ---------------------------------------------------------------------------
 * Four tabs, by who is asking
 * ---------------------------------------------------------------------------
 *
 * | tab | answers | who sees it |
 * |---|---|---|
 * | What's on | what can I go to | everyone |
 * | My tickets | what have I bought | everyone |
 * | Our events | what are we selling, and how is it going | staff |
 * | Door | may this person come in | staff |
 *
 * Staff see the buying tabs too. They are people with evenings, and hiding a listing from
 * somebody because they happen to be signed in as a receptionist would be absurd — the
 * purchase itself is refused for a staff token, with a plain explanation, because the
 * wallet being debited has to belong to a person rather than to their employer.
 */

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CalendarDays,
  DoorOpen,
  Eye,
  EyeOff,
  Loader2,
  Plus,
  Search,
  Ticket as TicketIcon,
  UsersRound,
  TrendingUp,
} from 'lucide-react';
import { ApplicationLayout } from '../components/application-layout';
import { Heading } from '../components/heading';
import { Button } from '../components/button';
import { Badge } from '../components/badge';
import { Input } from '../components/input';
import { isAuthenticated } from '@/lib/api';
import { loadUserInfo, isAdministrator, UserInfo } from '@/lib/roles';
import { createLayoutUserInfo } from '@/lib/layout-utils';
import {
  formatEventWhen,
  formatKes,
  getEventSales,
  getOrganizationFeatures,
  listEvents,
  listMyTickets,
  setEventPublished,
  tierUnavailableReason,
  TicketingEvent,
} from '@/lib/ticketing-api';
import CreateEventDialog from './components/CreateEventDialog';
import BuyTicketsDialog from './components/BuyTicketsDialog';
import DoorScanner from './components/DoorScanner';
import DoorStaffDialog from './components/DoorStaffDialog';
import ManageTiersDialog from './components/ManageTiersDialog';

type Tab = 'whats-on' | 'my-tickets' | 'ours' | 'door';

/**
 * Events are read fresh on every mount.
 *
 * The same reasoning as the session and appointment lists: a restored "12 left" for a tier
 * that sold out an hour ago is not stale data, it is wrong information that looks exactly
 * as authoritative as a fresh fetch — and somebody clicks Pay on it.
 */
const LIVE = {
  refetchOnMount: 'always',
  staleTime: 0,
  refetchInterval: 60_000,
} as const;

export default function EventsPage() {
  const router = useRouter();
  const qc = useQueryClient();
  const [userInfo, setUserInfo] = useState<UserInfo | null>(null);
  const [tab, setTab] = useState<Tab>('whats-on');
  const [search, setSearch] = useState('');
  const [creating, setCreating] = useState(false);
  const [buying, setBuying] = useState<TicketingEvent | null>(null);
  const [staffing, setStaffing] = useState<TicketingEvent | null>(null);
  const [pricing, setPricing] = useState<TicketingEvent | null>(null);

  useEffect(() => {
    if (!isAuthenticated()) {
      router.push('/login');
      return;
    }
    const info = loadUserInfo();
    if (!info) {
      router.push('/login');
      return;
    }
    setUserInfo(info);
  }, [router]);

  const isPersonal = userInfo?.accountType === 'Personal';
  const isStaff = !!userInfo && !isPersonal;
  const isAdmin = !!userInfo && isAdministrator(userInfo.userRole);

  /** Published events from everybody, for the browse tab. */
  const { data: onSale = [], isLoading: loadingOnSale } = useQuery({
    queryKey: ['events', 'public', search],
    queryFn: () => listEvents({ query: search || undefined }),
    enabled: !!userInfo,
    ...LIVE,
  });

  /** This organisation's own, drafts included. */
  const { data: ours = [], isLoading: loadingOurs } = useQuery({
    queryKey: ['events', 'ours'],
    queryFn: () => listEvents({ includeDrafts: true, includePast: true }),
    enabled: isStaff && tab === 'ours',
    ...LIVE,
  });

  const { data: myTickets = [], isLoading: loadingTickets } = useQuery({
    queryKey: ['my-tickets'],
    queryFn: () => listMyTickets(true),
    enabled: !!userInfo && tab === 'my-tickets',
    ...LIVE,
  });

  /**
   * Whether this organisation has ticketing switched on.
   *
   * Asked so the staff tabs can say *why* they are empty. `createEvent` refuses with
   * "Ticketing is switched off for this organisation" and that message used to point at a
   * settings screen that did not exist; now it does, and this links to it.
   */
  const { data: features } = useQuery({
    queryKey: ['org-features'],
    queryFn: getOrganizationFeatures,
    enabled: isStaff,
    staleTime: 30_000,
  });

  const publish = useMutation({
    mutationFn: ({ id, published }: { id: string; published: boolean }) =>
      setEventPublished(id, published),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['events'] }),
  });

  if (!userInfo) {
    return (
      <div className="flex h-screen items-center justify-center">
        <p className="text-sm text-zinc-500">Loading…</p>
      </div>
    );
  }

  const ticketingOff = isStaff && features && !features.enableEventTicketing;

  return (
    <ApplicationLayout
      userInfo={createLayoutUserInfo(userInfo)}
      onLogout={() => {
        localStorage.clear();
        router.push('/login');
      }}
    >
      <div className="mx-auto max-w-5xl px-4 py-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <Heading>Events</Heading>
            <p className="mt-1 text-sm text-zinc-500">
              Tickets for a time everybody shares. Time with one person is under
              Appointments.
            </p>
          </div>

          {isAdmin && tab === 'ours' && (
            <Button onClick={() => setCreating(true)} disabled={!!ticketingOff}>
              <Plus className="size-4" /> New event
            </Button>
          )}
        </div>

        <nav className="mb-5 flex gap-1 border-b border-zinc-200 dark:border-zinc-800">
          <TabButton active={tab === 'whats-on'} onClick={() => setTab('whats-on')}>
            <CalendarDays className="size-4" /> What&apos;s on
          </TabButton>
          <TabButton active={tab === 'my-tickets'} onClick={() => setTab('my-tickets')}>
            <TicketIcon className="size-4" /> My tickets
          </TabButton>
          {isStaff && (
            <TabButton active={tab === 'ours'} onClick={() => setTab('ours')}>
              <TrendingUp className="size-4" /> Our events
            </TabButton>
          )}
          {isStaff && (
            <TabButton active={tab === 'door'} onClick={() => setTab('door')}>
              <DoorOpen className="size-4" /> Door
            </TabButton>
          )}
        </nav>

        {ticketingOff && tab !== 'whats-on' && tab !== 'my-tickets' && (
          <div className="mb-5 rounded-lg bg-amber-50 p-4 text-sm text-amber-900 ring-1 ring-amber-200 dark:bg-amber-950/30 dark:text-amber-100 dark:ring-amber-800">
            Ticketing is switched off for your organisation.{' '}
            {isAdmin ? (
              <>
                Turn it on under{' '}
                <button
                  type="button"
                  className="font-semibold underline"
                  onClick={() => router.push('/settings')}
                >
                  Settings → Organisation features
                </button>
                .
              </>
            ) : (
              'An administrator can turn it on in Settings.'
            )}
          </div>
        )}

        {tab === 'whats-on' && (
          <>
            <div className="mb-4 flex items-center gap-2">
              <Search className="size-4 text-zinc-400" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search events and venues"
              />
            </div>

            {loadingOnSale ? (
              <p className="py-8 text-center text-sm text-zinc-500">Loading…</p>
            ) : onSale.length === 0 ? (
              <Empty
                title={search ? 'Nothing matches that' : 'Nothing on sale yet'}
                line="Events appear here once an organisation publishes one with tickets on sale."
              />
            ) : (
              <div className="space-y-3">
                {onSale.map((event) => (
                  <EventCard
                    key={event.id}
                    event={event}
                    action={
                      isPersonal ? (
                        <Button onClick={() => setBuying(event)}>Get tickets</Button>
                      ) : (
                        <span className="text-xs text-zinc-500">
                          Buy from your personal account
                        </span>
                      )
                    }
                  />
                ))}
              </div>
            )}
          </>
        )}

        {tab === 'my-tickets' && (
          <>
            {loadingTickets ? (
              <p className="py-8 text-center text-sm text-zinc-500">Loading…</p>
            ) : myTickets.length === 0 ? (
              <Empty
                title="No tickets yet"
                line="Anything you buy appears here, and on your phone with a code for the door."
              />
            ) : (
              <div className="space-y-3">
                {myTickets.map((ticket) => (
                  <div
                    key={ticket.id}
                    className="rounded-lg border border-zinc-200 p-4 dark:border-zinc-700"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="font-medium text-zinc-900 dark:text-white">
                          {ticket.eventTitle}
                        </p>
                        <p className="text-sm text-zinc-500">
                          {formatEventWhen(ticket.eventStartsAt)}
                          {ticket.venueName ? ` · ${ticket.venueName}` : ''}
                        </p>
                        <p className="mt-1 text-sm text-zinc-500">
                          {ticket.ticketTypeName}
                          {ticket.holderName ? ` · ${ticket.holderName}` : ''} ·{' '}
                          {formatKes(ticket.priceKes)}
                        </p>
                      </div>
                      <Badge color={ticket.status === 'valid' ? 'green' : 'zinc'}>
                        {ticket.status === 'used' && ticket.checkedInAt
                          ? `Used ${new Date(ticket.checkedInAt).toLocaleTimeString('en-KE', { hour12: true,
                              hour: '2-digit',
                              minute: '2-digit',
                            })}`
                          : ticket.status}
                      </Badge>
                    </div>

                    {/* The code in plain text rather than a QR image.
                        A door reader scans the phone; this screen exists so a code can be
                        read out or typed in when a scanner jams, which is the only thing a
                        desktop is better at here. */}
                    <p className="mt-3 font-mono text-xs break-all text-zinc-400">
                      {ticket.qrCodeToken}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {tab === 'ours' && isStaff && (
          <>
            {loadingOurs ? (
              <p className="py-8 text-center text-sm text-zinc-500">Loading…</p>
            ) : ours.length === 0 ? (
              <Empty
                title="No events yet"
                line={
                  isAdmin
                    ? 'Create one, add at least one ticket type, then publish it.'
                    : 'Your administrator has not created any.'
                }
              />
            ) : (
              <div className="space-y-3">
                {ours.map((event) => (
                  <OurEventCard
                    key={event.id}
                    event={event}
                    canPublish={isAdmin}
                    publishing={publish.isPending}
                    canSeeSales={isAdmin}
                    onManageDoor={isAdmin ? () => setStaffing(event) : undefined}
                    onManageTiers={() => setPricing(event)}
                    onTogglePublished={() =>
                      publish.mutate({
                        id: event.id,
                        published: event.status !== 'published',
                      })
                    }
                  />
                ))}
              </div>
            )}
          </>
        )}

        {tab === 'door' && isStaff && <DoorScanner />}
      </div>

      <CreateEventDialog open={creating} onClose={() => setCreating(false)} />
      <BuyTicketsDialog event={buying} onClose={() => setBuying(null)} />
      <DoorStaffDialog
        eventId={staffing?.id ?? null}
        eventTitle={staffing?.title ?? ''}
        onClose={() => setStaffing(null)}
      />
      <ManageTiersDialog event={pricing} onClose={() => setPricing(null)} />
    </ApplicationLayout>
  );
}

function TabButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={[
        '-mb-px flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm font-medium transition',
        active
          ? 'border-blue-600 text-blue-700 dark:border-blue-400 dark:text-blue-300'
          : 'border-transparent text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200',
      ].join(' ')}
    >
      {children}
    </button>
  );
}

function EventCard({
  event,
  action,
}: {
  event: TicketingEvent;
  action?: React.ReactNode;
}) {
  const cheapest = event.lowestPriceKes;
  const soldOut = event.ticketTypes.length > 0 && event.ticketTypes.every((t) => !t.onSale);

  return (
    <div className="flex flex-wrap items-start justify-between gap-4 rounded-lg border border-zinc-200 p-4 dark:border-zinc-700">
      <div className="min-w-0 flex-1">
        <p className="font-medium text-zinc-900 dark:text-white">{event.title}</p>
        <p className="text-sm text-zinc-500">
          {formatEventWhen(event.startsAt)}
          {event.venueName ? ` · ${event.venueName}` : ''}
          {event.organizationName ? ` · ${event.organizationName}` : ''}
        </p>
        {event.description && (
          <p className="mt-1 line-clamp-2 text-sm text-zinc-500">{event.description}</p>
        )}
        <p className="mt-1 text-sm">
          {soldOut ? (
            <span className="text-zinc-500">Sold out</span>
          ) : cheapest ? (
            <span className="font-medium text-zinc-900 dark:text-white">
              From {formatKes(cheapest)}
            </span>
          ) : (
            <span className="text-zinc-500">No tickets on sale</span>
          )}
        </p>
      </div>
      {!soldOut && action}
    </div>
  );
}

/** The organiser's row: the tiers, how they are selling, and the publish switch. */
function OurEventCard({
  event,
  canPublish,
  canSeeSales,
  publishing,
  onTogglePublished,
  onManageDoor,
  onManageTiers,
}: {
  event: TicketingEvent;
  canPublish: boolean;
  /**
   * Whether to offer the takings at all.
   *
   * False for staff who are not administrators, including anybody put on a door. The
   * server refuses `eventSales` to them regardless; hiding the control as well means they
   * meet a screen that makes sense rather than a button that errors. What a door person
   * needs — how many sold, how many in — is already on their own door screen, without the
   * money beside it.
   */
  canSeeSales: boolean;
  publishing: boolean;
  onTogglePublished: () => void;
  /** Absent for staff who are not administrators — they may look, not staff a door. */
  onManageDoor?: () => void;
  /**
   * Opens the tier editor.
   *
   * Offered to any staff member, matching `createTicketType` on the server: pricing is
   * day-to-day work for whoever runs the event, unlike creating or publishing it.
   */
  onManageTiers: () => void;
}) {
  const [showSales, setShowSales] = useState(false);

  const { data: sales } = useQuery({
    queryKey: ['event-sales', event.id],
    queryFn: () => getEventSales(event.id),
    enabled: showSales && canSeeSales,
    staleTime: 15_000,
  });

  const hasTiers = event.ticketTypes.length > 0;

  return (
    <div className="rounded-lg border border-zinc-200 p-4 dark:border-zinc-700">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <p className="font-medium text-zinc-900 dark:text-white">{event.title}</p>
            <Badge
              color={
                event.status === 'published'
                  ? 'green'
                  : event.status === 'draft'
                    ? 'amber'
                    : 'zinc'
              }
            >
              {event.status}
            </Badge>
            {event.requiresSecurityClearance && <Badge color="blue">Our premises</Badge>}
          </div>
          <p className="text-sm text-zinc-500">
            {formatEventWhen(event.startsAt)}
            {event.venueName ? ` · ${event.venueName}` : ''}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {canSeeSales && (
            <Button plain onClick={() => setShowSales((v) => !v)}>
              {showSales ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              Sales
            </Button>
          )}
          <Button plain onClick={onManageTiers}>
            <TicketIcon className="size-4" />
            Tiers
          </Button>
          {onManageDoor && (
            <Button plain onClick={onManageDoor}>
              <UsersRound className="size-4" />
              Door
            </Button>
          )}
          {canPublish && (
            <Button
              outline
              disabled={publishing || (!hasTiers && event.status !== 'published')}
              onClick={onTogglePublished}
              title={
                !hasTiers && event.status !== 'published'
                  ? 'Add a ticket type first — there is nothing to sell'
                  : undefined
              }
            >
              {publishing && <Loader2 className="size-4 animate-spin" />}
              {event.status === 'published' ? 'Unpublish' : 'Publish'}
            </Button>
          )}
        </div>
      </div>

      {hasTiers ? (
        <div className="mt-3 space-y-1">
          {event.ticketTypes.map((tier) => {
            const reason = tierUnavailableReason(tier);
            return (
              <div
                key={tier.id}
                className="flex items-center justify-between gap-4 text-sm"
              >
                <span className="text-zinc-700 dark:text-zinc-200">
                  {tier.name}{' '}
                  <span className="text-zinc-400">
                    · {tier.quantitySold}/{tier.quantityTotal} sold
                    {reason ? ` · ${reason}` : ''}
                  </span>
                </span>
                <span className="font-medium text-zinc-900 dark:text-white">
                  {formatKes(tier.priceKes)}
                </span>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="mt-3 text-sm text-amber-700 dark:text-amber-300">
          No tiers yet — nothing can be sold and it cannot be published. Add one under
          Tiers.
        </p>
      )}

      {showSales && sales && (
        <dl className="mt-4 grid grid-cols-2 gap-3 rounded-md bg-zinc-50 p-3 text-sm sm:grid-cols-4 dark:bg-zinc-800/60">
          <Stat label="Sold" value={`${sales.ticketsSold}/${sales.capacity}`} />
          <Stat label="Came in" value={String(sales.admitted)} />
          <Stat label="Taken" value={formatKes(sales.grossKes)} />
          {/* What was *charged*, summed from the orders. Each order carries the rate it was
              sold at, so changing the platform rate tomorrow cannot rewrite this. */}
          <Stat label="You receive" value={formatKes(sales.netKes)} strong />
        </dl>
      )}
    </div>
  );
}

function Stat({
  label,
  value,
  strong,
}: {
  label: string;
  value: string;
  strong?: boolean;
}) {
  return (
    <div>
      <dt className="text-xs text-zinc-500">{label}</dt>
      <dd
        className={[
          'mt-0.5',
          strong ? 'font-semibold text-zinc-900 dark:text-white' : 'text-zinc-700 dark:text-zinc-200',
        ].join(' ')}
      >
        {value}
      </dd>
    </div>
  );
}

function Empty({ title, line }: { title: string; line: string }) {
  return (
    <div className="rounded-lg border border-dashed border-zinc-300 py-12 text-center dark:border-zinc-700">
      <TicketIcon className="mx-auto size-8 text-zinc-400" />
      <p className="mt-3 text-sm font-medium text-zinc-900 dark:text-white">{title}</p>
      <p className="mt-1 text-sm text-zinc-500">{line}</p>
    </div>
  );
}
