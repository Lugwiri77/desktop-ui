/**
 * Academic years and terms, shared by the school-fee screens so they all open on the same
 * period and spell it the same way.
 *
 * Years are written "2026/2027", the form the fee structures are saved with. Terms use the
 * backend's AcademicTermEnum names (TERM_1, SEMESTER_2, …).
 */

import { isPrimaryOrSecondarySchool, isUniversityOrCollege, type UserInfo } from '@/lib/roles'

export const TERM_LABEL: Record<string, string> = {
    TERM_1: 'Term 1',
    TERM_2: 'Term 2',
    TERM_3: 'Term 3',
    SEMESTER_1: 'Semester 1',
    SEMESTER_2: 'Semester 2',
    QUARTER_1: 'Quarter 1',
    QUARTER_2: 'Quarter 2',
    QUARTER_3: 'Quarter 3',
    QUARTER_4: 'Quarter 4',
    ANNUAL: 'Annual',
    CUSTOM: 'Custom',
}

export const termLabel = (term: string) => TERM_LABEL[term] ?? term

/** TUITION → Tuition, FIELD_TRIP → Field trip */
export const feeTypeLabel = (t: string) => t.charAt(0) + t.slice(1).toLowerCase().replace(/_/g, ' ')

/** The terms an institution of this kind uses; schools don't need to scroll past quarters. */
export function termsFor(user: UserInfo): string[] {
    if (isPrimaryOrSecondarySchool(user)) return ['TERM_1', 'TERM_2', 'TERM_3', 'ANNUAL']
    if (isUniversityOrCollege(user)) return ['SEMESTER_1', 'SEMESTER_2', 'ANNUAL']
    return Object.keys(TERM_LABEL)
}

const yearOf = (start: number) => `${start}/${start + 1}`

/**
 * The period running today, so a screen opens on the fees that matter now instead of
 * always on Term 1.
 *
 * Kenyan schools: Term 1 Jan–Apr, Term 2 May–Aug, Term 3 Sep–Dec, in one calendar year.
 * Universities and colleges start in September: Semester 1 Sep–Jan, Semester 2 Feb–Aug,
 * so January to August belongs to the year that began the September before.
 */
export function currentPeriod(user: UserInfo, now = new Date()): { academicYear: string; term: string } {
    const y = now.getFullYear()
    const m = now.getMonth() // 0 = January

    if (isUniversityOrCollege(user)) {
        return {
            academicYear: yearOf(m >= 8 ? y : y - 1),
            term: m >= 8 || m === 0 ? 'SEMESTER_1' : 'SEMESTER_2',
        }
    }
    return { academicYear: yearOf(y), term: m <= 3 ? 'TERM_1' : m <= 7 ? 'TERM_2' : 'TERM_3' }
}

/** Last year, this year and next, around the current one. */
export function academicYearOptions(user: UserInfo): string[] {
    const start = Number(currentPeriod(user).academicYear.slice(0, 4))
    return [yearOf(start - 1), yearOf(start), yearOf(start + 1)]
}

export function schoolTypeLabel(user: UserInfo): string {
    switch (user.educationalInstitutionSubcategory?.toLowerCase()) {
        case 'primaryschool':
            return 'Primary school'
        case 'secondaryschool':
            return 'Secondary school'
        case 'university':
            return 'University'
        case 'college':
            return 'College'
        case 'vocationalschool':
            return 'Vocational school'
        default:
            return 'Educational institution'
    }
}
