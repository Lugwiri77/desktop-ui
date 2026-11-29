'use client';

/**
 * Which clock the organisation runs on, with a searchable list of every timezone and the
 * time it is there now.
 *
 * Shown because a wrong zone is invisible until it bites: the gate opens entry an hour
 * before a booking *on this clock*, so a Nairobi office on UTC turns visitors away for
 * three hours. Seeing "Africa/Nairobi · 10:56" next to the wall clock makes a wrong guess
 * obvious.
 *
 * Administrators change it; staff see it read-only.
 */

import { useEffect, useMemo, useState } from 'react';
import {Button} from "@/app/components/button";
import {
    getOrganizationTimezone,
    updateOrganizationTimezone,
    OrganizationTimezone,
} from '@/lib/organization-timezone-api';
import { gateErrorMessage } from '@/lib/gate-errors';

interface Zone {
    name: string;
    /** "Nairobi", "Dar es Salaam", "Indiana / Indianapolis" */
    city: string;
    /** "Africa", "America", ... */
    region: string;
    /** "GMT+3", "GMT-3:30", "GMT" */
    offset: string;
    offsetMinutes: number;
    /** Lower-case text every search word is matched against. */
    haystack: string;
    /** Exact offset spellings ("gmt+3", "utc+3", "+3", "+03:00"), so "GMT+1" is not GMT+10. */
    offsetTokens: string[];
}

/**
 * A few country names people type instead of a city. Only a convenience for the
 * searches most likely in Kastaem's markets: every zone is still findable by its city
 * and offset.
 */
const COUNTRY_HINTS: Record<string, string[]> = {
    'Africa/Nairobi': ['kenya', 'eat', 'east africa'],
    'Africa/Kampala': ['uganda'],
    'Africa/Dar_es_Salaam': ['tanzania'],
    'Africa/Kigali': ['rwanda'],
    'Africa/Addis_Ababa': ['ethiopia'],
    'Africa/Mogadishu': ['somalia'],
    'Africa/Juba': ['south sudan'],
    'Africa/Lagos': ['nigeria', 'wat'],
    'Africa/Accra': ['ghana'],
    'Africa/Johannesburg': ['south africa', 'sast'],
    'Africa/Cairo': ['egypt'],
    'Africa/Kinshasa': ['congo', 'drc'],
    'Africa/Lubumbashi': ['congo', 'drc'],
    'Europe/London': ['united kingdom', 'uk', 'britain', 'england'],
    'Asia/Dubai': ['uae', 'emirates'],
    'Asia/Kolkata': ['india'],
    'Asia/Calcutta': ['india'], // the same zone under its older name, which some engines list
    'America/New_York': ['united states', 'usa', 'us eastern'],
    'America/Chicago': ['united states', 'usa', 'us central'],
    'America/Los_Angeles': ['united states', 'usa', 'us pacific'],
};

/** Used only where the browser cannot list its zones (very old engines). */
const FALLBACK_ZONES = [
    'Africa/Nairobi', 'Africa/Kampala', 'Africa/Dar_es_Salaam', 'Africa/Kigali',
    'Africa/Addis_Ababa', 'Africa/Lagos', 'Africa/Accra', 'Africa/Johannesburg',
    'Africa/Cairo', 'Europe/London', 'Europe/Paris', 'Europe/Berlin', 'Asia/Dubai',
    'Asia/Kolkata', 'Asia/Singapore', 'Asia/Tokyo', 'Australia/Sydney',
    'America/New_York', 'America/Chicago', 'America/Los_Angeles', 'America/Sao_Paulo', 'UTC',
];

function offsetOf(zone: string, at: Date): { label: string; minutes: number } {
    try {
        const part = new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'shortOffset' })
            .formatToParts(at)
            .find((p) => p.type === 'timeZoneName')?.value ?? 'GMT';
        const m = /GMT([+-])(\d{1,2})(?::(\d{2}))?/.exec(part);
        const minutes = m ? (m[1] === '-' ? -1 : 1) * (parseInt(m[2], 10) * 60 + parseInt(m[3] ?? '0', 10)) : 0;
        // Engines differ on zero: some say "GMT", some "GMT+0". Show one spelling.
        return { label: minutes === 0 ? 'GMT' : part, minutes };
    } catch {
        return { label: 'GMT', minutes: 0 };
    }
}

function buildZones(at: Date): Zone[] {
    let names: string[];
    try {
        names = (Intl as any).supportedValuesOf('timeZone') as string[];
    } catch {
        names = FALLBACK_ZONES;
    }
    if (!names.includes('UTC')) names = [...names, 'UTC'];

    return names
        .map((name) => {
            const parts = name.split('/');
            const region = parts.length > 1 ? parts[0] : '';
            const city = (parts.length > 1 ? parts.slice(1) : parts).join(' / ').replace(/_/g, ' ');
            const { label, minutes } = offsetOf(name, at);
            const sign = minutes < 0 ? '-' : '+';
            const abs = Math.abs(minutes);
            const hhmm = `${sign}${String(Math.floor(abs / 60)).padStart(2, '0')}:${String(abs % 60).padStart(2, '0')}`;
            const haystack = [name.replace(/_/g, ' '), city, region, ...(COUNTRY_HINTS[name] ?? [])]
                .join(' ')
                .toLowerCase();
            const short = label.replace(/^GMT/, ''); // "+3", "-3:30", "" at zero
            const offsetTokens = minutes === 0
                ? ['gmt', 'utc', 'gmt+0', 'utc+0', '+0', '-0', '+00:00']
                : [label.toLowerCase(), label.replace(/^GMT/, 'UTC').toLowerCase(), short, hhmm];
            return { name, city, region, offset: label, offsetMinutes: minutes, haystack, offsetTokens };
        })
        .sort((a, b) => a.offsetMinutes - b.offsetMinutes || a.name.localeCompare(b.name));
}

function timeIn(zone: string, at: Date): string {
    try {
        return new Intl.DateTimeFormat(undefined, {
            timeZone: zone,
            hour: '2-digit',
            minute: '2-digit',
            weekday: 'short',
        }).format(at);
    } catch {
        return '';
    }
}

/** Whole words of the haystack, for ranking an exact "india" above "Indiana". */
function wholeWordMatch(zone: Zone, query: string): boolean {
    const words = zone.haystack.split(/[\s/]+/);
    return query
        .toLowerCase()
        .replace(/_/g, ' ')
        .split(/\s+/)
        .filter(Boolean)
        .every((w) => OFFSET_WORD.test(w) || words.includes(w));
}

const OFFSET_WORD = /^(gmt|utc)?[+-]\d{1,2}(:\d{2})?$|^(gmt|utc)$/;

/**
 * Matches every word typed, in any order: "dar salaam", "gmt+3 africa", "kenya".
 * An offset ("GMT+1", "utc+5:30", "+03:00", "+3") must match exactly.
 */
function matches(zone: Zone, query: string): boolean {
    const words = query.toLowerCase().replace(/_/g, ' ').split(/\s+/).filter(Boolean);
    return words.every((w) => {
        if (OFFSET_WORD.test(w)) {
            return zone.offsetTokens.includes(w) || zone.offsetTokens.includes(w.replace(/^utc/, 'gmt'));
        }
        return zone.haystack.includes(w);
    });
}

const MAX_RESULTS = 60;

export default function OrganizationTimezoneSetting() {
    const [current, setCurrent] = useState<OrganizationTimezone | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [success, setSuccess] = useState('');
    const [query, setQuery] = useState('');
    const [selected, setSelected] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);
    const [now, setNow] = useState(() => new Date());

    // The clocks tick. Every 15 s is enough for minutes and costs nothing.
    useEffect(() => {
        const id = setInterval(() => setNow(new Date()), 15_000);
        return () => clearInterval(id);
    }, []);

    // Offsets change only with daylight saving, so the list is built once per load.
    const zones = useMemo(() => buildZones(new Date()), []);
    const computerZone = useMemo(() => {
        try {
            return Intl.DateTimeFormat().resolvedOptions().timeZone;
        } catch {
            return '';
        }
    }, []);

    useEffect(() => {
        void (async () => {
            try {
                setCurrent(await getOrganizationTimezone());
            } catch (err) {
                setError(gateErrorMessage(err, 'Could not load your organisation’s timezone.'));
            } finally {
                setLoading(false);
            }
        })();
    }, []);

    // Whole-word matches first ("india" puts India above Indiana), then by offset as listed.
    const matching = useMemo(() => {
        const q = query.trim();
        if (!q) return zones;
        const found = zones.filter((z) => matches(z, q));
        return [
            ...found.filter((z) => wholeWordMatch(z, q)),
            ...found.filter((z) => !wholeWordMatch(z, q)),
        ];
    }, [zones, query]);
    const results = matching.slice(0, MAX_RESULTS);
    const totalMatches = matching.length;

    const save = async () => {
        if (!selected || !current?.viewerCanEdit) return;
        setSaving(true);
        setError('');
        setSuccess('');
        try {
            const updated = await updateOrganizationTimezone(selected);
            setCurrent(updated);
            setSelected(null);
            setQuery('');
            setSuccess(`Timezone set to ${updated.timeZone}.`);
        } catch (err) {
            setError(gateErrorMessage(err, 'Could not change the timezone.'));
        } finally {
            setSaving(false);
        }
    };

    const card =
        'rounded-lg bg-white p-6 shadow-sm ring-1 ring-zinc-950/5 dark:bg-zinc-900 dark:ring-white/10';

    if (loading) {
        return (
            <div className={card}>
                <p className="text-sm text-zinc-500 dark:text-zinc-400">Loading timezone…</p>
            </div>
        );
    }

    if (!current) {
        return (
            <div className={card}>
                <h3 className="text-base font-semibold text-zinc-950 dark:text-white mb-2">Timezone</h3>
                <p className="text-sm text-red-700 dark:text-red-300">{error}</p>
            </div>
        );
    }

    const readOnly = !current.viewerCanEdit;
    const currentOffset = offsetOf(current.timeZone, now).label;

    return (
        <div className={card}>
            <div className="mb-5">
                <h3 className="text-base font-semibold text-zinc-950 dark:text-white mb-2">Timezone</h3>
                <p className="text-sm text-zinc-500 dark:text-zinc-400">
                    The clock your organisation runs on. Your gate opens entry an hour before each
                    booking on this clock, and visitors see their booking times in it.
                </p>
            </div>

            <div className="mb-5 rounded-lg border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-700 dark:bg-zinc-800">
                <p className="text-sm font-medium text-zinc-950 dark:text-white">
                    {current.timeZone.replace(/_/g, ' ')}
                    <span className="ml-2 font-normal text-zinc-500 dark:text-zinc-400">{currentOffset}</span>
                </p>
                <p className="mt-1 text-2xl font-semibold tabular-nums text-zinc-950 dark:text-white">
                    {timeIn(current.timeZone, now)}
                </p>
                <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                    {current.chosenByAdministrator
                        ? 'Chosen by an administrator.'
                        : 'Worked out from your organisation’s location or registration. Choose one below to fix it.'}
                </p>
            </div>

            {error && (
                <div className="mb-4 rounded-lg bg-red-50 p-4 border border-red-200 dark:bg-red-950/30 dark:border-red-800">
                    <p className="text-sm text-red-800 dark:text-red-200">{error}</p>
                </div>
            )}
            {success && (
                <div className="mb-4 rounded-lg bg-green-50 p-4 border border-green-200 dark:bg-green-950/30 dark:border-green-800">
                    <p className="text-sm text-green-800 dark:text-green-200">{success}</p>
                </div>
            )}

            {readOnly ? (
                <p className="text-sm text-zinc-600 dark:text-zinc-400">
                    Only an administrator can change the timezone.
                </p>
            ) : (
                <>
                    <label htmlFor="tz-search" className="block text-sm font-medium text-zinc-950 dark:text-white">
                        Change timezone
                    </label>
                    <input
                        id="tz-search"
                        type="search"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="Search a city, country or offset, e.g. Kampala, Kenya, GMT+1"
                        autoComplete="off"
                        className="mt-2 block w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-zinc-500 focus:outline-none focus:ring-2 focus:ring-zinc-500/20 dark:border-zinc-600 dark:bg-zinc-900 dark:text-white"
                    />

                    {computerZone && computerZone !== current.timeZone && !query && (
                        <button
                            type="button"
                            onClick={() => setSelected(computerZone)}
                            className="mt-2 text-sm text-zinc-700 underline underline-offset-2 hover:text-zinc-950 dark:text-zinc-300 dark:hover:text-white"
                        >
                            Use this computer&rsquo;s timezone ({computerZone.replace(/_/g, ' ')})
                        </button>
                    )}

                    <ul
                        role="listbox"
                        aria-label="Timezones"
                        className="mt-3 max-h-80 overflow-y-auto rounded-lg border border-zinc-200 divide-y divide-zinc-100 dark:border-zinc-700 dark:divide-zinc-800"
                    >
                        {results.length === 0 && (
                            <li className="px-3 py-4 text-sm text-zinc-500 dark:text-zinc-400">
                                No timezone matches &ldquo;{query}&rdquo;. Try the nearest large city.
                            </li>
                        )}
                        {results.map((z) => {
                            const isCurrent = z.name === current.timeZone;
                            const isSelected = z.name === selected;
                            return (
                                <li key={z.name} role="option" aria-selected={isSelected}>
                                    <button
                                        type="button"
                                        onClick={() => setSelected(z.name)}
                                        disabled={isCurrent}
                                        className={[
                                            'flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm',
                                            isSelected
                                                ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900'
                                                : 'hover:bg-zinc-50 dark:hover:bg-zinc-800',
                                            isCurrent ? 'cursor-default opacity-60' : '',
                                        ].join(' ')}
                                    >
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{z.city}</span>
                      <span
                          className={
                              isSelected ? 'block text-xs opacity-80' : 'block text-xs text-zinc-500 dark:text-zinc-400'
                          }
                      >
                        {z.region ? `${z.region} · ` : ''}
                          {z.offset}
                          {isCurrent ? ' · current' : ''}
                      </span>
                    </span>
                                        <span className="shrink-0 tabular-nums">{timeIn(z.name, now)}</span>
                                    </button>
                                </li>
                            );
                        })}
                    </ul>
                    {totalMatches > results.length && (
                        <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
                            Showing {results.length} of {totalMatches}. Type more to narrow it down.
                        </p>
                    )}

                    {selected && (
                        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 dark:border-amber-800 dark:bg-amber-950/30">
                            <p className="text-sm text-amber-900 dark:text-amber-100">
                                Switch to <strong>{selected.replace(/_/g, ' ')}</strong> ({timeIn(selected, now)} there
                                now)? Existing bookings keep their times, read on the new clock.
                            </p>
                            <div className="flex gap-2">
                                <Button plain onClick={() => setSelected(null)} disabled={saving}>
                                    Cancel
                                </Button>
                                <Button onClick={save} disabled={saving}>
                                    {saving ? 'Saving…' : 'Use this timezone'}
                                </Button>
                            </div>
                        </div>
                    )}
                </>
            )}
        </div>
    );
}