'use client';

/**
 * Adding tiers to an event that already exists (§19).
 *
 * The same editor the create dialog uses in its second step. Tiers are not a decision you
 * finish making when the event is created: an organiser prices Regular on Monday, sees it
 * selling, and adds VIP on Wednesday. Forcing that through "delete and recreate the event"
 * would throw away the tickets already sold.
 */

import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Dialog, DialogActions, DialogBody, DialogTitle } from '../../components/dialog';
import { Button } from '../../components/button';
import TierEditor from './TierEditor';
import { TicketingEvent, TicketType } from '@/lib/ticketing-api';

export default function ManageTiersDialog({
  event,
  onClose,
}: {
  event: TicketingEvent | null;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  /** Seeded from the event and replaced by whatever the server returns after each add. */
  const [tiers, setTiers] = useState<TicketType[] | null>(null);

  if (!event) return null;

  const current = tiers ?? event.ticketTypes;

  return (
    <Dialog open={!!event} onClose={onClose} size="2xl">
      <DialogTitle>Tickets for {event.title}</DialogTitle>

      <DialogBody>
        <p className="mb-4 text-sm text-zinc-500 dark:text-zinc-400">
          Buyers see one listing for this event with these as the choices inside it,
          cheapest first. A tier that sells out stops being offered without affecting the
          others.
        </p>

        <TierEditor
          eventId={event.id}
          tiers={current}
          onTiersChanged={(next) => {
            setTiers(next);
            // "From KES …" on the listing comes off the cheapest tier, so it is stale the
            // moment one is added.
            qc.invalidateQueries({ queryKey: ['events'] });
          }}
        />
      </DialogBody>

      <DialogActions>
        <Button
          plain
          onClick={() => {
            setTiers(null);
            onClose();
          }}
        >
          Done
        </Button>
      </DialogActions>
    </Dialog>
  );
}
