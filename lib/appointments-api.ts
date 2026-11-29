/**
 * Appointment booking (§18).
 *
 * ---------------------------------------------------------------------------
 * Appointment or pre-visit?
 * ---------------------------------------------------------------------------
 *
 * An appointment reserves a person's **time**. A pre-visit clears entry to a **place**.
 * They are orthogonal: a dental procedure is both, a phone consultation is only an
 * appointment, a courier is only a pre-visit. One `pre_visit_requests` row carries both,
 * and `requiresSecurityClearance` — taken from the service — says whether the clearance
 * half applies at all.
 *
 * That is why this module is separate from the visitor screens rather than part of them:
 * the same rows, read with a different question in mind.
 */

import { graphql } from './graphql';

// ============================================================================
// Types
// ============================================================================

export type AppointmentResponse =
  | 'not_required'
  | 'pending'
  | 'confirmed'
  | 'declined'
  | 'reschedule_requested';

/** What the person booked may answer. Narrower than the state they can be left in. */
export type AppointmentAnswer = 'confirm' | 'decline' | 'request_reschedule';

export interface AppointmentProvider {
  id: string;
  providerId: string;
  providerType: string;
  providerName?: string | null;
  isActive: boolean;
  /**
   * Whether this person has declared any hours.
   *
   * A service whose providers have none offers no times and never appears in the booking
   * search — a silence that reads as a broken search rather than an unfinished service, so
   * the Services screen uses this to say which step is missing.
   */
  hasAvailability: boolean;
}

export interface AppointmentService {
  id: string;
  organizationId: string;
  organizationType: string;
  departmentId?: string | null;
  name: string;
  description?: string | null;
  durationMinutes: number;
  /** Dead time held after each booking. Part of the slot, not of the appointment. */
  bufferMinutes: number;
  requiresSecurityClearance: boolean;
  requiresVisitorConfirmation: boolean;
  isSelfBookable: boolean;
  minNoticeHours?: number | null;
  maxAdvanceDays?: number | null;
  cancellationNoticeHours: number;
  maxConcurrent?: number | null;
  isActive: boolean;
  providers: AppointmentProvider[];
  createdAt: string;
  updatedAt: string;
}

export interface AvailabilityWindow {
  id: string;
  providerId: string;
  /** 0 = Sunday, matching Postgres `EXTRACT(DOW)`. */
  weekday: number;
  startsAt: string;
  endsAt: string;
  slotMinutes?: number | null;
  effectiveFrom?: string | null;
  effectiveUntil?: string | null;
  isActive: boolean;
}

export interface AvailabilityException {
  id: string;
  providerId: string;
  exceptionDate: string;
  isAvailable: boolean;
  startsAt?: string | null;
  endsAt?: string | null;
  reason?: string | null;
}

export interface AppointmentSlot {
  providerId: string;
  providerName?: string | null;
  date: string;
  startsAt: string;
  endsAt: string;
}

export interface Appointment {
  id: string;
  organizationId: string;
  organizationType: string;
  organizationName?: string | null;
  departmentId?: string | null;
  serviceId?: string | null;
  serviceName?: string | null;
  providerId?: string | null;
  providerName?: string | null;
  requesterId: string;
  requesterType: string;
  requesterName: string;
  visitorName: string;
  visitorEmail?: string | null;
  visitorPhone?: string | null;
  visitorAccountId?: string | null;
  visitorAccountType?: string | null;
  purposeOfVisit: string;
  scheduledDate: string;
  scheduledTimeStart: string;
  scheduledTimeEnd: string;
  durationMinutes: number;
  status: string;
  overallApprovalStatus: string;
  requiresSecurityClearance: boolean;
  visitorResponse: AppointmentResponse;
  visitorRespondedAt?: string | null;
  visitorResponseNote?: string | null;
  rescheduledAt?: string | null;
  rescheduleCount: number;
  previousScheduledDate?: string | null;
  previousScheduledTimeStart?: string | null;
  qrCodeToken?: string | null;
  /** Computed by the server: the caller is the person booked, not whoever booked them. */
  viewerIsVisitor: boolean;
  /** Computed by the server: the caller may move or cancel it. */
  viewerCanManage: boolean;
  createdAt: string;
  updatedAt: string;
}

/**
 * `success` plus a sentence, which is how this schema reports an ordinary refusal — the
 * slot went, the service is inactive, you are not the person booked. Those are not GraphQL
 * errors: the caller has to show the sentence either way and an error makes it harder to
 * reach.
 */
export interface MutationResult<K extends string, T> {
  success: boolean;
  message: string;
}

// ============================================================================
// Field selections
// ============================================================================
//
// Written once each. The alternative — inlining them per call — is how one query ends up
// missing the field a component reads, which fails as `undefined` at render time rather
// than as an error at the boundary.

const SERVICE_FIELDS = `
  id organizationId organizationType departmentId
  name description durationMinutes bufferMinutes
  requiresSecurityClearance requiresVisitorConfirmation isSelfBookable
  minNoticeHours maxAdvanceDays cancellationNoticeHours maxConcurrent
  isActive createdAt updatedAt
  providers { id providerId providerType providerName isActive hasAvailability }
`;

const APPOINTMENT_FIELDS = `
  id organizationId organizationType organizationName departmentId
  serviceId serviceName providerId providerName
  requesterId requesterType requesterName
  visitorName visitorEmail visitorPhone visitorAccountId visitorAccountType
  purposeOfVisit scheduledDate scheduledTimeStart scheduledTimeEnd durationMinutes
  status overallApprovalStatus requiresSecurityClearance
  visitorResponse visitorRespondedAt visitorResponseNote
  rescheduledAt rescheduleCount previousScheduledDate previousScheduledTimeStart
  qrCodeToken viewerIsVisitor viewerCanManage createdAt updatedAt
`;

// ============================================================================
// Queries
// ============================================================================

/**
 * What an organisation offers.
 *
 * `organizationId`/`organizationType` are **optional**: omit them and the server uses the
 * caller's own organisation, taken from the token. Staff should omit them — a client cannot
 * reliably name its own organisation's kind, since `UserInfo.organizationType` holds the
 * organisation's *category* (`LimitedLiabilityCompany`) rather than the polymorphic
 * `business`/`institution` the API wants. Sending it earned
 * `invalid input value for enum organization_type: "limited_liability_company"`.
 *
 * A personal account must pass them, and gets correct values from the organisation list it
 * picked from.
 */
export async function listAppointmentServices(
  organizationId?: string,
  organizationType?: string,
  options?: { departmentId?: string; includeInactive?: boolean }
): Promise<AppointmentService[]> {
  const data = await graphql<{ appointmentServices: AppointmentService[] }>(
    `query($orgId: String, $orgType: String, $deptId: String, $inactive: Boolean) {
       appointmentServices(organizationId: $orgId, organizationType: $orgType,
                           departmentId: $deptId, includeInactive: $inactive) {
         ${SERVICE_FIELDS}
       }
     }`,
    {
      orgId: organizationId ?? null,
      orgType: organizationType ?? null,
      deptId: options?.departmentId ?? null,
      inactive: options?.includeInactive ?? false,
    }
  );
  return data.appointmentServices ?? [];
}

/**
 * The times a service can actually be booked for.
 *
 * Computed server-side from availability minus what is taken, so this is always the live
 * answer rather than a cached grid. The list is advice, not a reservation — `bookAppointment`
 * re-checks, and somebody else can take a slot between the two calls.
 */
export async function listAppointmentSlots(
  serviceId: string,
  fromDate: string,
  toDate: string,
  providerId?: string
): Promise<AppointmentSlot[]> {
  const data = await graphql<{ appointmentSlots: AppointmentSlot[] }>(
    `query($serviceId: String!, $from: String!, $to: String!, $provider: String) {
       appointmentSlots(serviceId: $serviceId, fromDate: $from, toDate: $to,
                        providerId: $provider) {
         providerId providerName date startsAt endsAt
       }
     }`,
    { serviceId, from: fromDate, to: toDate, provider: providerId ?? null }
  );
  return data.appointmentSlots ?? [];
}

/** Every appointment the signed-in account is part of, either side of it. */
export async function listMyAppointments(includePast = false): Promise<Appointment[]> {
  const data = await graphql<{ myAppointments: Appointment[] }>(
    `query($includePast: Boolean) {
       myAppointments(includePast: $includePast) { ${APPOINTMENT_FIELDS} }
     }`,
    { includePast }
  );
  return data.myAppointments ?? [];
}

/** One provider's diary. Staff of the same organisation only. */
export async function listProviderSchedule(
  providerId: string,
  fromDate: string,
  toDate: string
): Promise<Appointment[]> {
  const data = await graphql<{ providerSchedule: Appointment[] }>(
    `query($provider: String!, $from: String!, $to: String!) {
       providerSchedule(providerId: $provider, fromDate: $from, toDate: $to) {
         ${APPOINTMENT_FIELDS}
       }
     }`,
    { provider: providerId, from: fromDate, to: toDate }
  );
  return data.providerSchedule ?? [];
}

export async function listProviderAvailability(
  providerId: string
): Promise<AvailabilityWindow[]> {
  const data = await graphql<{ providerAvailability: AvailabilityWindow[] }>(
    `query($provider: String!) {
       providerAvailability(providerId: $provider) {
         id providerId weekday startsAt endsAt slotMinutes
         effectiveFrom effectiveUntil isActive
       }
     }`,
    { provider: providerId }
  );
  return data.providerAvailability ?? [];
}

export async function listProviderExceptions(
  providerId: string,
  fromDate: string,
  toDate: string
): Promise<AvailabilityException[]> {
  const data = await graphql<{ providerAvailabilityExceptions: AvailabilityException[] }>(
    `query($provider: String!, $from: String!, $to: String!) {
       providerAvailabilityExceptions(providerId: $provider, fromDate: $from, toDate: $to) {
         id providerId exceptionDate isAvailable startsAt endsAt reason
       }
     }`,
    { provider: providerId, from: fromDate, to: toDate }
  );
  return data.providerAvailabilityExceptions ?? [];
}

// ============================================================================
// Mutations
// ============================================================================

export interface CreateServiceInput {
  /** Omit for your own organisation — the server takes it from the token. */
  organizationId?: string;
  organizationType?: string;
  departmentId?: string;
  name: string;
  description?: string;
  durationMinutes: number;
  bufferMinutes?: number;
  requiresSecurityClearance?: boolean;
  requiresVisitorConfirmation?: boolean;
  isSelfBookable?: boolean;
  minNoticeHours?: number;
  maxAdvanceDays?: number;
  cancellationNoticeHours?: number;
  maxConcurrent?: number;
}

export interface ServiceResult {
  success: boolean;
  message: string;
  service?: AppointmentService | null;
}

export async function createAppointmentService(
  input: CreateServiceInput
): Promise<ServiceResult> {
  const data = await graphql<{ createAppointmentService: ServiceResult }>(
    `mutation($input: CreateAppointmentServiceInput!) {
       createAppointmentService(input: $input) {
         success message service { ${SERVICE_FIELDS} }
       }
     }`,
    { input }
  );
  return data.createAppointmentService;
}

export interface UpdateServiceInput {
  serviceId: string;
  name?: string;
  description?: string;
  durationMinutes?: number;
  bufferMinutes?: number;
  requiresSecurityClearance?: boolean;
  requiresVisitorConfirmation?: boolean;
  isSelfBookable?: boolean;
  minNoticeHours?: number;
  maxAdvanceDays?: number;
  cancellationNoticeHours?: number;
  maxConcurrent?: number;
  isActive?: boolean;
}

export async function updateAppointmentService(
  input: UpdateServiceInput
): Promise<ServiceResult> {
  const data = await graphql<{ updateAppointmentService: ServiceResult }>(
    `mutation($input: UpdateAppointmentServiceInput!) {
       updateAppointmentService(input: $input) {
         success message service { ${SERVICE_FIELDS} }
       }
     }`,
    { input }
  );
  return data.updateAppointmentService;
}

export async function assignServiceProvider(
  serviceId: string,
  providerId: string
): Promise<ServiceResult> {
  const data = await graphql<{ assignServiceProvider: ServiceResult }>(
    `mutation($serviceId: String!, $providerId: String!) {
       assignServiceProvider(serviceId: $serviceId, providerId: $providerId) {
         success message service { ${SERVICE_FIELDS} }
       }
     }`,
    { serviceId, providerId }
  );
  return data.assignServiceProvider;
}

export async function removeServiceProvider(
  serviceId: string,
  providerId: string
): Promise<ServiceResult> {
  const data = await graphql<{ removeServiceProvider: ServiceResult }>(
    `mutation($serviceId: String!, $providerId: String!) {
       removeServiceProvider(serviceId: $serviceId, providerId: $providerId) {
         success message service { ${SERVICE_FIELDS} }
       }
     }`,
    { serviceId, providerId }
  );
  return data.removeServiceProvider;
}

export interface AvailabilityWindowInput {
  weekday: number;
  /** `HH:MM`. */
  startsAt: string;
  endsAt: string;
  slotMinutes?: number;
  effectiveFrom?: string;
  effectiveUntil?: string;
}

export interface AvailabilityResult {
  success: boolean;
  message: string;
  windows: AvailabilityWindow[];
}

/**
 * Replaces a provider's whole week.
 *
 * Replace rather than append, because that is what editing a working week is: send the
 * pattern the screen is showing, and a window that is gone from it has been deleted.
 * The server applies it in one transaction, so a refusal — two windows overlapping —
 * leaves the previous week exactly as it was.
 */
export async function setProviderAvailability(
  providerId: string,
  windows: AvailabilityWindowInput[]
): Promise<AvailabilityResult> {
  const data = await graphql<{ setProviderAvailability: AvailabilityResult }>(
    `mutation($provider: String!, $windows: [AvailabilityWindowInput!]!) {
       setProviderAvailability(providerId: $provider, windows: $windows) {
         success message
         windows { id providerId weekday startsAt endsAt slotMinutes
                   effectiveFrom effectiveUntil isActive }
       }
     }`,
    { provider: providerId, windows }
  );
  return data.setProviderAvailability;
}

export async function setAvailabilityException(input: {
  providerId: string;
  exceptionDate: string;
  isAvailable?: boolean;
  startsAt?: string;
  endsAt?: string;
  reason?: string;
}): Promise<AvailabilityResult> {
  const data = await graphql<{ setAvailabilityException: AvailabilityResult }>(
    `mutation($input: AvailabilityExceptionInput!) {
       setAvailabilityException(input: $input) {
         success message
         windows { id providerId weekday startsAt endsAt slotMinutes
                   effectiveFrom effectiveUntil isActive }
       }
     }`,
    { input }
  );
  return data.setAvailabilityException;
}

export interface BookAppointmentInput {
  serviceId: string;
  providerId?: string;
  /** `YYYY-MM-DD` and `HH:MM`, as `appointmentSlots` returns them. */
  date: string;
  startsAt: string;
  /**
   * Who it is for, by something a person can type: a username, an email address or a phone
   * number. Resolved server-side to an account, and that link is what makes the appointment
   * appear in their own app and lets them confirm it.
   *
   * This replaced asking for an account id. A receptionist does not know a patient's UUID
   * and never will — they know "jake" or "jake@gmail.com".
   */
  visitorIdentifier?: string;
  /** The id directly, for a caller that genuinely has one. Takes precedence. */
  visitorAccountId?: string;
  visitorName?: string;
  visitorEmail?: string;
  visitorPhone?: string;
  visitorIdNumber?: string;
  notes?: string;
}

export interface AppointmentResult {
  success: boolean;
  message: string;
  appointment?: Appointment | null;
}

export async function bookAppointment(
  input: BookAppointmentInput
): Promise<AppointmentResult> {
  const data = await graphql<{ bookAppointment: AppointmentResult }>(
    `mutation($input: BookAppointmentInput!) {
       bookAppointment(input: $input) {
         success message appointment { ${APPOINTMENT_FIELDS} }
       }
     }`,
    { input }
  );
  return data.bookAppointment;
}

export async function respondToAppointment(
  appointmentId: string,
  answer: AppointmentAnswer,
  note?: string
): Promise<AppointmentResult> {
  const data = await graphql<{ respondToAppointment: AppointmentResult }>(
    `mutation($input: RespondToAppointmentInput!) {
       respondToAppointment(input: $input) {
         success message appointment { ${APPOINTMENT_FIELDS} }
       }
     }`,
    { input: { appointmentId, answer, note: note ?? null } }
  );
  return data.respondToAppointment;
}

export async function rescheduleAppointment(input: {
  appointmentId: string;
  date: string;
  startsAt: string;
  providerId?: string;
  reason?: string;
}): Promise<AppointmentResult> {
  const data = await graphql<{ rescheduleAppointment: AppointmentResult }>(
    `mutation($input: RescheduleAppointmentInput!) {
       rescheduleAppointment(input: $input) {
         success message appointment { ${APPOINTMENT_FIELDS} }
       }
     }`,
    { input }
  );
  return data.rescheduleAppointment;
}

export async function cancelAppointment(
  appointmentId: string,
  reason?: string
): Promise<AppointmentResult> {
  const data = await graphql<{ cancelAppointment: AppointmentResult }>(
    `mutation($id: String!, $reason: String) {
       cancelAppointment(appointmentId: $id, reason: $reason) {
         success message appointment { ${APPOINTMENT_FIELDS} }
       }
     }`,
    { id: appointmentId, reason: reason ?? null }
  );
  return data.cancelAppointment;
}

// ============================================================================
// Presentation helpers
// ============================================================================
//
// Here rather than in a component because all three screens that show an appointment ask
// the same two questions: what do I call this state, and what may this viewer do about it.

export const WEEKDAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

/**
 * What to call an appointment's state, to the person reading it.
 *
 * `status` alone is not enough: a row can be `approved` — cleared by the organisation —
 * while still waiting on the patient, and "Approved" would tell them the wrong thing
 * entirely. The visitor's own answer takes precedence when it is outstanding.
 */
export function appointmentStateLabel(a: Appointment): string {
  if (a.status === 'cancelled') return 'Cancelled';
  if (a.status === 'rejected') return 'Refused';
  if (a.status === 'expired') return 'Expired';
  if (a.status === 'no_show') return 'Not attended';
  if (a.status === 'completed') return 'Completed';
  if (a.status === 'checked_in') return 'Arrived';
  if (a.status === 'checked_out') return 'Left';

  if (a.visitorResponse === 'pending') return 'Awaiting confirmation';
  if (a.visitorResponse === 'declined') return 'Declined';
  if (a.visitorResponse === 'reschedule_requested') return 'Another time requested';

  // Not "Awaiting clearance", which is internal vocabulary. This state means the
  // organisation's own approval chain — security, then the department — has not finished,
  // and the only appointments that reach it are ones arriving on site.
  if (a.status === 'pending_approval') return 'Being cleared for entry';
  if (a.status === 'confirmed') return 'Confirmed';
  return 'Booked';
}

/** Whether the state is one the reader may want to act on. */
export function appointmentNeedsAttention(a: Appointment): boolean {
  if (a.viewerIsVisitor) return a.visitorResponse === 'pending';
  return a.visitorResponse === 'reschedule_requested' || a.visitorResponse === 'declined';
}

export function isAppointmentOver(a: Appointment): boolean {
  return ['cancelled', 'rejected', 'expired', 'completed', 'no_show', 'checked_out'].includes(
    a.status
  );
}

/** `14:40:00` → `14:40`. The API answers with seconds; nobody reads them. */
export function shortTime(t: string): string {
  return t.slice(0, 5);
}

// ============================================================================
// Organisations to book with
// ============================================================================

export interface BookableOrganisation {
  organizationId: string;
  /** `business` or `institution` — the polymorphic kind the appointment API wants. */
  organizationType: string;
  name: string;
  username?: string | null;
  logoUrl?: string | null;
  /** How many services this caller could book. "3 services" says there is a point going in. */
  bookableServices: number;
}

/**
 * Organisations somebody can actually book with.
 *
 * ---------------------------------------------------------------------------
 * Not the support-desk search
 * ---------------------------------------------------------------------------
 *
 * This used to call `GET /support-desks`, which looked close enough — it answers "which
 * organisations can I deal with". It requires an **enabled support desk with an active
 * agent**, so an organisation that set up a self-bookable service and never switched on
 * support chat was invisible: "No organisations match that search", for an organisation
 * sitting right there with a bookable service.
 *
 * `bookableOrganisations` asks the only question that matters here: is there anything I
 * could book? It also excludes a service with no provider, or whose providers have declared
 * no hours, because such a service offers no times at all.
 */
export async function listBookableOrganisations(
  query?: string
): Promise<BookableOrganisation[]> {
  const data = await graphql<{ bookableOrganisations: BookableOrganisation[] }>(
    `query($query: String, $limit: Int) {
       bookableOrganisations(query: $query, limit: $limit) {
         organizationId organizationType name username logoUrl bookableServices
       }
     }`,
    { query: query?.trim() || null, limit: 25 }
  );
  return data.bookableOrganisations ?? [];
}

// ============================================================================
// Who the appointment is for
// ============================================================================

export interface VisitorMatch {
  found: boolean;
  accountId?: string | null;
  name?: string | null;
  /** `j••••@gmail.com` — enough to recognise, not enough to harvest. */
  maskedEmail?: string | null;
}

/**
 * Whether a username, email address or phone number belongs to anybody.
 *
 * So the "who is this for?" field can show the person it matched *before* booking. Without
 * it, that field could only report failure at submit time — which is why typing a username
 * looked like it did nothing.
 *
 * An exact match, not a prefix search: this reveals no more than the booking attempt
 * already does, whereas a search would hand any staff member a way to enumerate every
 * personal account in the product.
 */
export async function findVisitor(identifier: string): Promise<VisitorMatch> {
  const data = await graphql<{ findVisitor: VisitorMatch }>(
    `query($identifier: String!) {
       findVisitor(identifier: $identifier) { found accountId name maskedEmail }
     }`,
    { identifier }
  );
  return data.findVisitor;
}
