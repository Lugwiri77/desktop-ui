/**
 * Settings › Payment methods: the cards this sign-in kept when paying (backend
 * services/saved_cards.rs). Removing a card means Kastaem can't charge it again. Paystack
 * keeps the card; Kastaem never sees its number.
 */
'use client'

import { useCallback, useEffect, useState } from 'react'
import { CreditCard } from 'lucide-react'
import { Button } from '../components/button'
import { LoadingRows, Notice, Panel } from '../components/kastaem-kit'
import { forgetCard, getPaymentMethods, type KeptCard } from '@/lib/pay-options'

export function PaymentMethodsPanel() {
  const [cards, setCards] = useState<KeptCard[] | null>(null)
  const [message, setMessage] = useState<{ tone: 'error' | 'success'; text: string } | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const load = useCallback(() => {
    getPaymentMethods()
      .then((m) => setCards(m.cards))
      .catch((e) => setMessage({ tone: 'error', text: e instanceof Error ? e.message : 'Could not load your saved cards.' }))
  }, [])
  useEffect(load, [load])

  const remove = async (id: string) => {
    setBusy(id)
    try {
      setMessage({ tone: 'success', text: (await forgetCard(id)).message })
      load()
    } catch (e) {
      setMessage({ tone: 'error', text: e instanceof Error ? e.message : 'That didn’t work. Try again.' })
    } finally {
      setBusy(null)
    }
  }

  return (
    <Panel title="Saved cards">
      <div className="space-y-3">
        {message && <Notice tone={message.tone}>{message.text}</Notice>}
        {!cards && !message && <LoadingRows rows={1} />}
        {cards?.length === 0 && (
          <p className="text-sm text-zinc-500">
            None yet. When you pay by card, tick “Save this card for next time” to pay with it in one step.
          </p>
        )}
        {cards?.map((c) => (
          <div key={c.id} className="flex items-center justify-between gap-3 rounded-lg border border-zinc-200 p-3 dark:border-zinc-700">
            <div className="flex items-center gap-3">
              <CreditCard className="size-5 text-zinc-500" />
              <div>
                <p className="text-sm font-medium text-zinc-900 dark:text-white">{c.label}</p>
                {c.expires && <p className={c.expired ? 'text-xs text-red-600' : 'text-xs text-zinc-500'}>{c.expired ? `Expired ${c.expires}` : `Expires ${c.expires}`}</p>}
              </div>
            </div>
            <Button plain disabled={busy === c.id} onClick={() => remove(c.id)}>
              {busy === c.id ? 'Removing…' : 'Remove'}
            </Button>
          </div>
        ))}
      </div>
    </Panel>
  )
}
