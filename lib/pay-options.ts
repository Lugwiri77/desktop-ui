/**
 * How the payer chooses to pay: the same choice for every service (backend
 * src/services/checkout.rs, GET /api/pay-options).
 *
 * The server lists what's open to this payer, with a choice already made (the wallet
 * when it holds enough, else M-Pesa, else card). Each pay call takes the chosen method
 * and checks it again. Card means a Paystack page (cards, Airtel Money, PesaLink), opened
 * in the system browser; the screen then waits for the payment like an M-Pesa one.
 */
import { get } from './api'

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
}

export type PayService = 'stay' | 'ticket' | 'paid_chat' | 'taxi_ride' | 'taxi_tip'

export function getPayOptions(service: PayService, amount: number): Promise<PayOptions> {
  return get<PayOptions>(`/api/pay-options?service=${service}&amount=${encodeURIComponent(String(amount))}`)
}

/** The Paystack page, in the system browser (only checkout.paystack.com is allowed) */
export async function openCheckout(url: string): Promise<void> {
  try {
    const { openUrl } = await import('@tauri-apps/plugin-opener')
    await openUrl(url)
  } catch {
    window.open(url, '_blank', 'noopener')
  }
}
