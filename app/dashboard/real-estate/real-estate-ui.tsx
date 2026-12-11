/**
 * Shared by the property, unit and tenant screens: labels, status badges, who may open
 * them, and the property picker (kept in the link as ?property=…, so a link from one
 * screen opens the next on the same property).
 *
 * No 'use client': only client pages import it.
 */

import { useEffect } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useQuery } from '@tanstack/react-query'
import { getMyProperties } from '@/lib/real-estate-api'
import { isAdministrator, type UserInfo } from '@/lib/roles'
import type { Property, PropertyType, TenantStatus, UnitStatus, UnitType } from '@/types/real-estate'
import { formatCurrency } from '@/lib/formatting-utils'
import { Badge } from '../../components/badge'
import { BuildingOffice2Icon } from '@heroicons/react/24/outline'
import { Button } from '../../components/button'
import { EmptyState } from '../../components/kastaem-kit'
import { Select } from '../../components/select'

/** Property administrators of a real-estate business. Staff use Approvals instead. */
export const isPropertyAdmin = (u: UserInfo) => !!u.realEstateBusinessSubcategory && isAdministrator(u.userRole)
export const STAFF_HOME = '/dashboard/real-estate/approvals'

export const PROPERTY_TYPES: { value: PropertyType; label: string; group: string }[] = [
    { value: 'residential_apartment', label: 'Apartment block', group: 'Residential' },
    { value: 'residential_gated_community', label: 'Gated community', group: 'Residential' },
    { value: 'residential_townhouse', label: 'Townhouses', group: 'Residential' },
    { value: 'commercial_office', label: 'Offices', group: 'Commercial' },
    { value: 'commercial_retail', label: 'Retail', group: 'Commercial' },
    { value: 'commercial_mixed_use', label: 'Mixed use', group: 'Commercial' },
    { value: 'industrial_warehouse', label: 'Warehouse', group: 'Industrial' },
    { value: 'industrial_factory', label: 'Factory', group: 'Industrial' },
]
export const propertyTypeLabel = (t: string) => PROPERTY_TYPES.find((p) => p.value === t)?.label ?? t.replace(/_/g, ' ')

export const UNIT_TYPES: { value: UnitType; label: string }[] = [
    { value: 'apartment', label: 'Apartment' },
    { value: 'penthouse', label: 'Penthouse' },
    { value: 'townhouse', label: 'Townhouse' },
    { value: 'villa', label: 'Villa' },
    { value: 'office', label: 'Office' },
    { value: 'shop', label: 'Shop' },
    { value: 'warehouse', label: 'Warehouse' },
    { value: 'storage', label: 'Storage' },
]
export const unitTypeLabel = (t: string) => UNIT_TYPES.find((u) => u.value === t)?.label ?? t

const UNIT_STATUS: Record<UnitStatus, { label: string; color: 'lime' | 'blue' | 'amber' | 'purple' }> = {
    available: { label: 'Vacant', color: 'lime' },
    occupied: { label: 'Occupied', color: 'blue' },
    under_maintenance: { label: 'Maintenance', color: 'amber' },
    reserved: { label: 'Reserved', color: 'purple' },
}
export function UnitStatusBadge({ status }: { status: UnitStatus }) {
    const s = UNIT_STATUS[status] ?? { label: status, color: 'zinc' as const }
    return <Badge color={s.color}>{s.label}</Badge>
}

export const TENANT_STATUS: Record<TenantStatus, { label: string; color: 'lime' | 'zinc' | 'amber' | 'red' | 'blue'; help: string }> = {
    pending_move_in: { label: 'Moving in', color: 'blue', help: 'Signed up but not moved in yet. The unit is held for them.' },
    active: { label: 'Active', color: 'lime', help: 'Living or working in the unit.' },
    suspended: { label: 'Suspended', color: 'amber', help: 'On hold, for example over unpaid rent. The unit stays theirs.' },
    inactive: { label: 'Away', color: 'zinc', help: 'Away for a while. The unit stays theirs.' },
    terminated: { label: 'Moved out', color: 'red', help: 'The tenancy has ended and the unit is vacant again. This can’t be undone.' },
}
export function TenantStatusBadge({ status }: { status: TenantStatus }) {
    const s = TENANT_STATUS[status] ?? { label: status, color: 'zinc' as const }
    return <Badge color={s.color}>{s.label}</Badge>
}

export const kes = (amount?: string | number | null) => (amount === undefined || amount === null || amount === '' ? '—' : formatCurrency(String(amount), 'KES'))

/**
 * Your properties, and the one chosen in ?property=…. With no choice in the link the first
 * property is chosen, so a business with one building never has to pick.
 */
export function useChosenProperty() {
    const router = useRouter()
    const pathname = usePathname()
    const params = useSearchParams()
    const properties = useQuery({ queryKey: ['properties'], queryFn: getMyProperties })
    const list = properties.data ?? []
    const wanted = params.get('property') ?? ''
    const chosen: Property | undefined = list.find((p) => p.id === wanted) ?? list[0]

    const choose = (id: string) => {
        const next = new URLSearchParams(params.toString())
        next.set('property', id)
        router.replace(`${pathname}?${next.toString()}`)
    }

    // Put the default choice in the link, so links to other screens keep it
    useEffect(() => {
        if (chosen && chosen.id !== wanted) choose(chosen.id)
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [chosen?.id, wanted])

    return { properties, list, chosen, choose }
}

export function PropertyPicker({ list, chosen, choose }: { list: Property[]; chosen?: Property; choose: (id: string) => void }) {
    if (list.length < 2) return null
    return (
        <Select aria-label="Property" value={chosen?.id ?? ''} onChange={(e) => choose(e.target.value)} className="sm:w-80">
            {list.map((p) => (
                <option key={p.id} value={p.id}>
                    {p.propertyName} · {p.city}
                </option>
            ))}
        </Select>
    )
}

/** Shown on the unit and tenant screens before any property exists */
export function NoProperty() {
    return (
        <div className="card">
            <EmptyState
                icon={BuildingOffice2Icon}
                title="Add a property first"
                text="Units and tenants belong to a property."
                action={
                    <Button className="btn-primary" href="/dashboard/real-estate/properties">
                        Go to properties
                    </Button>
                }
            />
        </div>
    )
}
