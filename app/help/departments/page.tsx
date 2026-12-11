'use client';

import { DesktopPage } from '@/app/components/desktop-page';
import { Heading } from '@/app/components/heading';
import { Text } from '@/app/components/text';
import { Divider } from '@/app/components/divider';
import { Button } from '@/app/components/button';
import { isAdministrator } from '@/lib/roles';
import { ArrowLeftIcon, CheckCircleIcon, ExclamationTriangleIcon, BuildingOfficeIcon } from '@heroicons/react/20/solid';

// Administrators only. Sign-out used to clear only this computer's storage, leaving the
// session open on the server.
export default function DepartmentManagementGuidePage() {
  return (
    <DesktopPage allow={(u) => isAdministrator(u.userRole)}>
      {() => (
      <div className="max-w-4xl">
        <Button href="/help" className="mb-4" outline>
          <ArrowLeftIcon className="mr-2" />
          Back to Documentation
        </Button>

        <Heading>Department Management Guide</Heading>
        <Text className="mt-2">
          Best practices for organizing departments and assigning managers
        </Text>

        <Divider className="my-8" />

        {/* Default Departments */}
        <section className="space-y-4">
          <h2 className="text-xl font-semibold text-ink">
            Default Departments
          </h2>
          <Text>
            Every new organization is automatically created with four essential departments:
          </Text>

          <div className="space-y-3">
            <div className="p-4 rounded-lg bg-primary-soft border border-primary/20">
              <div className="flex items-start gap-3">
                <BuildingOfficeIcon className="size-6 text-primary mt-0.5 flex-shrink-0" />
                <div>
                  <h3 className="font-semibold text-blue-950">Administration</h3>
                  <p className="mt-1 text-sm text-navy-800">
                    Executive office, CEO, administrative support staff, and executive assistants.
                    This is the primary department for leadership and organizational management.
                  </p>
                  <div className="mt-2 text-xs text-navy-800 font-medium">
                    ✨ RECOMMENDED: Assign CEO and secretary to this department
                  </div>
                </div>
              </div>
            </div>

            <div className="p-4 rounded-lg bg-success-soft border border-success/20">
              <div className="flex items-start gap-3">
                <BuildingOfficeIcon className="size-6 text-success mt-0.5 flex-shrink-0" />
                <div>
                  <h3 className="font-semibold text-success">Maintenance</h3>
                  <p className="mt-1 text-sm text-success">
                    Equipment maintenance, facility management, repairs, and upkeep services.
                    Handles all physical infrastructure and maintenance operations.
                  </p>
                </div>
              </div>
            </div>

            <div className="p-4 rounded-lg bg-primary-soft border border-primary/20">
              <div className="flex items-start gap-3">
                <BuildingOfficeIcon className="size-6 text-primary mt-0.5 flex-shrink-0" />
                <div>
                  <h3 className="font-semibold text-orange-950">Customer Management</h3>
                  <p className="mt-1 text-sm text-navy-800">
                    Customer relationships, support, satisfaction, and client services.
                    Primary point of contact for customer-facing operations.
                  </p>
                </div>
              </div>
            </div>

            <div className="p-4 rounded-lg bg-primary-soft border border-primary/20">
              <div className="flex items-start gap-3">
                <BuildingOfficeIcon className="size-6 text-primary mt-0.5 flex-shrink-0" />
                <div>
                  <h3 className="font-semibold text-purple-950">Security</h3>
                  <p className="mt-1 text-sm text-navy-800">
                    Security operations, access control, incident response, and safety management.
                    Handles visitor management, gate operations, and security monitoring.
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="p-4 rounded-lg bg-canvas border border-line">
            <p className="text-sm text-ink-muted">
              <strong>Note:</strong> These default departments cannot be deleted as they are essential
              for core system operations. You can add additional departments as needed.
            </p>
          </div>
        </section>

        <Divider className="my-10" />

        {/* Creating New Departments */}
        <section className="space-y-4">
          <h2 className="text-xl font-semibold text-ink">
            Creating Additional Departments
          </h2>

          <div className="p-4 rounded-lg bg-primary-soft border border-primary/20">
            <h3 className="font-semibold text-blue-950 mb-2">
              Step-by-Step Instructions
            </h3>
            <ol className="space-y-2 text-sm text-navy-800">
              <li className="flex items-start">
                <span className="mr-2 font-semibold">1.</span>
                <span>Navigate to <strong>Departments</strong> in the sidebar</span>
              </li>
              <li className="flex items-start">
                <span className="mr-2 font-semibold">2.</span>
                <span>Click <strong>"Create New Department"</strong></span>
              </li>
              <li className="flex items-start">
                <span className="mr-2 font-semibold">3.</span>
                <span>Enter a clear, descriptive name (e.g., "Human Resources", "Finance", "IT Support")</span>
              </li>
              <li className="flex items-start">
                <span className="mr-2 font-semibold">4.</span>
                <span>Add a description explaining the department's purpose and responsibilities</span>
              </li>
              <li className="flex items-start">
                <span className="mr-2 font-semibold">5.</span>
                <span>Optionally assign a Department Manager</span>
              </li>
              <li className="flex items-start">
                <span className="mr-2 font-semibold">6.</span>
                <span>Click <strong>"Create Department"</strong></span>
              </li>
            </ol>
          </div>

          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-ink-muted">
              Common Additional Departments:
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div className="text-sm text-ink-muted flex items-start">
                <CheckCircleIcon className="size-4 text-success mr-2 mt-0.5 flex-shrink-0" />
                <span>Human Resources (HR)</span>
              </div>
              <div className="text-sm text-ink-muted flex items-start">
                <CheckCircleIcon className="size-4 text-success mr-2 mt-0.5 flex-shrink-0" />
                <span>Finance & Accounting</span>
              </div>
              <div className="text-sm text-ink-muted flex items-start">
                <CheckCircleIcon className="size-4 text-success mr-2 mt-0.5 flex-shrink-0" />
                <span>Information Technology (IT)</span>
              </div>
              <div className="text-sm text-ink-muted flex items-start">
                <CheckCircleIcon className="size-4 text-success mr-2 mt-0.5 flex-shrink-0" />
                <span>Marketing & Communications</span>
              </div>
              <div className="text-sm text-ink-muted flex items-start">
                <CheckCircleIcon className="size-4 text-success mr-2 mt-0.5 flex-shrink-0" />
                <span>Sales & Business Development</span>
              </div>
              <div className="text-sm text-ink-muted flex items-start">
                <CheckCircleIcon className="size-4 text-success mr-2 mt-0.5 flex-shrink-0" />
                <span>Procurement & Logistics</span>
              </div>
              <div className="text-sm text-ink-muted flex items-start">
                <CheckCircleIcon className="size-4 text-success mr-2 mt-0.5 flex-shrink-0" />
                <span>Legal & Compliance</span>
              </div>
              <div className="text-sm text-ink-muted flex items-start">
                <CheckCircleIcon className="size-4 text-success mr-2 mt-0.5 flex-shrink-0" />
                <span>Research & Development</span>
              </div>
            </div>
          </div>
        </section>

        <Divider className="my-10" />

        {/* Assigning Department Managers */}
        <section className="space-y-4">
          <h2 className="text-xl font-semibold text-ink">
            Assigning Department Managers
          </h2>
          <Text>
            Department Managers have scoped access to manage their specific department:
          </Text>

          <div className="p-4 rounded-lg bg-primary-soft border border-primary/20">
            <h3 className="font-semibold text-blue-950 mb-2">
              How to Assign a Department Manager
            </h3>
            <ol className="space-y-2 text-sm text-navy-800">
              <li className="flex items-start">
                <span className="mr-2 font-semibold">1.</span>
                <span>Go to <strong>Staff Management</strong> → Select staff member</span>
              </li>
              <li className="flex items-start">
                <span className="mr-2 font-semibold">2.</span>
                <span>Click <strong>"Manage Staff Role & Permissions"</strong></span>
              </li>
              <li className="flex items-start">
                <span className="mr-2 font-semibold">3.</span>
                <span>Set <strong>Staff Role</strong> to "Department Manager"</span>
              </li>
              <li className="flex items-start">
                <span className="mr-2 font-semibold">4.</span>
                <span>Select the <strong>Department</strong> they will manage</span>
              </li>
              <li className="flex items-start">
                <span className="mr-2 font-semibold">5.</span>
                <span>Assign any additional granular permissions as needed</span>
              </li>
              <li className="flex items-start">
                <span className="mr-2 font-semibold">6.</span>
                <span>Click <strong>"Save Changes"</strong></span>
              </li>
            </ol>
          </div>

          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-ink-muted">
              Department Manager Capabilities:
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div className="text-sm text-ink-muted flex items-start">
                <CheckCircleIcon className="size-4 text-success mr-2 mt-0.5 flex-shrink-0" />
                <span>View department-specific dashboard</span>
              </div>
              <div className="text-sm text-ink-muted flex items-start">
                <CheckCircleIcon className="size-4 text-success mr-2 mt-0.5 flex-shrink-0" />
                <span>Manage visitors assigned to their department</span>
              </div>
              <div className="text-sm text-ink-muted flex items-start">
                <CheckCircleIcon className="size-4 text-success mr-2 mt-0.5 flex-shrink-0" />
                <span>View department staff (read-only)</span>
              </div>
              <div className="text-sm text-ink-muted flex items-start">
                <CheckCircleIcon className="size-4 text-success mr-2 mt-0.5 flex-shrink-0" />
                <span>Generate department-specific reports</span>
              </div>
            </div>
          </div>
        </section>

        <Divider className="my-10" />

        {/* Best Practices */}
        <section className="space-y-4">
          <h2 className="text-xl font-semibold text-ink">
            Best Practices
          </h2>

          <div className="space-y-3">
            <div className="p-4 rounded-lg bg-surface border border-line">
              <h3 className="font-semibold text-ink mb-2">
                1. Use Clear, Consistent Naming
              </h3>
              <Text className="text-sm">
                Use full department names rather than abbreviations (e.g., "Human Resources" not "HR Dept").
                This improves visitor understanding and auto-routing accuracy.
              </Text>
            </div>

            <div className="p-4 rounded-lg bg-surface border border-line">
              <h3 className="font-semibold text-ink mb-2">
                2. Assign Department Managers Strategically
              </h3>
              <Text className="text-sm">
                Assign managers who will actively use the system. They should be responsible for handling
                visitor routing and department-level decisions.
              </Text>
            </div>

            <div className="p-4 rounded-lg bg-surface border border-line">
              <h3 className="font-semibold text-ink mb-2">
                3. Keep Department Descriptions Updated
              </h3>
              <Text className="text-sm">
                Clear descriptions help staff understand department responsibilities and improve
                the accuracy of manual visitor routing.
              </Text>
            </div>

            <div className="p-4 rounded-lg bg-surface border border-line">
              <h3 className="font-semibold text-ink mb-2">
                4. Don't Over-Fragment Departments
              </h3>
              <Text className="text-sm">
                Avoid creating too many small departments. Group related functions together
                (e.g., "Finance & Accounting" rather than separate "Finance" and "Accounting" departments).
              </Text>
            </div>

            <div className="p-4 rounded-lg bg-surface border border-line">
              <h3 className="font-semibold text-ink mb-2">
                5. Regularly Review Department Structure
              </h3>
              <Text className="text-sm">
                As your organization grows, periodically review and reorganize departments to reflect
                current organizational structure.
              </Text>
            </div>
          </div>
        </section>

        <Divider className="my-10" />

        {/* Special Cases */}
        <section className="space-y-4">
          <h2 className="text-xl font-semibold text-ink">
            Special Department Configurations
          </h2>

          <div className="space-y-4">
            {/* Administration Department */}
            <div className="p-4 rounded-lg bg-primary-soft border border-primary/20">
              <h3 className="font-semibold text-purple-950 mb-2">
                Administration Department (Executive Office)
              </h3>
              <div className="space-y-2 text-sm text-navy-800">
                <p><strong>Recommended Staff Assignments:</strong></p>
                <ul className="ml-4 space-y-1">
                  <li>• CEO (Staff Role: "CEO")</li>
                  <li>• Executive Secretary (with "Is Secretary" permission enabled)</li>
                  <li>• Executive Assistants (with "Is Executive Assistant" permission enabled)</li>
                  <li>• Personal Assistants (with "Is Personal Assistant" permission enabled)</li>
                  <li>• Administrative support staff</li>
                </ul>
                <div className="mt-3 p-3 bg-purple-100 rounded">
                  <p className="font-medium">Why This Matters:</p>
                  <p className="mt-1">VIP visitors requesting CEO meetings will automatically route to secretaries
                  assigned to the Administration department. This ensures proper visitor handling at the executive level.</p>
                </div>
              </div>
            </div>

            {/* Security Department */}
            <div className="p-4 rounded-lg bg-primary-soft border border-primary/20">
              <h3 className="font-semibold text-blue-950 mb-2">
                Security Department
              </h3>
              <div className="space-y-2 text-sm text-navy-800">
                <p><strong>Special Features:</strong></p>
                <ul className="ml-4 space-y-1">
                  <li>• Department Managers see specialized security dashboard</li>
                  <li>• Includes internal/external staff tracking</li>
                  <li>• Gate management capabilities</li>
                  <li>• Incident reporting and management</li>
                </ul>
                <p className="mt-2">
                  <strong>Recommended Assignment:</strong> Assign your Head of Security or Security Manager
                  as the Department Manager for enhanced security oversight.
                </p>
              </div>
            </div>
          </div>
        </section>

        <Divider className="my-10" />

        {/* Important Notes */}
        <section className="space-y-4">
          <div className="p-4 rounded-lg bg-accent-soft border border-accent/30">
            <div className="flex">
              <ExclamationTriangleIcon className="size-5 text-accent-text mr-3 flex-shrink-0 mt-0.5" />
              <div>
                <h3 className="font-semibold text-accent-text">
                  Important Considerations
                </h3>
                <ul className="mt-2 space-y-1 text-sm text-accent-text">
                  <li>• Default departments (Administration, Maintenance, Customer Management, Security) cannot be deleted</li>
                  <li>• Deleting a department requires reassigning all staff members first</li>
                  <li>• Department changes affect visitor auto-routing immediately</li>
                  <li>• Department structure should align with your organizational chart</li>
                  <li>• Each department can have multiple managers if needed</li>
                </ul>
              </div>
            </div>
          </div>
        </section>

        <Divider className="my-10" />

        <div className="flex gap-4">
          <Button href="/help" outline>
            Back to Help
          </Button>
          <Button href="/departments">
            Go to Department Management
          </Button>
        </div>
      </div>
      )}
    </DesktopPage>
  );
}
