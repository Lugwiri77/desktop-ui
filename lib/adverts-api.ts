/**
 * An organisation's adverts: /api/org/adverts (backend src/adverts/org.rs).
 * Administrators only; the server refuses staff.
 *
 * The same shapes are used by kastaem-ui (lib/adverts-api.ts there); the page itself is
 * app/components/adverts-manager.tsx here and components/organization/AdvertsManager.tsx
 * there, kept the same.
 */

import API_CONFIG from './config'
import { del, get, post, put } from './api'

export type AdvertStatus = 'draft' | 'in_review' | 'rejected' | 'awaiting_payment' | 'live' | 'paused' | 'stopped' | 'finished'

export interface Advert {
    id: string
    name: string
    format: 'image' | 'video'
    media_id: string | null
    media_url: string | null
    headline: string
    body: string | null
    sponsor_name: string
    button_label: string
    destination_kind: 'link' | 'call' | 'whatsapp' | 'org'
    destination: string
    slots: string[]
    starts_at: string
    ends_at: string
    country_codes: string[] | null
    near_lat: number | null
    near_lng: number | null
    near_radius_km: number | null
    near_label: string | null
    age_min: number
    age_max: number | null
    platforms: string[] | null
    budget_kes: number
    spent_kes: number
    prices: Record<string, number> | null
    credit_used_kes: number
    paid_kes: number
    paid_at: string | null
    returned_kes: number | null
    status: AdvertStatus
    submitted_at: string | null
    reviewed_at: string | null
    review_note: string | null
    finished_at: string | null
    created_at: string
    views: number
    clicks: number
}

export interface Slot {
    slot: string
    label: string
    description: string
    formats: string[]
    price_per_1000: number
    every_n_items: number
    enabled: boolean
    /** The shape this place suits, e.g. "Landscape 1600 × 700 (16:7)" */
    best_size: string
    /** Width ÷ height the place shows as it is */
    min_ratio: number
    max_ratio: number
    /** How a file outside that range is shown, e.g. "shown whole but small, with blurred sides" */
    off_shape: string
}

export interface Setup {
    slots: Slot[]
    settings: { accepting_adverts: boolean; min_budget_kes: number; max_budget_kes: number; daily_cap_per_person: number }
    button_labels: string[]
    platforms: string[]
    organisation: { id: string; kind: string; name: string; verified: boolean }
    credit_kes: number
    /** Card, Airtel Money and PesaLink through Paystack are switched on */
    paystack?: boolean
}

export interface AdvertInput {
    name: string
    format: 'image' | 'video'
    media_id: string | null
    headline: string
    body?: string
    sponsor_name?: string
    button_label: string
    destination_kind: 'link' | 'call' | 'whatsapp' | 'org'
    destination?: string
    slots: string[]
    starts_at: string
    ends_at: string
    country_codes?: string[]
    near?: { lat: number; lng: number; radius_km: number; label?: string } | null
    age_min?: number
    age_max?: number | null
    platforms?: string[]
    budget_kes: number
}

export interface Payment {
    amount_kes: number
    status: 'pending' | 'paid' | 'failed' | 'review'
    receipt: string | null
    message: string | null
    created_at: string
    /** mpesa | paystack */
    gateway?: string
    paid_with?: string | null
}

export interface DayStats {
    day: string
    views: number
    clicks: number
    spent_kes: number
}

export interface Credit {
    balance_kes: number
    history: { amount_kes: number; kind: string; advert_id: string | null; advert_name: string | null; note: string | null; created_at: string }[]
    refunds: { id: string; amount_kes: number; send_to: string; status: string; method: string | null; reference: string | null; note: string | null; created_at: string }[]
}

export type PayMethod = 'mpesa' | 'paystack'

export interface PayResult {
    paid: boolean
    requested?: boolean
    due_kes: number
    credit_used_kes: number
    message?: string
    /** Paystack: the checkout page to send the payer to */
    checkout_url?: string
}

/** What both apps' pages need; each app supplies its own transport. */
export interface Receipt {
    number: string
    issued_at: string
    seller: { name: string; kra_pin: string | null; address: string | null; email: string | null }
    billed_to: { name: string; kra_pin: string | null; email: string | null }
    items: { description: string; detail: string; starts_at: string; ends_at: string; amount_kes: number }[]
    total_kes: number
    payments: { method: string; amount_kes: number; reference: string | null; paid_at: string }[]
    note: string
}

export interface AdvertsApi {
    setup(): Promise<Setup>
    list(): Promise<{ items: Advert[] }>
    get(id: string): Promise<{ advert: Advert; days: DayStats[]; payment: Payment | null }>
    create(input: AdvertInput): Promise<Advert>
    update(id: string, input: AdvertInput): Promise<Advert>
    remove(id: string): Promise<unknown>
    submit(id: string): Promise<Advert>
    withdraw(id: string): Promise<Advert>
    pay(id: string, phone_number?: string, method?: PayMethod): Promise<PayResult>
    /** Sends the payer to Paystack's checkout page (each app its own way) */
    openCheckout(url: string): Promise<void>
    payment(id: string): Promise<{ status: AdvertStatus; payment: Payment | null }>
    receipt(id: string): Promise<Receipt>
    pause(id: string): Promise<Advert>
    resume(id: string): Promise<Advert>
    end(id: string): Promise<{ advert: Advert; returned_kes: number }>
    credit(): Promise<Credit>
    askRefund(send_to: string): Promise<{ refund_id: string; amount_kes: number }>
    upload(file: File): Promise<{ media_id: string; file_url: string }>
}

const B = '/api/org/adverts'
const id_ = encodeURIComponent

export const advertsApi: AdvertsApi = {
    setup: () => get(`${B}/setup`),
    list: () => get(B),
    get: (id) => get(`${B}/${id_(id)}`),
    create: (input) => post(B, input),
    update: (id, input) => put(`${B}/${id_(id)}`, input),
    remove: (id) => del(`${B}/${id_(id)}`),
    submit: (id) => post(`${B}/${id_(id)}/submit`),
    withdraw: (id) => post(`${B}/${id_(id)}/withdraw`),
    pay: (id, phone_number, method) => post(`${B}/${id_(id)}/pay`, { phone_number: phone_number || null, method: method ?? 'mpesa' }),
    // The system browser, so the payer sees Paystack's real address; this page keeps
    // checking by itself. Only checkout.paystack.com is allowed (capabilities/default.json).
    openCheckout: async (url) => {
        const { openUrl } = await import('@tauri-apps/plugin-opener')
        await openUrl(url)
    },
    payment: (id) => get(`${B}/${id_(id)}/payment`),
    receipt: (id) => get(`${B}/${id_(id)}/receipt`),
    pause: (id) => post(`${B}/${id_(id)}/pause`),
    resume: (id) => post(`${B}/${id_(id)}/resume`),
    end: (id) => post(`${B}/${id_(id)}/end`),
    credit: () => get(`${B}/credit`),
    askRefund: (send_to) => post(`${B}/credit/refund`, { send_to }),
    async upload(file) {
        const form = new FormData()
        form.append('file', file)
        const base = API_CONFIG.BASE_URL || 'http://127.0.0.1:8000'
        // No Content-Type: the browser sets the multipart boundary itself
        const r = await fetch(`${base}/media-files/upload-advertisement-media`, {
            method: 'POST',
            body: form,
            headers: { 'X-Client-Type': 'desktop', Authorization: `Bearer ${localStorage.getItem('auth_token') ?? ''}` },
        })
        const text = await r.text()
        let data: { media_id?: string; file_url?: string; message?: string; error?: string } = {}
        try {
            data = JSON.parse(text)
        } catch {
            /* not JSON */
        }
        if (!r.ok || !data.media_id) throw new Error(data.error || data.message || text.slice(0, 200) || `Upload failed (${r.status})`)
        return { media_id: data.media_id, file_url: data.file_url ?? '' }
    },
}


// ---------------------------------------------------------------------------
// Shapes: each place suits a shape (`best_size`) and shows files between `min_ratio` and
// `max_ratio` (width ÷ height) as they are. The form warns about anything outside.
// ---------------------------------------------------------------------------

/** Width ÷ height of a picture or video at `src`, or null if it can't be read. */
export function mediaRatio(src: string, format: string): Promise<number | null> {
    return new Promise((resolve) => {
        if (format === 'video') {
            const v = document.createElement('video')
            v.preload = 'metadata'
            v.muted = true
            v.onloadedmetadata = () => resolve(v.videoWidth && v.videoHeight ? v.videoWidth / v.videoHeight : null)
            v.onerror = () => resolve(null)
            v.src = src
        } else {
            const img = new Image()
            img.onload = () => resolve(img.naturalWidth && img.naturalHeight ? img.naturalWidth / img.naturalHeight : null)
            img.onerror = () => resolve(null)
            img.src = src
        }
    })
}

/** "portrait", "square" or "landscape" for a width ÷ height. */
export function shapeName(ratio: number): string {
    return ratio < 0.95 ? 'portrait' : ratio > 1.05 ? 'landscape' : 'square'
}

/** One sentence for each chosen place this file doesn't suit. */
export function shapeWarnings(slots: Slot[], chosen: string[], ratio: number | null): string[] {
    if (ratio == null) return []
    return slots
        .filter((s) => chosen.includes(s.slot) && (ratio < s.min_ratio - 0.01 || ratio > s.max_ratio + 0.01))
        .map((s) => `This ${shapeName(ratio)} file suits ${s.label} poorly: it will be ${s.off_shape}. Best for ${s.label}: ${s.best_size}.`)
}
