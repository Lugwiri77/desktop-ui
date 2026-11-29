/**
 * What to tell a guard when a gate action is refused.
 *
 * The GraphQL helper throws the server's reply as a *string* ("Request failed (400 Bad
 * Request): {json}"), so `error.message` is undefined and the scanner fell back to "Scan
 * failed". The server already says exactly what went wrong ("already checked in", "entry
 * opens at 16:00"); this digs that message out, and adds the time for the codes that
 * carry one.
 */

interface GraphQLErrorShape {
    message?: string;
    extensions?: Record<string, unknown>;
}

/** The first GraphQL error inside whatever was thrown, if there is one. */
export function gateError(error: unknown): GraphQLErrorShape | null {
    if (!error) return null;

    // An object that already holds the errors
    if (typeof error === 'object') {
        const errors = (error as { errors?: GraphQLErrorShape[] }).errors;
        if (Array.isArray(errors) && errors.length > 0) return errors[0];
    }

    // A string, or an Error whose message is the string, with the JSON body after a prefix
    const text =
        typeof error === 'string'
            ? error
            : typeof (error as { message?: unknown }).message === 'string'
                ? ((error as { message: string }).message)
                : String(error);
    const start = text.indexOf('{');
    if (start >= 0) {
        try {
            const body = JSON.parse(text.slice(start)) as { errors?: GraphQLErrorShape[] };
            if (Array.isArray(body.errors) && body.errors.length > 0) return body.errors[0];
        } catch {
            // Not JSON after all; fall through to the plain text
        }
    }
    return text ? { message: text } : null;
}

/** `2026-11-25T13:44:53Z` → `4:44 PM` (local). */
function timeOf(iso: unknown): string | null {
    if (typeof iso !== 'string') return null;
    const at = new Date(iso);
    return Number.isNaN(at.getTime())
        ? null
        : at.toLocaleTimeString('en-US', { hour12: true, hour: 'numeric', minute: '2-digit' });
}

/** One sentence for the guard. */
export function gateErrorMessage(error: unknown, fallback = 'Something went wrong. Try again.'): string {
    const found = gateError(error);
    if (!found) return fallback;

    const code = found.extensions?.code;
    if (code === 'ALREADY_CHECKED_IN') {
        const since = timeOf(found.extensions?.checked_in_at);
        return since
            ? `Already checked in at ${since}. Scan them out (Exit) before checking them in again.`
            : 'Already checked in. Scan them out (Exit) before checking them in again.';
    }
    if (code === 'NOT_CHECKED_IN') {
        return found.message || 'Not checked in: this visitor has already checked out.';
    }
    return found.message || fallback;
}

/** The error's code (`ALREADY_CHECKED_IN`, `NOT_CHECKED_IN`, `BOOKING_NOT_OPEN`, …). */
export function gateErrorCode(error: unknown): string | null {
    const code = gateError(error)?.extensions?.code;
    return typeof code === 'string' ? code : null;
}

