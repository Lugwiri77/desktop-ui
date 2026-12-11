/**
 * The frame every signed-in desktop screen shares: checks the session, sends people who
 * may not see the screen elsewhere, and wraps the content in the sidebar layout.
 *
 *   export default function DepartmentsPage() {
 *     return (
 *       <DesktopPage allow={(u) => isAdministrator(u.userRole)}>
 *         {(user) => <Departments user={user} />}
 *       </DesktopPage>
 *     )
 *   }
 *
 * No 'use client': only client pages import it.
 */

import { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useQueryClient } from '@tanstack/react-query'
import { logout, isAuthenticated } from '@/lib/api'
import { loadUserInfo, isAdministrator, getUserRoleDisplayName, isAllowedUser, UserInfo } from '@/lib/roles'
import { createLayoutUserInfo } from '@/lib/layout-utils'
import { ApplicationLayout } from './application-layout'
import { FullPageSpinner } from './kastaem-kit'

/** Signs out on the server, forgets the stored profile, and goes to sign-in. */
export function useSignOut() {
    const router = useRouter()
    const queryClient = useQueryClient()
    return useCallback(async () => {
        try {
            await logout()
        } catch {
            localStorage.clear()
        }
        // The in-memory copy too, or the next person briefly sees this organisation's data
        queryClient.clear()
        router.push('/login')
    }, [router, queryClient])
}

/**
 * The signed-in user once the checks pass; null while checking.
 * `allow` decides who may see the screen; anyone else goes to `elsewhere` (the dashboard).
 */
export function useDesktopSession(allow?: (user: UserInfo) => boolean, elsewhere = '/dashboard') {
    const router = useRouter()
    const [user, setUser] = useState<UserInfo | null>(null)

    useEffect(() => {
        if (!isAuthenticated()) return router.replace('/login')
        const info = loadUserInfo()
        if (!info || !isAllowedUser(info.userRole)) return router.replace('/login')
        if (allow && !allow(info)) return router.replace(elsewhere)
        setUser(info)
        // `allow` is a rule, not state: checking it once on arrival is the point
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [router, elsewhere])

    return user
}

export function DesktopPage({
                                allow,
                                elsewhere,
                                children,
                            }: {
    allow?: (user: UserInfo) => boolean
    elsewhere?: string
    children: (user: UserInfo) => React.ReactNode
}) {
    const user = useDesktopSession(allow, elsewhere)
    const signOut = useSignOut()
    if (!user) return <FullPageSpinner />

    return (
        <ApplicationLayout
            userInfo={createLayoutUserInfo(user)}
            onLogout={signOut}
            roleDisplayName={getUserRoleDisplayName(user.userRole)}
            isAdmin={isAdministrator(user.userRole)}
        >
            {children(user)}
        </ApplicationLayout>
    )
}


