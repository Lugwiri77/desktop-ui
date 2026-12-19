/**
 * Shared by the Security department screens. These are for the department's manager and
 * the organisation's administrator: the server lets only them see the department's guards,
 * shifts and figures.
 */

import { useQuery } from '@tanstack/react-query'
import { getExternalSecurityStaff, getInternalSecurityStaff, type IncidentSeverity, type Shift } from '@/lib/security-department-api'
import { isAdministrator, isSecurityDepartmentManager, type UserInfo } from '@/lib/roles'
import { Badge } from '../../../components/badge'

/** The Security department's manager, or the organisation's administrator */
export const isSecurityManager = (u: UserInfo) => isAdministrator(u.userRole) || isSecurityDepartmentManager(u)

/** Who made a report or closed it, when the id isn't one of the department's people */
export const BY_KIND: Record<string, string> = {
    administrator: 'the administrator',
    manager: 'the Security manager',
    staff: 'department staff',
    guard: 'a guard',
}

/** "the administrator" → "The administrator" */
export const firstUp = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

export const SEVERITY: Record<IncidentSeverity, { label: string; color: 'zinc' | 'amber' | 'orange' | 'red' }> = {
    LOW: { label: 'Low', color: 'zinc' },
    MEDIUM: { label: 'Medium', color: 'amber' },
    HIGH: { label: 'High', color: 'orange' },
    CRITICAL: { label: 'Critical', color: 'red' },
}

export function SeverityBadge({ severity }: { severity: IncidentSeverity }) {
    const s = SEVERITY[severity] ?? SEVERITY.LOW
    return <Badge color={s.color}>{s.label}</Badge>
}

/** Names for staff ids: guards and the department's employees */
export function useStaffNames() {
    const external = useQuery({ queryKey: ['security-external-staff'], queryFn: getExternalSecurityStaff })
    const internal = useQuery({ queryKey: ['security-internal-staff'], queryFn: getInternalSecurityStaff })
    const names = new Map<string, string>()
    for (const g of external.data ?? []) names.set(g.id, `${g.firstName} ${g.lastName}`)
    for (const s of internal.data ?? []) names.set(s.id, s.fullName)
    return { names, external, internal }
}

export const clock = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
export const dayAndTime = (iso: string) =>
    new Date(iso).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

/** On duty right now: checked in, or within its hours and not checked out */
export const isOnNow = (s: Shift, now = Date.now()) =>
    s.status === 'ACTIVE' || (s.status === 'SCHEDULED' && new Date(s.shiftStart).getTime() <= now && new Date(s.shiftEnd).getTime() > now)

/** "8 min ago", "3 h ago", or a date */
export function ago(iso: string) {
    const min = Math.round((Date.now() - new Date(iso).getTime()) / 60_000)
    if (min < 1) return 'just now'
    if (min < 60) return `${min} min ago`
    if (min < 24 * 60) return `${Math.round(min / 60)} h ago`
    return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}

/** 14 characters, no look-alikes (0/O, 1/l/I), always with a letter and a digit. Uses the
 * browser's cryptographic generator. */
export function newPassword() {
    const letters = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ'
    const digits = '23456789'
    const all = letters + digits
    const pick = (set: string) => set[crypto.getRandomValues(new Uint32Array(1))[0] % set.length]
    for (;;) {
        const p = Array.from({ length: 14 }, () => pick(all)).join('')
        if (/[a-zA-Z]/.test(p) && /\d/.test(p)) return p
    }
}

/** What the server requires of a guard's password */
export const passwordOk = (p: string) => p.length >= 10 && /[a-zA-Z]/.test(p) && /\d/.test(p)
