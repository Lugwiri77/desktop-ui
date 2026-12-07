/**
 * The tiers of one event — Regular, VIP, VVIP (§19).
 *
 * ---------------------------------------------------------------------------
 * Why tiers are rows on one event, not separate events
 * ---------------------------------------------------------------------------
 *
 * Deciding to go is one decision; which tier is a second, cheaper one taken after. Three
 * events called "Jazz night (VIP)" would also break selling out — VVIP going means the
 * VVIP tier is gone, not the evening — and would list the same night three times in
 * What's on.
 *
 * So the listing shows one card saying "From KES 750" (`lowestPriceKes`, computed on the
 * server) and the tiers appear inside the buying sheet. They come back ordered by price,
 * so Regular, VIP, VVIP fall into that order without anybody configuring it.
 *
 * ---------------------------------------------------------------------------
 * Added one at a time, on purpose
 * ---------------------------------------------------------------------------
 *
 * Each tier is its own `createTicketType` call, and the list above the form is what the
 * server now holds. A form that collected three tiers and sent them together would have to
 * answer "the second one was refused, what happened to the first?" — and the answer would
 * be "it exists", which is exactly the confusion this avoids.
 */

import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Loader2, Plus } from 'lucide-react';
import { Button } from '../../components/button';
import { Input } from '../../components/input';
import { Field, Label, Description } from '../../components/fieldset';
import { Badge } from '../../components/badge';
import {
  createTicketType,
  getPriceBreakdown,
  formatKes,
  tierUnavailableReason,
  TicketType,
} from '@/lib/ticketing-api';

export default function TierEditor({
                                     eventId,
                                     tiers,
                                     onTiersChanged,
                                   }: {
  eventId: string;
  tiers: TicketType[];
  /** Handed the event's tiers as the server now holds them, after each add. */
  onTiersChanged: (tiers: TicketType[]) => void;
}) {
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [quantity, setQuantity] = useState('100');
  const [maxPerBuyer, setMaxPerBuyer] = useState('10');
  const [error, setError] = useState('');
  const [breakdown, setBreakdown] = useState<{
    buyerPays: string;
    commission: string;
    receives: string;
    percent: string;
  } | null>(null);

  /**
   * What this price means for both sides, from the server.
   *
   * Computed there, not here: the rate and who bears it are platform settings a superadmin
   * can change, and a figure this screen worked out itself would be a second opinion about
   * money.
   */
  const refreshBreakdown = async (value: string) => {
    const trimmed = value.trim();
    if (!trimmed || Number.isNaN(parseFloat(trimmed))) {
      setBreakdown(null);
      return;
    }
    try {
      const result = await getPriceBreakdown(trimmed, 1);
      setBreakdown({
        buyerPays: result.buyerPaysKes,
        commission: result.commissionKes,
        receives: result.organiserReceivesKes,
        percent: result.commissionPercent,
      });
    } catch {
      setBreakdown(null);
    }
  };

  const add = useMutation({
    mutationFn: () =>
        createTicketType({
          eventId,
          name: name.trim(),
          priceKes: price.trim() || '0',
          quantityTotal: parseInt(quantity, 10) || 0,
          maxPerBuyer: parseInt(maxPerBuyer, 10) || undefined,
        }),
    onSuccess: (result) => {
      if (!result.success) {
        setError(result.message);
        return;
      }
      setError('');
      onTiersChanged(result.event?.ticketTypes ?? []);
      // Cleared for the next tier, except the quantity and per-buyer limit, which are
      // usually the same across tiers and retyping them three times is a chore.
      setName('');
      setPrice('');
      setBreakdown(null);
    },
    onError: (err: any) => setError(err?.message || 'Could not add that tier.'),
  });

  const canAdd =
      name.trim().length > 0 && price.trim().length > 0 && parseInt(quantity, 10) > 0;

  return (
      <div className="space-y-4">
        {tiers.length > 0 && (
            <div className="rounded-md border border-zinc-200 dark:border-zinc-700">
              <ul className="divide-y divide-zinc-200 dark:divide-zinc-700">
                {tiers.map((tier) => {
                  const reason = tierUnavailableReason(tier);
                  return (
                      <li key={tier.id} className="flex items-center justify-between gap-3 p-3">
                        <div>
                          <p className="text-sm font-medium text-zinc-900 dark:text-white">
                            {tier.name}
                          </p>
                          <p className="text-xs text-zinc-500">
                            {tier.quantitySold}/{tier.quantityTotal} sold · up to{' '}
                            {tier.maxPerBuyer} each
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          {reason && <Badge color="zinc">{reason}</Badge>}
                          <span className="text-sm font-semibold text-zinc-900 dark:text-white">
                      {formatKes(tier.priceKes)}
                    </span>
                        </div>
                      </li>
                  );
                })}
              </ul>
              <p className="border-t border-zinc-200 px-3 py-2 text-xs text-zinc-500 dark:border-zinc-700">
                Buyers see one listing for the event, with these as the choices inside it —
                cheapest first.
              </p>
            </div>
        )}

        {error && (
            <div className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger-text dark:bg-red-950/40 dark:text-red-300">
              {error}
            </div>
        )}

        <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (canAdd) add.mutate();
            }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field>
              <Label>Tier name</Label>
              <Description>Regular, VIP, VVIP, Early bird…</Description>
              <Input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={tiers.length === 0 ? 'Regular' : 'VIP'}
              />
            </Field>
            <Field>
              <Label>Price (KES)</Label>
              <Input
                  value={price}
                  onChange={(e) => {
                    setPrice(e.target.value);
                    void refreshBreakdown(e.target.value);
                  }}
                  placeholder="1500"
                  inputMode="decimal"
              />
            </Field>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field>
              <Label>How many</Label>
              <Input
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  inputMode="numeric"
              />
            </Field>
            <Field>
              <Label>Most one person may buy</Label>
              <Input
                  value={maxPerBuyer}
                  onChange={(e) => setMaxPerBuyer(e.target.value)}
                  inputMode="numeric"
              />
            </Field>
          </div>

          {breakdown && (
              <div className="rounded-md border border-zinc-200 p-3 text-sm dark:border-zinc-700">
                <p className="font-medium text-zinc-900 dark:text-white">Per ticket sold</p>
                <dl className="mt-2 space-y-1 text-zinc-600 dark:text-zinc-300">
                  <Row label="Buyer pays" value={formatKes(breakdown.buyerPays)} />
                  <Row
                      label={`Kastaem commission (${parseFloat(breakdown.percent)}%)`}
                      value={`− ${formatKes(breakdown.commission)}`}
                  />
                  <Row label="You receive" value={formatKes(breakdown.receives)} strong />
                </dl>
              </div>
          )}

          <Button type="submit" disabled={!canAdd || add.isPending}>
            {add.isPending ? (
                <Loader2 className="size-4 animate-spin" />
            ) : (
                <Plus className="size-4" />
            )}
            {tiers.length === 0 ? 'Add tier' : 'Add another tier'}
          </Button>
        </form>
      </div>
  );
}

function Row({
               label,
               value,
               strong,
             }: {
  label: string;
  value: string;
  strong?: boolean;
}) {
  return (
      <div className="flex items-center justify-between gap-4">
        <dt>{label}</dt>
        <dd className={strong ? 'font-semibold text-zinc-900 dark:text-white' : ''}>{value}</dd>
      </div>
  );
}


