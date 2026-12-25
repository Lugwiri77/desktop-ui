/**
 * Food ordering, for the restaurant: /api/food/kitchen (backend src/food/kitchen.rs;
 * docs/food-ordering.md). Only Food & beverage businesses may sell; they ask Kastaem with
 * their food hygiene licence and business permit, and can set up the menu while they wait.
 */

import { API_CONFIG } from './config'
import { del, get, getAuthToken, post, put } from './api'

const K = '/api/food/kitchen'

export type Money = string | number
export const kes = (v: Money | null | undefined) => `KES ${Math.round(Number(v ?? 0)).toLocaleString('en-KE')}`

export type RestaurantStatus = 'none' | 'pending' | 'approved' | 'declined' | 'suspended'
export type Mode = 'pickup' | 'own' | 'kastaem'
export type OrderStatus = 'held' | 'placed' | 'preparing' | 'ready' | 'on_the_way' | 'completed' | 'rejected' | 'cancelled' | 'expired' | 'failed'

/** 1 = Monday … 7 = Sunday, times as 08:00 */
export interface Opening {
    day: number
    opens: string
    closes: string
}

export interface Restaurant {
    id: string
    name: string
    about: string
    cuisines: string[]
    area: string
    city: string
    address: string
    phone: string | null
    latitude: number | null
    longitude: number | null
    coverUrl: string | null
    openNow: boolean
    openText: string
    acceptingOrders: boolean
    prepMinutes: number
    minOrderKes: Money
    modes: Mode[]
    freeDeliveryOverKes: Money | null
    deliveryRadiusKm: Money
    hours: Opening[]
    status: RestaurantStatus
    hygieneLicenceNo: string | null
    businessPermitNo: string | null
    requestNote: string | null
    requestedAt: string | null
    decidedAt: string | null
    decisionNote: string | null
    offersPickup: boolean
    offersOwnDelivery: boolean
    offersKastaemDelivery: boolean
    deliveryBaseKes: Money
    deliveryPerKmKes: Money
}

export interface KitchenStatus {
    eligible: boolean
    notEligibleText: string | null
    businessName: string
    restaurant: Restaurant | null
    enabled: boolean
    missing: string[]
    permissions: { admin: boolean; manage: boolean; orders: boolean }
    counts: { waiting: number; inProgress: number; completedToday: number }
    settings: { acceptWithinMinutes: number; kastaemRidersEnabled: boolean; maxDeliveryKm: Money; ordersEnabled: boolean }
    tags: string[]
}

export interface ProfileInput {
    displayName: string
    about: string
    cuisines: string[]
    phone: string
    address: string
    area: string
    city: string
    latitude: number | null
    longitude: number | null
    hours: Opening[]
    prepMinutes: number
    minOrderKes: number
    offersPickup: boolean
    offersOwnDelivery: boolean
    offersKastaemDelivery: boolean
    deliveryBaseKes: number
    deliveryPerKmKes: number
    freeDeliveryOverKes: number | null
    deliveryRadiusKm: number
}

export interface Choice {
    name: string
    priceKes: Money
}

/** Choose between min and max of the choices (min 1, max 1 = pick exactly one) */
export interface OptionGroup {
    name: string
    min: number
    max: number
    choices: Choice[]
}

export interface MenuItem {
    id: string
    sectionId: string | null
    name: string
    description: string
    priceKes: Money
    options: OptionGroup[]
    tags: string[]
    photoUrl: string | null
    available: boolean
    position: number
}

export interface MenuSection {
    id: string | null
    name: string
    items: MenuItem[]
}

export interface ItemInput {
    sectionId: string | null
    name: string
    description: string
    priceKes: number
    options: OptionGroup[]
    tags: string[]
    available?: boolean
}

export interface OrderLine {
    line: number
    name: string
    choices: string[]
    unitKes: Money
    quantity: number
    lineKes: Money
    note: string | null
}

export interface KitchenOrder {
    id: string
    code: string
    mode: Mode
    address: string | null
    addressNotes: string | null
    latitude: number | null
    longitude: number | null
    km: Money | null
    note: string | null
    items: OrderLine[]
    itemsKes: Money
    deliveryKes: Money
    amountKes: Money
    totalKes: Money
    earnedKes: Money
    method: 'wallet' | 'mpesa' | 'card'
    status: OrderStatus
    statusText: string
    acceptBy: string | null
    readyEstimate: string | null
    riderName: string | null
    riderPhone: string | null
    paidAt: string | null
    acceptedAt: string | null
    readyAt: string | null
    sentAt: string | null
    completedAt: string | null
    cancelledAt: string | null
    cancelledBy: string | null
    cancelReason: string | null
    refundedKes: Money
    rating: number | null
    review: string | null
    createdAt: string
    customer: { name: string | null; phone: string | null }
    /** A Kastaem rider bringing it (mode kastaem): finding one, on the way to you, collected, delivered */
    kastaemDelivery?: KastaemDelivery | null
}

export interface KastaemDelivery {
    id: string
    status: 'searching' | 'assigned' | 'picked_up' | 'delivered' | 'cancelled' | 'expired' | 'failed' | 'held' | 'returning' | 'returned'
    statusText: string
    /** Riders are offered it from here (about 10 minutes before it should be ready) */
    searchFrom: string | null
    searchUntil: string | null
    acceptedAt: string | null
    pickedUpAt: string | null
    deliveredAt: string | null
    failure: string | null
    rider?: { name: string | null; phone: string | null; plate: string | null; vehicleKind: string | null }
}

export interface FoodReport {
    from: string
    to: string
    completed: number
    itemsKes: Money
    deliveryKes: Money
    earnedKes: Money
    rejected: number
    cancelled: number
    refundedKes: Money
    rating: number | null
    notAcceptedInTime: number
    averageKes: Money
    days: { date: string; orders: number; kes: Money }[]
    topDishes: { name: string; quantity: number; kes: Money }[]
    byHour: { hour: number; orders: number }[]
    owed: { payableKes: Money; waitingKes: Money; text: string }
}

type Menu = { sections: MenuSection[]; tags: string[] }

async function upload<T>(path: string, file: File): Promise<T> {
    const form = new FormData()
    form.append('file', file)
    const base = (API_CONFIG.BASE_URL || 'http://127.0.0.1:8000').replace(/\/$/, '')
    const r = await fetch(`${base}${path}`, {
        method: 'POST',
        body: form,
        headers: { 'X-Client-Type': 'desktop', Authorization: `Bearer ${getAuthToken() ?? ''}` },
    })
    const data = await r.json().catch(() => ({}))
    if (!r.ok) throw new Error(data.error || `Upload failed (${r.status})`)
    return data as T
}

export const foodApi = {
    status: () => get<KitchenStatus>(`${K}/status`),
    request: (b: { hygieneLicenceNo: string; businessPermitNo: string; note?: string }) => post<KitchenStatus>(`${K}/request`, b),
    withdraw: () => post<KitchenStatus>(`${K}/request/withdraw`),
    saveProfile: (b: ProfileInput) => put<KitchenStatus>(`${K}/profile`, b),
    accepting: (accepting: boolean) => post<KitchenStatus>(`${K}/accepting`, { accepting }),
    cover: (file: File) => upload<{ coverUrl: string }>(`${K}/cover`, file),

    menu: () => get<Menu>(`${K}/menu`),
    addSection: (name: string) => post<Menu>(`${K}/sections`, { name }),
    renameSection: (id: string, name: string) => put<Menu>(`${K}/sections/${id}`, { name }),
    deleteSection: (id: string) => del<Menu>(`${K}/sections/${id}`),
    orderSections: (ids: string[]) => post<Menu>(`${K}/sections/order`, { ids }),
    addItem: (b: ItemInput) => post<Menu & { id: string }>(`${K}/items`, b),
    editItem: (id: string, b: ItemInput) => put<Menu>(`${K}/items/${id}`, b),
    deleteItem: (id: string) => del<Menu>(`${K}/items/${id}`),
    itemPhoto: (id: string, file: File) => upload<Menu>(`${K}/items/${id}/photo`, file),
    available: (id: string, available: boolean) => post<Menu>(`${K}/items/${id}/available`, { available }),

    orders: (view: 'live' | 'today' | 'past', q?: string) =>
        get<{ orders: KitchenOrder[] }>(`${K}/orders?view=${view}${q ? `&q=${encodeURIComponent(q)}` : ''}`).then((r) => r.orders),
    order: (id: string) => get<KitchenOrder>(`${K}/orders/${id}`),
    accept: (id: string, readyInMinutes: number) => post<KitchenOrder>(`${K}/orders/${id}/accept`, { readyInMinutes }),
    reject: (id: string, reason: string) => post<KitchenOrder>(`${K}/orders/${id}/reject`, { reason }),
    ready: (id: string) => post<KitchenOrder>(`${K}/orders/${id}/ready`),
    send: (id: string, riderName: string, riderPhone?: string) => post<KitchenOrder>(`${K}/orders/${id}/send`, { riderName, riderPhone: riderPhone || undefined }),
    /** Nobody took it in time: offer it to Kastaem riders again */
    kastaemRider: (id: string) => post<KitchenOrder>(`${K}/orders/${id}/kastaem-rider`),
    complete: (id: string, code: string) => post<KitchenOrder>(`${K}/orders/${id}/complete`, { code }),
    cancel: (id: string, reason: string) => post<KitchenOrder>(`${K}/orders/${id}/cancel`, { reason }),
    reports: (from?: string, to?: string) => get<FoodReport>(`${K}/reports?${new URLSearchParams({ ...(from ? { from } : {}), ...(to ? { to } : {}) })}`),
}

export const TAG_LABEL: Record<string, string> = {
    vegetarian: 'Vegetarian',
    vegan: 'Vegan',
    spicy: 'Spicy',
    halal: 'Halal',
    gluten_free: 'Gluten-free',
    contains_nuts: 'Contains nuts',
    popular: 'Popular',
    new: 'New',
}

export const MODE_LABEL: Record<Mode, string> = { pickup: 'Pickup', own: 'Our rider', kastaem: 'Kastaem rider' }
export const METHOD_LABEL: Record<string, string> = { wallet: 'Wallet', mpesa: 'M-Pesa', card: 'Card' }
export const DAY_LABEL = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

export const ORDER_COLOR: Record<OrderStatus, 'zinc' | 'amber' | 'green' | 'red' | 'blue' | 'sky' | 'orange'> = {
    held: 'zinc',
    placed: 'orange',
    preparing: 'amber',
    ready: 'sky',
    on_the_way: 'blue',
    completed: 'green',
    rejected: 'red',
    cancelled: 'red',
    expired: 'zinc',
    failed: 'zinc',
}
