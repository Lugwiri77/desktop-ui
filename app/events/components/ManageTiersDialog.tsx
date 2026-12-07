/**
 * Adding tiers to an event that already exists (§19): the same editor as the create
 * dialog's second step. An organiser prices Regular on Monday and adds VIP on Wednesday;
 * making that "delete and recreate" would throw away tickets already sold.
 *
 * No 'use client': only opened from the events page.
 */

import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Button } from '../../components/button'
import { Dialog, DialogActions, DialogBody, DialogDescription, DialogTitle } from '../../components/dialog'
import TierEditor from './TierEditor'
import { TicketingEvent, TicketType } from '@/lib/ticketing-api'

export default function ManageTiersDialog({ event, onClose }: { event: TicketingEvent | null; onClose: () => void }) {
    const qc = useQueryClient()
    /** Seeded from the event, then replaced by what the server returns after each add */
    const [tiers, setTiers] = useState<TicketType[] | null>(null)

    if (!event) return null

    const close = () => {
        setTiers(null)
        onClose()
    }

    return (
        <Dialog open onClose={close} size="2xl">
            <DialogTitle>Tickets for {event.title}</DialogTitle>
            <DialogDescription>
                Buyers see one listing with these as the choices inside it, cheapest first. A tier that sells out stops being offered without
                affecting the others.
            </DialogDescription>
            <DialogBody>
                <TierEditor
                    eventId={event.id}
                    tiers={tiers ?? event.ticketTypes}
                    onTiersChanged={(next) => {
                        setTiers(next)
                        // "From KES …" comes off the cheapest tier, so the listing is stale now
                        qc.invalidateQueries({ queryKey: ['events'] })
                    }}
                />
            </DialogBody>
            <DialogActions>
                <Button className="btn-primary" onClick={close}>
                    Done
                </Button>
            </DialogActions>
        </Dialog>
    )
}


