/**
 * "Pay with": the payer's choice of wallet, M-Pesa or card (lib/pay-options.ts). Ways that
 * can't be used now are shown greyed out with the reason ("Your wallet has KES 120. Top
 * up, or choose another way."), so nobody wonders where an option went.
 *
 * Under "Card": the payer's kept cards (charged at once, no card page) or a new card, with
 * "Save this card for next time". The choice is stored as it's made (setCardChoice); pay
 * buttons wait for it with cardChoiceReady() before paying.
 */
import { useEffect, useState } from 'react'
import { CreditCard, Smartphone, Wallet } from 'lucide-react'
import { setCardChoice, type KastaemFee, type KeptCard, type PayChoice, type PayMethod } from '@/lib/pay-options'

const ICONS: Record<PayMethod, typeof Wallet> = { wallet: Wallet, mpesa: Smartphone, card: CreditCard }

export function PayMethodPicker({
  methods,
  value,
  onChange,
  savedCards,
}: {
  methods: PayChoice[]
  value: PayMethod | null
  onChange: (m: PayMethod) => void
  /** The payer's kept cards (PayOptions.saved_cards) */
  savedCards?: KeptCard[]
}) {
  return (
    <div role="radiogroup" aria-label="Pay with" className="space-y-2">
      <p className="text-sm font-medium text-zinc-900 dark:text-white">Pay with</p>
      {methods.map((c) => {
        const Icon = ICONS[c.method]
        const selected = value === c.method
        return (
          <div key={c.method}>
          <button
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
          {c.method === 'card' && selected && savedCards && <CardChoice cards={savedCards} />}
          </div>
        )
      })}
    </div>
  )
}

/** A kept card or a new one; the most recently used card that still works is picked first */
function CardChoice({ cards }: { cards: KeptCard[] }) {
  const usable = cards.filter((c) => !c.expired)
  const [card, setCard] = useState<string | null>(usable[0]?.id ?? null)
  const [save, setSave] = useState(false)
  useEffect(() => {
    void setCardChoice(card, card === null && save)
  }, [card, save])
  return (
    <div className="mt-2 space-y-1.5 pl-7" role="radiogroup" aria-label="Which card">
      {cards.map((k) => (
        <label key={k.id} className={`flex items-center gap-2 text-sm ${k.expired ? 'text-zinc-400' : 'text-zinc-900 dark:text-white'}`}>
          <input type="radio" name="kept-card" disabled={k.expired} checked={card === k.id} onChange={() => setCard(k.id)} />
          <span>
            {k.label}
            {k.expires && <span className="text-xs text-zinc-500"> · {k.expired ? `expired ${k.expires}` : `expires ${k.expires}`}</span>}
          </span>
        </label>
      ))}
      <label className="flex items-center gap-2 text-sm text-zinc-900 dark:text-white">
        <input type="radio" name="kept-card" checked={card === null} onChange={() => setCard(null)} />
        {cards.length ? 'A new card, Airtel Money or PesaLink' : 'Pay on the card page'}
      </label>
      {card === null && (
        <label className="flex items-center gap-2 pl-6 text-xs text-zinc-600 dark:text-zinc-400">
          <input type="checkbox" checked={save} onChange={(e) => setSave(e.target.checked)} />
          Save this card for next time (Paystack keeps it; Kastaem never sees the number)
        </label>
      )}
    </div>
  )
}

/** The M-Pesa numbers the payer used lately, to fill the number field with one tap */
export function SavedNumbers({ numbers, onPick }: { numbers?: string[]; onPick: (n: string) => void }) {
  if (!numbers?.length) return null
  return (
    <div className="mt-2 flex flex-wrap gap-1.5" aria-label="Numbers you've paid from">
      {numbers.map((n) => (
        <button key={n} type="button" onClick={() => onPick(n)} className="rounded-full border border-zinc-200 px-2.5 py-1 text-xs text-zinc-700 hover:border-zinc-300 dark:border-zinc-700 dark:text-zinc-300">
          {n}
        </button>
      ))}
    </div>
  )
}

/** Kastaem's fee on a chama payment or gift, shown before paying (PayOptions.kastaem_fee) */
export function KastaemFeeNote({ fee }: { fee?: KastaemFee }) {
    if (!fee || fee.feeKes <= 0) return null
    const k = new Intl.NumberFormat('en-KE', { style: 'currency', currency: 'KES', maximumFractionDigits: 2 }).format
    return (
        <p className="text-xs text-ink-muted">
            {fee.payerPays
                ? `Includes Kastaem's fee of ${k(fee.feeKes)}. You pay ${k(fee.totalKes)}.`
                : `Kastaem's fee of ${k(fee.feeKes)} comes out of it: ${k(fee.passedOnKes)} reaches the chama.`}
        </p>
    )
}
