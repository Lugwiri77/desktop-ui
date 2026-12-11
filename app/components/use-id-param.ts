import { useSearchParams } from 'next/navigation'

/**
 * The id of the record a detail page shows, from `?id=…`.
 *
 * Detail pages take their id from the query string, not the path (/groups/view?id=…, not
 * /groups/<id>): the desktop app is a static export, which can only build paths it knows
 * at build time. A page that calls this must sit inside a <Suspense> boundary.
 */
export function useIdParam(name = 'id'): string {
    return useSearchParams().get(name) ?? ''
}
