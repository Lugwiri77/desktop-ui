/** The invoice list used by the payments overview, the invoices page and arrears. */

import { formatCurrency } from '@/lib/formatting-utils'
import type { Invoice } from '@/lib/payments-api'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../components/table'
import { day, daysLate, invoiceTypeLabel, InvoiceStatusBadge, isLate } from './payments-ui'

export function InvoiceTable({ invoices }: { invoices: Invoice[] }) {
    return (
        <Table bleed className="[--gutter:--spacing(6)]">
            <TableHead>
                <TableRow>
                    <TableHeader>Invoice</TableHeader>
                    <TableHeader>Due</TableHeader>
                    <TableHeader>Status</TableHeader>
                    <TableHeader className="text-right">Total</TableHeader>
                    <TableHeader className="text-right">Still owed</TableHeader>
                </TableRow>
            </TableHead>
            <TableBody>
                {invoices.map((i) => (
                    <TableRow key={i.id} href={`/payments/invoices/view?id=${i.id}`}>
                        <TableCell>
                            <p className="font-medium text-ink">{i.title}</p>
                            <p className="text-xs text-ink-faint">
                                {i.invoiceNumber} · {invoiceTypeLabel(i.invoiceType)}
                            </p>
                        </TableCell>
                        <TableCell>
                            {day(i.dueDate)}
                            {isLate(i) && <span className="block text-xs text-danger">{daysLate(i.dueDate)} days late</span>}
                        </TableCell>
                        <TableCell>
                            <InvoiceStatusBadge status={isLate(i) ? 'overdue' : i.status} />
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{formatCurrency(i.totalAmountKes, 'KES')}</TableCell>
                        <TableCell className="text-right font-semibold tabular-nums">{Number(i.balanceKes) > 0 ? formatCurrency(i.balanceKes, 'KES') : '—'}</TableCell>
                    </TableRow>
                ))}
            </TableBody>
        </Table>
    )
}
