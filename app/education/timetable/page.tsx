'use client'

/**
 * Timetables. The server can add, change and remove lessons, but has no way to read a
 * class's or a teacher's timetable back (getClassTimetable, getTeacherTimetable and
 * getInstitutionRooms don't exist), so this page could never show one: it always loaded
 * empty, and adding lessons blind would only make duplicates. It says so until those
 * queries exist.
 */

import { CalendarDaysIcon } from '@heroicons/react/24/outline'
import { isEducationInstitution } from '@/lib/roles'
import { Button } from '../../components/button'
import { DesktopPage } from '../../components/desktop-page'
import { ComingSoon, PageHeader } from '../../components/kastaem-kit'

export default function TimetablePage() {
    return (
        <DesktopPage allow={(u) => isEducationInstitution(u.accountType, u.organizationType)}>
            {() => (
                <div className="space-y-6">
                    <PageHeader title="Timetable" />
                    <ComingSoon
                        icon={CalendarDaysIcon}
                        title="Timetables are on their way"
                        text="Lessons for each class and each teacher, built and shared from here."
                        planned={['A week’s lessons for each class and stream', 'Each teacher’s week, with clashes flagged', 'Rooms and labs, so two lessons never share one', 'Students and parents see their class timetable in the Kastaem app']}
                        action={
                            <Button outline href="/education/classes">
                                Classes
                            </Button>
                        }
                    />
                </div>
            )}
        </DesktopPage>
    )
}
