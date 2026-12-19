# Money screens

The **Money** group in the sidebar, for administrators only. The rules behind it
(wallets, limits, fees, invoices, reconciliation) are the backend's:
[../../backend/docs/payments.md](../../backend/docs/payments.md). Server calls are in
`lib/payments-api.ts`.

| Screen | Folder | What it does |
|---|---|---|
| Payments | `app/payments/` | Overview: billed, collected and owed; latest invoices; where the organisation is paid |
| Wallet | `app/wallet/` | Balance, daily limit, latest movements; freeze and unfreeze |
| Top up | `app/wallet/topup/` | Add money by M-Pesa (STK prompt on the phone) |
| Payment accounts | `app/payments/accounts/` | M-Pesa paybills and tills, bank accounts the organisation is paid into |
| Invoices | `app/payments/invoices/` | Every invoice sent, by status, with search; create and view |
| Transactions | `app/payments/transactions/` | Placeholder: the server has no "all payments received" query yet |
| Arrears | `app/payments/arrears/` | Invoices past due with money owed, oldest first |
| Payouts | `app/payouts/` | Where Kastaem pays the organisation's (or person's) earnings from stays, tickets, paid chats and driving; what's owed and the payouts made. Also open to personal accounts. A change of destination waits a day (`lib/payouts-api.ts`) |
| Pay with (tickets) | `app/events/components/BuyTicketsDialog.tsx`, `app/components/pay-method-picker.tsx` | The buyer chooses wallet, M-Pesa or card from `GET /api/pay-options` (`lib/pay-options.ts`); ways that can't be used are greyed out with the reason. Card opens Paystack's page in the system browser and the dialog waits for it like M-Pesa |
| Work-trip bills | `app/work-trips/billing-tab.tsx` | An organisation on credit pays its monthly transport bill: M-Pesa (a request to a phone) or card, Airtel Money or PesaLink (Paystack's page in the system browser; the bill checks every 5 seconds until it shows paid, with "Open the card page again"). Also shows the paybill and bank details (`lib/work-trips-api.ts`) |
| Reconciliation | `app/payments/reconciliation/` | Statement upload, automatic and manual matching |
| School fees | `app/school-fees/` | Fee structures and bulk fee invoices (schools) |
| Giving | `app/church-giving/` | Gifts by fund; funds and their giving QR codes (churches) |

`/payments/wallet` is an old address; it forwards to `/wallet`.

## Wallet

- **Balance and movements:** `getWalletBalance` and `getWalletTransactions`.
- **Freeze and unfreeze** (administrators): stops all spending from the wallet until
  undone; the reason is recorded.
- **Top-up is M-Pesa only** (`topUpWalletByMpesa`). The page waits for the M-Pesa
  confirmation (it polls the transaction) and then shows the new balance. The backend
  also takes card and bank top-ups (IntaSend checkout); this screen doesn't offer them
  yet.
- Wallets are off at launch until Kastaem switches them on, and spending is limited by
  the organisation's verification tier
  ([../../backend/docs/kyc.md](../../backend/docs/kyc.md)).

## Invoices

- **Create:** the recipient is chosen by their Kastaem account number, looked up and
  shown by name before sending (`lookupAccountByNumber`). Line items and an optional
  discount for the whole invoice (`createInvoiceWithItems`). Schools bill many
  students at once from School fees → bulk invoice.
- **Paying:** recipients pay from the Kastaem app (`payInvoiceFromWallet`). When paid from
  a wallet, the issuing organisation bears the wallet fee.
- **Arrears** are worked out from the due date on this computer's calendar, so an
  invoice shows as late before the server's nightly job marks it `overdue`.

### Recording a payment by hand

"Record a payment" on the invoice page (`app/payments/invoices/view/page.tsx`) is for
money received outside Kastaem. It calls `recordInvoicePayment` with:

- the amount (no more than what's still owed);
- how it was paid: cash, M-Pesa to the organisation's own paybill or till, bank
  transfer, cheque, card terminal or other;
- a reference: required for M-Pesa (the code), bank and cheque, optional otherwise. The
  server refuses a reference recorded before, so the same slip can't be counted twice;
- the date received (today by default; not in the future) and an optional note.

The "Payments" panel lists every payment on the invoice from `getInvoicePayments`,
including wallet payments made in the app, with Kastaem's fee where there was one.
Rent invoices still use `recordManualPayment` (see the backend's real-estate doc).

## Reconciliation

Matches what Kastaem recorded against what actually reached the bank or M-Pesa.

1. **Upload a statement** as CSV (`uploadStatement`). The server detects the kind:
   - bank: `Date, Description, Reference, Debit, Credit, Balance`;
   - M-Pesa: `Date, Receipt, Type, Details, Paid In, Withdrawn, Balance`.

   The first row is the header.
2. **Match automatically** (`autoMatchStatements`): pairs statement lines with recorded
   payments by reference or M-Pesa receipt, amount within KES 1 and date within 3 days,
   keeping matches of 70% confidence or more
   (`backend/src/services/reconciliation_matcher.rs`).
3. **Match by hand:** the page lists payments still unmatched
   (`getUnreconciledTransactions`); pick one and confirm
   (`reconcilePaymentTransaction`).
