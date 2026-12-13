/**
 * Creating an event, and pricing what it sells (§19).
 *
 * Two steps in one dialog on purpose. An event with no ticket types is not something
 * anybody can buy, and `setEventPublished` refuses to publish one — so stopping after step
 * one leaves a draft that looks finished and sells nothing. Keeping the tier form in the
 * same dialog means the normal path ends with something sellable.
 */

import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, Loader2, Plus } from 'lucide-react';
import { Dialog, DialogActions, DialogBody, DialogTitle } from '../../components/dialog';
import { Button } from '../../components/button';
import { Input } from '../../components/input';
import { Field, Label, Description } from '../../components/fieldset';
import { createEvent, TicketingEvent, TicketType } from '@/lib/ticketing-api';
import TierEditor from './TierEditor';

export default function CreateEventDialog({
                                              open,
                                              onClose,
                                          }: {
    open: boolean;
    onClose: () => void;
}) {
    const qc = useQueryClient();

    const [title, setTitle] = useState('');
    const [description, setDescription] = useState('');
    const [category, setCategory] = useState('');
    const [venueName, setVenueName] = useState('');
    const [venueAddress, setVenueAddress] = useState('');
    const [startsAt, setStartsAt] = useState('');
    const [endsAt, setEndsAt] = useState('');
    const [onPremises, setOnPremises] = useState(false);
    const [adultsOnly, setAdultsOnly] = useState(false);
    const [error, setError] = useState('');

    /** Set once the event exists, which is what moves the dialog to step two. */
    const [created, setCreated] = useState<TicketingEvent | null>(null);
    /** The tiers as the server now holds them, refreshed after each add. */
    const [tiers, setTiers] = useState<TicketType[]>([]);

    const reset = () => {
        setTitle(''); setDescription(''); setCategory('');
        setVenueName(''); setVenueAddress('');
        setStartsAt(''); setEndsAt(''); setOnPremises(false); setAdultsOnly(false);
        setCreated(null); setError(''); setTiers([]);
    };

    const close = () => { reset(); onClose(); };

    const createMutation = useMutation({
        mutationFn: () =>
            createEvent({
                title: title.trim(),
                description: description.trim() || undefined,
                category: category.trim() || undefined,
                venueName: venueName.trim() || undefined,
                venueAddress: venueAddress.trim() || undefined,
                // `datetime-local` gives a wall-clock string with no zone; the API wants RFC 3339.
                // `new Date(...)` reads it in the browser's zone, which is the organiser's, and
                // that is the right reading — they typed the time at the venue.
                startsAt: new Date(startsAt).toISOString(),
                endsAt: endsAt ? new Date(endsAt).toISOString() : undefined,
                requiresSecurityClearance: onPremises,
                adultsOnly,
            }),
        onSuccess: (result) => {
            if (!result.success || !result.event) {
                setError(result.message);
                return;
            }
            setCreated(result.event);
            setError('');
            qc.invalidateQueries({ queryKey: ['events'] });
        },
        onError: (err: any) => setError(err?.message || 'Could not create the event.'),
    });

    const canCreate = title.trim().length > 1 && !!startsAt;

    return (
        <Dialog open={open} onClose={close} size="2xl">
            <DialogTitle>{created ? `Tickets for ${created.title}` : 'New event'}</DialogTitle>

            <DialogBody>
                {error && (
                    <div className="mb-4 rounded-md bg-danger-soft px-3 py-2 text-sm text-danger-text dark:bg-red-950/40 dark:text-red-300">
                        {error}
                    </div>
                )}

                {!created ? (
                    <div className="space-y-4">
                        <Field>
                            <Label>What is it</Label>
                            <Input
                                value={title}
                                onChange={(e) => setTitle(e.target.value)}
                                placeholder="Jazz night"
                                autoFocus
                            />
                        </Field>

                        <Field>
                            <Label>Description</Label>
                            <Input
                                value={description}
                                onChange={(e) => setDescription(e.target.value)}
                                placeholder="Doors at seven, two sets"
                            />
                        </Field>

                        <div className="grid gap-4 sm:grid-cols-2">
                            <Field>
                                <Label>Starts</Label>
                                <Input
                                    type="datetime-local"
                                    value={startsAt}
                                    onChange={(e) => setStartsAt(e.target.value)}
                                />
                            </Field>
                            <Field>
                                <Label>Ends</Label>
                                <Description>Optional. Used to decide when it stops being listed.</Description>
                                <Input
                                    type="datetime-local"
                                    value={endsAt}
                                    onChange={(e) => setEndsAt(e.target.value)}
                                />
                            </Field>
                        </div>

                        <div className="grid gap-4 sm:grid-cols-2">
                            <Field>
                                <Label>Venue</Label>
                                <Input
                                    value={venueName}
                                    onChange={(e) => setVenueName(e.target.value)}
                                    placeholder="The Alchemist"
                                />
                            </Field>
                            <Field>
                                <Label>Category</Label>
                                <Input
                                    value={category}
                                    onChange={(e) => setCategory(e.target.value)}
                                    placeholder="music"
                                />
                            </Field>
                        </div>

                        <Field>
                            <Label>Address</Label>
                            <Input
                                value={venueAddress}
                                onChange={(e) => setVenueAddress(e.target.value)}
                                placeholder="Parklands Road, Westlands"
                            />
                        </Field>

                        <label className="flex items-start gap-3 rounded-md bg-zinc-50 p-3 text-sm dark:bg-zinc-800/50">
                            <input
                                type="checkbox"
                                className="mt-1"
                                checked={onPremises}
                                onChange={(e) => setOnPremises(e.target.checked)}
                            />
                            <span>
                <span className="font-medium text-zinc-900 dark:text-white">
                  Held on our own premises
                </span>
                <span className="mt-0.5 block text-zinc-500 dark:text-zinc-400">
                  Lets your own gate admit ticket holders, and puts the event in the guard's
                  expected-arrivals list. Leave this off for a hired venue.
                </span>
              </span>
                        </label>

                        <label className="flex items-start gap-3 rounded-md bg-zinc-50 p-3 text-sm dark:bg-zinc-800/50">
                            <input
                                type="checkbox"
                                className="mt-1"
                                checked={adultsOnly}
                                onChange={(e) => setAdultsOnly(e.target.checked)}
                            />
                            <span>
                <span className="font-medium text-zinc-900 dark:text-white">
                  18 and over only
                </span>
                <span className="mt-0.5 block text-zinc-500 dark:text-zinc-400">
                  Members under 18 can't get a ticket, not even a free one. Paid tickets
                  already need 18 or over.
                </span>
              </span>
                        </label>
                    </div>
                ) : (
                    <div className="space-y-4">
                        <p className="rounded-md bg-blue-50 px-3 py-2 text-sm text-blue-800 dark:bg-blue-950/40 dark:text-blue-200">
                            Created as a draft. Add at least one tier — an event with none cannot be
                            published and nobody can buy anything. Add as many as you sell:{' '}
                            <span className="font-medium">Regular, VIP, VVIP</span>. Buyers see one
                            listing with these as the choices inside it.
                        </p>

                        <TierEditor
                            eventId={created.id}
                            tiers={tiers}
                            onTiersChanged={(next) => {
                                setTiers(next);
                                // The events list shows "From KES …" off the cheapest tier, so it is stale
                                // the moment one is added.
                                qc.invalidateQueries({ queryKey: ['events'] });
                            }}
                        />
                    </div>
                )}
            </DialogBody>

            <DialogActions>
                <Button plain onClick={close}>
                    {created ? 'Finish later' : 'Cancel'}
                </Button>
                {!created ? (
                    <Button
                        disabled={!canCreate || createMutation.isPending}
                        onClick={() => createMutation.mutate()}
                    >
                        {createMutation.isPending ? (
                            <Loader2 className="size-4 animate-spin" />
                        ) : (
                            <Plus className="size-4" />
                        )}
                        Create draft
                    </Button>
                ) : (
                    <Button disabled={tiers.length === 0} onClick={close}>
                        <Check className="size-4" />
                        Done
                    </Button>
                )}
            </DialogActions>
        </Dialog>
    );
}

