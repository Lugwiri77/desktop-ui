'use client';

/**
 * The switches for this organisation's optional features (§18, §19).
 *
 * ---------------------------------------------------------------------------
 * Why this screen had to exist
 * ---------------------------------------------------------------------------
 *
 * `organization_feature_settings` has been read by `createEvent`, `bookAppointment` and the
 * gate since the pre-visit system landed, and written to by nothing a person could reach.
 * The practical result: `createEvent` answered "Ticketing is switched off for this
 * organisation. Turn it on in settings first" while pointing at a screen that did not
 * exist, and the only way to actually turn it on was an UPDATE in pgAdmin.
 *
 * Administrators only, like database strategy and own-bucket storage above it. A member of
 * staff sees the same switches read-only rather than an empty panel, because "your
 * administrator has not switched this on" is a useful answer and a blank screen is not.
 */

import { useEffect, useState } from 'react';
import { Button } from './button';
import { Field, Label, Description } from './fieldset';
import { Select } from './select';
import { Switch } from './switch';
import { Checkbox, CheckboxField } from './checkbox';
import {
  getOrganizationFeatures,
  updateOrganizationFeatures,
  OrganizationFeatures,
} from '@/lib/ticketing-api';
import {
  getDepartmentVisitSettings,
  setDepartmentTakesVisits,
  DepartmentVisitSetting,
} from '@/lib/visit-requests-api';

export default function OrganizationFeaturesSettings() {
  const [features, setFeatures] = useState<OrganizationFeatures | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    void load();
  }, []);

  const load = async () => {
    try {
      setLoading(true);
      setFeatures(await getOrganizationFeatures());
      setError('');
    } catch (err: any) {
      // Not fatal to the page: a personal account or an organisation whose staff record is
      // missing simply has no features to configure.
      setError(err?.message || 'Could not load your feature settings.');
    } finally {
      setLoading(false);
    }
  };

  /**
   * Saves one field at a time.
   *
   * A toggle that needs a separate Save button is a toggle people leave unsaved — and the
   * mutation takes only what changed, so there is nothing to batch. The returned settings
   * are the ones now stored, which is why they replace local state rather than being
   * assumed.
   */
  const change = async (patch: Partial<OrganizationFeatures>, label: string) => {
    if (!features?.viewerCanEdit) return;
    setSaving(label);
    setError('');
    setSuccess('');
    try {
      const updated = await updateOrganizationFeatures(patch);
      setFeatures(updated);
      setSuccess(`${label} saved.`);
    } catch (err: any) {
      setError(err?.message || `Could not change ${label.toLowerCase()}.`);
    } finally {
      setSaving(null);
    }
  };

  if (loading) {
    return (
        <div className="rounded-lg bg-white p-6 shadow-sm ring-1 ring-zinc-950/5 dark:bg-zinc-900 dark:ring-white/10">
          <p className="text-sm text-zinc-500 dark:text-zinc-400">Loading feature settings…</p>
        </div>
    );
  }

  if (!features) {
    return (
        <div className="rounded-lg bg-white p-6 shadow-sm ring-1 ring-zinc-950/5 dark:bg-zinc-900 dark:ring-white/10">
          <h3 className="text-base font-semibold text-zinc-950 dark:text-white mb-2">
            Organisation features
          </h3>
          <p className="text-sm text-red-700 dark:text-red-300">{error}</p>
        </div>
    );
  }

  const readOnly = !features.viewerCanEdit;

  return (
      <div className="rounded-lg bg-white p-6 shadow-sm ring-1 ring-zinc-950/5 dark:bg-zinc-900 dark:ring-white/10">
        <div className="mb-6">
          <h3 className="text-base font-semibold text-zinc-950 dark:text-white mb-2">
            Organisation features
          </h3>
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            Switch optional parts of Kastaem on for your organisation. Each one stays hidden
            from your staff and your customers until it is enabled here.
          </p>
        </div>

        {error && (
            <div className="mb-4 rounded-lg bg-red-50 p-4 border border-red-200 dark:bg-red-950/30 dark:border-red-800">
              <p className="text-sm text-red-800 dark:text-red-200">{error}</p>
            </div>
        )}
        {success && (
            <div className="mb-4 rounded-lg bg-green-50 p-4 border border-green-200 dark:bg-green-950/30 dark:border-green-800">
              <p className="text-sm text-green-800 dark:text-green-200">{success}</p>
            </div>
        )}
        {readOnly && (
            <div className="mb-4 rounded-lg bg-zinc-50 p-4 border border-zinc-200 dark:bg-zinc-800 dark:border-zinc-700">
              <p className="text-sm text-zinc-700 dark:text-zinc-300">
                Only an administrator can change these. You are seeing how your organisation is
                configured.
              </p>
            </div>
        )}

        <div className="space-y-5">
          <FeatureToggle
              title="Accept visit requests and appointments"
              description="Lets people find your organisation by its username and request a visit, lets your staff define bookable services, and lets your gate admit expected visitors on their own Kastaem QR code."
              enabled={features.enablePreVisitRequests}
              busy={saving === 'Appointments'}
              readOnly={readOnly}
              onChange={(value) =>
                  change({ enablePreVisitRequests: value }, 'Appointments')
              }
              footnote="Switching this off does not delete anything. Existing appointments stay, and stop being bookable."
          />

          <FeatureToggle
              title="Event ticketing"
              description="Lets you create events, sell tickets from your wallet-to-wallet balance, and admit holders by QR code at the door."
              enabled={features.enableEventTicketing}
              busy={saving === 'Ticketing'}
              readOnly={readOnly}
              onChange={(value) => change({ enableEventTicketing: value }, 'Ticketing')}
              footnote="Kastaem takes a commission on each sale, set by the platform and shown to you before you price a ticket."
          />

          {features.enablePreVisitRequests && (
              <div className="pt-2 border-t border-zinc-200 dark:border-zinc-700 space-y-5">
                <Field>
                  <Label>Who approves a visit</Label>
                  <Description>
                    The host is the person or department being visited (customer care for
                    general reception). Administrators can always override. Gate guards never
                    approve: they see who is expected and scan them in.
                  </Description>
                  <Select
                      disabled={readOnly || saving === 'Approvals'}
                      value={String(Math.min(features.preVisitApprovalLevels, 2))}
                      onChange={(e) =>
                          change(
                              { preVisitApprovalLevels: parseInt(e.target.value, 10) },
                              'Approvals'
                          )
                      }
                  >
                    <option value="1">The host or department (recommended)</option>
                    <option value="2">The host, then security</option>
                  </Select>
                </Field>

                <VisitDepartments readOnly={readOnly} />

                <FeatureToggle
                    title="Skip the host for returning visitors"
                    description="Somebody who has visited here before under an approved booking is approved without asking the host again. Security, if switched on, still checks every visit."
                    enabled={features.autoApproveReturningVisitors}
                    busy={saving === 'Returning visitors'}
                    readOnly={readOnly}
                    onChange={(value) =>
                        change({ autoApproveReturningVisitors: value }, 'Returning visitors')
                    }
                />

                <Field>
                  <Label>Notice required before a visit</Label>
                  <Description>
                    How far ahead somebody must book. Zero allows a booking for later today.
                  </Description>
                  <Select
                      disabled={readOnly || saving === 'Minimum notice'}
                      value={String(features.minAdvanceBookingHours)}
                      onChange={(e) =>
                          change(
                              { minAdvanceBookingHours: parseInt(e.target.value, 10) },
                              'Minimum notice'
                          )
                      }
                  >
                    <option value="0">No notice needed</option>
                    <option value="2">2 hours (recommended)</option>
                    <option value="12">12 hours</option>
                    <option value="24">A day</option>
                    <option value="48">Two days</option>
                  </Select>
                </Field>

                <Field>
                  <Label>How far ahead bookings may be made</Label>
                  <Select
                      disabled={readOnly || saving === 'Booking window'}
                      value={String(features.maxAdvanceBookingDays)}
                      onChange={(e) =>
                          change(
                              { maxAdvanceBookingDays: parseInt(e.target.value, 10) },
                              'Booking window'
                          )
                      }
                  >
                    <option value="7">A week</option>
                    <option value="30">A month (recommended)</option>
                    <option value="90">Three months</option>
                    <option value="365">A year</option>
                  </Select>
                </Field>

                <FeatureToggle
                    title="Tell the host when their visitor arrives"
                    description="Sends a notification the moment the gate clears somebody in to see them."
                    enabled={features.notifyOnArrival}
                    busy={saving === 'Arrival notices'}
                    readOnly={readOnly}
                    onChange={(value) => change({ notifyOnArrival: value }, 'Arrival notices')}
                />

                <FeatureToggle
                    title="Let other organisations book visits here"
                    description="A supplier's office can register its own courier as your visitor, rather than the courier arriving unannounced."
                    enabled={features.allowInterOrgRequests}
                    busy={saving === 'Inter-organisation requests'}
                    readOnly={readOnly}
                    onChange={(value) =>
                        change({ allowInterOrgRequests: value }, 'Inter-organisation requests')
                    }
                />

              </div>
          )}
        </div>

        <div className="mt-6">
          <Button
              type="button"
              onClick={load}
              className="bg-zinc-500 hover:bg-zinc-600"
          >
            Reload
          </Button>
        </div>
      </div>
  );
}

/**
 * One switch, saved the moment it moves.
 *
 * Uses the design system's `Switch` rather than a styled button. It had no callers until
 * now, which is not a reason to hand-roll a second one — a boolean that looks different
 * from every other boolean in the product is a worse outcome than an unused component.
 */
function FeatureToggle({
                         title,
                         description,
                         enabled,
                         busy,
                         readOnly,
                         onChange,
                         footnote,
                       }: {
  title: string;
  description: string;
  enabled: boolean;
  busy: boolean;
  readOnly: boolean;
  onChange: (value: boolean) => void;
  footnote?: string;
}) {
  return (
      <div className="flex items-start justify-between gap-6">
        <div className="flex-1">
          <h4 className="text-sm font-semibold text-zinc-950 dark:text-white">{title}</h4>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">{description}</p>
          {footnote && (
              <p className="mt-1 text-xs text-zinc-400 dark:text-zinc-500">{footnote}</p>
          )}
        </div>
        <Switch
            checked={enabled}
            disabled={readOnly || busy}
            onChange={onChange}
            color="blue"
            aria-label={title}
            className="mt-1 flex-shrink-0"
        />
      </div>
  );
}

/**
 * Which departments visitors can choose when requesting a visit.
 *
 * An unticked department is still reachable through "general reception": this only
 * decides what appears in the visitor's list. Each tick saves at once, like the switches.
 */
function VisitDepartments({ readOnly }: { readOnly: boolean }) {
  const [departments, setDepartments] = useState<DepartmentVisitSetting[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    getDepartmentVisitSettings()
        .then(setDepartments)
        .catch((err: any) => setError(err?.message || 'Could not load your departments.'));
  }, []);

  const toggle = async (dept: DepartmentVisitSetting, takesVisits: boolean) => {
    setBusy(dept.departmentId);
    setError('');
    try {
      const saved = await setDepartmentTakesVisits(dept.departmentId, takesVisits);
      setDepartments((list) =>
          (list ?? []).map((d) => (d.departmentId === saved.departmentId ? saved : d))
      );
    } catch (err: any) {
      setError(err?.message || `Could not change ${dept.name}.`);
    } finally {
      setBusy(null);
    }
  };

  return (
      <div>
        <h4 className="text-sm font-semibold text-zinc-950 dark:text-white">
          Departments visitors can choose
        </h4>
        <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
          Visitors always see &ldquo;Not sure / general reception&rdquo; first. Tick the
          departments they may also ask for by name; each request then goes to that
          department&apos;s manager.
        </p>

        {error && <p className="mt-2 text-sm text-red-700 dark:text-red-300">{error}</p>}

        {departments === null ? (
            <p className="mt-3 text-sm text-zinc-500 dark:text-zinc-400">Loading departments…</p>
        ) : departments.length === 0 ? (
            <p className="mt-3 text-sm text-zinc-500 dark:text-zinc-400">
              You have no departments yet. Visitors can still request general reception.
            </p>
        ) : (
            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {departments.map((dept) => (
                  <CheckboxField key={dept.departmentId}>
                    <Checkbox
                        checked={dept.takesVisits}
                        disabled={readOnly || busy === dept.departmentId}
                        onChange={(value: boolean) => toggle(dept, value)}
                    />
                    <Label>{dept.name}</Label>
                  </CheckboxField>
              ))}
            </div>
        )}
      </div>
  );
}


