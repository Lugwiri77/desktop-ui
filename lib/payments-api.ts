/**
 * Payments & Invoices GraphQL API
 *
 * This file contains all GraphQL queries for payment accounts and invoices.
 * These correspond to the backend queries in:
 * - backend/src/graphql/queries/payments.rs
 * - backend/src/graphql/queries/invoices.rs
 *
 * NOTE: This project uses a custom GraphQL client (lib/graphql.ts), NOT Apollo Client.
 * Queries are plain template strings, not gql tagged templates.
 */

import { graphql } from './graphql';
import { loadUserInfo } from './roles';

// Re-export graphql for use in components
export { graphql };

// ============================================================================
// ENUMS
// ============================================================================

export enum OwnerType {
  BusinessAccount = 'business_account',
  InstitutionAccount = 'institution_account',
  PersonalAccount = 'personal_account',
  BusinessLocation = 'business_location',
  InstitutionLocation = 'institution_location',
  Property = 'property',
}

export enum InvoiceStatus {
  Pending = 'pending',
  PartiallyPaid = 'partially_paid',
  Paid = 'paid',
  Overdue = 'overdue',
  Cancelled = 'cancelled',
  Refunded = 'refunded',
}

export enum PaymentAccountStatus {
  Active = 'active',
  Inactive = 'inactive',
  Suspended = 'suspended',
  PendingVerification = 'pending_verification',
}

export enum PaymentMethodType {
  Mpesa = 'mpesa',
  BankAccount = 'bank_account',
  Card = 'card',
  Wallet = 'wallet',
}

// ============================================================================
// TYPES
// ============================================================================

export interface PaymentAccount {
  id: string;
  ownerType: OwnerType;
  ownerId: string;
  businessId?: string;
  accountName: string;
  paymentMethodType: PaymentMethodType;
  status: PaymentAccountStatus;
  mpesaPaybill?: string;
  mpesaAccountName?: string;
  bankName?: string;
  bankAccountNumber?: string;
  bankBranch?: string;
  accountHolderName?: string;
  cardLastFour?: string;
  cardBrand?: string;
  cardExpiryMonth?: number;
  cardExpiryYear?: number;
  isDefault: boolean;
  isVerified: boolean;
  verifiedAt?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Invoice {
  id: string;
  invoiceNumber: string;
  issuerType: OwnerType;
  issuerId: string;
  businessId?: string;
  recipientType: OwnerType;
  recipientId: string;
  invoiceType: string;
  title: string;
  description?: string;
  subtotalKes: string;
  taxKes: string;
  discountKes: string;
  totalAmountKes: string;
  paidAmountKes: string;
  balanceKes: string;
  lateFeeKes: string;
  lateFeePercentage?: string;
  lateFeeAppliedAt?: string;
  issueDate: string;
  dueDate: string;
  paidAt?: string;
  status: InvoiceStatus;
  paymentAccountId?: string;
  billingScheduleId?: string;
  notes?: string;
  termsAndConditions?: string;
  createdBy?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentStatistics {
  totalInvoices: number;
  paidInvoices: number;
  pendingInvoices: number;
  overdueInvoices: number;
  totalAmountKes: string;
  paidAmountKes: string;
  pendingAmountKes: string;
  overdueAmountKes: string;
}

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

/**
 * Get the owner type and ID for the current user
 */
export function getCurrentOwnerInfo(): { ownerType: OwnerType; ownerId: string } {
  const userInfo = loadUserInfo();
  if (!userInfo?.organizationId) {
    throw new Error('No organization ID found');
  }

  // Whose wallet: the organisation the person signed in to. Institution accounts
  // (schools, churches, hospitals…) own institution wallets, everyone else a business
  // wallet. Decided from the account kind, not from the organisation type string,
  // which listed some institution types and missed others.
  return {
    ownerType: userInfo.accountType === 'Institution' ? OwnerType.InstitutionAccount : OwnerType.BusinessAccount,
    ownerId: userInfo.organizationId,
  };
}

// ============================================================================
// PAYMENT ACCOUNT QUERIES
// ============================================================================

export const GET_PAYMENT_ACCOUNTS_BY_OWNER = `
  query GetPaymentAccountsByOwner($ownerType: OwnerType!, $ownerId: String!) {
    getPaymentAccountsByOwner(ownerType: $ownerType, ownerId: $ownerId) {
      id
      ownerType
      ownerId
      businessId
      accountName
      paymentMethodType
      status
      mpesaPaybill
      mpesaAccountName
      bankName
      bankAccountNumber
      bankBranch
      accountHolderName
      cardLastFour
      cardBrand
      cardExpiryMonth
      cardExpiryYear
      isDefault
      isVerified
      verifiedAt
      notes
      createdAt
      updatedAt
    }
  }
`;

export const GET_PAYMENT_ACCOUNT = `
  query GetPaymentAccount($accountId: String!) {
    getPaymentAccount(accountId: $accountId) {
      id
      ownerType
      ownerId
      businessId
      accountName
      paymentMethodType
      status
      mpesaPaybill
      mpesaAccountName
      bankName
      bankAccountNumber
      bankBranch
      accountHolderName
      cardLastFour
      cardBrand
      cardExpiryMonth
      cardExpiryYear
      isDefault
      isVerified
      verifiedAt
      notes
      createdAt
      updatedAt
    }
  }
`;

// ============================================================================
// INVOICE QUERIES
// ============================================================================

export const GET_INVOICES_BY_ISSUER = `
  query GetInvoicesByIssuer(
    $issuerType: OwnerType!
    $issuerId: String!
    $status: InvoiceStatus
  ) {
    getInvoicesByIssuer(
      issuerType: $issuerType
      issuerId: $issuerId
      status: $status
    ) {
      id
      invoiceNumber
      issuerType
      issuerId
      businessId
      recipientType
      recipientId
      invoiceType
      title
      description
      subtotalKes
      taxKes
      discountKes
      totalAmountKes
      paidAmountKes
      balanceKes
      lateFeeKes
      lateFeePercentage
      lateFeeAppliedAt
      issueDate
      dueDate
      paidAt
      status
      paymentAccountId
      billingScheduleId
      notes
      termsAndConditions
      createdBy
      createdAt
      updatedAt
    }
  }
`;

export const GET_INVOICE = `
  query GetInvoice($invoiceId: String!) {
    getInvoice(invoiceId: $invoiceId) {
      id
      invoiceNumber
      issuerType
      issuerId
      businessId
      recipientType
      recipientId
      invoiceType
      title
      description
      subtotalKes
      taxKes
      discountKes
      totalAmountKes
      paidAmountKes
      balanceKes
      lateFeeKes
      lateFeePercentage
      lateFeeAppliedAt
      issueDate
      dueDate
      paidAt
      status
      paymentAccountId
      billingScheduleId
      notes
      termsAndConditions
      createdBy
      createdAt
      updatedAt
    }
  }
`;

export const GET_OVERDUE_INVOICES_BY_ISSUER = `
  query GetOverdueInvoicesByIssuer(
    $issuerType: OwnerType!
    $issuerId: String!
  ) {
    getOverdueInvoicesByIssuer(
      issuerType: $issuerType
      issuerId: $issuerId
    ) {
      id
      invoiceNumber
      issuerType
      issuerId
      businessId
      recipientType
      recipientId
      invoiceType
      title
      description
      subtotalKes
      taxKes
      discountKes
      totalAmountKes
      paidAmountKes
      balanceKes
      lateFeeKes
      issueDate
      dueDate
      paidAt
      status
      paymentAccountId
      createdAt
      updatedAt
    }
  }
`;

// ============================================================================
// API FUNCTIONS
// ============================================================================

/**
 * Get payment accounts owned by current user
 */
export async function getPaymentAccountsByOwner(): Promise<PaymentAccount[]> {
  const { ownerType, ownerId } = getCurrentOwnerInfo();

  const data = await graphql<{ getPaymentAccountsByOwner: PaymentAccount[] }>(
    GET_PAYMENT_ACCOUNTS_BY_OWNER,
    { ownerType, ownerId }
  );
  return data.getPaymentAccountsByOwner || [];
}

/**
 * Get a specific payment account
 */
export async function getPaymentAccount(accountId: string): Promise<PaymentAccount> {
  const data = await graphql<{ getPaymentAccount: PaymentAccount }>(
    GET_PAYMENT_ACCOUNT,
    { accountId }
  );
  return data.getPaymentAccount;
}

/**
 * Get invoices issued by current user
 */
export async function getInvoicesByIssuer(status?: InvoiceStatus): Promise<Invoice[]> {
  const { ownerType, ownerId } = getCurrentOwnerInfo();

  const data = await graphql<{ getInvoicesByIssuer: Invoice[] }>(
    GET_INVOICES_BY_ISSUER,
    { issuerType: ownerType, issuerId: ownerId, status }
  );
  return data.getInvoicesByIssuer || [];
}

/**
 * Get a specific invoice
 */
export async function getInvoice(invoiceId: string): Promise<Invoice> {
  const data = await graphql<{ getInvoice: Invoice }>(
    GET_INVOICE,
    { invoiceId }
  );
  return data.getInvoice;
}

/**
 * Get overdue invoices issued by current user
 */
export async function getOverdueInvoicesByIssuer(): Promise<Invoice[]> {
  const { ownerType, ownerId} = getCurrentOwnerInfo();

  const data = await graphql<{ getOverdueInvoicesByIssuer: Invoice[] }>(
    GET_OVERDUE_INVOICES_BY_ISSUER,
    { issuerType: ownerType, issuerId: ownerId }
  );
  return data.getOverdueInvoicesByIssuer || [];
}

// ============================================================================
// WALLET TYPES
// ============================================================================

export interface WalletBalance {
  id: string;
  ownerType: OwnerType;
  ownerId: string;
  balanceKes: string;
  availableBalanceKes: string;
  pendingBalanceKes: string;
  dailySpendLimitKes: string;
  /** Spent today, counted against dailySpendLimitKes */
  dailySpentKes: string;
  isFrozen: boolean;
  frozenReason?: string;
  isActive: boolean;
  createdAt: string;
}

export interface PaymentOperationResponse {
  success: boolean;
  message: string;
  transactionId?: string;
  invoiceId?: string;
}

// ============================================================================
// WALLET QUERIES
// ============================================================================

export const GET_WALLET_BALANCE = `
  query GetWalletBalance($ownerType: OwnerType!, $ownerId: String!) {
    getWalletBalance(ownerType: $ownerType, ownerId: $ownerId) {
      id
      ownerType
      ownerId
      balanceKes
      availableBalanceKes
      pendingBalanceKes
      dailySpendLimitKes
      dailySpentKes
      isFrozen
      frozenReason
      isActive
      createdAt
    }
  }
`;

// ============================================================================
// WALLET MUTATIONS
// ============================================================================

export const FREEZE_WALLET = `
  mutation FreezeWallet($ownerType: OwnerType!, $ownerId: String!, $reason: String!) {
    freezeWallet(ownerType: $ownerType, ownerId: $ownerId, reason: $reason) {
      id
      ownerType
      ownerId
      balanceKes
      availableBalanceKes
      isFrozen
      frozenReason
    }
  }
`;

export const UNFREEZE_WALLET = `
  mutation UnfreezeWallet($ownerType: OwnerType!, $ownerId: String!) {
    unfreezeWallet(ownerType: $ownerType, ownerId: $ownerId) {
      id
      ownerType
      ownerId
      balanceKes
      availableBalanceKes
      isFrozen
    }
  }
`;

export const PAY_INVOICE_FROM_WALLET = `
  mutation PayInvoiceFromWallet(
    $payerOwnerType: OwnerType!
    $payerOwnerId: String!
    $invoiceId: String!
    $amountKes: String
  ) {
    payInvoiceFromWallet(
      payerOwnerType: $payerOwnerType
      payerOwnerId: $payerOwnerId
      invoiceId: $invoiceId
      amountKes: $amountKes
    ) {
      success
      message
      transactionId
      invoiceId
    }
  }
`;

// ============================================================================
// WALLET API FUNCTIONS
// ============================================================================

/**
 * Get wallet balance for current user
 */
export async function getWalletBalance(): Promise<WalletBalance | null> {
  const { ownerType, ownerId } = getCurrentOwnerInfo();

  try {
    const data = await graphql<{ getWalletBalance: WalletBalance }>(
      GET_WALLET_BALANCE,
      { ownerType, ownerId }
    );
    return data.getWalletBalance;
  } catch (error) {
    console.error('Failed to get wallet balance:', error);
    return null;
  }
}

export type WalletTransactionType = 'deposit' | 'withdrawal' | 'payment' | 'refund' | 'transfer' | 'fee' | 'reversal' | 'hold' | 'release';
export type WalletTransactionStatus = 'pending' | 'processing' | 'completed' | 'failed' | 'cancelled' | 'refunded' | 'reversed';

export interface WalletTransaction {
  id: string;
  transactionReference: string;
  transactionType: WalletTransactionType;
  amountKes: string;
  feeKes: string;
  netAmountKes: string;
  balanceAfterKes: string;
  status: WalletTransactionStatus;
  description?: string;
  createdAt: string;
}

const WALLET_TRANSACTION_FIELDS = `
  id
  transactionReference
  transactionType
  amountKes
  feeKes
  netAmountKes
  balanceAfterKes
  status
  description
  createdAt
`;

/** The wallet's latest movements, newest first. */
export async function getWalletTransactions(limit = 50, transactionType?: WalletTransactionType): Promise<WalletTransaction[]> {
  const { ownerType, ownerId } = getCurrentOwnerInfo();
  const data = await graphql<{ getWalletTransactions: WalletTransaction[] }>(
    `query WalletTransactions($ownerType: OwnerType!, $ownerId: String!, $transactionType: WalletTransactionType, $limit: Int) {
      getWalletTransactions(ownerType: $ownerType, ownerId: $ownerId, transactionType: $transactionType, limit: $limit) { ${WALLET_TRANSACTION_FIELDS} }
    }`,
    { ownerType, ownerId, transactionType, limit },
  );
  return data.getWalletTransactions;
}

/** One movement, e.g. to follow a top-up until M-Pesa confirms it. */
export async function getWalletTransaction(transactionId: string): Promise<WalletTransaction> {
  const data = await graphql<{ getWalletTransaction: WalletTransaction }>(
    `query WalletTransaction($transactionId: String!) { getWalletTransaction(transactionId: $transactionId) { ${WALLET_TRANSACTION_FIELDS} } }`,
    { transactionId },
  );
  return data.getWalletTransaction;
}

/**
 * Add money to the organisation's wallet by M-Pesa: the phone gets a prompt, and the
 * money lands once the PIN is entered. Returns the pending deposit's id.
 */
export async function topUpWalletByMpesa(amountKes: string, phoneNumber: string): Promise<PaymentOperationResponse> {
  const { ownerType, ownerId } = getCurrentOwnerInfo();
  const data = await graphql<{ topUpWallet: PaymentOperationResponse }>(
    `mutation TopUp($ownerType: OwnerType!, $ownerId: String!, $amountKes: String!, $paymentMethod: PaymentMethodType!, $phoneNumber: String) {
      topUpWallet(ownerType: $ownerType, ownerId: $ownerId, amountKes: $amountKes, paymentMethod: $paymentMethod, phoneNumber: $phoneNumber) { success message transactionId invoiceId }
    }`,
    { ownerType, ownerId, amountKes, paymentMethod: 'mpesa', phoneNumber },
  );
  return data.topUpWallet;
}

/**
 * Freeze wallet
 */
export async function freezeWallet(reason: string): Promise<WalletBalance> {
  const { ownerType, ownerId } = getCurrentOwnerInfo();

  const data = await graphql<{ freezeWallet: WalletBalance }>(
    FREEZE_WALLET,
    { ownerType, ownerId, reason }
  );
  return data.freezeWallet;
}

/**
 * Unfreeze wallet
 */
export async function unfreezeWallet(): Promise<WalletBalance> {
  const { ownerType, ownerId } = getCurrentOwnerInfo();

  const data = await graphql<{ unfreezeWallet: WalletBalance }>(
    UNFREEZE_WALLET,
    { ownerType, ownerId }
  );
  return data.unfreezeWallet;
}

/**
 * Pay invoice from wallet
 */
export async function payInvoiceFromWallet(
  invoiceId: string,
  amountKes?: string
): Promise<PaymentOperationResponse> {
  const { ownerType, ownerId } = getCurrentOwnerInfo();

  const data = await graphql<{ payInvoiceFromWallet: PaymentOperationResponse }>(
    PAY_INVOICE_FROM_WALLET,
    {
      payerOwnerType: ownerType,
      payerOwnerId: ownerId,
      invoiceId,
      amountKes,
    }
  );
  return data.payInvoiceFromWallet;
}

// ============================================================================
// RECONCILIATION TYPES
// ============================================================================

export interface StatementUploadResult {
  success: boolean;
  statementReference: string;
  totalRows: number;
  importedRows: number;
  skippedRows: number;
  errors: string[];
}

export interface ReconciliationMatchResult {
  success: boolean;
  totalMatches: number;
  reconciledCount: number;
  errors: string[];
}

// ============================================================================
// RECONCILIATION MUTATIONS
// ============================================================================

export const UPLOAD_STATEMENT = `
  mutation UploadStatement(
    $ownerType: OwnerType!
    $ownerId: String!
    $filename: String!
    $csvContent: String!
  ) {
    uploadStatement(
      ownerType: $ownerType
      ownerId: $ownerId
      filename: $filename
      csvContent: $csvContent
    ) {
      success
      statementReference
      totalRows
      importedRows
      skippedRows
      errors
    }
  }
`;

export const AUTO_MATCH_STATEMENTS = `
  mutation AutoMatchStatements(
    $ownerType: OwnerType!
    $ownerId: String!
    $statementReference: String!
    $minConfidence: Int
  ) {
    autoMatchStatements(
      ownerType: $ownerType
      ownerId: $ownerId
      statementReference: $statementReference
      minConfidence: $minConfidence
    ) {
      success
      totalMatches
      reconciledCount
      errors
    }
  }
`;

// ============================================================================
// RECONCILIATION API FUNCTIONS
// ============================================================================

/**
 * Upload bank or M-Pesa statement CSV
 */
export async function uploadStatement(
  filename: string,
  csvContent: string
): Promise<StatementUploadResult> {
  const { ownerType, ownerId } = getCurrentOwnerInfo();

  const data = await graphql<{ uploadStatement: StatementUploadResult }>(
    UPLOAD_STATEMENT,
    {
      ownerType,
      ownerId,
      filename,
      csvContent,
    }
  );
  return data.uploadStatement;
}

/**
 * Automatically match statements with transactions
 */
export async function autoMatchStatements(
  statementReference: string,
  minConfidence?: number
): Promise<ReconciliationMatchResult> {
  const { ownerType, ownerId } = getCurrentOwnerInfo();

  const data = await graphql<{ autoMatchStatements: ReconciliationMatchResult }>(
    AUTO_MATCH_STATEMENTS,
    {
      ownerType,
      ownerId,
      statementReference,
      minConfidence,
    }
  );
  return data.autoMatchStatements;
}

// ============================================================================
// ACCOUNTS, INVOICES AND PAYMENTS: WRITES
// Each mirrors a mutation in backend/src/graphql/mutations/payments*.rs; money is a
// string so the decimal survives the trip.
// ============================================================================

const ACCOUNT_FIELDS = `id ownerType ownerId accountName paymentMethodType status mpesaPaybill mpesaAccountName bankName bankAccountNumber bankBranch accountHolderName cardLastFour cardBrand isDefault isVerified verifiedAt notes createdAt updatedAt`;

export interface NewPaymentAccount {
  accountName: string;
  paymentMethodType: PaymentMethodType;
  mpesaPaybill?: string;
  mpesaAccountName?: string;
  mpesaShortcode?: string;
  bankName?: string;
  bankAccountNumber?: string;
  bankBranch?: string;
  bankSwiftCode?: string;
  accountHolderName?: string;
  isDefault?: boolean;
  notes?: string;
}

/** Add a paybill, till or bank account where the organisation is paid. */
export async function createPaymentAccount(input: NewPaymentAccount): Promise<PaymentAccount> {
  const { ownerType, ownerId } = getCurrentOwnerInfo();
  const data = await graphql<{ createPaymentAccount: PaymentAccount }>(
    `mutation CreatePaymentAccount($input: CreatePaymentAccountInput!) { createPaymentAccount(input: $input) { ${ACCOUNT_FIELDS} } }`,
    { input: { ...input, ownerType, ownerId } },
  );
  return data.createPaymentAccount;
}

export async function updatePaymentAccount(input: {
  accountId: string;
  accountName?: string;
  status?: PaymentAccountStatus;
  isDefault?: boolean;
  notes?: string;
}): Promise<PaymentAccount> {
  const data = await graphql<{ updatePaymentAccount: PaymentAccount }>(
    `mutation UpdatePaymentAccount($input: UpdatePaymentAccountInput!) { updatePaymentAccount(input: $input) { ${ACCOUNT_FIELDS} } }`,
    { input },
  );
  return data.updatePaymentAccount;
}

export async function deletePaymentAccount(accountId: string): Promise<PaymentOperationResponse> {
  const data = await graphql<{ deletePaymentAccount: PaymentOperationResponse }>(
    `mutation DeletePaymentAccount($accountId: String!) { deletePaymentAccount(accountId: $accountId) { success message } }`,
    { accountId },
  );
  return data.deletePaymentAccount;
}

/** Who a Kastaem account number belongs to; how an invoice finds its recipient. */
export interface AccountLookup {
  found: boolean;
  accountType?: OwnerType;
  accountId?: string;
  accountName?: string;
  accountNumber?: string;
}

export async function lookupAccountByNumber(accountNumber: string): Promise<AccountLookup> {
  const data = await graphql<{ lookupAccountByNumber: AccountLookup }>(
    `query LookupAccount($accountNumber: String!) { lookupAccountByNumber(accountNumber: $accountNumber) { found accountType accountId accountName accountNumber } }`,
    { accountNumber },
  );
  return data.lookupAccountByNumber;
}

export type InvoiceType = 'service' | 'subscription' | 'tuition' | 'membership' | 'rent' | 'utilities' | 'maintenance' | 'license' | 'custom';

export interface NewInvoice {
  recipientType: OwnerType;
  recipientId: string;
  invoiceType: InvoiceType;
  title: string;
  description?: string;
  lineItems: { description: string; quantity: string; unitPriceKes: string }[];
  discountKes?: string;
  lateFeePercentage?: string;
  /** YYYY-MM-DD */
  issueDate: string;
  /** YYYY-MM-DD */
  dueDate: string;
  paymentAccountId?: string;
  notes?: string;
}

/** Bill someone, from the organisation, with itemised lines. */
export async function createInvoiceWithItems(input: NewInvoice): Promise<Invoice> {
  const { ownerType, ownerId } = getCurrentOwnerInfo();
  const data = await graphql<{ createInvoiceWithItems: Invoice }>(
    `mutation CreateInvoice($input: CreateInvoiceWithItemsInput!) { createInvoiceWithItems(input: $input) { id invoiceNumber } }`,
    { input: { ...input, issuerType: ownerType, issuerId: ownerId } },
  );
  return data.createInvoiceWithItems;
}

export interface InvoiceLineItem {
  id: string;
  itemNumber: number;
  description: string;
  quantity: string;
  unitPriceKes: string;
  taxAmountKes: string;
  discountAmountKes: string;
  totalKes: string;
}

export async function getInvoiceLineItems(invoiceId: string): Promise<InvoiceLineItem[]> {
  const data = await graphql<{ getInvoiceLineItems: InvoiceLineItem[] }>(
    `query InvoiceLines($invoiceId: String!) { getInvoiceLineItems(invoiceId: $invoiceId) { id itemNumber description quantity unitPriceKes taxAmountKes discountAmountKes totalKes } }`,
    { invoiceId },
  );
  return data.getInvoiceLineItems;
}

export type InvoicePaymentMethod = 'cash' | 'mpesa' | 'bank_transfer' | 'cheque' | 'card' | 'other';

/**
 * Record money received outside Kastaem (cash, M-Pesa to your own paybill, a bank
 * transfer, a cheque, a card terminal) against an invoice. Returns the updated invoice.
 * A reference recorded before is refused by the server.
 */
export async function recordInvoicePayment(input: {
  invoiceId: string;
  amountKes: string;
  method: InvoicePaymentMethod;
  reference?: string;
  note?: string;
  /** ISO date-time; now if left out */
  receivedAt?: string;
}): Promise<{ id: string; balanceKes: string; status: string }> {
  const data = await graphql<{ recordInvoicePayment: { id: string; balanceKes: string; status: string } }>(
    `mutation RecordInvoicePayment($input: RecordInvoicePaymentInput!) { recordInvoicePayment(input: $input) { id balanceKes status } }`,
    { input },
  );
  return data.recordInvoicePayment;
}

export interface InvoicePayment {
  id: string;
  amountKes: string;
  method: InvoicePaymentMethod | 'wallet';
  reference?: string | null;
  note?: string | null;
  feeKes: string;
  receivedAt: string;
  createdAt: string;
}

/** Every payment on an invoice, newest first, by hand or from a wallet. */
export async function getInvoicePayments(invoiceId: string): Promise<InvoicePayment[]> {
  const data = await graphql<{ getInvoicePayments: InvoicePayment[] }>(
    `query InvoicePayments($invoiceId: String!) { getInvoicePayments(invoiceId: $invoiceId) { id amountKes method reference note feeKes receivedAt createdAt } }`,
    { invoiceId },
  );
  return data.getInvoicePayments;
}

export interface PaymentTransaction {
  id: string;
  transactionReference: string;
  invoiceId?: string;
  amountKes: string;
  netAmountKes: string;
  paymentMethod: 'mpesa' | 'flutterwave' | 'intasend' | 'wallet' | 'manual';
  gatewayReference?: string;
  status: string;
  isReconciled: boolean;
  description?: string;
  customerPhone?: string;
  initiatedAt: string;
  completedAt?: string;
}

/**
 * Payments received that aren't yet matched to a bank or M-Pesa statement line.
 */
export async function getUnreconciledTransactions(limit = 100): Promise<PaymentTransaction[]> {
  const { ownerType, ownerId } = getCurrentOwnerInfo();
  const data = await graphql<{ getUnreconciledTransactions: PaymentTransaction[] }>(
    `query Unreconciled($ownerType: OwnerType!, $ownerId: String!, $limit: Int) {
      getUnreconciledTransactions(ownerType: $ownerType, ownerId: $ownerId, limit: $limit) {
        id transactionReference invoiceId amountKes netAmountKes paymentMethod gatewayReference status isReconciled description customerPhone initiatedAt completedAt
      }
    }`,
    { ownerType, ownerId, limit },
  );
  return data.getUnreconciledTransactions;
}

/** Mark one payment as matched to a statement line by hand. */
export async function reconcilePaymentTransaction(transactionId: string, externalReference: string, notes?: string): Promise<void> {
  await graphql(
    `mutation Reconcile($transactionId: String!, $externalReference: String!, $notes: String) { reconcilePaymentTransaction(transactionId: $transactionId, externalReference: $externalReference, notes: $notes) { id } }`,
    { transactionId, externalReference, notes },
  );
}
