/**
 * "Pay with": the payer's choice of wallet, M-Pesa or card (lib/pay-options.ts). Ways that
 * can't be used now are shown greyed out with the reason ("Your wallet has KES 120. Top
 * up, or choose another way."), so nobody wonders where an option went.
 */
import { CreditCard, Smartphone, Wallet } from 'lucide-react'
import type { PayChoice, PayMethod } from '@/lib/pay-options'

const ICONS: Record<PayMethod, typeof Wallet> = { wallet: Wallet, mpesa: Smartphone, card: CreditCard }

export function PayMethodPicker({
  methods,
  value,
  onChange,
}: {
  methods: PayChoice[]
  value: PayMethod | null
  onChange: (m: PayMethod) => void
}) {
  return (
    <div role="radiogroup" aria-label="Pay with" className="space-y-2">
      <p className="text-sm font-medium text-zinc-900 dark:text-white">Pay with</p>
      {methods.map((c) => {
        const Icon = ICONS[c.method]
        const selected = value === c.method
        return (
          <button
            key={c.method}
            type="button"
            role="radio"
            aria-checked={selected}
            disabled={!c.available}
            onClick={() => onChange(c.method)}
            className={[
              'flex w-full items-start gap-3 rounded-lg border p-3 text-left transition',
              selected
                ? 'border-blue-500 bg-blue-50 dark:border-blue-400 dark:bg-blue-950/30'
                : 'border-zinc-200 hover:border-zinc-300 dark:border-zinc-700',
              c.available ? '' : 'cursor-not-allowed opacity-60',
            ].join(' ')}
          >
            <Icon className="mt-0.5 size-4 shrink-0 text-zinc-500" />
            <span>
              <span className="block text-sm font-medium text-zinc-900 dark:text-white">{c.label}</span>
              {c.note && <span className="block text-xs text-zinc-500">{c.note}</span>}
            </span>
          </button>
        )
      })}
    </div>
  )
}
