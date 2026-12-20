/**
 * How the payer chooses to pay: the same choice for every service (backend
 * src/services/checkout.rs, GET /api/pay-options).
 *
 * The server lists what's open to this payer, with a choice already made (the wallet
 * when it holds enough, else M-Pesa, else card). Each pay call takes the chosen method
 * and checks it again. Card means a Paystack page (cards, Airtel Money, PesaLink), opened
 * in the system browser; the screen then waits for the payment like an M-Pesa one.
 */
import { apiRequest, get } from './api'

export type PayMethod = 'wallet' | 'mpesa' | 'card'

export interface PayChoice {
  method: PayMethod
  label: string
  /** False: shown but can't be used now; `note` says why */
  available: boolean
  note: string | null
}

export interface PayOptions {
  methods: PayChoice[]
  default: PayMethod | null
  wallet_available: number
  amount: number
  /** Cards the payer kept (backend services/saved_cards.rs) */
  saved_cards?: KeptCard[]
  /** M-Pesa numbers they paid from lately, "0712 345 678" */
  mpesa_numbers?: string[]
  /** Chamas and giving: Kastaem's fee on this amount, when there is one (backend services/kastaem_fees.rs) */
  kastaem_fee?: KastaemFee
}

export interface KastaemFee {
  feeKes: number
  /** true: added to what the payer pays; false: taken from what the chama or organisation gets */
  payerPays: boolean
  /** What the payer pays */
  totalKes: number
  passedOnKes: number
}

export interface KeptCard {
  id: string
  /** "Visa •••• 4081" */
  label: string
  brand: string | null
  last4: string | null
  /** "08/27" */
  expires: string | null
  expired: boolean
}

export interface PaymentMethods {
  cards: KeptCard[]
  mpesaNumbers: string[]
}

let choosing: Promise<unknown> | null = null

/**
 * What was picked under "Card": a kept card (charged at once), or a new card kept after
 * paying if `save`. The next card payment, within 15 minutes, uses it once.
 */
export function setCardChoice(card: string | null, save: boolean): Promise<unknown> {
  choosing = apiRequest('/api/pay/card-choice', { method: 'PUT', body: { card, save } }).catch(() => undefined)
  return choosing
}

/** Pay buttons wait for the card choice to be stored before starting a card payment */
export async function cardChoiceReady(): Promise<void> {
  if (choosing) await choosing
}

export function getPaymentMethods(): Promise<PaymentMethods> {
  return apiRequest<PaymentMethods>('/api/payment-methods')
}

export function forgetCard(id: string): Promise<{ message: string }> {
  return apiRequest(`/api/payment-methods/cards/${id}`, { method: 'DELETE' })
}

export function forgetNumber(number: string): Promise<{ message: string }> {
  return apiRequest('/api/payment-methods/numbers/forget', { method: 'POST', body: { number } })
}


export type PayService = 'stay' | 'ticket' | 'paid_chat' | 'taxi_ride' | 'taxi_tip' | 'chama' | 'giving'

export function getPayOptions(service: PayService, amount: number): Promise<PayOptions> {
  return get<PayOptions>(`/api/pay-options?service=${service}&amount=${encodeURIComponent(String(amount))}`)
}

/** The Paystack page, in the system browser (only checkout.paystack.com is allowed) */
export async function openCheckout(url: string): Promise<void> {
  // A kept card was charged: nothing to open, the screen keeps checking
  if (url.includes('kept_card=1')) return
  try {
    const { openUrl } = await import('@tauri-apps/plugin-opener')
    await openUrl(url)
  } catch {
    window.open(url, '_blank', 'noopener')
  }
}
