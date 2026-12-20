'use client'

/**
 * Settings: administrators of business and institution accounts only.
 *
 *   Where data lives    database strategy, the organisation's own database, migration
 *   Own file storage    an S3 bucket for meeting recordings
 *   Timezone            the clock the gate and bookings run on
 *   Features            visit requests, appointments, ticketing
 *   Visitor OTP         whether the gate texts visitors a code
 *   School settings     educational institutions only
 */

import { useCallback, useEffect, useState } from 'react'
import dynamic from 'next/dynamic'
import { ArrowPathIcon, CircleStackIcon } from '@heroicons/react/16/solid'
import { get, put, post } from '@/lib/api'
import { graphql } from '@/lib/graphql'
import { isAdministrator, isEducationInstitution, AccountType, UserInfo } from '@/lib/roles'
import { Alert, AlertActions, AlertDescription, AlertTitle } from '../components/alert'
import { Button } from '../components/button'
import { Description, Field, Label } from '../components/fieldset'
import { Input } from '../components/input'
import { Radio, RadioField, RadioGroup } from '../components/radio'
import { Select } from '../components/select'
import { DesktopPage } from '../components/desktop-page'
import { LoadingRows, Notice, PageHeader, Panel } from '../components/kastaem-kit'
import OwnFileStorageSettings from '../components/OwnFileStorageSettings'
import OrganizationFeaturesSettings from '../components/OrganizationFeaturesSettings'
import OrganizationTimezoneSetting from './org/OrganizationTimezoneSetting'
import { PaymentMethodsPanel } from './payment-methods'

// Client-only: it uses browser-only components
const InstitutionSettingsSection = dynamic(() => import('../components/institution/InstitutionSettingsSection'), { ssr: false })

type DatabaseStrategy = 'kastaem_only' | 'own_db_only' | 'dual_db'

const STRATEGY: Record<DatabaseStrategy, { label: string; text: string }> = {
  kastaem_only: { label: 'Kastaem’s database (default)', text: 'Your data is kept in Kastaem’s cloud database, with backups. Right for most organisations.' },
  own_db_only: { label: 'Your own database only', text: 'Your data is kept only in a database you run. You have full control, and full responsibility.' },
  dual_db: { label: 'Your database, backed up to Kastaem', text: 'Your data is kept in your database and copied to Kastaem’s as a backup.' },
}

interface DatabaseConfig {
  database_strategy: DatabaseStrategy
  own_database_type?: string
  own_database_host?: string
  own_database_port?: number
  own_database_name?: string
  own_database_username?: string
  database_connection_status?: string
  is_using_default_strategy: boolean
}

interface QueryMetrics {
  total_queries: number
  avg_duration_ms: number
  min_duration_ms: number
  max_duration_ms: number
  error_count: number
}

interface StorageStats {
  total_size_bytes: number
  total_files: number
  last_checked: string
}

interface OtpSettings {
  requireVisitorOtp: boolean
  otpExpiryMinutes: number
  otpDigitLength: number
}

const message = (e: unknown, fallback: string) => (e instanceof Error && e.message) || fallback
const when = (iso: string) => new Date(iso).toLocaleString('en-KE', { dateStyle: 'medium', timeStyle: 'short' })
const size = (bytes: number) => (bytes >= 1024 ** 3 ? `${(bytes / 1024 ** 3).toFixed(2)} GB` : `${Math.round(bytes / 1024 ** 2)} MB`)

export default function SettingsPage() {
  return (
      <DesktopPage allow={(u) => isAdministrator(u.userRole) && u.accountType !== AccountType.Personal}>
        {(user) => <Settings user={user} />}
      </DesktopPage>
  )
}

function Settings({ user }: { user: UserInfo }) {
  return (
      <div className="space-y-8">
        <PageHeader title="Settings" description="How your organisation is set up on Kastaem." />
        <DatabaseSettings />
        <OwnFileStorageSettings />
        {/* Timezone before the visit rules: they all run on this clock */}
        <OrganizationTimezoneSetting />
        <OrganizationFeaturesSettings />
        <OtpSettingsPanel />
        <PaymentMethodsPanel />
        {isEducationInstitution(user.accountType, user.organizationType) && (
            <InstitutionSettingsSection
                institutionId={user.organizationId || ''}
                organizationType={user.organizationType}
                educationalInstitutionSubcategory={user.educationalInstitutionSubcategory}
            />
        )}
      </div>
  )
}

// ==================== Where data lives ====================

function DatabaseSettings() {
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)
  const [migrating, setMigrating] = useState(false)
  const [cleaning, setCleaning] = useState(false)
  const [confirmMigrate, setConfirmMigrate] = useState(false)
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null)

  const [strategy, setStrategy] = useState<DatabaseStrategy>('kastaem_only')
  const [saved, setSaved] = useState<DatabaseStrategy>('kastaem_only')
  const [isDefault, setIsDefault] = useState(true)
  const [db, setDb] = useState({ type: 'postgresql', host: '', port: '5432', name: '', username: '', password: '' })
  const [status, setStatus] = useState('not_configured')
  /** Set after saving a new strategy: the existing data still has to be moved */
  const [migrateFrom, setMigrateFrom] = useState<DatabaseStrategy | null>(null)
  const [metrics, setMetrics] = useState<Record<string, QueryMetrics>>({})
  const [storage, setStorage] = useState<StorageStats | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const { data: c } = await get<{ data: DatabaseConfig }>('/auth/organization/database-settings')
      setStrategy(c.database_strategy)
      setSaved(c.database_strategy)
      setIsDefault(c.is_using_default_strategy)
      setStatus(c.database_connection_status || 'not_configured')
      setDb({
        type: c.own_database_type || 'postgresql',
        host: c.own_database_host || '',
        port: String(c.own_database_port || 5432),
        name: c.own_database_name || '',
        username: c.own_database_username || '',
        password: '',
      })
    } catch (e) {
      setNotice({ ok: false, text: message(e, 'Couldn’t load the database settings.') })
    } finally {
      setLoading(false)
    }
    // Figures are a nice-to-have: failures are ignored
    get<{ data: Record<string, QueryMetrics> }>('/auth/organization/query-metrics')
        .then((r) => setMetrics(r.data || {}))
        .catch(() => undefined)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    if (isDefault) return setStorage(null)
    get<{ data: StorageStats }>('/auth/organization/storage-stats')
        .then((r) => setStorage(r.data))
        .catch(() => undefined)
  }, [isDefault])

  const own = strategy !== 'kastaem_only'
  const set = (k: keyof typeof db) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setDb((d) => ({ ...d, [k]: e.target.value }))

  const test = async () => {
    setTesting(true)
    setNotice(null)
    try {
      await post('/auth/organization/test-database-connection', {
        database_type: db.type,
        host: db.host,
        port: parseInt(db.port, 10),
        database: db.name,
        username: db.username,
        password: db.password || undefined,
      })
      setStatus('connected')
      setNotice({ ok: true, text: 'Connected to your database.' })
    } catch (e) {
      setStatus('failed')
      setNotice({ ok: false, text: message(e, 'Couldn’t connect. Check the details and the password.') })
    } finally {
      setTesting(false)
    }
  }

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setNotice(null)
    try {
      await put('/auth/organization/database-settings', {
        database_strategy: strategy,
        own_database_type: db.type,
        own_database_host: db.host,
        own_database_port: parseInt(db.port, 10),
        own_database_name: db.name,
        own_database_username: db.username,
        own_database_password: db.password || undefined,
      })
      setDb((d) => ({ ...d, password: '' }))
      if (strategy !== saved) {
        setMigrateFrom(saved)
        setSaved(strategy)
        setNotice({ ok: true, text: 'Saved. Now move your existing data across with “Move my data”.' })
      } else {
        setNotice({ ok: true, text: 'Saved.' })
        void load()
      }
    } catch (e) {
      setNotice({ ok: false, text: message(e, 'Couldn’t save the database settings.') })
    } finally {
      setSaving(false)
    }
  }

  const migrate = async () => {
    if (!migrateFrom) return
    setConfirmMigrate(false)
    setMigrating(true)
    setNotice(null)
    try {
      const r = await post<{ details: { tables_migrated: string[]; total_rows_copied: number; duration_seconds: number } }>(
          '/auth/organization/migrate-data',
          { source_strategy: migrateFrom, target_strategy: strategy },
      )
      const d = r.details
      setNotice({
        ok: true,
        text: `Moved ${d.total_rows_copied.toLocaleString()} rows from ${d.tables_migrated.length} tables in ${d.duration_seconds.toFixed(1)} s.`,
      })
      setMigrateFrom(null)
      void load()
    } catch (e) {
      setNotice({ ok: false, text: message(e, 'The data wasn’t moved. Nothing was changed; you can try again.') })
    } finally {
      setMigrating(false)
    }
  }

  const cleanUp = async () => {
    setCleaning(true)
    setNotice(null)
    try {
      const r = await post<{ message: string; files_deleted: number }>('/auth/organization/cleanup-temp-files', { older_than_hours: 24 })
      setNotice({ ok: true, text: `${r.message} ${r.files_deleted} files removed.` })
      get<{ data: StorageStats }>('/auth/organization/storage-stats')
          .then((s) => setStorage(s.data))
          .catch(() => undefined)
    } catch (e) {
      setNotice({ ok: false, text: message(e, 'Temporary files weren’t cleared.') })
    } finally {
      setCleaning(false)
    }
  }

  if (loading) {
    return (
        <Panel title="Where your data lives">
          <LoadingRows />
        </Panel>
    )
  }

  return (
      <Panel title="Where your data lives">
        <form onSubmit={save} className="space-y-6">
          {notice && (
              <Notice tone={notice.ok ? 'success' : 'error'} onDismiss={() => setNotice(null)}>
                {notice.text}
              </Notice>
          )}

          <RadioGroup value={strategy} onChange={(v) => setStrategy(v as DatabaseStrategy)}>
            {(Object.keys(STRATEGY) as DatabaseStrategy[]).map((s) => (
                <RadioField key={s}>
                  <Radio value={s} color="blue" />
                  <Label>{STRATEGY[s].label}</Label>
                  <Description>{STRATEGY[s].text}</Description>
                </RadioField>
            ))}
          </RadioGroup>

          {own && (
              <div className="space-y-5 rounded-xl bg-canvas p-5 ring-1 ring-line-soft">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="eyebrow">Your database</p>
                  <span className="flex items-center gap-1.5 text-xs font-medium">
                <span
                    className={
                      status === 'connected' ? 'size-2 rounded-full bg-success' : status === 'failed' ? 'size-2 rounded-full bg-danger' : 'size-2 rounded-full bg-zinc-300'
                    }
                />
                <span className={status === 'connected' ? 'text-success' : status === 'failed' ? 'text-danger' : 'text-ink-faint'}>
                  {status === 'connected' ? 'Connected' : status === 'failed' ? 'Couldn’t connect' : 'Not checked yet'}
                </span>
              </span>
                </div>
                <div className="grid gap-5 sm:grid-cols-2">
                  <Field>
                    <Label>Type</Label>
                    <Select value={db.type} onChange={set('type')}>
                      <option value="postgresql">PostgreSQL</option>
                      <option value="mysql">MySQL</option>
                      <option value="mariadb">MariaDB</option>
                      <option value="mongodb">MongoDB</option>
                    </Select>
                  </Field>
                  <Field>
                    <Label>Host</Label>
                    <Input value={db.host} onChange={set('host')} placeholder="db.example.co.ke" required />
                  </Field>
                  <Field>
                    <Label>Port</Label>
                    <Input type="number" value={db.port} onChange={set('port')} required />
                  </Field>
                  <Field>
                    <Label>Database name</Label>
                    <Input value={db.name} onChange={set('name')} placeholder="my_organisation" required />
                  </Field>
                  <Field>
                    <Label>Username</Label>
                    <Input value={db.username} onChange={set('username')} autoComplete="off" required />
                  </Field>
                  <Field>
                    <Label>Password</Label>
                    <Input type="password" value={db.password} onChange={set('password')} autoComplete="new-password" placeholder="Leave empty to keep the current one" />
                    <Description>Encrypted before it’s stored.</Description>
                  </Field>
                </div>
                <Button outline type="button" onClick={test} disabled={testing || !db.host || !db.name}>
                  <CircleStackIcon data-slot="icon" className="size-4" />
                  {testing ? 'Testing…' : 'Test the connection'}
                </Button>
              </div>
          )}

          {strategy !== saved && (
              <Notice tone="attention">
                You’re changing from <strong>{STRATEGY[saved].label}</strong> to <strong>{STRATEGY[strategy].label}</strong>. Save first, then move your existing data.
              </Notice>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" className="btn-primary" disabled={saving}>
              {saving ? 'Saving…' : 'Save'}
            </Button>
            <Button type="button" plain onClick={load}>
              Undo changes
            </Button>
            {migrateFrom && (
                <Button type="button" className="btn-accent ml-auto" disabled={migrating} onClick={() => setConfirmMigrate(true)}>
                  {migrating ? 'Moving your data…' : 'Move my data'}
                </Button>
            )}
          </div>
        </form>

        {Object.keys(metrics).length > 0 && (
            <div className="mt-8 border-t border-line-soft pt-6">
              <p className="eyebrow mb-3">Queries so far</p>
              <div className="grid gap-3 md:grid-cols-3">
                {Object.entries(metrics).map(([name, m]) => (
                    <div key={name} className="rounded-xl bg-canvas p-4 ring-1 ring-line-soft">
                      <p className="text-sm font-medium text-ink-muted">{name.replace(/([A-Z])/g, ' $1').trim()}</p>
                      <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-ink">{m.total_queries.toLocaleString()}</p>
                      <p className="mt-1 text-xs text-ink-faint">
                        Average {m.avg_duration_ms.toFixed(1)} ms · {m.min_duration_ms}–{m.max_duration_ms} ms · {m.error_count} errors
                      </p>
                    </div>
                ))}
              </div>
            </div>
        )}

        {storage && (
            <div className="mt-8 border-t border-line-soft pt-6">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <p className="eyebrow">Files we hold for you</p>
                <Button outline onClick={cleanUp} disabled={cleaning}>
                  <ArrowPathIcon data-slot="icon" className="size-4" />
                  {cleaning ? 'Clearing…' : 'Clear temporary files over a day old'}
                </Button>
              </div>
              <dl className="grid gap-3 md:grid-cols-3">
                {[
                  ['Files', storage.total_files.toLocaleString()],
                  ['Size', size(storage.total_size_bytes)],
                  ['Counted', when(storage.last_checked)],
                ].map(([label, value]) => (
                    <div key={label} className="rounded-xl bg-canvas p-4 ring-1 ring-line-soft">
                      <dt className="text-sm text-ink-muted">{label}</dt>
                      <dd className="mt-1 font-display text-xl font-semibold tabular-nums text-ink">{value}</dd>
                    </div>
                ))}
              </dl>
              <p className="mt-2 text-xs text-ink-faint">Profile pictures, documents, videos, QR codes, chat media and every other upload.</p>
            </div>
        )}

        <Alert open={confirmMigrate} onClose={() => setConfirmMigrate(false)}>
          <AlertTitle>Move your data now?</AlertTitle>
          <AlertDescription>
            From {migrateFrom ? STRATEGY[migrateFrom].label : ''} to {STRATEGY[strategy].label}. It can take a while; keep the app open until it
            finishes.
          </AlertDescription>
          <AlertActions>
            <Button plain onClick={() => setConfirmMigrate(false)}>
              Not now
            </Button>
            <Button className="btn-primary" onClick={migrate}>
              Move my data
            </Button>
          </AlertActions>
        </Alert>
      </Panel>
  )
}

// ==================== Visitor OTP ====================

function OtpSettingsPanel() {
  const [otp, setOtp] = useState<OtpSettings | null>(null)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null)

  const load = useCallback(async () => {
    try {
      const data = await graphql<{ organizationOtpSettings: OtpSettings }>(
          `query { organizationOtpSettings { requireVisitorOtp otpExpiryMinutes otpDigitLength } }`,
      )
      setOtp(data.organizationOtpSettings)
    } catch (e) {
      setNotice({ ok: false, text: message(e, 'Couldn’t load the OTP settings.') })
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!otp) return
    setSaving(true)
    setNotice(null)
    try {
      await graphql(`mutation($input: UpdateOtpSettingsInput!) { updateOtpSettings(input: $input) }`, { input: otp })
      setNotice({ ok: true, text: 'Saved.' })
    } catch (e) {
      setNotice({ ok: false, text: message(e, 'Couldn’t save the OTP settings.') })
    } finally {
      setSaving(false)
    }
  }

  return (
      <Panel title="Visitor codes (OTP)">
        <p className="-mt-3 mb-6 text-sm text-ink-muted">
          Whether a visitor must read back a code texted to their phone before the gate sends them on. Without it, their QR code and ID are
          enough.
        </p>
        {notice && (
            <Notice tone={notice.ok ? 'success' : 'error'} onDismiss={() => setNotice(null)} className="mb-5">
              {notice.text}
            </Notice>
        )}
        {!otp ? (
            !notice && <LoadingRows />
        ) : (
            <form onSubmit={save} className="space-y-6">
              <RadioGroup value={otp.requireVisitorOtp ? 'on' : 'off'} onChange={(v) => setOtp({ ...otp, requireVisitorOtp: v === 'on' })}>
                <RadioField>
                  <Radio value="on" color="blue" />
                  <Label>Ask for a code</Label>
                  <Description>Safer: the visitor proves the phone number is theirs.</Description>
                </RadioField>
                <RadioField>
                  <Radio value="off" color="blue" />
                  <Label>QR code and ID only</Label>
                  <Description>Faster: visitors go through straight after the scan and ID check.</Description>
                </RadioField>
              </RadioGroup>

              {otp.requireVisitorOtp && (
                  <div className="grid gap-5 sm:grid-cols-2">
                    <Field>
                      <Label>Code works for</Label>
                      <Select value={String(otp.otpExpiryMinutes)} onChange={(e) => setOtp({ ...otp, otpExpiryMinutes: parseInt(e.target.value, 10) })}>
                        <option value="5">5 minutes</option>
                        <option value="10">10 minutes (recommended)</option>
                        <option value="15">15 minutes</option>
                        <option value="30">30 minutes</option>
                        <option value="60">An hour</option>
                      </Select>
                    </Field>
                    <Field>
                      <Label>Code length</Label>
                      <Select value={String(otp.otpDigitLength)} onChange={(e) => setOtp({ ...otp, otpDigitLength: parseInt(e.target.value, 10) })}>
                        <option value="4">4 digits: easiest to type</option>
                        <option value="6">6 digits (recommended)</option>
                        <option value="8">8 digits: hardest to guess</option>
                      </Select>
                    </Field>
                  </div>
              )}

              <div className="flex gap-2">
                <Button type="submit" className="btn-primary" disabled={saving}>
                  {saving ? 'Saving…' : 'Save'}
                </Button>
                <Button type="button" plain onClick={load}>
                  Undo changes
                </Button>
              </div>
            </form>
        )}
      </Panel>
  )
}


