'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { invoke } from '@tauri-apps/api/core'
import { ExclamationCircleIcon } from '@heroicons/react/16/solid'
import { AuthLayout } from '../components/auth-layout'
import { Button } from '../components/button'
import { Field, Label } from '../components/fieldset'
import { Input } from '../components/input'
import { TextLink } from '../components/text'
import { Logo } from '../components/logo'

interface UserRole {
  [key: string]: unknown
}

/** Mirrors the `AuthResponse` struct in src-tauri/src/lib.rs. */
interface AuthResponse {
  success: boolean
  token?: string
  refresh_token?: string
  message: string
  user_id?: string
  organization_id?: string
  username?: string
  email?: string
  profile_pic_url?: string
  logo_url?: string
  organization_name?: string
  user_role?: UserRole | string
  organization_type?: string
  tax_identification_number?: string
  staff_role?: string
  department?: string
  educational_institution_subcategory?: string
  real_estate_business_subcategory?: string
}

const isSecurityRole = (role: string) => role.toLowerCase().includes('externalsecurity') || role === 'ExternalSecurityStaff'

/** Stores what the screens read, and clears what a previous account may have left. */
function remember(r: AuthResponse, typedEmail: string, roleStr: string) {
  const set = (k: string, v?: string | null) => (v ? localStorage.setItem(k, v) : localStorage.removeItem(k))

  set('auth_token', r.token)
  set('refresh_token', r.refresh_token)
  set('username', r.username)
  set('user_email', r.email || typedEmail)
  set('profile_pic_url', r.profile_pic_url)
  set('logo_url', r.logo_url)
  set('organization_name', r.organization_name)
  localStorage.setItem('user_role', JSON.stringify(r.user_role))
  set('user_id', r.user_id)
  set('organization_id', r.organization_id)
  set('organization_type', r.organization_type)
  set('tax_identification_number', r.tax_identification_number)
  set('staff_role', r.staff_role)
  set('department', r.department)
  // Only this account's subcategory, so a school's setting never leaks into a property business
  set('educational_institution_subcategory', r.educational_institution_subcategory)
  set('real_estate_business_subcategory', r.real_estate_business_subcategory)

  if (isSecurityRole(roleStr)) {
    const parts = (r.username || '').split(' ')
    localStorage.setItem(
        'security_staff_info',
        JSON.stringify({
          id: '',
          firstName: parts[0] || r.username || 'Security',
          lastName: parts.length > 1 ? parts.slice(1).join(' ') : 'Staff',
          badgeNumber: r.email?.split('@')[0] || 'N/A',
          securityRole: r.staff_role || 'security_guard',
          assignedGate: undefined,
          profilePicUrl: r.profile_pic_url,
        }),
    )
  } else {
    localStorage.removeItem('security_staff_info')
  }
}

export default function LoginScreen() {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError('')

    try {
      // Never log the response: it carries the access and refresh tokens
      const response = await invoke<AuthResponse>('authenticate_user', { email, password })

      if (!response.success || !response.token) {
        setError(response.message || 'Sign-in failed. Please try again.')
        return
      }
      if (!response.user_role) {
        setError('The server sent an incomplete answer. Please try again.')
        return
      }

      const roleStr = typeof response.user_role === 'string' ? response.user_role : JSON.stringify(response.user_role)
      const lower = roleStr.toLowerCase()

      if (lower.includes('personal')) {
        setError('This app is for business and institution accounts. Personal accounts use the Kastaem mobile app.')
        return
      }
      if (!(lower.includes('business') || lower.includes('institution') || isSecurityRole(roleStr))) {
        setError('This app is for business and institution accounts.')
        return
      }

      remember(response, email, roleStr)
      router.push(isSecurityRole(roleStr) ? '/security-gate' : '/dashboard')
    } catch (err) {
      const message = err instanceof Error ? err.message : typeof err === 'string' ? err : ''
      setError(message || 'Sign-in failed. Please try again.')
      // The error text only, never the request or response
      console.error('Sign-in error:', message)
    } finally {
      setLoading(false)
    }
  }

  return (
      <AuthLayout>
        <form onSubmit={handleLogin} className="w-full max-w-sm space-y-8">
          <Logo className="h-10 text-primary lg:hidden" />

          <div>
            <h1 className="font-display text-2xl font-semibold tracking-tight text-ink">Sign in</h1>
            <p className="mt-1.5 text-sm text-ink-muted">With your business or institution account.</p>
          </div>

          <div className="space-y-5">
            <Field>
              <Label>Email</Label>
              <Input
                  type="email"
                  name="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  autoFocus
                  placeholder="you@organisation.co.ke"
                  autoComplete="email"
              />
            </Field>

            <Field>
              <div className="flex items-baseline justify-between">
                <Label>Password</Label>
                <TextLink href="/forgot-password" className="text-sm !text-primary !decoration-primary/40">
                  Forgot password?
                </TextLink>
              </div>
              <Input
                  type="password"
                  name="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  autoComplete="current-password"
                  className="mt-3"
              />
            </Field>
          </div>

          {error && (
              <p className="flex items-start gap-2 rounded-xl bg-danger-soft p-3 text-sm text-danger-text ring-1 ring-danger/15" role="alert">
                <ExclamationCircleIcon className="mt-0.5 size-4 shrink-0" />
                {error}
              </p>
          )}

          <Button type="submit" className="btn-primary w-full justify-center" disabled={loading}>
            {loading ? 'Signing in…' : 'Sign in'}
          </Button>
        </form>
      </AuthLayout>
  )
}



