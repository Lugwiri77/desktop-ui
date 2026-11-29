'use client';

import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Hash, Megaphone, Search, Users, X } from 'lucide-react';
import {
  colleagueName,
  createOrgRoom,
  listColleagues,
  OrgRoom,
  OrgRoomType,
} from '@/lib/org-chat-api';

interface Props {
  /**
   * `Business` or `Institution`. This is `UserInfo.accountType`, not
   * `organizationType` — the latter is a subcategory string like
   * "EducationalInstitution" and the server rejects it for this field.
   */
  accountType: string;
  organizationId: string;
  onClose: () => void;
  onCreated: (room: OrgRoom) => void;
}

type Kind = 'department' | 'team' | 'announcement';

const KINDS: { kind: Kind; label: string; hint: string; icon: typeof Hash }[] = [
  {
    kind: 'department',
    label: 'Department',
    hint: 'For one team’s day-to-day work. Named after the department.',
    icon: Hash,
  },
  {
    kind: 'team',
    label: 'Group',
    hint: 'For a standing group or a project that crosses departments.',
    icon: Users,
  },
  {
    kind: 'announcement',
    label: 'Announcements',
    hint: 'For notices to the whole organisation.',
    icon: Megaphone,
  },
];

/** Maps the chosen kind onto the room type for this organisation's kind. */
function roomTypeFor(kind: Kind, accountType: string): OrgRoomType {
  const business = accountType.toLowerCase() === 'business';
  switch (kind) {
    case 'department':
      return business ? 'BusinessDepartment' : 'InstitutionDepartment';
    case 'announcement':
      return 'OfficialAnnouncement';
    case 'team':
    default:
      return business ? 'BusinessGroup' : 'InstitutionGroup';
  }
}

export default function CreateRoomDialog({
  accountType,
  organizationId,
  onClose,
  onCreated,
}: Props) {
  const qc = useQueryClient();
  const [kind, setKind] = useState<Kind>('department');
  const [name, setName] = useState('');
  const [department, setDepartment] = useState('');
  const [description, setDescription] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState('');
  const [error, setError] = useState<string | null>(null);

  const { data: colleagues = [] } = useQuery({
    queryKey: ['colleagues'],
    queryFn: listColleagues,
    staleTime: 5 * 60 * 1000,
  });

  const shown = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return colleagues
      .filter((c) => {
        if (!q) return true;
        return (
          colleagueName(c).toLowerCase().includes(q) ||
          (c.username ?? '').toLowerCase().includes(q) ||
          (c.department ?? '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => colleagueName(a).localeCompare(colleagueName(b)));
  }, [colleagues, filter]);

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const create = useMutation({
    mutationFn: () =>
      createOrgRoom({
        name: name.trim(),
        room_type: roomTypeFor(kind, accountType),
        // Only the department types accept one, and the server insists on it for them.
        department: kind === 'department' ? department.trim() : undefined,
        description: description.trim() || undefined,
        organization_id: organizationId,
        organization_type: accountType,
        member_ids: Array.from(selected),
      }),
    onSuccess: (room) => {
      qc.invalidateQueries({ queryKey: ['orgRooms'] });
      onCreated(room);
    },
    onError: (e: Error) => setError(e.message),
  });

  const nameMissing = !name.trim();
  const departmentMissing = kind === 'department' && !department.trim();

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-lg bg-white shadow-xl dark:bg-zinc-900">
        <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-3 dark:border-zinc-800">
          <h2 className="text-base font-semibold text-zinc-900 dark:text-white">New internal room</h2>
          <button
            onClick={onClose}
            className="rounded-md p-1 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {error && <p className="text-sm text-red-600">{error}</p>}

          <div>
            <label className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-zinc-500">
              Kind
            </label>
            <div className="grid grid-cols-3 gap-2">
              {KINDS.map(({ kind: k, label, icon: Icon }) => (
                <button
                  key={k}
                  onClick={() => setKind(k)}
                  className={`flex flex-col items-center gap-1 rounded-md border px-2 py-2.5 text-sm ${
                    kind === k
                      ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-900'
                      : 'border-zinc-300 text-zinc-700 dark:border-zinc-700 dark:text-zinc-200'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {label}
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-xs text-zinc-500">
              {KINDS.find((k) => k.kind === kind)?.hint}
            </p>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-zinc-500">
              Name
            </label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={kind === 'announcement' ? 'Notices' : 'Bursary Office'}
              className="w-full rounded-md border border-zinc-300 px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
            />
          </div>

          {kind === 'department' && (
            <div>
              <label className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-zinc-500">
                Department
              </label>
              <input
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                placeholder="Bursary"
                className="w-full rounded-md border border-zinc-300 px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
              />
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-zinc-500">
              Description <span className="font-normal normal-case text-zinc-400">optional</span>
            </label>
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What this room is for"
              className="w-full rounded-md border border-zinc-300 px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-zinc-500">
              Members{' '}
              <span className="font-normal normal-case text-zinc-400">
                {selected.size > 0 ? `${selected.size} selected` : 'you can add people later'}
              </span>
            </label>

            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-zinc-400" />
              <input
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Search colleagues"
                className="w-full rounded-md border border-zinc-300 py-1.5 pl-8 pr-2 text-sm focus:outline-none focus:ring-1 focus:ring-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
              />
            </div>

            <ul className="mt-2 max-h-48 space-y-0.5 overflow-y-auto">
              {shown.map((c) => {
                const on = selected.has(c.id);
                return (
                  <li key={c.id}>
                    <button
                      onClick={() => toggle(c.id)}
                      className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-zinc-50 dark:hover:bg-zinc-800"
                    >
                      <span
                        className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                          on
                            ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-900'
                            : 'border-zinc-300 dark:border-zinc-600'
                        }`}
                      >
                        {on && <Check className="h-3 w-3" />}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm text-zinc-900 dark:text-white">
                          {colleagueName(c)}
                        </p>
                        <p className="truncate text-xs text-zinc-500">
                          {[
                            c.staff_type === 'administrator' ? 'Administrator' : 'Staff',
                            c.department,
                          ]
                            .filter(Boolean)
                            .join(' · ') || c.username}
                        </p>
                      </div>
                    </button>
                  </li>
                );
              })}

              {shown.length === 0 && (
                <li className="px-2 py-1.5 text-sm text-zinc-500">
                  {colleagues.length === 0
                    ? 'No colleagues found for this organisation.'
                    : 'Nobody matches that.'}
                </li>
              )}
            </ul>
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-zinc-200 px-5 py-3 dark:border-zinc-800">
          <p className="text-xs text-zinc-500">
            Internal rooms are not end-to-end encrypted.
          </p>
          <div className="flex gap-2">
            <button
              onClick={onClose}
              className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm font-medium text-zinc-700 dark:border-zinc-700 dark:text-zinc-200"
            >
              Cancel
            </button>
            <button
              onClick={() => create.mutate()}
              disabled={create.isPending || nameMissing || departmentMissing}
              className="rounded-md bg-zinc-900 px-4 py-1.5 text-sm font-medium text-white disabled:opacity-50 dark:bg-white dark:text-zinc-900"
            >
              {create.isPending ? 'Creating…' : 'Create room'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
