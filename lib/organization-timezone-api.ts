/**
 * The organisation's timezone: the clock the gate, "Expected today" and booking times use.
 */

import { graphql } from './graphql';

export interface OrganizationTimezone {
    /** IANA name, e.g. "Africa/Nairobi". */
    timeZone: string;
    /** True once an administrator chose it; until then it follows the organisation's location. */
    chosenByAdministrator: boolean;
    viewerCanEdit: boolean;
}

const FIELDS = 'timeZone chosenByAdministrator viewerCanEdit';

export async function getOrganizationTimezone(): Promise<OrganizationTimezone> {
    const data = await graphql<{ organizationTimezone: OrganizationTimezone }>(
        `query { organizationTimezone { ${FIELDS} } }`
    );
    return data.organizationTimezone;
}

/** Administrators only. Returns the zone as now stored. */
export async function updateOrganizationTimezone(timeZone: string): Promise<OrganizationTimezone> {
    const data = await graphql<{ updateOrganizationTimezone: OrganizationTimezone }>(
        `mutation($timeZone: String!) {
       updateOrganizationTimezone(timeZone: $timeZone) { ${FIELDS} }
     }`,
        { timeZone }
    );
    return data.updateOrganizationTimezone;
}

