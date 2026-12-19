/**
 * Event ticketing (§19).
 *
 * ---------------------------------------------------------------------------
 * Ticket or appointment?
 * ---------------------------------------------------------------------------
 *
 * An appointment reserves **one provider's time**, generated from that person's weekly
 * hours, with an exclusion constraint forbidding two people the same slot. A ticket takes
 * **one unit from a pool**: two hundred seats, no provider, one fixed start that every
 * holder shares. Reservations and table bookings are the same shape as tickets, which is
 * why they are one feature rather than three.
 *
 * What they share is only the end of the journey: a code scanned at a gate.
 *
 * ---------------------------------------------------------------------------
 * Money
 * ---------------------------------------------------------------------------
 *
 * Paid from the wallet, in one database transaction: claim stock, debit the buyer, credit
 * the organiser, write both ledger entries, issue the codes. The platform's commission rate
 * is **snapshotted onto each order**, so a superadmin changing it tomorrow cannot rewrite
 * what a sale owed today — which is why `eventSales` sums what was charged rather than
 * recomputing from the current setting.
 */

import { graphql } from './graphql';

// ============================================================================
// Types
// ============================================================================

export type EventStatus = 'draft' | 'published' | 'cancelled' | 'completed';
export type TicketStatus = 'valid' | 'used' | 'refunded' | 'cancelled' | 'expired';

export interface TicketType {
  id: string;
  eventId: string;
  name: string;
  description?: string | null;
  priceKes: string;
  quantityTotal: number;
  quantitySold: number;
  /** What a buyer can still take, derived from the two numbers the oversell guard moves. */
  quantityAvailable: number;
  salesOpenAt?: string | null;
  salesCloseAt?: string | null;
  maxPerBuyer: number;
  isActive: boolean;
  /**
   * Whether this tier can be bought right now — active, inside its sales window, and not
   * sold out. Computed on the server so three clients do not each reimplement the same
   * three-part test and disagree about it.
   */
  onSale: boolean;
}

export interface TicketingEvent {
  id: string;
  organizationId: string;
  organizationType: string;
  organizationName?: string | null;
  title: string;
  description?: string | null;
  category?: string | null;
  venueName?: string | null;
  venueAddress?: string | null;
  startsAt: string;
  endsAt?: string | null;
  coverImageUrl?: string | null;
  status: EventStatus;
  /** True for anything on the organisation's own premises — this is what lets its gate admit holders. */
  requiresSecurityClearance: boolean;
  admissionClosesMinutesAfterStart: number;
  /** 18 and over only */
  adultsOnly: boolean;
  ticketTypes: TicketType[];
  /** The cheapest tier still on sale, so a listing can say "from KES 500". */
  lowestPriceKes?: string | null;
  createdAt: string;
}

export interface Ticket {
  id: string;
  orderId: string;
  eventId: string;
  eventTitle: string;
  eventStartsAt: string;
  venueName?: string | null;
  ticketTypeName: string;
  holderName?: string | null;
  priceKes: string;
  status: TicketStatus;
  /**
   * What the gate scans.
   *
   * Its own token per ticket rather than per order: a ticket is admitted once, and one code
   * across four seats means the second friend through the door is refused.
   */
  qrCodeToken: string;
  checkedInAt?: string | null;
  createdAt: string;
}

export interface TicketOrder {
  id: string;
  eventId: string;
  eventTitle: string;
  quantity: number;
  totalKes: string;
  /** Taken off by a promo code */
  discountKes?: string;
  promoCode?: string | null;
  status: string;
  refundedKes: string;
  tickets: Ticket[];
  createdAt: string;
  /** wallet | mpesa | free */
  paidBy: string;
  /** An M-Pesa order: pay before this, or it expires and the seats go back on sale */
  payBy?: string | null;
  /** Why an M-Pesa payment didn't go through */
  paymentMessage?: string | null;
}

export interface EventSales {
  eventId: string;
  eventTitle: string;
  capacity: number;
  ticketsSold: number;
  orderCount: number;
  /** How many have actually come through the gate. */
  admitted: number;
  grossKes: string;
  /** The platform's cut as charged, summed from the orders rather than recomputed. */
  commissionKes: string;
  netKes: string;
  refundedKes: string;
}

export interface PriceBreakdown {
  quantity: number;
  faceValueKes: string;
  buyerPaysKes: string;
  commissionPercent: string;
  commissionKes: string;
  organiserReceivesKes: string;
  /** `organiser` or `buyer`. */
  commissionBorneBy: string;
}

export interface EventResult {
  success: boolean;
  message: string;
  event?: TicketingEvent | null;
}

export interface PurchaseResult {
  success: boolean;
  message: string;
  order?: TicketOrder | null;
  /** What is left in the wallet, so the balance on screen need not be asked for again. */
  walletBalanceKes?: string | null;
  /** Paying by card: the Paystack page to open; the order then waits like an M-Pesa one */
  checkoutUrl?: string | null;
}

export interface TicketScanResult {
  /** Whether this person goes in. The one thing a guard reads. */
  admitted: boolean;
  /** Why not, when not. A guard holding up a queue needs the reason, not a boolean. */
  message: string;
  ticket?: Ticket | null;
  previouslyCheckedInAt?: string | null;
  /** Set when they showed their identity pass instead of the ticket. */
  passHolder?: PassHolder | null;
}

/**
 * Whose identity pass was scanned. The pass can't be copied, but a phone can be borrowed:
 * the photo is how the door tells.
 */
export interface PassHolder {
  name: string;
  username?: string | null;
  /** A path on the API server (`/media-files/profile_pics/...`, loaded with the sign-in token) or a full URL */
  photoUrl?: string | null;
  verification: string;
  idChecked: boolean;
}

// ============================================================================
// Field selections
// ============================================================================
//
// Written once each. Inlining them per call is how one query ends up missing the field a
// screen reads, which then fails far from the cause.

const TIER_FIELDS = `
  id eventId name description priceKes
  quantityTotal quantitySold quantityAvailable
  salesOpenAt salesCloseAt maxPerBuyer isActive onSale
`;

const EVENT_FIELDS = `
  id organizationId organizationType organizationName
  title description category venueName venueAddress
  startsAt endsAt coverImageUrl status
  requiresSecurityClearance admissionClosesMinutesAfterStart adultsOnly
  lowestPriceKes createdAt
  ticketTypes { ${TIER_FIELDS} }
`;

const TICKET_FIELDS = `
  id orderId eventId eventTitle eventStartsAt venueName
  ticketTypeName holderName priceKes status qrCodeToken checkedInAt createdAt
`;

const ORDER_FIELDS = `
  id eventId eventTitle quantity totalKes discountKes promoCode status refundedKes createdAt paidBy payBy paymentMessage
  tickets { ${TICKET_FIELDS} }
`;

// ============================================================================
// Reads
// ============================================================================

/**
 * What is on sale.
 *
 * `includeDrafts` is honoured only for the caller's own organisation — nobody else's
 * unfinished listings are visible at all, and a draft has no tickets a buyer could take.
 */
export async function listEvents(options?: {
  organizationId?: string;
  query?: string;
  category?: string;
  includeDrafts?: boolean;
  includePast?: boolean;
  limit?: number;
}): Promise<TicketingEvent[]> {
  const data = await graphql<{ events: TicketingEvent[] }>(
    `query($orgId: String, $query: String, $category: String,
           $drafts: Boolean, $past: Boolean, $limit: Int) {
       events(organizationId: $orgId, query: $query, category: $category,
              includeDrafts: $drafts, includePast: $past, limit: $limit) {
         ${EVENT_FIELDS}
       }
     }`,
    {
      orgId: options?.organizationId ?? null,
      query: options?.query ?? null,
      category: options?.category ?? null,
      drafts: options?.includeDrafts ?? false,
      past: options?.includePast ?? false,
      limit: options?.limit ?? 50,
    }
  );
  return data.events ?? [];
}

export async function getEvent(id: string): Promise<TicketingEvent | null> {
  const data = await graphql<{ event: TicketingEvent | null }>(
    `query($id: String!) { event(id: $id) { ${EVENT_FIELDS} } }`,
    { id }
  );
  return data.event ?? null;
}

/**
 * Tickets this account holds.
 *
 * Matched on the **holder**, not the buyer: somebody who bought four for friends holds one,
 * and the other three belong in their friends' lists. `listMyTicketOrders` is the buyer's
 * view of the same purchase.
 */
export async function listMyTickets(includeUsed = false): Promise<Ticket[]> {
  const data = await graphql<{ myTickets: Ticket[] }>(
    `query($includeUsed: Boolean) {
       myTickets(includeUsed: $includeUsed) { ${TICKET_FIELDS} }
     }`,
    { includeUsed }
  );
  return data.myTickets ?? [];
}

export async function listMyTicketOrders(): Promise<TicketOrder[]> {
  const data = await graphql<{ myTicketOrders: TicketOrder[] }>(
    `query { myTicketOrders { ${ORDER_FIELDS} } }`
  );
  return data.myTicketOrders ?? [];
}

/** How an event is selling. Organiser only. */
export async function getEventSales(eventId: string): Promise<EventSales> {
  const data = await graphql<{ eventSales: EventSales }>(
    `query($eventId: String!) {
       eventSales(eventId: $eventId) {
         eventId eventTitle capacity ticketsSold orderCount admitted
         grossKes commissionKes netKes refundedKes
       }
     }`,
    { eventId }
  );
  return data.eventSales;
}

/**
 * What a price means for both sides.
 *
 * Asked while setting a price so the deduction is visible then, rather than discovered on
 * the first payout.
 */
export async function getPriceBreakdown(
  faceValueKes: string,
  quantity = 1
): Promise<PriceBreakdown> {
  const data = await graphql<{ ticketPriceBreakdown: PriceBreakdown }>(
    `query($price: String!, $quantity: Int) {
       ticketPriceBreakdown(priceKes: $price, quantity: $quantity) {
         quantity faceValueKes buyerPaysKes commissionPercent
         commissionKes organiserReceivesKes commissionBorneBy
       }
     }`,
    { price: faceValueKes, quantity }
  );
  return data.ticketPriceBreakdown;
}

// ============================================================================
// Writes
// ============================================================================

export interface CreateEventInput {
  /**
   * Omit for your own organisation.
   *
   * Same rule as appointment services: a client cannot reliably name its own
   * organisation's polymorphic kind, because `UserInfo.organizationType` holds the business
   * *category* (`LimitedLiabilityCompany`). The server takes it from the token.
   */
  organizationId?: string;
  organizationType?: string;
  title: string;
  description?: string;
  category?: string;
  venueName?: string;
  venueAddress?: string;
  /** RFC 3339. */
  startsAt: string;
  endsAt?: string;
  coverImageUrl?: string;
  requiresSecurityClearance?: boolean;
  admissionClosesMinutesAfterStart?: number;
  adultsOnly?: boolean;
}

export async function createEvent(input: CreateEventInput): Promise<EventResult> {
  const data = await graphql<{ createEvent: EventResult }>(
    `mutation($input: CreateEventInput!) {
       createEvent(input: $input) { success message event { ${EVENT_FIELDS} } }
     }`,
    { input }
  );
  return data.createEvent;
}

export interface CreateTicketTypeInput {
  eventId: string;
  name: string;
  description?: string;
  /** A string, not a number: money is Decimal on the server and a float here would round it. */
  priceKes: string;
  quantityTotal: number;
  salesOpenAt?: string;
  salesCloseAt?: string;
  maxPerBuyer?: number;
}

export async function createTicketType(
  input: CreateTicketTypeInput
): Promise<EventResult> {
  const data = await graphql<{ createTicketType: EventResult }>(
    `mutation($input: CreateTicketTypeInput!) {
       createTicketType(input: $input) { success message event { ${EVENT_FIELDS} } }
     }`,
    { input }
  );
  return data.createTicketType;
}

/** Publishing is the deliberate second step: a draft with no tiers is not something to sell. */
export async function setEventPublished(
  eventId: string,
  published: boolean
): Promise<EventResult> {
  const data = await graphql<{ setEventPublished: EventResult }>(
    `mutation($eventId: String!, $published: Boolean!) {
       setEventPublished(eventId: $eventId, published: $published) {
         success message event { ${EVENT_FIELDS} }
       }
     }`,
    { eventId, published }
  );
  return data.setEventPublished;
}

export interface BuyTicketsInput {
  ticketTypeId: string;
  quantity: number;
  /**
   * Who each ticket admits, in order.
   *
   * Fewer names than tickets is fine — buying four for friends whose names you have not
   * asked for yet is normal, and a gate can take a name at the door.
   */
  holderNames?: string[];
  /** The M-Pesa number to pay from; default the account's phone */
  phoneNumber?: string;
  /** wallet | mpesa | card (lib/pay-options.ts); left out, the server's default */
  payMethod?: 'wallet' | 'mpesa' | 'card';
  /** One promo code; the server checks it again and prices the order */
  promoCode?: string;
}

/** What the buyer pays with a promo code: `promoCode` set when it applies, otherwise
 *  `promoMessage` says why not. The same discount whichever way they pay. */
export interface TicketPrice {
  subtotalKes: string;
  discountKes: string;
  totalKes: string;
  promoCode: string | null;
  promoMessage: string | null;
}

export async function getTicketPrice(ticketTypeId: string, quantity: number, promoCode: string): Promise<TicketPrice | null> {
  const data = await graphql<{ ticketPrice: TicketPrice | null }>(
    `query($t: String!, $q: Int!, $c: String) { ticketPrice(ticketTypeId: $t, quantity: $q, promoCode: $c) { subtotalKes discountKes totalKes promoCode promoMessage } }`,
    { t: ticketTypeId, q: quantity, c: promoCode }
  );
  return data.ticketPrice ?? null;
}

/** One of my orders; checks M-Pesa first, so a payment just made shows at once */
export async function getTicketOrder(id: string): Promise<TicketOrder | null> {
  const data = await graphql<{ ticketOrder: TicketOrder | null }>(
    `query($id: String!) { ticketOrder(id: $id) { ${ORDER_FIELDS} } }`,
    { id }
  );
  return data.ticketOrder ?? null;
}

/** Calls an event off before it starts: every buyer is refunded in full, the way they paid */
export async function cancelEvent(eventId: string, reason: string): Promise<EventResult> {
  const data = await graphql<{ cancelEvent: EventResult }>(
    `mutation($eventId: String!, $reason: String!) {
       cancelEvent(eventId: $eventId, reason: $reason) { success message event { ${EVENT_FIELDS} } }
     }`,
    { eventId, reason }
  );
  return data.cancelEvent;
}

export async function buyTickets(input: BuyTicketsInput): Promise<PurchaseResult> {
  const data = await graphql<{ buyTickets: PurchaseResult }>(
    `mutation($input: BuyTicketsInput!) {
       buyTickets(input: $input) {
         success message walletBalanceKes checkoutUrl order { ${ORDER_FIELDS} }
       }
     }`,
    { input }
  );
  return data.buyTickets;
}

/**
 * One scan at the door. Single-use on success, and says why when it refuses.
 *
 * No event argument: the token identifies the ticket, and the ticket names its event. The
 * server checks that the event belongs to the scanning staff member's organisation, so a
 * guard cannot admit somebody to a different company's party by holding the wrong phone.
 */
export async function scanTicket(qrCodeToken: string): Promise<TicketScanResult> {
  const data = await graphql<{ scanTicket: TicketScanResult }>(
    `mutation($token: String!) {
       scanTicket(qrCodeToken: $token) {
         admitted message previouslyCheckedInAt ticket { ${TICKET_FIELDS} }
         passHolder { name username photoUrl verification idChecked }
       }
     }`,
    { token: qrCodeToken }
  );
  return data.scanTicket;
}

// ============================================================================
// Working the door
// ============================================================================
//
// Authority to admit is per **event**, not per organisation. `scanTicket` used to ask "are
// you staff of an organisation?", which refused the two people most likely to be on a door
// at a hired tent: an external security account, which is staff of nothing, and a
// colleague covering a door for an event held somewhere else entirely.

export interface EventDoorStaff {
  id: string;
  eventId: string;
  staffId: string;
  /** Which table the login lives in — tells your own people from a hired guard. */
  staffType: string;
  staffName?: string | null;
  assignedAt: string;
  isActive: boolean;
}

export interface DoorAssignment {
  eventId: string;
  eventTitle: string;
  venueName?: string | null;
  startsAt: string;
  admissionClosesAt: string;
  /** Whether the door is open now, rather than later today or yesterday. */
  isOpenNow: boolean;
  ticketsSold: number;
  admitted: number;
}

/** One thing that would let a person in, found from their account code. */
export interface Admission {
  /** `ticket`, `appointment` or `pre_visit`. */
  kind: string;
  id: string;
  title: string;
  detail?: string | null;
  startsAt?: string | null;
  statusLabel: string;
  admitsNow: boolean;
  /** Present only on a ticket that still admits — it is what `scanTicket` stamps. */
  qrCodeToken?: string | null;
}

export interface AccountLookupResult {
  found: boolean;
  message: string;
  accountId?: string | null;
  name?: string | null;
  admissions: Admission[];
}

export interface DoorStaffResult {
  success: boolean;
  message: string;
  staff?: EventDoorStaff | null;
}

const DOOR_STAFF_FIELDS = `id eventId staffId staffType staffName assignedAt isActive`;

export async function listEventDoorStaff(eventId: string): Promise<EventDoorStaff[]> {
  const data = await graphql<{ eventDoorStaff: EventDoorStaff[] }>(
    `query($eventId: String!) {
       eventDoorStaff(eventId: $eventId) { ${DOOR_STAFF_FIELDS} }
     }`,
    { eventId }
  );
  return data.eventDoorStaff ?? [];
}

/**
 * Puts somebody on a door.
 *
 * `identifier` is a username or work email, not a UUID — an organiser knows "rita", never
 * a database key. Anybody belonging to the organisation may be named: staff, an
 * administrator, or one of its external security accounts.
 */
export async function assignEventDoorStaff(
  eventId: string,
  identifier: string
): Promise<DoorStaffResult> {
  const data = await graphql<{ assignEventDoorStaff: DoorStaffResult }>(
    `mutation($eventId: String!, $identifier: String!) {
       assignEventDoorStaff(eventId: $eventId, identifier: $identifier) {
         success message staff { ${DOOR_STAFF_FIELDS} }
       }
     }`,
    { eventId, identifier }
  );
  return data.assignEventDoorStaff;
}

export async function removeEventDoorStaff(
  eventId: string,
  staffId: string
): Promise<DoorStaffResult> {
  const data = await graphql<{ removeEventDoorStaff: DoorStaffResult }>(
    `mutation($eventId: String!, $staffId: String!) {
       removeEventDoorStaff(eventId: $eventId, staffId: $staffId) { success message }
     }`,
    { eventId, staffId }
  );
  return data.removeEventDoorStaff;
}

/** Which events this account may admit for. The door screen's only source of context. */
export async function listMyDoorAssignments(
  includePast = false
): Promise<DoorAssignment[]> {
  const data = await graphql<{ myDoorAssignments: DoorAssignment[] }>(
    `query($includePast: Boolean) {
       myDoorAssignments(includePast: $includePast) {
         eventId eventTitle venueName startsAt admissionClosesAt
         isOpenNow ticketsSold admitted
       }
     }`,
    { includePast }
  );
  return data.myDoorAssignments ?? [];
}

/**
 * Everything that would admit the person whose **account** code was scanned.
 *
 * The account QR is a lookup key, never the authorisation: a ticket is transferable to
 * somebody with no account, one person can hold three, it is burned on use, and it gets
 * photographed and forwarded — all of which rule out reusing a permanent identity code
 * that also opens buildings. This finds the ticket; the ticket still does the admitting.
 */
export async function admissionsFor(qrData: string): Promise<AccountLookupResult> {
  const data = await graphql<{ admissionsFor: AccountLookupResult }>(
    `query($qrData: String!) {
       admissionsFor(qrData: $qrData) {
         found message accountId name
         admissions { kind id title detail startsAt statusLabel admitsNow qrCodeToken }
       }
     }`,
    { qrData }
  );
  return data.admissionsFor;
}

// ============================================================================
// Organisation features
// ============================================================================

export interface OrganizationFeatures {
  organizationId: string;
  organizationType: string;
  enablePreVisitRequests: boolean;
  enableEventTicketing: boolean;
  preVisitApprovalLevels: number;
  allowPublicDepartmentSearch: boolean;
  allowInterOrgRequests: boolean;
  autoApproveReturningVisitors: boolean;
  maxAdvanceBookingDays: number;
  minAdvanceBookingHours: number;
  notifyOnArrival: boolean;
  /** Whether the viewer may change any of it — false for staff who are not administrators. */
  viewerCanEdit: boolean;
}

const FEATURE_FIELDS = `
  organizationId organizationType
  enablePreVisitRequests enableEventTicketing
  preVisitApprovalLevels allowPublicDepartmentSearch allowInterOrgRequests
  autoApproveReturningVisitors maxAdvanceBookingDays minAdvanceBookingHours
  notifyOnArrival viewerCanEdit
`;

export async function getOrganizationFeatures(): Promise<OrganizationFeatures> {
  const data = await graphql<{ organizationFeatures: OrganizationFeatures }>(
    `query { organizationFeatures { ${FEATURE_FIELDS} } }`
  );
  return data.organizationFeatures;
}

/**
 * Changes feature switches. Administrators only.
 *
 * Send only what changed: every field is optional and the server COALESCEs, so two
 * administrators with the page open do not overwrite each other's other settings.
 */
export async function updateOrganizationFeatures(
  input: Partial<Omit<OrganizationFeatures, 'organizationId' | 'organizationType' | 'viewerCanEdit'>>
): Promise<OrganizationFeatures> {
  const data = await graphql<{ updateOrganizationFeatures: OrganizationFeatures }>(
    `mutation($input: UpdateOrganizationFeaturesInput!) {
       updateOrganizationFeatures(input: $input) { ${FEATURE_FIELDS} }
     }`,
    { input }
  );
  return data.updateOrganizationFeatures;
}

// ============================================================================
// Presentation helpers
// ============================================================================

/** `1500.00` → `KES 1,500`. Whole shillings unless there are cents to show. */
export function formatKes(amount: string | number | null | undefined): string {
  if (amount === null || amount === undefined || amount === '') return 'KES 0';
  const value = typeof amount === 'string' ? parseFloat(amount) : amount;
  if (Number.isNaN(value)) return 'KES 0';
  const hasCents = Math.abs(value % 1) > 0.004;
  return `KES ${value.toLocaleString('en-KE', {
    minimumFractionDigits: hasCents ? 2 : 0,
    maximumFractionDigits: 2,
  })}`;
}

/** "Thu 9 Oct, 19:00". */
export function formatEventWhen(startsAt: string): string {
  const at = new Date(startsAt);
  if (Number.isNaN(at.getTime())) return startsAt;
  return at.toLocaleString('en-KE', { hour12: true,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Why a tier cannot be bought, for a disabled button's label.
 *
 * `onSale` is the server's single answer; this says which of the three reasons it was, so a
 * greyed-out button is not a mystery.
 */
export function tierUnavailableReason(tier: TicketType): string | null {
  if (tier.onSale) return null;
  if (!tier.isActive) return 'Not on sale';
  if (tier.quantityAvailable <= 0) return 'Sold out';
  const now = Date.now();
  if (tier.salesOpenAt && new Date(tier.salesOpenAt).getTime() > now) {
    return `Opens ${formatEventWhen(tier.salesOpenAt)}`;
  }
  if (tier.salesCloseAt && new Date(tier.salesCloseAt).getTime() < now) {
    return 'Sales closed';
  }
  return 'Not on sale';
}
