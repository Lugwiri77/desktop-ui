'use client'

/**
 * Kastaem's current privacy policy and terms of service, read from the server's public
 * routes (`GET /auth/privacy_policy`, `GET /auth/terms`), so this always shows the
 * version in force, the one people accepted at sign-up.
 */

import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { DocumentTextIcon } from '@heroicons/react/24/outline'
import { apiRequest } from '@/lib/api'
import { Button } from '../components/button'
import { DesktopPage } from '../components/desktop-page'
import { EmptyState, LoadingRows, PageHeader, Panel } from '../components/kastaem-kit'

type Doc = 'privacy_policy' | 'terms'

interface Section {
    section_title: string
    section_content: string
}
interface Stored {
    title: string
    effective_date: string
    content: Section[]
}

async function fetchDocument(doc: Doc): Promise<{ version: string; document: Stored }> {
    const r = await apiRequest<Record<string, unknown>>(`/auth/${doc}`, { skipAuth: true, skipRefresh: true })
    return { version: String(r.terms_and_privacy_version ?? ''), document: r[doc] as Stored }
}

export default function PrivacyPolicyPage() {
    const [doc, setDoc] = useState<Doc>('privacy_policy')
    const q = useQuery({ queryKey: ['legal', doc], queryFn: () => fetchDocument(doc), staleTime: 60 * 60 * 1000 })
    const d = q.data?.document

    return (
        <DesktopPage>
            {() => (
                <div className="space-y-6">
                    <PageHeader
                        title={doc === 'privacy_policy' ? 'Privacy policy' : 'Terms of service'}
                        description={
                            d
                                ? `Version ${q.data?.version}, in force since ${new Date(d.effective_date).toLocaleDateString(undefined, { dateStyle: 'long' })}.`
                                : undefined
                        }
                        actions={
                            <div className="flex gap-2">
                                {doc === 'privacy_policy' ? (
                                    <Button>Privacy policy</Button>
                                ) : (
                                    <Button outline onClick={() => setDoc('privacy_policy')}>
                                        Privacy policy
                                    </Button>
                                )}
                                {doc === 'terms' ? (
                                    <Button>Terms of service</Button>
                                ) : (
                                    <Button outline onClick={() => setDoc('terms')}>
                                        Terms of service
                                    </Button>
                                )}
                            </div>
                        }
                    />
                    <Panel>
                        {q.isLoading ? (
                            <LoadingRows rows={6} />
                        ) : q.error || !d ? (
                            <EmptyState icon={DocumentTextIcon} title="This document isn’t available right now" text="Check your connection and try again." />
                        ) : (
                            <article className="max-w-3xl space-y-6">
                                {d.content.map((s, n) => (
                                    <section key={n}>
                                        <h2 className="font-display text-base font-semibold text-ink">{s.section_title}</h2>
                                        <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-ink-muted">{s.section_content}</p>
                                    </section>
                                ))}
                            </article>
                        )}
                    </Panel>
                </div>
            )}
        </DesktopPage>
    )
}
