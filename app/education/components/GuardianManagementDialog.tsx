'use client';

/**
 * A student's parents and guardians, and who of them uses the Spreang app.
 *
 * Adding a guardian by phone number invites them if they're on Kastaem: they accept in
 * the app before they see anything about the child (src/education/guardians.rs). Each
 * guardian has their own switches: pays fees in the app, may collect the child at the
 * gate, gets the school's notices, main contact.
 *
 * Editing names and removing a guardian still go through GraphQL (updateGuardian,
 * deleteGuardian).
 */

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PencilIcon, TrashIcon, UserPlusIcon } from '@heroicons/react/20/solid';
import { graphql } from '@/lib/graphql';
import { schoolApi, RELATIONSHIPS, relationshipLabel, type Guardian } from '@/lib/school-api';
import { Badge } from '../../components/badge';
import { Button } from '../../components/button';
import { Dialog, DialogActions, DialogBody, DialogDescription, DialogTitle } from '../../components/dialog';
import { Field, Label, Description } from '../../components/fieldset';
import { Input } from '../../components/input';
import { Select } from '../../components/select';
import { Switch } from '../../components/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../components/table';
import { LoadingRows, Notice } from '../../components/kastaem-kit';
import StudentGatePanel from './StudentGatePanel';
import StudentTransportPanel from './StudentTransportPanel';

interface GuardianManagementDialogProps {
  open: boolean;
  onClose: () => void;
  studentId: string;
  studentName: string;
  institutionId: string;
}

const msg = (e: unknown, fallback = 'Something went wrong. Try again.') => (e instanceof Error && e.message) || fallback;

function AppStatus({ g, onInvite, busy }: { g: Guardian; onInvite: () => void; busy: boolean }) {
  switch (g.inviteStatus) {
    case 'accepted':
      return <Badge color="green">In the app{g.account ? ` · @${g.account}` : ''}</Badge>;
    case 'invited':
      return <Badge color="amber">Invited</Badge>;
    default:
      return (
        <div className="flex items-center gap-2">
          {g.inviteStatus === 'declined' && <Badge color="zinc">Declined</Badge>}
          <Button plain disabled={busy} onClick={onInvite}>
            {g.inviteStatus === 'declined' ? 'Invite again' : 'Invite to the app'}
          </Button>
        </div>
      );
  }
}

export default function GuardianManagementDialog({ open, onClose, studentId, studentName }: GuardianManagementDialogProps) {
  const qc = useQueryClient();
  const key = ['school-guardians', studentId];
  const list = useQuery({ queryKey: key, queryFn: () => schoolApi.guardians(studentId), enabled: open && !!studentId });
  const set = (g: Guardian[]) => {
    qc.setQueryData(key, g);
    qc.invalidateQueries({ queryKey: ['school-fees-rest'] });
  };
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const invite = useMutation({
    mutationFn: (id: string) => schoolApi.inviteGuardian(id),
    onSuccess: (g) => {
      set(g);
      setNotice({ ok: true, text: 'Invited. They’ll see the invitation in the Spreang app.' });
    },
    onError: (e) => setNotice({ ok: false, text: msg(e) }),
  });
  const toggle = useMutation({
    mutationFn: ({ id, field, value }: { id: string; field: 'canPayFees' | 'canPickup' | 'receivesNotices' | 'isPrimary'; value: boolean }) =>
      schoolApi.guardianSwitches(id, { [field]: value }),
    onSuccess: set,
    onError: (e) => setNotice({ ok: false, text: msg(e) }),
  });

  // Adding
  const blank = { phoneOrUsername: '', fullName: '', relationship: 'mother', isPrimary: false, canPayFees: true, canPickup: true, receivesNotices: true };
  const [adding, setAdding] = useState<typeof blank | null>(null);
  const add = useMutation({
    mutationFn: () => schoolApi.addGuardian(studentId, { ...adding!, fullName: adding!.fullName.trim() || undefined }),
    onSuccess: (g) => {
      set(g);
      setAdding(null);
      const added = g.find((x) => x.phone.replace(/\D/g, '').endsWith(adding!.phoneOrUsername.replace(/\D/g, '').slice(-9)));
      setNotice({
        ok: true,
        text: added?.inviteStatus === 'invited' ? 'Guardian added and invited to the app.' : 'Guardian added. They aren’t on Kastaem yet: invite them once they join with this number.',
      });
    },
  });

  // Editing name, phone, email (GraphQL)
  const [editing, setEditing] = useState<Guardian | null>(null);
  const save = useMutation({
    mutationFn: (g: Guardian) =>
      graphql(
        `mutation UpdateGuardian($input: UpdateGuardianInput!) { updateGuardian(input: $input) { id } }`,
        {
          input: {
            guardianId: g.id,
            guardianFullName: g.fullName,
            guardianPhone: g.phone,
            guardianEmail: g.email || null,
            relationshipType: g.relationship,
            isPrimaryGuardian: g.isPrimary,
            canPickup: g.canPickup,
          },
        },
      ),
    onSuccess: () => {
      setEditing(null);
      qc.invalidateQueries({ queryKey: key });
    },
  });

  const [removing, setRemoving] = useState<Guardian | null>(null);
  const remove = useMutation({
    mutationFn: (id: string) => graphql(`mutation DeleteGuardian($guardianId: String!) { deleteGuardian(guardianId: $guardianId) { success } }`, { guardianId: id }),
    onSuccess: () => {
      setRemoving(null);
      qc.invalidateQueries({ queryKey: key });
    },
  });

  const guardians = list.data ?? [];
  const busy = invite.isPending || toggle.isPending;

  return (
    <>
      <Dialog open={open} onClose={onClose} size="5xl">
        <DialogTitle>Guardians of {studentName}</DialogTitle>
        <DialogDescription>
          Guardians on Kastaem are invited to the Spreang app and see {studentName.split(' ')[0]} there only once they accept: the gate, the diary and fees. The switches apply to each guardian separately.
        </DialogDescription>
        <DialogBody className="space-y-4">
          {notice && (
            <Notice tone={notice.ok ? 'success' : 'error'} onDismiss={() => setNotice(null)}>
              {notice.text}
            </Notice>
          )}
          {list.error && <Notice tone="error">{msg(list.error, 'Couldn’t load the guardians.')}</Notice>}
          <Button onClick={() => setAdding(blank)}>
            <UserPlusIcon data-slot="icon" />
            Add guardian
          </Button>
          {list.isLoading ? (
            <LoadingRows />
          ) : guardians.length === 0 ? (
            <p className="py-6 text-center text-sm text-ink-muted">No guardians yet.</p>
          ) : (
            <Table dense>
              <TableHead>
                <TableRow>
                  <TableHeader>Guardian</TableHeader>
                  <TableHeader>App</TableHeader>
                  <TableHeader>Main contact</TableHeader>
                  <TableHeader>Pays fees</TableHeader>
                  <TableHeader>Can collect</TableHeader>
                  <TableHeader>Notices</TableHeader>
                  <TableHeader />
                </TableRow>
              </TableHead>
              <TableBody>
                {guardians.map((g) => (
                  <TableRow key={g.id}>
                    <TableCell>
                      <p className="font-medium text-ink">{g.fullName}</p>
                      <p className="text-xs text-ink-faint">
                        {relationshipLabel(g.relationship)} · {g.phone}
                      </p>
                    </TableCell>
                    <TableCell>
                      <AppStatus g={g} busy={busy} onInvite={() => invite.mutate(g.id)} />
                    </TableCell>
                    {(['isPrimary', 'canPayFees', 'canPickup', 'receivesNotices'] as const).map((f) => (
                      <TableCell key={f}>
                        <Switch
                          checked={g[f]}
                          disabled={busy}
                          onChange={(v: boolean) => toggle.mutate({ id: g.id, field: f, value: v })}
                          aria-label={`${f} for ${g.fullName}`}
                        />
                      </TableCell>
                    ))}
                    <TableCell>
                      <div className="flex gap-1">
                        <Button plain onClick={() => setEditing(g)} aria-label={`Edit ${g.fullName}`}>
                          <PencilIcon data-slot="icon" />
                        </Button>
                        <Button plain onClick={() => setRemoving(g)} aria-label={`Remove ${g.fullName}`}>
                          <TrashIcon data-slot="icon" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
          <p className="text-xs text-ink-faint">
            Pays fees: sees the fee account and pays in the app. Can collect: may take the child home at the gate. Notices: gets the school&apos;s messages and fee receipts.
          </p>
          <StudentGatePanel studentId={studentId} />
          <StudentTransportPanel studentId={studentId} />
        </DialogBody>
        <DialogActions>
          <Button plain onClick={onClose}>
            Close
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={!!adding} onClose={() => setAdding(null)}>
        <DialogTitle>Add a guardian</DialogTitle>
        <DialogDescription>If they&apos;re on Kastaem with this number (or username), they&apos;re invited to the app straight away.</DialogDescription>
        {adding && (
          <DialogBody className="space-y-4">
            <Field>
              <Label>Phone number or Kastaem username</Label>
              <Input value={adding.phoneOrUsername} onChange={(e) => setAdding({ ...adding, phoneOrUsername: e.target.value })} placeholder="0712 345 678" />
            </Field>
            <Field>
              <Label>Full name</Label>
              <Description>Needed if they aren&apos;t on Kastaem yet.</Description>
              <Input value={adding.fullName} onChange={(e) => setAdding({ ...adding, fullName: e.target.value })} />
            </Field>
            <Field>
              <Label>Relationship</Label>
              <Select value={adding.relationship} onChange={(e) => setAdding({ ...adding, relationship: e.target.value })}>
                {RELATIONSHIPS.map((r) => (
                  <option key={r} value={r}>
                    {relationshipLabel(r)}
                  </option>
                ))}
              </Select>
            </Field>
            <div className="grid grid-cols-2 gap-3 text-sm">
              {(
                [
                  ['canPayFees', 'Pays fees'],
                  ['canPickup', 'Can collect'],
                  ['receivesNotices', 'Gets notices'],
                  ['isPrimary', 'Main contact'],
                ] as const
              ).map(([f, label]) => (
                <label key={f} className="flex items-center gap-2 text-ink">
                  <Switch checked={adding[f]} onChange={(v: boolean) => setAdding({ ...adding, [f]: v })} />
                  {label}
                </label>
              ))}
            </div>
            {add.error && <Notice tone="error">{msg(add.error)}</Notice>}
          </DialogBody>
        )}
        <DialogActions>
          <Button plain onClick={() => setAdding(null)}>
            Cancel
          </Button>
          <Button className="btn-primary" disabled={add.isPending || !adding?.phoneOrUsername.trim()} onClick={() => add.mutate()}>
            {add.isPending ? 'Adding…' : 'Add guardian'}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={!!editing} onClose={() => setEditing(null)}>
        <DialogTitle>Edit guardian</DialogTitle>
        {editing && (
          <DialogBody className="space-y-4">
            <Field>
              <Label>Full name</Label>
              <Input value={editing.fullName} onChange={(e) => setEditing({ ...editing, fullName: e.target.value })} />
            </Field>
            <Field>
              <Label>Phone number</Label>
              <Input value={editing.phone} onChange={(e) => setEditing({ ...editing, phone: e.target.value })} />
            </Field>
            <Field>
              <Label>Email</Label>
              <Input type="email" value={editing.email ?? ''} onChange={(e) => setEditing({ ...editing, email: e.target.value })} />
            </Field>
            <Field>
              <Label>Relationship</Label>
              <Select value={editing.relationship} onChange={(e) => setEditing({ ...editing, relationship: e.target.value })}>
                {[...new Set([editing.relationship, ...RELATIONSHIPS])].map((r) => (
                  <option key={r} value={r}>
                    {relationshipLabel(r)}
                  </option>
                ))}
              </Select>
            </Field>
            {save.error && <Notice tone="error">{msg(save.error)}</Notice>}
          </DialogBody>
        )}
        <DialogActions>
          <Button plain onClick={() => setEditing(null)}>
            Cancel
          </Button>
          <Button className="btn-primary" disabled={save.isPending} onClick={() => editing && save.mutate(editing)}>
            Save
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={!!removing} onClose={() => setRemoving(null)}>
        <DialogTitle>Remove {removing?.fullName}?</DialogTitle>
        <DialogDescription>They stop being one of {studentName}&apos;s guardians, and stop seeing them in the app.</DialogDescription>
        {remove.error && (
          <DialogBody>
            <Notice tone="error">{msg(remove.error)}</Notice>
          </DialogBody>
        )}
        <DialogActions>
          <Button plain onClick={() => setRemoving(null)}>
            Keep
          </Button>
          <Button color="red" disabled={remove.isPending} onClick={() => removing && remove.mutate(removing.id)}>
            Remove
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
