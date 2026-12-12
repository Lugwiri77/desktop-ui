'use client'

/**
 * An organisation's own object storage (§17.11), beside database strategy in Settings so
 * "our own infrastructure" is set up in one visit.
 *
 * Used today for meeting recordings only: they're recorded on the host's machine and
 * uploaded straight into this bucket with a presigned URL, so they never pass through
 * Kastaem and stay under the organisation's own retention policy. The wording says
 * "recordings" and nothing more, because that's all it covers so far.
 *
 * The secret is write-only: encrypted before storage and never returned. The form shows
 * the last characters of the access key ID so an administrator can tell which credential
 * is in use. Administrators only, enforced on the server.
 */

import { useEffect, useState } from 'react'
import { apiErrorStatus } from '@/lib/api'
import { configureOrgStorage, forgetOrgStorage, getOrgStorage, OrgStorage } from '@/lib/sessions-api'
import { Alert, AlertActions, AlertDescription, AlertTitle } from './alert'
import { Button } from './button'
import { Description, Field, Label } from './fieldset'
import { Input } from './input'
import { Notice, Panel } from './kastaem-kit'

export default function OwnFileStorageSettings() {
  const [storage, setStorage] = useState<OrgStorage | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [editing, setEditing] = useState(false)
  const [confirmForget, setConfirmForget] = useState(false)

  const [endpoint, setEndpoint] = useState('')
  const [region, setRegion] = useState('us-east-1')
  const [bucket, setBucket] = useState('')
  const [keyPrefix, setKeyPrefix] = useState('')
  const [accessKeyId, setAccessKeyId] = useState('')
  const [secretAccessKey, setSecretAccessKey] = useState('')

  useEffect(() => {
    getOrgStorage()
        .then((s) => {
          setStorage(s)
          if (s.configured) {
            // Everything but the secret, which the server never returns
            setEndpoint(s.endpoint ?? '')
            setRegion(s.region ?? 'us-east-1')
            setBucket(s.bucket ?? '')
            setKeyPrefix(s.key_prefix ?? '')
          } else {
            setEditing(true)
          }
        })
        .catch((e: Error) => {
          // Staff get 403: this section isn't theirs, which isn't an error to show
          if (apiErrorStatus(e) !== 403) setError(e.message)
        })
        .finally(() => setLoading(false))
  }, [])

  const save = async () => {
    setSaving(true)
    setError(null)
    setSaved(false)
    try {
      const result = await configureOrgStorage({
        endpoint: endpoint.trim(),
        region: region.trim() || undefined,
        bucket: bucket.trim(),
        key_prefix: keyPrefix.trim() || undefined,
        access_key_id: accessKeyId.trim(),
        secret_access_key: secretAccessKey,
      })
      setStorage(result)
      setEditing(false)
      setSaved(true)
      // Dropped at once: it's stored encrypted on the server, a second copy here helps nobody
      setSecretAccessKey('')
      setAccessKeyId('')
    } catch (e) {
      // The server tries the bucket first, so this is the provider's own reason
      // ("NoSuchBucket", "InvalidAccessKeyId"), which says what to fix
      setError((e as Error)?.message ?? 'Couldn’t save those settings.')
    } finally {
      setSaving(false)
    }
  }

  const forget = async () => {
    setConfirmForget(false)
    setSaving(true)
    setError(null)
    try {
      setStorage(await forgetOrgStorage())
      setEditing(true)
      setEndpoint('')
      setBucket('')
      setKeyPrefix('')
      setSaved(false)
    } catch (e) {
      setError((e as Error)?.message ?? 'Couldn’t clear those settings.')
    } finally {
      setSaving(false)
    }
  }

  if (loading) return null
  // Not an administrator, or no organisation: nothing to show
  if (!storage && !error) return null

  const lastChecked = storage?.last_verified_at
      ? new Date(storage.last_verified_at).toLocaleString('en-KE', { dateStyle: 'medium', timeStyle: 'short' })
      : 'Never'

  return (
      <Panel title="Your own file storage">
        <p className="-mt-3 mb-5 text-sm text-ink-muted">
          An S3-compatible bucket you control. Meeting recordings upload into it straight from the recorder’s computer. They never pass through
          Kastaem, so they stay under your own retention and deletion policy.
        </p>

        {storage?.configured && !editing && (
            <div className="space-y-4">
              <dl className="divide-y divide-line-soft rounded-xl ring-1 ring-line">
                {[
                  ['Endpoint', storage.endpoint],
                  ['Bucket', storage.bucket],
                  ['Region', storage.region],
                  ...(storage.key_prefix ? [['Folder', storage.key_prefix]] : []),
                  ['Access key', storage.access_key_hint],
                  ['Last checked', lastChecked],
                ].map(([label, value]) => (
                    <div key={label} className="flex justify-between gap-4 px-4 py-2.5 text-sm">
                      <dt className="text-ink-muted">{label}</dt>
                      <dd className="truncate font-mono text-xs text-ink">{value ?? '—'}</dd>
                    </div>
                ))}
              </dl>
              {storage.last_error && <Notice tone="error">{storage.last_error}</Notice>}
              {saved && <Notice tone="success">Saved, and the bucket answered.</Notice>}
              <div className="flex flex-wrap items-center gap-2">
                <Button outline onClick={() => setEditing(true)}>
                  Change
                </Button>
                <Button plain onClick={() => setConfirmForget(true)} disabled={saving} className="!text-danger">
                  Stop using it
                </Button>
              </div>
              <p className="text-xs text-ink-faint">Clearing these settings deletes nothing in your bucket. Those files are yours.</p>
            </div>
        )}

        {editing && (
            <div className="space-y-5">
              <Field>
                <Label>Endpoint</Label>
                <Description>Anything that speaks the S3 API: AWS, MinIO, Backblaze B2, Wasabi, Cloudflare R2.</Description>
                <Input value={endpoint} onChange={(e) => setEndpoint(e.target.value)} placeholder="https://s3.eu-west-1.amazonaws.com" />
              </Field>
              <div className="grid gap-5 sm:grid-cols-2">
                <Field>
                  <Label>Bucket</Label>
                  <Input value={bucket} onChange={(e) => setBucket(e.target.value)} placeholder="acme-recordings" />
                </Field>
                <Field>
                  <Label>Region</Label>
                  <Input value={region} onChange={(e) => setRegion(e.target.value)} placeholder="us-east-1" />
                </Field>
              </div>
              <Field>
                <Label>Folder (optional)</Label>
                <Description>Keeps recordings together in a bucket you also use for other things.</Description>
                <Input value={keyPrefix} onChange={(e) => setKeyPrefix(e.target.value)} placeholder="kastaem/recordings" />
              </Field>
              <div className="grid gap-5 sm:grid-cols-2">
                <Field>
                  <Label>Access key ID</Label>
                  <Input value={accessKeyId} onChange={(e) => setAccessKeyId(e.target.value)} autoComplete="off" />
                </Field>
                <Field>
                  <Label>Secret access key</Label>
                  <Input value={secretAccessKey} onChange={(e) => setSecretAccessKey(e.target.value)} type="password" autoComplete="new-password" />
                </Field>
              </div>
              <Notice>
                The secret is encrypted before it’s stored and never shown again, to you or to us, so changing anything here means entering it once
                more. Give the key permission to write into this bucket and nothing else: recordings are only uploaded, never read back.
              </Notice>
              {error && <Notice tone="error">{error}</Notice>}
              <div className="flex flex-wrap items-center gap-2">
                <Button
                    className="btn-primary"
                    onClick={save}
                    disabled={saving || !endpoint.trim() || !bucket.trim() || !accessKeyId.trim() || !secretAccessKey}
                >
                  {saving ? 'Checking the bucket…' : 'Check and save'}
                </Button>
                {storage?.configured && (
                    <Button
                        plain
                        onClick={() => {
                          setEditing(false)
                          setError(null)
                        }}
                    >
                      Cancel
                    </Button>
                )}
              </div>
              <p className="text-xs text-ink-faint">The key is tried against the bucket before it’s saved, so a mistake shows now rather than after an interview.</p>
            </div>
        )}

        {!editing && !storage?.configured && error && <Notice tone="error">{error}</Notice>}

        <Alert open={confirmForget} onClose={() => setConfirmForget(false)}>
          <AlertTitle>Stop using your own storage?</AlertTitle>
          <AlertDescription>New recordings won’t upload to this bucket. Nothing already in it is deleted.</AlertDescription>
          <AlertActions>
            <Button plain onClick={() => setConfirmForget(false)}>
              Keep it
            </Button>
            <Button className="btn-danger" onClick={forget}>
              Stop using it
            </Button>
          </AlertActions>
        </Alert>
      </Panel>
  )
}

