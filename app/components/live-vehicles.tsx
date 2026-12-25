'use client'

/**
 * Vehicles on the road, from the crew's phones (backend src/tracking.rs, docs/tracking.md):
 * a list, and the selected vehicle on an OpenStreetMap map. Positions arrive only while a
 * trip or shift is open; one older than two minutes shows as "last seen".
 */

import { useState } from 'react'
import clsx from 'clsx'
import { Badge } from './badge'

export interface LivePosition {
    lat: number
    lng: number
    speedKmh: number | null
    heading: number | null
    atShown: string
    ageSeconds: number
    stale: boolean
}

export interface LiveItem {
    id: string
    title: string
    subtitle?: string
    position: LivePosition | null
    /** e.g. "3 readings over 80 km/h" */
    warning?: string | null
}

export function seen(p: LivePosition) {
    if (!p.stale) return `Live · ${p.atShown}${p.speedKmh != null && p.speedKmh >= 5 ? ` · ${Math.round(p.speedKmh)} km/h` : ''}`
    return p.ageSeconds < 3600 ? `Last seen ${Math.floor(p.ageSeconds / 60)} min ago (${p.atShown})` : `Last seen at ${p.atShown}`
}

function mapUrl(p: LivePosition) {
    const d = 0.008
    const bbox = [p.lng - d, p.lat - d / 1.6, p.lng + d, p.lat + d / 1.6].map((x) => x.toFixed(5)).join(',')
    return `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${p.lat.toFixed(6)},${p.lng.toFixed(6)}`
}

export function LiveVehicles({ items, empty }: { items: LiveItem[]; empty: string }) {
    const [picked, setPicked] = useState<string | null>(null)
    if (items.length === 0) return <p className="py-4 text-sm text-ink-muted">{empty}</p>
    const shown = items.find((i) => i.id === picked && i.position) ?? items.find((i) => i.position) ?? null
    return (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
            <ul className="divide-y divide-line rounded-lg border border-line">
                {items.map((i) => (
                    <li key={i.id}>
                        <button
                            className={clsx('w-full px-4 py-3 text-left hover:bg-primary-soft/40', shown?.id === i.id && 'bg-primary-soft/60')}
                            onClick={() => setPicked(i.id)}
                            disabled={!i.position}
                        >
                            <p className="font-medium text-ink">{i.title}</p>
                            {i.subtitle && <p className="text-xs text-ink-muted">{i.subtitle}</p>}
                            <p className="mt-1 text-xs">
                                {i.position ? (
                                    <span className={i.position.stale ? 'text-amber-600' : 'text-green-700'}>{seen(i.position)}</span>
                                ) : (
                                    <span className="text-ink-muted">No position yet: the crew’s phone hasn’t sent one</span>
                                )}
                            </p>
                            {i.warning && (
                                <Badge color="red" className="mt-1">
                                    {i.warning}
                                </Badge>
                            )}
                        </button>
                    </li>
                ))}
            </ul>
            <div className="min-h-72 overflow-hidden rounded-lg border border-line">
                {shown?.position ? (
                    <div className="flex h-full flex-col">
                        <iframe title={`Map: ${shown.title}`} src={mapUrl(shown.position)} className="h-80 w-full flex-1 border-0" loading="lazy" />
                        <div className="flex items-center justify-between px-3 py-2 text-xs text-ink-muted">
                            <span>
                                {shown.title} · {seen(shown.position)}
                            </span>
                            <a
                                className="text-primary hover:underline"
                                href={`https://www.openstreetmap.org/?mlat=${shown.position.lat}&mlon=${shown.position.lng}#map=16/${shown.position.lat}/${shown.position.lng}`}
                                target="_blank"
                                rel="noreferrer"
                            >
                                Open the map
                            </a>
                        </div>
                    </div>
                ) : (
                    <p className="p-6 text-sm text-ink-muted">The map shows once a crew phone sends a position.</p>
                )}
            </div>
        </div>
    )
}
