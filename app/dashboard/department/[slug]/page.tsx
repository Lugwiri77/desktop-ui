'use client';

/**
 * /dashboard/department/<anything>: old links and bookmarks built from a department's
 * name ("/dashboard/department/it"). Departments with their own screens have their own
 * folder here (security/), which Next.js matches before this one; everything else is
 * sent to the shared department dashboard instead of a 404.
 */

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { loadUserInfo } from '@/lib/roles';
import { departmentManagerHome } from '@/lib/department-home';

export default function DepartmentRedirect() {
    const router = useRouter();

    useEffect(() => {
        const info = loadUserInfo();
        router.replace(info?.staffRole === 'DepartmentManager' ? departmentManagerHome(info.department) : '/dashboard');
    }, [router]);

    return (
        <div className="flex min-h-screen items-center justify-center">
            <div className="text-gray-600">Opening your department…</div>
        </div>
    );
}