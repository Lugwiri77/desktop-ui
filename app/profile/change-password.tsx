'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { post } from '@/lib/api'
import { Button } from '../components/button'
import { Description, Field, Label } from '../components/fieldset'
import { Input } from '../components/input'
import { Notice } from '../components/kastaem-kit'

// The backend's rules (backend/src/auth/password.rs); the server checks again.
function problem(next: string, again: string): string | null {
    if (next.length < 8) return 'Use at least 8 characters.'
    if (next.length > 128) return 'Use at most 128 characters.'
    if (next.trim() !== next) return 'Your password can’t start or end with a space.'
    if (!/[a-z]/.test(next) || !/[A-Z]/.test(next)) return 'Use both capital and small letters.'
    if (!/\d/.test(next)) return 'Include at least one number.'
    if (!/[!-/:-@[-`{-~]/.test(next)) return 'Include at least one symbol, like ! or #.'
    if (next !== again) return 'The new passwords don’t match.'
    return null
}

/**
 * Changing your own password while signed in (POST /auth/password/change). The server
 * signs every device out afterwards, so `onChanged` signs this one out too.
 */
export function ChangePassword({ onChanged }: { onChanged: () => void }) {
    const [form, setForm] = useState({ current: '', next: '', again: '' })
    const [error, setError] = useState('')
    const [saving, setSaving] = useState(false)
    const set = (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [e.target.name]: e.target.value }))

    const submit = async (e: React.FormEvent) => {
        e.preventDefault()
        const found = problem(form.next, form.again)
        if (found) return setError(found)
        setError('')
        setSaving(true)
        try {
            await post('/auth/password/change', { current_password: form.current, new_password: form.next })
            toast.success('Password changed. Sign in with your new password.')
            onChanged()
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Your password couldn’t be changed. Try again.')
        } finally {
            setSaving(false)
        }
    }

    return (
        <form onSubmit={submit} className="space-y-4">
            <Field>
                <Label>Current password</Label>
                <Input name="current" type="password" autoComplete="current-password" required value={form.current} onChange={set} />
            </Field>
            <Field>
                <Label>New password</Label>
                <Description>At least 8 characters, with capital and small letters, a number and a symbol.</Description>
                <Input name="next" type="password" autoComplete="new-password" required value={form.next} onChange={set} />
            </Field>
            <Field>
                <Label>New password again</Label>
                <Input name="again" type="password" autoComplete="new-password" required value={form.again} onChange={set} />
            </Field>
            {error && <Notice tone="error">{error}</Notice>}
            <p className="text-xs text-ink-muted">You’ll be signed out on every device, and we’ll email you to say it changed.</p>
            <Button type="submit" className="btn-primary" disabled={saving}>
                {saving ? 'Changing…' : 'Change password'}
            </Button>
        </form>
    )
}
