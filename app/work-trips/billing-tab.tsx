/**
 * Work trips → Billing: for organisations Kastaem gives credit to (postpaid). Trips billed
 * to the organisation go on its account and come on one bill each month, with one KRA
 * eTIMS invoice. Pay by M-Pesa here, by the paybill with the bill number as the account,
 * or by bank transfer. New billed trips stop at the credit limit, or when a bill is
 * overdue.
 *
 * Lives in app/work-trips/billing-tab.tsx (not a page: a page must have a default export, which is
 * what TS2344 complained about); the work trips page shows it as a tab. No 'use client': it
 * is only rendered from that page.
 */

import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Text } from '@/app/components/text';
import { Badge } from '@/app/components/badge';
import {
    day, getBill, getBilling, kes, monthName, payBillMpesa, when, workError,
    BillTrip, HowToPay, OrgBill,
} from '@/lib/work-trips-api';

const card = 'card p-6';
const input = 'w-full rounded-lg border border-zinc-950/10 bg-white px-3 py-2 text-sm shadow-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20';
const primary = 'inline-flex items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-primary-hover disabled:opacity-50';
const secondary = 'inline-flex items-center justify-center gap-2 rounded-lg bg-white px-4 py-2 text-sm font-semibold text-ink ring-1 ring-zinc-950/10 hover:bg-primary-soft disabled:opacity-50';

type Handlers = { onDone: (text: string) => void; onError: (e: unknown) => void };

export function BillingTab({ onDone, onError }: Handlers) {
    const { data, isLoading, error } = useQuery({ queryKey: ['workBilling'], queryFn: getBilling, refetchInterval: 30_000 });
    const [open, setOpen] = useState<string | null>(null);

    if (isLoading) return <Text>Loading…</Text>;
    if (error) return <div className={`${card} text-danger`}>{workError(error)}</div>;
    if (!data) return null;
    const a = data.account;

    if (!a || !a.postpaid) {
        return (
            <div className={card}>
                <Text>
                    Trips billed to your organisation are paid from its Kastaem wallet when they're booked. To be billed once a month
                    instead, ask Kastaem for a credit account.
                </Text>
                {data.bills.length > 0 && <BillsList bills={data.bills} onOpen={setOpen} />}
                {open && <BillDialog id={open} canPay={data.can_pay} onClose={() => setOpen(null)} onDone={onDone} onError={onError} />}
            </div>
        );
    }

    const usedPct = a.credit_limit > 0 ? Math.min(100, Math.round((a.used / a.credit_limit) * 100)) : 100;
    const thisMonth = data.unbilled_trips.reduce((sum, t) => sum + t.amount, 0);

    return (
        <div className="space-y-6">
            {a.blocked && (
                <div className="rounded-md bg-danger/10 p-4 text-sm text-danger">
                    <strong>Staff can't bill trips to {data.bills[0]?.organization_name ?? 'your organisation'} right now.</strong> {a.blocked}
                </div>
            )}
            <div className="grid gap-4 sm:grid-cols-3">
                <div className={card}>
                    <Text className="text-sm text-zinc-500">Credit used</Text>
                    <div className="mt-1 text-2xl font-semibold">{kes(a.used)}</div>
                    <div className="mt-3 h-2 rounded-full bg-zinc-100 dark:bg-zinc-800">
                        <div
                            className={`h-2 rounded-full ${usedPct >= 90 ? 'bg-danger' : 'bg-primary'}`}
                            style={{ width: `${usedPct}%` }}
                        />
                    </div>
                    <Text className="mt-2 text-xs text-zinc-500">
                        {kes(a.available)} left of {kes(a.credit_limit)}
                    </Text>
                </div>
                <div className={card}>
                    <Text className="text-sm text-zinc-500">To pay</Text>
                    <div className={`mt-1 text-2xl font-semibold ${a.overdue_since ? 'text-danger' : ''}`}>{kes(a.outstanding)}</div>
                    <Text className="mt-2 text-xs text-zinc-500">
                        {a.overdue_since ? `Overdue since ${day(a.overdue_since)}` : `Bills are due ${a.payment_days} days after they're made`}
                    </Text>
                </div>
                <div className={card}>
                    <Text className="text-sm text-zinc-500">This month so far</Text>
                    <div className="mt-1 text-2xl font-semibold">{kes(thisMonth)}</div>
                    <Text className="mt-2 text-xs text-zinc-500">
                        {data.unbilled_trips.length} trip(s), billed on the 1st
                    </Text>
                </div>
            </div>

            <HowToPayCard pay={data.how_to_pay} />

            <div className={card}>
                <h3 className="mb-3 font-semibold">Bills</h3>
                {data.bills.length === 0 ? <Text className="text-sm">No bills yet. The first comes on the 1st of next month.</Text> : <BillsList bills={data.bills} onOpen={setOpen} />}
            </div>

            {data.unbilled_trips.length > 0 && (
                <div className={card}>
                    <h3 className="mb-3 font-semibold">Trips for the next bill</h3>
                    <TripsTable trips={data.unbilled_trips} />
                </div>
            )}

            {open && <BillDialog id={open} canPay={data.can_pay} onClose={() => setOpen(null)} onDone={onDone} onError={onError} />}
        </div>
    );
}

function BillsList({ bills, onOpen }: { bills: OrgBill[]; onOpen: (id: string) => void }) {
    return (
        <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
                <thead>
                <tr className="text-left text-zinc-500">
                    <th className="py-2 pr-3 font-medium">Bill</th>
                    <th className="py-2 pr-3 font-medium">Month</th>
                    <th className="py-2 pr-3 font-medium">Trips</th>
                    <th className="py-2 pr-3 font-medium">Amount</th>
                    <th className="py-2 pr-3 font-medium">Left to pay</th>
                    <th className="py-2 pr-3 font-medium">Due</th>
                </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {bills.map((b) => (
                    <tr key={b.id} className="cursor-pointer hover:bg-zinc-50 dark:hover:bg-zinc-800" onClick={() => onOpen(b.id)}>
                        <td className="py-2 pr-3 font-medium">{b.number}</td>
                        <td className="py-2 pr-3">{monthName(b.period_start)}</td>
                        <td className="py-2 pr-3">{b.trips}</td>
                        <td className="py-2 pr-3">{kes(b.amount)}</td>
                        <td className="py-2 pr-3">{b.status === 'paid' ? <Badge color="green">Paid</Badge> : kes(b.balance)}</td>
                        <td className={`py-2 pr-3 ${b.overdue ? 'font-semibold text-danger' : ''}`}>
                            {day(b.due_on)}
                            {b.overdue && ' (overdue)'}
                        </td>
                    </tr>
                ))}
                </tbody>
            </table>
        </div>
    );
}

function HowToPayCard({ pay, number }: { pay: HowToPay; number?: string }) {
    if (!pay.paybill && !pay.bank_account_number) return null;
    return (
        <div className={card}>
            <h3 className="mb-2 font-semibold">How to pay</h3>
            <div className="grid gap-4 text-sm sm:grid-cols-2">
                {pay.paybill && (
                    <div>
                        <div className="font-medium">M-Pesa</div>
                        <div>Paybill {pay.paybill}</div>
                        <div>Account: {number ?? 'the bill number (e.g. KB-202611-0001)'}</div>
                        <Text className="mt-1 text-xs text-zinc-500">Or pay from the bill here: the request goes to your phone.</Text>
                    </div>
                )}
                {pay.bank_account_number && (
                    <div>
                        <div className="font-medium">Bank transfer</div>
                        <div>{pay.bank_name}{pay.bank_branch ? `, ${pay.bank_branch}` : ''}</div>
                        <div>{pay.bank_account_name}</div>
                        <div>Account {pay.bank_account_number}</div>
                        <Text className="mt-1 text-xs text-zinc-500">Put the bill number in the reference. Kastaem records it when it arrives.</Text>
                    </div>
                )}
            </div>
        </div>
    );
}

function TripsTable({ trips }: { trips: BillTrip[] }) {
    return (
        <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
                <thead>
                <tr className="text-left text-zinc-500">
                    <th className="py-2 pr-3 font-medium">Date</th>
                    <th className="py-2 pr-3 font-medium">Staff</th>
                    <th className="py-2 pr-3 font-medium">Department</th>
                    <th className="py-2 pr-3 font-medium">Trip</th>
                    <th className="py-2 pr-3 text-right font-medium">Amount</th>
                </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {trips.map((t) => (
                    <tr key={t.ride_id}>
                        <td className="py-2 pr-3 whitespace-nowrap">{when(t.completed_at)}</td>
                        <td className="py-2 pr-3">{t.rider_name ?? '—'}</td>
                        <td className="py-2 pr-3">{t.department ?? '—'}</td>
                        <td className="py-2 pr-3 text-zinc-600 dark:text-zinc-400">
                            {t.pickup_address ?? '—'} → {t.destination_address ?? '—'}
                            {t.purpose && <div className="text-xs">{t.purpose}</div>}
                        </td>
                        <td className="py-2 pr-3 text-right whitespace-nowrap">
                            {kes(t.amount)}
                            {t.adjusted_from != null && (
                                <div className="text-xs text-zinc-500">
                                    was {kes(t.adjusted_from)}: {t.adjust_reason}
                                </div>
                            )}
                        </td>
                    </tr>
                ))}
                </tbody>
            </table>
        </div>
    );
}

function BillDialog({ id, canPay, onClose, onDone, onError }: { id: string; canPay: boolean; onClose: () => void } & Handlers) {
    const qc = useQueryClient();
    const { data, isLoading, error } = useQuery({ queryKey: ['workBill', id], queryFn: () => getBill(id), refetchInterval: 15_000 });
    const [phone, setPhone] = useState('');
    const [sending, setSending] = useState(false);
    const b = data?.bill;

    const pay = async () => {
        if (!b) return;
        setSending(true);
        try {
            const r = await payBillMpesa(b.id, phone.trim());
            onDone(`${kes(r.amount)}: ${r.message}`);
            qc.invalidateQueries({ queryKey: ['workBill', id] });
        } catch (e) {
            onError(e);
        } finally {
            setSending(false);
        }
    };

    return (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-4" onClick={(e) => e.target === e.currentTarget && onClose()}>
            <div className="w-full max-w-4xl rounded-lg bg-white p-6 shadow-xl dark:bg-zinc-900 print:shadow-none" id="kastaem-bill">
                {isLoading && <Text>Loading…</Text>}
                {error && <Text className="text-danger">{workError(error)}</Text>}
                {b && data && (
                    <div className="space-y-5">
                        <div className="flex flex-wrap items-start justify-between gap-4">
                            <div>
                                <div className="text-sm text-zinc-500">Kastaem transport bill</div>
                                <h2 className="text-xl font-semibold">{b.number}</h2>
                                <div className="text-sm">
                                    {b.organization_name} · {monthName(b.period_start)} ({day(b.period_start)} to {day(b.period_end)})
                                </div>
                                <div className="text-sm text-zinc-500">
                                    Made {day(b.issued_at)} · due {day(b.due_on)}
                                    {b.etims_invoice_no ? ` · KRA eTIMS invoice ${b.etims_invoice_no}` : ''}
                                </div>
                            </div>
                            <div className="text-right">
                                <div className="text-sm text-zinc-500">{b.status === 'paid' ? 'Paid' : 'Left to pay'}</div>
                                <div className={`text-2xl font-semibold ${b.overdue ? 'text-danger' : ''}`}>
                                    {b.status === 'paid' ? kes(b.amount) : kes(b.balance)}
                                </div>
                                <div className="text-xs text-zinc-500">
                                    {b.trips} trip(s), {kes(b.amount)}
                                    {b.credited > 0 && ` less ${kes(b.credited)} credited`}
                                </div>
                            </div>
                        </div>

                        {b.status === 'issued' && canPay && (
                            <div className="rounded-md bg-zinc-50 p-4 dark:bg-zinc-800 print:hidden">
                                {b.mpesa_pending ? (
                                    <Text className="text-sm">An M-Pesa request is waiting on a phone. Enter the PIN there, or wait a minute for it to expire.</Text>
                                ) : (
                                    <div className="flex flex-wrap items-end gap-3">
                                        <div className="min-w-[14rem] flex-1">
                                            <label className="mb-1 block text-sm font-medium">Pay {kes(Math.ceil(b.balance))} by M-Pesa from</label>
                                            <input className={input} value={phone} placeholder="0712 345 678" onChange={(e) => setPhone(e.target.value)} />
                                        </div>
                                        <button className={primary} disabled={sending || phone.trim().length < 9} onClick={pay}>
                                            {sending ? 'Sending…' : 'Send payment request'}
                                        </button>
                                    </div>
                                )}
                            </div>
                        )}

                        {b.status === 'issued' && <HowToPayCard pay={data.how_to_pay} number={b.number} />}

                        {data.payments.length > 0 && (
                            <div>
                                <h3 className="mb-2 font-semibold">Payments and credits</h3>
                                <ul className="space-y-1 text-sm">
                                    {data.payments.map((p) => (
                                        <li key={p.id}>
                                            {day(p.received_on)} · {p.method === 'credit' ? 'Credit' : p.method === 'mpesa' ? 'M-Pesa' : 'Bank'} · {kes(p.amount)} · {p.reference}
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        )}

                        <div>
                            <h3 className="mb-2 font-semibold">Trips</h3>
                            <TripsTable trips={data.trips} />
                        </div>

                        <div className="flex justify-end gap-2 print:hidden">
                            <button className={secondary} onClick={() => window.print()}>Print</button>
                            <button className={secondary} onClick={onClose}>Close</button>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}


