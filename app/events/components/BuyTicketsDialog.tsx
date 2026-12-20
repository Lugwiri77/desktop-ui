/**
 * Buying tickets (§19).
 *
 * Free tickets are issued at once. Otherwise the buyer chooses how to pay (wallet, M-Pesa
 * or card: lib/pay-options.ts), with the server's choice already made. For M-Pesa the
 * order waits while the buyer approves the request on their phone; for card while they pay
 * on the Paystack page. This dialog asks the server every few seconds and shows the
 * tickets once it's paid.
 *
 * A refusal here is ordinary — "somebody has just taken the last two" is a normal answer,
 * and the dialog shows the server's own sentence instead of inventing one.
 */

import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Smartphone } from 'lucide-react';
import { Dialog, DialogActions, DialogBody, DialogTitle } from '../../components/dialog';
import { Button } from '../../components/button';
import { Input } from '../../components/input';
import { Field, Label, Description } from '../../components/fieldset';
import { PayMethodPicker, SavedNumbers } from '../../components/pay-method-picker';
import { cardChoiceReady, getPayOptions, openCheckout, PayMethod } from '@/lib/pay-options';
import {
  buyTickets,
  getTicketOrder,
  formatEventWhen,
  formatKes,
  getPriceBreakdown,
  getTicketPrice,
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
  const [phone, setPhone] = useState('');
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  /** An order waiting for the buyer to pay (M-Pesa on their phone, or the card page) */
  const [waitingFor, setWaitingFor] = useState<string | null>(null);
  const [payMethod, setPayMethod] = useState<PayMethod | null>(null);
  /** The card page, to open again if it was closed */
  const [checkoutUrl, setCheckoutUrl] = useState<string | null>(null);

  // Ask the server how the payment went until it's paid or the order has expired
  const order = useQuery({
    queryKey: ['ticket-order', waitingFor],
    queryFn: () => getTicketOrder(waitingFor!),
    enabled: !!waitingFor,
    refetchInterval: 3_000,
  });
  useEffect(() => {
    const o = order.data;
    if (!o || !waitingFor) return;
    if (o.status === 'paid') {
      setWaitingFor(null);
      setResult({ ok: true, message: `Paid. ${o.quantity} ticket${o.quantity === 1 ? '' : 's'} for ${o.eventTitle}.` });
      qc.invalidateQueries({ queryKey: ['events'] });
      qc.invalidateQueries({ queryKey: ['my-tickets'] });
    } else if (o.status === 'expired') {
      setWaitingFor(null);
      setResult({
        ok: false,
        message: o.paymentMessage
          ? `The payment didn't go through: ${o.paymentMessage}. Try again.`
          : 'The payment wasn\'t made in time, so the tickets went back on sale. Try again.',
      });
      qc.invalidateQueries({ queryKey: ['events'] });
    }
  }, [order.data, waitingFor, qc]);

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

  // A promo code, once applied: priced by the server, which checks it again on paying
  const [codeInput, setCodeInput] = useState('');
  const [code, setCode] = useState<string | null>(null);
  const { data: codePriced, isFetching: checkingCode } = useQuery({
    queryKey: ['ticket-price-code', selected?.id, quantity, code],
    queryFn: () => getTicketPrice(selected!.id, quantity, code!),
    enabled: !!selected && !!code,
  });
  const promo = code && codePriced?.promoCode ? codePriced : null;
  const codeProblem = code && !checkingCode ? codePriced?.promoMessage ?? null : null;
  const toPay = promo ? promo.totalKes : breakdown?.buyerPaysKes;
  const total = toPay ? parseFloat(toPay) : 0;
  const { data: payOptions } = useQuery({
    queryKey: ['pay-options', 'ticket', total],
    queryFn: () => getPayOptions('ticket', total),
    enabled: total > 0,
    staleTime: 30_000,
  });
  // The server's choice until the buyer picks; again if theirs stops being open
  useEffect(() => {
    if (!payOptions) return;
    const open = payOptions.methods.find((m) => m.method === payMethod && m.available);
    if (!open) setPayMethod(payOptions.default);
  }, [payOptions, payMethod]);
  const method: PayMethod | null = total > 0 ? payMethod : null;

  const purchase = useMutation({
    mutationFn: async () => {
      if (method === 'card') await cardChoiceReady();
      return buyTickets({
          ticketTypeId: selected!.id,
          quantity,
          holderNames: holderNames.filter((n) => n.trim().length > 0),
          phoneNumber: method === 'mpesa' ? phone.trim() || undefined : undefined,
          payMethod: method ?? undefined,
          promoCode: promo?.promoCode ?? undefined,
        });
    },
    onSuccess: (outcome) => {
      if (outcome.success && outcome.order?.status === 'awaiting_payment') {
        setResult(null);
        setWaitingFor(outcome.order.id);
        if (outcome.checkoutUrl) {
          setCheckoutUrl(outcome.checkoutUrl);
          openCheckout(outcome.checkoutUrl);
        }
        return;
      }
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
    setPhone('');
    setResult(null);
    setWaitingFor(null);
    setCheckoutUrl(null);
    setPayMethod(null);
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

          {waitingFor ? (
              <div className="flex items-start gap-3 rounded-md border border-zinc-200 p-4 text-sm dark:border-zinc-700">
                <Loader2 className="mt-0.5 size-4 shrink-0 animate-spin text-zinc-500" />
                {checkoutUrl ? (
                    <div>
                      <p className="font-medium text-zinc-900 dark:text-white">Finish paying on the card page</p>
                      <p className="text-zinc-600 dark:text-zinc-300">
                        Pay {formatKes(order.data?.totalKes ?? toPay ?? '0')} on the Paystack page that opened in
                        your browser. The seats are held for you, and your tickets show here once it&apos;s paid.
                      </p>
                      <Button plain className="mt-2" onClick={() => openCheckout(checkoutUrl)}>Open the card page again</Button>
                    </div>
                ) : (
                    <div>
                      <p className="font-medium text-zinc-900 dark:text-white">Check your phone</p>
                      <p className="text-zinc-600 dark:text-zinc-300">
                        Enter your M-Pesa PIN to pay {formatKes(order.data?.totalKes ?? toPay ?? '0')}. The seats
                        are held for you for a few minutes, and your tickets show here once it&apos;s paid.
                      </p>
                    </div>
                )}
              </div>
          ) : result?.ok ? (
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
                      {promo ? formatKes(promo.subtotalKes) : breakdown ? formatKes(breakdown.buyerPaysKes) : '…'}
                    </span>
                        </div>
                        {promo && (
                            <>
                              <div className="mt-1 flex items-center justify-between text-green-700 dark:text-green-400">
                                <span>Code {promo.promoCode}</span>
                                <span>−{formatKes(promo.discountKes)}</span>
                              </div>
                              <div className="mt-1 flex items-center justify-between border-t border-zinc-200 pt-1 font-semibold dark:border-zinc-700">
                                <span>To pay</span>
                                <span>{formatKes(promo.totalKes)}</span>
                              </div>
                            </>
                        )}
                        {breakdown && breakdown.commissionBorneBy === 'buyer' && (
                            <p className="mt-1 text-xs text-zinc-500">
                              Includes a {parseFloat(breakdown.commissionPercent)}% service fee of{' '}
                              {formatKes(breakdown.commissionKes)}.
                            </p>
                        )}
                      </div>
                      <Field>
                        <Label>Promo code</Label>
                        {promo ? (
                            <div className="mt-2 flex items-center justify-between rounded-md bg-green-50 px-3 py-1.5 text-sm dark:bg-green-500/10">
                              <span className="font-mono font-semibold">{promo.promoCode}</span>
                              <Button plain onClick={() => { setCode(null); setCodeInput(''); }}>Remove</Button>
                            </div>
                        ) : (
                            <div className="mt-2 flex gap-2">
                              <Input
                                  value={codeInput}
                                  onChange={(e) => setCodeInput(e.target.value)}
                                  onKeyDown={(e) => e.key === 'Enter' && codeInput.trim() && setCode(codeInput.trim())}
                                  placeholder="If you have one"
                              />
                              <Button outline disabled={!codeInput.trim() || checkingCode} onClick={() => setCode(codeInput.trim())}>
                                {checkingCode ? 'Checking…' : 'Apply'}
                              </Button>
                            </div>
                        )}
                        {codeProblem && <p className="mt-1 text-xs text-red-600">{codeProblem}</p>}
                      </Field>
                      {total > 0 && payOptions && (
                          <PayMethodPicker methods={payOptions.methods} value={payMethod} onChange={setPayMethod} savedCards={payOptions.saved_cards} />
                      )}
                      {total > 0 && method === 'mpesa' && (
                          <Field>
                            <Label>M-Pesa number</Label>
                            <Description>
                              <span className="inline-flex items-center gap-1">
                                <Smartphone className="size-3.5" />
                                A payment request goes to this phone. Leave blank to use your account&apos;s number.
                              </span>
                            </Description>
                            <Input
                                type="tel"
                                inputMode="tel"
                                placeholder="07XX XXX XXX"
                                value={phone}
                                onChange={(e) => setPhone(e.target.value)}
                            />
                            <SavedNumbers numbers={payOptions?.mpesa_numbers} onPick={setPhone} />
                          </Field>
                      )}
                    </>
                )}
              </div>
          )}
        </DialogBody>

        <DialogActions>
          <Button plain onClick={close}>
            {result?.ok ? 'Done' : waitingFor ? 'Close' : 'Cancel'}
          </Button>
          {!result?.ok && !nothingOnSale && !waitingFor && (
              <Button
                  disabled={!selected || purchase.isPending || (total > 0 && !method)}
                  onClick={() => purchase.mutate()}
              >
                {purchase.isPending && <Loader2 className="size-4 animate-spin" />}
                {toPay && total === 0 ? 'Get tickets' : `Pay ${toPay ? formatKes(toPay) : ''}`}
              </Button>
          )}
        </DialogActions>
      </Dialog>
  );
}



