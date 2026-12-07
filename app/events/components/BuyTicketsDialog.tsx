/**
 * Buying tickets (§19).
 *
 * ---------------------------------------------------------------------------
 * Paid from the wallet, in one transaction
 * ---------------------------------------------------------------------------
 *
 * `buyTickets` claims the stock, debits the buyer, credits the organiser, writes both
 * ledger entries and issues the codes inside a single database transaction. There is no
 * "reserved" state to hold and no basket to time out: either the whole thing happened or
 * none of it did.
 *
 * Which is why a refusal here is ordinary rather than exceptional — "somebody has just
 * taken the last two" is a normal answer, and the dialog shows the server's own sentence
 * instead of inventing one.
 */

import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Wallet } from 'lucide-react';
import { Dialog, DialogActions, DialogBody, DialogTitle } from '../../components/dialog';
import { Button } from '../../components/button';
import { Input } from '../../components/input';
import { Field, Label, Description } from '../../components/fieldset';
import {
  buyTickets,
  formatEventWhen,
  formatKes,
  getPriceBreakdown,
  tierUnavailableReason,
  TicketingEvent,
  TicketType,
} from '@/lib/ticketing-api';

export default function BuyTicketsDialog({
                                           event,
                                           onClose,
                                         }: {
  event: TicketingEvent | null;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [tierId, setTierId] = useState<string | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [holderNames, setHolderNames] = useState<string[]>([]);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

  const tiers = event?.ticketTypes ?? [];
  const selected: TicketType | null =
      tiers.find((t) => t.id === tierId) ?? tiers.find((t) => t.onSale) ?? null;

  const maxAllowed = selected
      ? Math.max(1, Math.min(selected.maxPerBuyer, selected.quantityAvailable))
      : 1;

  /**
   * What this will cost, from the server.
   *
   * Asked rather than multiplied locally: when the platform charges the *buyer* rather than
   * the organiser there is a fee on top of the face value, and a dialog that quietly showed
   * `price × quantity` would understate what leaves the wallet.
   */
  const { data: breakdown } = useQuery({
    queryKey: ['ticket-price', selected?.id, quantity],
    queryFn: () => getPriceBreakdown(selected!.priceKes, quantity),
    enabled: !!selected,
    staleTime: 60_000,
  });

  const purchase = useMutation({
    mutationFn: () =>
        buyTickets({
          ticketTypeId: selected!.id,
          quantity,
          holderNames: holderNames.filter((n) => n.trim().length > 0),
        }),
    onSuccess: (outcome) => {
      setResult({ ok: outcome.success, message: outcome.message });
      if (outcome.success) {
        qc.invalidateQueries({ queryKey: ['events'] });
        qc.invalidateQueries({ queryKey: ['my-tickets'] });
        qc.invalidateQueries({ queryKey: ['wallet'] });
      } else {
        // Most often the stock has just gone. Redraw the tiers so the sold-out one says so.
        qc.invalidateQueries({ queryKey: ['events'] });
      }
    },
    onError: (err: any) =>
        setResult({ ok: false, message: err?.message || 'The purchase did not go through.' }),
  });

  const close = () => {
    setTierId(null);
    setQuantity(1);
    setHolderNames([]);
    setResult(null);
    onClose();
  };

  const nothingOnSale = useMemo(() => tiers.every((t) => !t.onSale), [tiers]);

  if (!event) return null;

  return (
      <Dialog open={!!event} onClose={close} size="xl">
        <DialogTitle>{event.title}</DialogTitle>

        <DialogBody>
          <p className="mb-4 text-sm text-zinc-500 dark:text-zinc-400">
            {formatEventWhen(event.startsAt)}
            {event.venueName ? ` · ${event.venueName}` : ''}
          </p>

          {result && (
              <div
                  className={[
                    'mb-4 rounded-md px-3 py-2 text-sm',
                    result.ok
                        ? 'bg-success-soft text-success dark:bg-green-950/40 dark:text-green-200'
                        : 'bg-danger-soft text-danger-text dark:bg-red-950/40 dark:text-red-300',
                  ].join(' ')}
              >
                {result.message}
              </div>
          )}

          {result?.ok ? (
              <p className="text-sm text-zinc-600 dark:text-zinc-300">
                Your tickets are under <span className="font-medium">My tickets</span>, each with
                its own code for the door.
              </p>
          ) : nothingOnSale ? (
              <p className="text-sm text-zinc-600 dark:text-zinc-300">
                Nothing is on sale for this event at the moment.
              </p>
          ) : (
              <div className="space-y-4">
                <div className="space-y-2">
                  {tiers.map((tier) => {
                    const reason = tierUnavailableReason(tier);
                    const isSelected = selected?.id === tier.id;
                    return (
                        <button
                            key={tier.id}
                            type="button"
                            disabled={!!reason}
                            onClick={() => {
                              setTierId(tier.id);
                              setQuantity(1);
                              setHolderNames([]);
                            }}
                            className={[
                              'flex w-full items-center justify-between gap-4 rounded-lg border p-3 text-left transition',
                              isSelected
                                  ? 'border-blue-500 bg-blue-50 dark:border-blue-400 dark:bg-blue-950/30'
                                  : 'border-zinc-200 hover:border-zinc-300 dark:border-zinc-700',
                              reason ? 'cursor-not-allowed opacity-60' : '',
                            ].join(' ')}
                        >
                    <span>
                      <span className="block text-sm font-medium text-zinc-900 dark:text-white">
                        {tier.name}
                      </span>
                      {tier.description && (
                          <span className="block text-xs text-zinc-500">{tier.description}</span>
                      )}
                      <span className="block text-xs text-zinc-500">
                        {reason ?? `${tier.quantityAvailable} left`}
                      </span>
                    </span>
                          <span className="text-sm font-semibold text-zinc-900 dark:text-white">
                      {formatKes(tier.priceKes)}
                    </span>
                        </button>
                    );
                  })}
                </div>

                {selected && (
                    <>
                      <Field>
                        <Label>How many</Label>
                        <Description>
                          Up to {maxAllowed} on this tier.
                        </Description>
                        <Input
                            type="number"
                            min={1}
                            max={maxAllowed}
                            value={quantity}
                            onChange={(e) => {
                              const next = Math.max(
                                  1,
                                  Math.min(maxAllowed, parseInt(e.target.value, 10) || 1)
                              );
                              setQuantity(next);
                              setHolderNames((names) => names.slice(0, next));
                            }}
                        />
                      </Field>

                      {quantity > 1 && (
                          <Field>
                            <Label>Who they are for</Label>
                            <Description>
                              Optional — leave blank and a name can be taken at the door. Naming
                              somebody with a Kastaem account puts the ticket in their own app.
                            </Description>
                            <div className="mt-2 space-y-2">
                              {Array.from({ length: quantity }).map((_, index) => (
                                  <Input
                                      key={index}
                                      value={holderNames[index] ?? ''}
                                      placeholder={index === 0 ? 'You' : `Guest ${index + 1}`}
                                      onChange={(e) => {
                                        const next = [...holderNames];
                                        next[index] = e.target.value;
                                        setHolderNames(next);
                                      }}
                                  />
                              ))}
                            </div>
                          </Field>
                      )}

                      <div className="rounded-md border border-zinc-200 p-3 text-sm dark:border-zinc-700">
                        <div className="flex items-center justify-between">
                    <span className="text-zinc-600 dark:text-zinc-300">
                      {quantity} × {selected.name}
                    </span>
                          <span className="font-semibold text-zinc-900 dark:text-white">
                      {breakdown ? formatKes(breakdown.buyerPaysKes) : '…'}
                    </span>
                        </div>
                        {breakdown && breakdown.commissionBorneBy === 'buyer' && (
                            <p className="mt-1 text-xs text-zinc-500">
                              Includes a {parseFloat(breakdown.commissionPercent)}% service fee of{' '}
                              {formatKes(breakdown.commissionKes)}.
                            </p>
                        )}
                        <p className="mt-2 flex items-center gap-1.5 text-xs text-zinc-500">
                          <Wallet className="size-3.5" />
                          Paid from your Kastaem wallet. Top it up under Wallet if the balance is
                          short.
                        </p>
                      </div>
                    </>
                )}
              </div>
          )}
        </DialogBody>

        <DialogActions>
          <Button plain onClick={close}>
            {result?.ok ? 'Done' : 'Cancel'}
          </Button>
          {!result?.ok && !nothingOnSale && (
              <Button
                  disabled={!selected || purchase.isPending}
                  onClick={() => purchase.mutate()}
              >
                {purchase.isPending && <Loader2 className="size-4 animate-spin" />}
                Pay {breakdown ? formatKes(breakdown.buyerPaysKes) : ''}
              </Button>
          )}
        </DialogActions>
      </Dialog>
  );
}



