'use client';

/**
 * An organisation's own object storage (§17.11).
 *
 * ---------------------------------------------------------------------------
 * Where this sits, and why it is not a second storage screen
 * ---------------------------------------------------------------------------
 *
 * The settings page already lets an organisation say "we keep our own data" in one sense:
 * **database strategy** points its relational data at its own PostgreSQL. Below that,
 * **Storage Statistics** reports on the files we are holding for it on our disk.
 *
 * This is the missing third piece of the same intention — the organisation's own *object*
 * storage — and it is rendered in the same section for that reason. An administrator
 * should configure "our own infrastructure" in one visit, not find file storage on a
 * different screen from database storage.
 *
 * It cannot be *merged* with the database configuration, and that is not a shortcut: a
 * PostgreSQL DSN and an S3 credential are different protocols with different secrets.
 * One heading, two configurations.
 *
 * ---------------------------------------------------------------------------
 * What uses it today
 * ---------------------------------------------------------------------------
 *
 * Meeting recordings, and only those. They are made on the host's own machine — there is
 * no media server, so their client is the only place every stream exists — and uploaded
 * from there straight into this bucket with a presigned URL. The bytes never pass through
 * Spreang, so the recordings stay under the organisation's own retention policy, which
 * for interview material is usually a legal requirement.
 *
 * Routing *all* of an organisation's media here is the obvious next step and deliberately
 * not done yet: it would change every upload and serve path, and raise a migration
 * question about files already on our disk. The wording below says "recordings" rather
 * than implying more than is true.
 *
 * ---------------------------------------------------------------------------
 * Credentials
 * ---------------------------------------------------------------------------
 *
 * The secret is write-only. It is encrypted before storage and no endpoint returns it —
 * this form shows the last four characters of the *access key id* so an administrator can
 * tell which credential is in use, and nothing more. Administrators only, enforced
 * server-side against the administrator tables.
 */

import { useEffect, useState } from 'react';
import {
  configureOrgStorage,
  forgetOrgStorage,
  getOrgStorage,
  OrgStorage,
} from '@/lib/sessions-api';

export default function OwnFileStorageSettings() {
  const [storage, setStorage] = useState<OrgStorage | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [editing, setEditing] = useState(false);

  const [endpoint, setEndpoint] = useState('');
  const [region, setRegion] = useState('us-east-1');
  const [bucket, setBucket] = useState('');
  const [keyPrefix, setKeyPrefix] = useState('');
  const [accessKeyId, setAccessKeyId] = useState('');
  const [secretAccessKey, setSecretAccessKey] = useState('');

  useEffect(() => {
    getOrgStorage()
      .then((s) => {
        setStorage(s);
        if (s.configured) {
          // Prefilled except the secret, which the server never returns. Changing a
          // bucket therefore means re-entering the key — the right trade for a secret
          // nobody can read back, including us.
          setEndpoint(s.endpoint ?? '');
          setRegion(s.region ?? 'us-east-1');
          setBucket(s.bucket ?? '');
          setKeyPrefix(s.key_prefix ?? '');
        } else {
          setEditing(true);
        }
      })
      .catch((e: Error) => {
        // A staff member gets 403, which is expected rather than an error worth showing:
        // this section simply is not theirs.
        if (!String(e.message).includes('403')) setError(e.message);
      })
      .finally(() => setLoading(false));
  }, []);

  const save = async () => {
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      const result = await configureOrgStorage({
        endpoint: endpoint.trim(),
        region: region.trim() || undefined,
        bucket: bucket.trim(),
        key_prefix: keyPrefix.trim() || undefined,
        access_key_id: accessKeyId.trim(),
        secret_access_key: secretAccessKey,
      });
      setStorage(result);
      setEditing(false);
      setSaved(true);
      // Dropped the moment it is no longer needed. It is already encrypted server-side;
      // keeping it in a React state is an unnecessary second copy.
      setSecretAccessKey('');
      setAccessKeyId('');
    } catch (e) {
      // The server tries the credentials against the bucket before storing them, so this
      // is the provider's own message — "NoSuchBucket", "InvalidAccessKeyId" — which
      // tells an administrator what to fix.
      setError((e as Error)?.message ?? 'Could not save those settings.');
    } finally {
      setSaving(false);
    }
  };

  const forget = async () => {
    setSaving(true);
    setError(null);
    try {
      setStorage(await forgetOrgStorage());
      setEditing(true);
      setEndpoint('');
      setBucket('');
      setKeyPrefix('');
    } catch (e) {
      setError((e as Error)?.message ?? 'Could not clear those settings.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return null;
  // Not an administrator, or no organisation: nothing to show.
  if (!storage && !error) return null;

  return (
    <div className="rounded-lg bg-white p-6 shadow-sm ring-1 ring-zinc-950/5 dark:bg-zinc-900 dark:ring-white/10">
      <h3 className="text-base font-semibold text-zinc-950 dark:text-white">
        Your own file storage
      </h3>
      <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
        An S3-compatible bucket you control. Meeting recordings are uploaded into it
        directly from the recorder&apos;s machine — they never pass through Spreang, so
        they stay under your own retention and deletion policy.
      </p>

      {storage?.configured && !editing && (
        <div className="mt-4 space-y-2 rounded-md bg-zinc-50 p-3 dark:bg-zinc-950/40">
          <Row label="Endpoint" value={storage.endpoint} />
          <Row label="Bucket" value={storage.bucket} />
          <Row label="Region" value={storage.region} />
          {storage.key_prefix && <Row label="Folder" value={storage.key_prefix} />}
          <Row label="Access key" value={storage.access_key_hint} />
          <Row
            label="Last checked"
            value={
              storage.last_verified_at
                ? new Date(storage.last_verified_at).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short', hour12: true })
                : 'never'
            }
          />
          {storage.last_error && (
            <p className="text-xs text-red-600 dark:text-red-400">{storage.last_error}</p>
          )}

          <div className="flex gap-2 pt-2">
            <button
              onClick={() => setEditing(true)}
              className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm font-medium text-zinc-700 dark:border-zinc-700 dark:text-zinc-200"
            >
              Change
            </button>
            <button
              onClick={forget}
              disabled={saving}
              className="rounded-md px-3 py-1.5 text-sm text-red-600 hover:bg-red-50 disabled:opacity-50 dark:hover:bg-red-950"
            >
              Stop using it
            </button>
          </div>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Clearing these settings does not delete anything already in your bucket. Those
            files are yours.
          </p>
        </div>
      )}

      {editing && (
        <div className="mt-4 space-y-3">
          <Field
            label="Endpoint"
            hint="Anything that speaks the S3 API — AWS, MinIO, Backblaze B2, Wasabi, Cloudflare R2."
          >
            <input
              value={endpoint}
              onChange={(e) => setEndpoint(e.target.value)}
              placeholder="https://s3.eu-west-1.amazonaws.com"
              className={inputClass}
            />
          </Field>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Bucket">
              <input
                value={bucket}
                onChange={(e) => setBucket(e.target.value)}
                placeholder="acme-recordings"
                className={inputClass}
              />
            </Field>
            <Field label="Region">
              <input
                value={region}
                onChange={(e) => setRegion(e.target.value)}
                placeholder="us-east-1"
                className={inputClass}
              />
            </Field>
          </div>

          <Field
            label="Folder (optional)"
            hint="Keeps recordings in one place inside a bucket you already use for other things."
          >
            <input
              value={keyPrefix}
              onChange={(e) => setKeyPrefix(e.target.value)}
              placeholder="spreang/recordings"
              className={inputClass}
            />
          </Field>

          <Field label="Access key ID">
            <input
              value={accessKeyId}
              onChange={(e) => setAccessKeyId(e.target.value)}
              autoComplete="off"
              className={inputClass}
            />
          </Field>

          <Field
            label="Secret access key"
            hint="Encrypted before it is stored and never shown again — not to you, and not to us. Changing anything above means entering it once more."
          >
            <input
              value={secretAccessKey}
              onChange={(e) => setSecretAccessKey(e.target.value)}
              type="password"
              autoComplete="new-password"
              className={inputClass}
            />
          </Field>

          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Give the key permission to write objects into this bucket and nothing else.
            Recordings are only ever uploaded; Spreang never reads them back.
          </p>

          {error && (
            <div className="rounded-md border border-red-300 bg-red-50 px-3 py-2 dark:border-red-900 dark:bg-red-950/40">
              <p className="text-sm text-red-700 dark:text-red-300">{error}</p>
            </div>
          )}

          <div className="flex gap-2">
            <button
              onClick={save}
              disabled={
                saving ||
                !endpoint.trim() ||
                !bucket.trim() ||
                !accessKeyId.trim() ||
                !secretAccessKey
              }
              className="rounded-md bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50 dark:bg-white dark:text-zinc-900"
            >
              {saving ? 'Checking the bucket…' : 'Check and save'}
            </button>
            {storage?.configured && (
              <button
                onClick={() => {
                  setEditing(false);
                  setError(null);
                }}
                className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm font-medium text-zinc-700 dark:border-zinc-700 dark:text-zinc-200"
              >
                Cancel
              </button>
            )}
          </div>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            The credentials are tried against the bucket before they are saved, so a
            mistake surfaces now rather than after an interview.
          </p>
        </div>
      )}

      {saved && !editing && (
        <p className="mt-3 text-sm text-green-700 dark:text-green-400">
          Saved, and the bucket answered.
        </p>
      )}

      {!storage?.configured && !editing && (
        <button
          onClick={() => setEditing(true)}
          className="mt-3 rounded-md bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white dark:bg-white dark:text-zinc-900"
        >
          Set up storage
        </button>
      )}
    </div>
  );
}

const inputClass =
  'w-full rounded-md border border-zinc-300 px-2.5 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-white';

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300">
        {label}
      </label>
      {hint && <p className="mb-1 text-xs text-zinc-500 dark:text-zinc-400">{hint}</p>}
      {children}
    </div>
  );
}

function Row({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="flex justify-between gap-4 text-sm">
      <span className="text-zinc-500 dark:text-zinc-400">{label}</span>
      <span className="truncate font-mono text-xs text-zinc-800 dark:text-zinc-200">
        {value ?? '—'}
      </span>
    </div>
  );
}
