/**
 * Who approves a department's visit requests: its manager, by role, and anyone in it
 * given "Can approve visits for own department" (a secretary or deputy).
 *
 * An administrator sees and sets this for any department; a department manager for
 * their own department only. The server enforces both.
 */

import { graphql } from './graphql';

export interface VisitApprover {
    id: string;
    name: string;
    designation?: string | null;
    /** Approves by role; the switch doesn't apply. */
    isManager: boolean;
    isActive: boolean;
    canApprove: boolean;
}

export interface DepartmentVisitApprovers {
    departmentId?: string | null;
    departmentName?: string | null;
    /** Administrators only: every department to choose from. */
    departments: { departmentId: string; name: string }[];
    staff: VisitApprover[];
}

export async function getDepartmentVisitApprovers(departmentId?: string): Promise<DepartmentVisitApprovers> {
    const data = await graphql<{ departmentVisitApprovers: DepartmentVisitApprovers }>(
        `query($departmentId: String) {
       departmentVisitApprovers(departmentId: $departmentId) {
         departmentId departmentName
         departments { departmentId name }
         staff { id name designation isManager isActive canApprove }
       }
     }`,
        { departmentId: departmentId || null }
    );
    return data.departmentVisitApprovers;
}

export async function setDepartmentVisitApprover(staffId: string, canApprove: boolean): Promise<VisitApprover> {
    const data = await graphql<{ setDepartmentVisitApprover: VisitApprover }>(
        `mutation($staffId: String!, $canApprove: Boolean!) {
       setDepartmentVisitApprover(staffId: $staffId, canApprove: $canApprove) {
         id name designation isManager isActive canApprove
       }
     }`,
        { staffId, canApprove }
    );
    return data.setDepartmentVisitApprover;
}


