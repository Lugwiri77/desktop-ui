/**
 * Where a department manager's dashboard is.
 *
 * Department names are whatever an organisation typed ("Administration", "People",
 * "Security Department"), so building a URL from the name opened a 404 for any
 * department without a page of its own. Departments with their own screens are listed
 * here; every other manager goes to /dashboard/my-department, which works for any
 * department. Used by the dashboard redirect and the sidebar's Dashboard link, so the
 * two cannot disagree.
 */

const DEPARTMENT_DASHBOARDS: { path: string; matches: (name: string) => boolean }[] = [
    { path: '/dashboard/department/security', matches: (name) => name.includes('security') },
];

export const GENERAL_DEPARTMENT_DASHBOARD = '/dashboard/my-department';

export function departmentManagerHome(department?: string | null): string {
    const name = (department ?? '').trim().toLowerCase();
    return DEPARTMENT_DASHBOARDS.find((d) => d.matches(name))?.path ?? GENERAL_DEPARTMENT_DASHBOARD;
}

/** "Security", "Security Department", "security" all count. */
export function isSecurityDepartment(department?: string | null): boolean {
    return (department ?? '').trim().toLowerCase().includes('security');
}