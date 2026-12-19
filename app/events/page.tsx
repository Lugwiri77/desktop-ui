'use client'

/**
 * Events and tickets (§19).
 *
 * Not the Appointments screen: an appointment reserves one provider's time; a ticket takes
 * one unit from a pool everyone shares (two hundred seats, one start time). They meet only
 * at the end, as a code scanned at a gate.
 *
 *   What's on    what can I go to              everyone
 *   My tickets   what have I bought            everyone
 *   Our events   what are we selling, and how  staff
 *   Door         may this person come in       staff
 *
 * Staff see the buying tabs too, but the purchase is refused for a staff token (with an
 * explanation), because the wallet debited must belong to a person, not their employer.
 */

import { useState } from 'react'
import Link from 'next/link'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { EyeIcon, EyeSlashIcon, MagnifyingGlassIcon, PlusIcon, TicketIcon, UserGroupIcon } from '@heroicons/react/16/solid'
import { TicketIcon as TicketLarge } from '@heroicons/react/24/outline'
import { isAdministrator } from '@/lib/roles'
import {
  formatEventWhen,
  formatKes,
  getEventSales,
  getOrganizationFeatures,
  listEvents,
  listMyTickets,
  setEventPublished,
  cancelEvent,
  tierUnavailableReason,
  TicketingEvent,
} from '@/lib/ticketing-api'
import { Badge } from '../components/badge'
import { Button } from '../components/button'
import { Input, InputGroup } from '../components/input'
import { Dialog, DialogActions, DialogBody, DialogDescription, DialogTitle } from '../components/dialog'
import { toast } from 'sonner'
import { DesktopPage } from '../components/desktop-page'
import { EmptyState, LoadingRows, Notice, PageHeader, Tabs } from '../components/kastaem-kit'
import CreateEventDialog from './components/CreateEventDialog'
import BuyTicketsDialog from './components/BuyTicketsDialog'
import DoorScanner from './components/DoorScanner'
import DoorStaffDialog from './components/DoorStaffDialog'
import ManageTiersDialog from './components/ManageTiersDialog'
import { PromoCodesPanel } from '../components/promo-codes'

type Tab = 'whats-on' | 'my-tickets' | 'ours' | 'door' | 'codes'

/**
 * Read fresh on every mount: a restored "12 left" for a tier that sold out an hour ago is
 * wrong information that looks as authoritative as a fresh fetch, and someone pays on it.
 */
const LIVE = { refetchOnMount: 'always', staleTime: 0, refetchInterval: 60_000 } as const

export default function EventsPage() {
  return <DesktopPage>{(user) => <Events isPersonal={user.accountType === 'Personal'} isAdmin={isAdministrator(user.userRole)} />}</DesktopPage>
}

function Events({ isPersonal, isAdmin }: { isPersonal: boolean; isAdmin: boolean }) {
  const qc = useQueryClient()
  const isStaff = !isPersonal
  const [tab, setTab] = useState<Tab>('whats-on')
  const [search, setSearch] = useState('')
  const [creating, setCreating] = useState(false)
  const [buying, setBuying] = useState<TicketingEvent | null>(null)
  const [staffing, setStaffing] = useState<TicketingEvent | null>(null)
  const [pricing, setPricing] = useState<TicketingEvent | null>(null)

  const { data: onSale = [], isLoading: loadingOnSale } = useQuery({
    queryKey: ['events', 'public', search],
    queryFn: () => listEvents({ query: search || undefined }),
    ...LIVE,
  })
  const { data: ours = [], isLoading: loadingOurs } = useQuery({
    queryKey: ['events', 'ours'],
    queryFn: () => listEvents({ includeDrafts: true, includePast: true }),
    enabled: isStaff && (tab === 'ours' || tab === 'codes'),
    ...LIVE,
  })
  const { data: myTickets = [], isLoading: loadingTickets } = useQuery({
    queryKey: ['my-tickets'],
    queryFn: () => listMyTickets(true),
    enabled: tab === 'my-tickets',
    ...LIVE,
  })
  // Asked so the staff tabs can say why they're empty, and link to the switch
  const { data: features } = useQuery({ queryKey: ['org-features'], queryFn: getOrganizationFeatures, enabled: isStaff, staleTime: 30_000 })

  const publish = useMutation({
    mutationFn: ({ id, published }: { id: string; published: boolean }) => setEventPublished(id, published),
    onSuccess: (r) => {
      if (!r.success) toast.error(r.message)
      qc.invalidateQueries({ queryKey: ['events'] })
    },
    onError: (e: Error) => toast.error(e.message),
  })
  const [cancelling, setCancelling] = useState<TicketingEvent | null>(null)

  const ticketingOff = isStaff && features && !features.enableEventTicketing

  return (
      <div className="space-y-6">
        <PageHeader
            title="Events"
            description="Tickets for a time everyone shares. Time with one person is under Appointments."
            actions={
                isAdmin &&
                tab === 'ours' && (
                    <Button className="btn-primary" onClick={() => setCreating(true)} disabled={!!ticketingOff}>
                      <PlusIcon data-slot="icon" className="size-4" />
                      New event
                    </Button>
                )
            }
        />

        <Tabs<Tab>
            value={tab}
            onChange={setTab}
            tabs={[
              { id: 'whats-on', label: 'What’s on' },
              { id: 'my-tickets', label: 'My tickets' },
              ...(isStaff ? ([{ id: 'ours', label: 'Our events' }, { id: 'door', label: 'Door' }] as const) : []),
              ...(isAdmin ? ([{ id: 'codes', label: 'Promo codes' }] as const) : []),
            ]}
        />

        {ticketingOff && (tab === 'ours' || tab === 'door' || tab === 'codes') && (
            <Notice tone="attention">
              Ticketing is switched off for your organisation.{' '}
              {isAdmin ? (
                  <>
                    Turn it on in{' '}
                    <Link href="/settings" className="font-semibold underline">
                      Settings → Organisation features
                    </Link>
                    .
                  </>
              ) : (
                  'An administrator can turn it on in Settings.'
              )}
            </Notice>
        )}

        {tab === 'codes' && isAdmin && !ticketingOff && (
            <PromoCodesPanel service="event_ticket" targetLabel="event" targets={ours.map((e) => ({ id: e.id, title: e.title }))} />
        )}

        {tab === 'whats-on' && (
            <div className="space-y-4">
              <InputGroup>
                <MagnifyingGlassIcon data-slot="icon" className="size-4" />
                <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search events and venues" aria-label="Search events" className="max-w-md" />
              </InputGroup>
              {loadingOnSale ? (
                  <LoadingRows />
              ) : onSale.length === 0 ? (
                  <Empty title={search ? 'Nothing matches that' : 'Nothing on sale yet'} text="Events appear here once an organisation publishes one with tickets on sale." />
              ) : (
                  <ul className="space-y-3">
                    {onSale.map((event) => (
                        <EventCard
                            key={event.id}
                            event={event}
                            action={
                              isPersonal ? (
                                  <Button className="btn-primary" onClick={() => setBuying(event)}>
                                    Get tickets
                                  </Button>
                              ) : (
                                  <span className="text-xs text-ink-faint">Buy from your personal account</span>
                              )
                            }
                        />
                    ))}
                  </ul>
              )}
            </div>
        )}

        {tab === 'my-tickets' &&
            (loadingTickets ? (
                <LoadingRows />
            ) : myTickets.length === 0 ? (
                <Empty title="No tickets yet" text="Anything you buy appears here, and on your phone with a code for the door." />
            ) : (
                <ul className="space-y-3">
                  {myTickets.map((t) => (
                      <li key={t.id} className="card p-4">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <p className="font-medium text-ink">{t.eventTitle}</p>
                            <p className="text-sm text-ink-muted">
                              {formatEventWhen(t.eventStartsAt)}
                              {t.venueName ? ` · ${t.venueName}` : ''}
                            </p>
                            <p className="mt-1 text-sm text-ink-muted">
                              {t.ticketTypeName}
                              {t.holderName ? ` · ${t.holderName}` : ''} · {formatKes(t.priceKes)}
                            </p>
                          </div>
                          <Badge color={t.status === 'valid' ? 'green' : 'zinc'}>
                            {t.status === 'used' && t.checkedInAt
                                ? `Used ${new Date(t.checkedInAt).toLocaleTimeString('en-KE', { hour: 'numeric', minute: '2-digit' })}`
                                : t.status}
                          </Badge>
                        </div>
                        {/* The code as text: a door reader scans the phone; this is for reading out
                    or typing in when a scanner jams */}
                        <p className="mt-3 font-mono text-xs break-all text-ink-faint">{t.qrCodeToken}</p>
                      </li>
                  ))}
                </ul>
            ))}

        {tab === 'ours' &&
            isStaff &&
            (loadingOurs ? (
                <LoadingRows />
            ) : ours.length === 0 ? (
                <Empty
                    title="No events yet"
                    text={isAdmin ? 'Create one, add at least one ticket type, then publish it.' : 'Your administrator hasn’t created any.'}
                />
            ) : (
                <ul className="space-y-3">
                  {ours.map((event) => (
                      <OurEventCard
                          key={event.id}
                          event={event}
                          canPublish={isAdmin}
                          canSeeSales={isAdmin}
                          publishing={publish.isPending}
                          onManageDoor={isAdmin ? () => setStaffing(event) : undefined}
                          onManageTiers={() => setPricing(event)}
                          onTogglePublished={() => publish.mutate({ id: event.id, published: event.status !== 'published' })}
                          onCancel={isAdmin && event.status !== 'cancelled' && new Date(event.startsAt) > new Date() ? () => setCancelling(event) : undefined}
                      />
                  ))}
                </ul>
            ))}

        {tab === 'door' && isStaff && <DoorScanner />}
        {cancelling && <CancelEventDialog event={cancelling} onClose={() => setCancelling(null)} />}

        <CreateEventDialog open={creating} onClose={() => setCreating(false)} />
        <BuyTicketsDialog event={buying} onClose={() => setBuying(null)} />
        <DoorStaffDialog eventId={staffing?.id ?? null} eventTitle={staffing?.title ?? ''} onClose={() => setStaffing(null)} />
        <ManageTiersDialog event={pricing} onClose={() => setPricing(null)} />
      </div>
  )
}

function Empty({ title, text }: { title: string; text: string }) {
  return (
      <div className="card">
        <EmptyState icon={TicketLarge} title={title} text={text} />
      </div>
  )
}

function EventCard({ event, action }: { event: TicketingEvent; action?: React.ReactNode }) {
  const soldOut = event.ticketTypes.length > 0 && event.ticketTypes.every((t) => !t.onSale)
  return (
      <li className="card flex flex-wrap items-start justify-between gap-4 p-4">
        <div className="min-w-0 flex-1">
          <p className="font-medium text-ink">{event.title}</p>
          <p className="text-sm text-ink-muted">{[formatEventWhen(event.startsAt), event.venueName, event.organizationName].filter(Boolean).join(' · ')}</p>
          {event.description && <p className="mt-1 line-clamp-2 text-sm text-ink-muted">{event.description}</p>}
          <p className="mt-1.5 text-sm">
            {soldOut ? (
                <span className="text-ink-faint">Sold out</span>
            ) : event.lowestPriceKes ? (
                <span className="font-semibold text-ink">From {formatKes(event.lowestPriceKes)}</span>
            ) : (
                <span className="text-ink-faint">No tickets on sale</span>
            )}
          </p>
        </div>
        {!soldOut && action}
      </li>
  )
}

/** The organiser's row: the tiers, how they're selling, and the publish switch. */
function OurEventCard({
                        event,
                        canPublish,
                        canSeeSales,
                        publishing,
                        onTogglePublished,
                        onManageDoor,
                        onManageTiers,
                        onCancel,
                      }: {
  event: TicketingEvent
  canPublish: boolean
  /** Administrators only; the server refuses sales to anyone else anyway */
  canSeeSales: boolean
  publishing: boolean
  onTogglePublished: () => void
  /** Absent for staff who aren't administrators: they may look, not staff a door */
  onManageDoor?: () => void
  /** Any staff member: pricing is day-to-day work, like createTicketType on the server */
  onManageTiers: () => void
  /** Administrators, before the event starts */
  onCancel?: () => void
}) {
  const [showSales, setShowSales] = useState(false)
  const { data: sales } = useQuery({
    queryKey: ['event-sales', event.id],
    queryFn: () => getEventSales(event.id),
    enabled: showSales && canSeeSales,
    staleTime: 15_000,
  })
  const hasTiers = event.ticketTypes.length > 0

  return (
      <li className="card p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-medium text-ink">{event.title}</p>
              <Badge color={event.status === 'published' ? 'green' : event.status === 'draft' ? 'amber' : 'zinc'}>{event.status}</Badge>
              {event.requiresSecurityClearance && <Badge color="blue">Our premises</Badge>}
              {event.adultsOnly && <Badge color="red">18+</Badge>}
            </div>
            <p className="text-sm text-ink-muted">{[formatEventWhen(event.startsAt), event.venueName].filter(Boolean).join(' · ')}</p>
          </div>

          <div className="flex flex-wrap items-center gap-1">
            {canSeeSales && (
                <Button plain onClick={() => setShowSales((v) => !v)}>
                  {showSales ? <EyeSlashIcon data-slot="icon" className="size-4" /> : <EyeIcon data-slot="icon" className="size-4" />}
                  Sales
                </Button>
            )}
            <Button plain onClick={onManageTiers}>
              <TicketIcon data-slot="icon" className="size-4" />
              Tiers
            </Button>
            {onManageDoor && (
                <Button plain onClick={onManageDoor}>
                  <UserGroupIcon data-slot="icon" className="size-4" />
                  Door
                </Button>
            )}
            {canPublish && (
                <Button
                    outline
                    disabled={publishing || (!hasTiers && event.status !== 'published')}
                    onClick={onTogglePublished}
                    title={!hasTiers && event.status !== 'published' ? 'Add a ticket type first: there is nothing to sell' : undefined}
                >
                  {event.status === 'published' ? 'Unpublish' : 'Publish'}
                </Button>
            )}
            {onCancel && (
                <Button plain onClick={onCancel}>
                  Cancel event
                </Button>
            )}
          </div>
        </div>

        {hasTiers ? (
            <ul className="mt-3 divide-y divide-line-soft border-t border-line-soft">
              {event.ticketTypes.map((tier) => {
                const reason = tierUnavailableReason(tier)
                return (
                    <li key={tier.id} className="flex items-center justify-between gap-4 py-2 text-sm">
                <span className="text-ink">
                  {tier.name}{' '}
                  <span className="text-ink-faint">
                    · {tier.quantitySold}/{tier.quantityTotal} sold
                    {reason ? ` · ${reason}` : ''}
                  </span>
                </span>
                      <span className="font-medium tabular-nums text-ink">{formatKes(tier.priceKes)}</span>
                    </li>
                )
              })}
            </ul>
        ) : (
            <p className="mt-3 text-sm text-accent-text">No tiers yet, so nothing can be sold or published. Add one under Tiers.</p>
        )}

        {showSales && sales && (
            <dl className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-canvas p-3 text-sm ring-1 ring-line-soft sm:grid-cols-4">
              <Stat label="Sold" value={`${sales.ticketsSold}/${sales.capacity}`} />
              <Stat label="Came in" value={String(sales.admitted)} />
              <Stat label="Taken" value={formatKes(sales.grossKes)} />
              {/* What was charged, from the orders: each carries the rate it sold at */}
              <Stat label="You receive" value={formatKes(sales.netKes)} strong />
            </dl>
        )}
      </li>
  )
}

function Stat({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
      <div>
        <dt className="text-xs text-ink-faint">{label}</dt>
        <dd className={strong ? 'mt-0.5 font-semibold text-primary' : 'mt-0.5 text-ink'}>{value}</dd>
      </div>
  )
}

/** Calling an event off: every buyer gets all their money back the way they paid, and is told */
function CancelEventDialog({ event, onClose }: { event: TicketingEvent; onClose: () => void }) {
  const qc = useQueryClient()
  const [reason, setReason] = useState('')
  const cancel = useMutation({
    mutationFn: () => cancelEvent(event.id, reason.trim()),
    onSuccess: (r) => {
      if (!r.success) {
        toast.error(r.message)
        return
      }
      toast.success(r.message)
      qc.invalidateQueries({ queryKey: ['events'] })
      onClose()
    },
    onError: (e: Error) => toast.error(e.message),
  })
  return (
      <Dialog open onClose={onClose}>
        <DialogTitle>Cancel {event.title}?</DialogTitle>
        <DialogDescription>
          Every buyer gets all their money back the way they paid (to their wallet, or by M-Pesa), their tickets stop working,
          and they&apos;re told why. This can&apos;t be undone.
        </DialogDescription>
        <DialogBody>
          <Input value={reason} placeholder="Why, e.g. the venue is no longer available" onChange={(e) => setReason(e.target.value)} />
        </DialogBody>
        <DialogActions>
          <Button plain onClick={onClose}>
            Keep it
          </Button>
          <Button color="red" disabled={reason.trim().length < 5 || cancel.isPending} onClick={() => cancel.mutate()}>
            Cancel event and refund everyone
          </Button>
        </DialogActions>
      </Dialog>
  )
}
