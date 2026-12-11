/**
 * Organisation verification (KYC). Backed by /api/kyc/org (backend src/kyc/org.rs);
 * the organisation's administrator only.
 *
 * The administrator sends the registration certificate, the KRA PIN certificate and the
 * ID of the person signing for the organisation, with the registration number and KRA
 * PIN. Kastaem checks them; approval gives tier 2: higher payment limits for the
 * organisation's wallet and its locations'.
 *
 * Files travel as base64 in JSON: requests go through Tauri as JSON only.
 */

import { get, post } from './api'

export type Tier = 'unverified' | 'tier1' | 'tier2' | 'tier3'
export type FileSlot = 'registration_certificate' | 'kra_pin_certificate' | 'signatory_id'

export interface Limits {
    singlePaymentKes: string
    dailyKes: string
    monthlyKes: string
    maxBalanceKes: string
}

export interface OrgVerification {
    organisationType: 'business' | 'institution'
    name: string | null
    tier: Tier
    limits: Limits
    nextTier: Tier | null
    nextTierLimits: Limits | null
    nextStep: 'send_documents' | 'in_review' | 'none'
    onFile: { registrationNumber: string | null; kraPin: string | null }
    request: {
        id: string
        status: 'draft' | 'pending' | 'approved' | 'rejected'
        registrationNumber: string | null
        kraPin: string | null // masked
        hasRegistrationCertificate: boolean
        hasKraPinCertificate: boolean
        hasSignatoryId: boolean
        submittedAt: string | null
        reviewedAt: string | null
        rejectionReason: string | null
    } | null
}

/** The server's refusal text ("Enter a valid KRA PIN…"), not Tauri's wrapper around it */
export function verificationError(e: unknown, fallback: string): string {
    const text = typeof e === 'string' ? e : e instanceof Error ? e.message : ''
    const m = /"error"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(text)
    if (m) {
        try {
            return JSON.parse(`"${m[1]}"`)
        } catch {
            return m[1]
        }
    }
    return text || fallback
}

export function getOrgVerification(): Promise<OrgVerification> {
    return get<OrgVerification>('/api/kyc/org/me')
}

export const MAX_FILE_BYTES = 10 * 1024 * 1024

/** A picture (JPEG, PNG) or a PDF, at most 10 MB */
export async function uploadOrgDocument(slot: FileSlot, file: File): Promise<OrgVerification> {
    if (file.size > MAX_FILE_BYTES) throw new Error('The file is too large (10 MB at most)')
    const contentBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result))
        reader.onerror = () => reject(new Error('The file could not be read'))
        reader.readAsDataURL(file) // "data:<mime>;base64,..." — the server takes the part after the comma
    })
    return post<OrgVerification>(`/api/kyc/org/files/${slot}`, { contentBase64 })
}

export function submitOrgVerification(registrationNumber: string, kraPin: string): Promise<OrgVerification> {
    return post<OrgVerification>('/api/kyc/org/submit', { registrationNumber, kraPin })
}

export function formatLimit(kes: string): string {
    const n = Number(kes)
    return Number.isFinite(n) ? `KES ${n.toLocaleString('en-KE', { maximumFractionDigits: 0 })}` : kes
}
