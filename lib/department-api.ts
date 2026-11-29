/**
 * The department a department manager runs: its people and today's visits.
 * Visit requests waiting for their approval come from `listVisitRequestsToReview`.
 */

import { graphql } from './graphql';

export interface DepartmentMember {
    id: string;
    name: string;
    designation?: string | null;
    workEmail: string;
    isOnline: boolean;
    isManager: boolean;
}

export interface DepartmentVisit {
    preVisitRequestId: string;
    visitorName: string;
    purposeOfVisit: string;
    hostName?: string | null;
    /** HH:MM:SS, organisation time */
    scheduledTimeStart: string;
    scheduledTimeEnd: string;
    numberOfVisitors: number;
    status: string;
    statusLabel: string;
}

export interface MyDepartment {
    departmentId: string;
    name: string;
    description?: string | null;
    /** yyyy-MM-dd, organisation time */
    today: string;
    staff: DepartmentMember[];
    visitsToday: DepartmentVisit[];
    expectedToday: number;
    awaitingApprovalToday: number;
    arrivedToday: number;
    leftToday: number;
}

export async function getMyDepartment(): Promise<MyDepartment> {
    const data = await graphql<{ myDepartment: MyDepartment }>(
        `query {
            myDepartment {
                departmentId name description today
                expectedToday awaitingApprovalToday arrivedToday leftToday
                staff { id name designation workEmail isOnline isManager }
                visitsToday {
                    preVisitRequestId visitorName purposeOfVisit hostName
                    scheduledTimeStart scheduledTimeEnd numberOfVisitors status statusLabel
                }
            }
        }`
    );
    return data.myDepartment;
}