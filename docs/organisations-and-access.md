# Organisation types and access

What the desktop app shows depends on who signed in: their account type, whether they're
an administrator, their staff role and department, and their organisation's type and
subcategory. This page describes the app's side. **The backend enforces every rule**
([../../backend/docs/access-control.md](../../backend/docs/access-control.md)); a hidden
link is convenience, and a page reached by its address still gets only what the server
allows.

## Who can sign in

`isAllowedUser` (`lib/roles.ts`) lets in four roles:

| Role | Account type |
|---|---|
| `BusinessAdministrator`, `BusinessStaff` | Business |
| `InstitutionAdministrator`, `InstitutionStaff` | Institution |

Personal accounts use the phone apps, Kastaem staff use the super-admin portal, and
external security guards use the gate app; all three are sent back to sign-in.

## What the app knows about the user

Saved at sign-in and read back by `loadUserInfo()`:

- **role and account type**: administrator or staff, business or institution;
- **staff role** (`staffRole`): `Administrator`, `CEO`, `HRManager`, `ITAdministrator`,
  `DepartmentManager`, `Staff` (mirrors `StaffRoleType` in the backend). Check this
  field, not `userRole`, for staff roles;
- **department**, e.g. "Security";
- **organisation type and subcategory**: `educationalInstitutionSubcategory`
  (`PrimarySchool`, `SecondarySchool`, `University`, …) and
  `realEstateBusinessSubcategory`;
- **visitor access** (`getMyVisitorAccess`, fetched when the layout loads): whether the
  person routes visitors or scans them in at a gate.

## The sidebar

`app/components/application-layout.tsx` holds one list, `NAV`. Each group and link has
a `show` rule over these facts:

| Fact | Means |
|---|---|
| `admin` | an administrator account |
| `education` | an institution whose type mentions education (`isEducationInstitution`) |
| `realEstate` | a business with a real-estate subcategory |
| `manager` | staff role `DepartmentManager` |
| `security` | staff role or department is Security |
| `frontDesk` | routes visitors but isn't an admin and doesn't scan entries (`isFrontDesk`) |
| `canRoute` | may route visitors (reception) |
| `supportAgent` | is a customer-support agent (`useSupportAccess`) |

To add a screen: create its folder under `app/`, add a link to `NAV` with a `show` rule,
and make sure the backend refuses the same people.

### Groups and who sees them

| Group | Shown to | Links |
|---|---|---|
| (top) | everyone, by rule | Dashboard (see below), Visitors (not front desk), Reception (`canRoute`), Team chat, Meetings, Appointments, Events, Customer support (agents), Work trips |
| School | `education` | Students, Classes (admins), Student check-in (security), Timetable (primary and secondary), Library, Diary (primary) |
| Property | `realEstate` | Properties, Units, Tenants, Rent automation (admins), Approvals, Pre-registrations and Parking (admins and security) |
| Money | admins | Payments, Wallet, Payment accounts, Invoices, Transactions, Arrears, Reconciliation; School fees (`education`); Giving and Giving funds (organisation type matches church or religious) |
| Groups | admins and IT administrators | My groups, Fundraising, Discover groups |
| Security department | department managers of Security who aren't admins | Overview, Gates and shifts, Incidents, Guards, Department staff |
| Organisation | everyone, by rule | Staff, Departments, Locations and gates, Verification, Settings (admins); Reports, Documents; Projects (businesses) |
| Help | admins | Guides, Roles and permissions, CEO and secretary setup |

**Dashboard** depends on the person:

- department managers go to their department's dashboard (`departmentManagerHome` in
  `lib/department-home.ts`);
- schools get `/education`;
- everyone else gets `/dashboard`;
- front-desk staff get none: their home is reception.

### Account menu pages

- `/profile`: the signed-in person's details as given at sign-in, read-only, with
  "Change password" (the emailed-link flow at `/forgot-password`) and sign-out. Names,
  roles and departments are changed by the administrator under Staff.
- `/privacy-policy`: the current privacy policy and terms of service, from the server's
  public `GET /auth/privacy_policy` and `GET /auth/terms`.

There are no Projects, Feedback or Support pages: the backend has nothing behind them,
so their links were removed. Customer support for an organisation's own customers is
`/customer-support`.

## Optional features

Some features are switched on per organisation: visit requests and appointments, and
event ticketing (`OrganizationFeaturesSettings.tsx`, under Settings). Administrators
change them; staff see the same switches read-only. The backend refuses a switched-off
feature whatever the app shows.

## Organisation types in brief

| Type | Extra screens | Backend doc |
|---|---|---|
| School (primary, secondary, university, college, vocational) | Students, classes, timetable, library, diary, student check-in, school fees | [education.md](../../backend/docs/education.md) |
| Real estate (residential, commercial) | Properties, units, tenants, rent automation, approvals, pre-registrations, parking | [real-estate.md](../../backend/docs/real-estate.md) |
| Church or religious institution | Giving, funds and giving QR codes | [payments.md](../../backend/docs/payments.md) |
| Any organisation | Visitors and reception, staff and departments, locations and gates, chat, meetings, appointments, events, work trips, money, groups | [visitor-management.md](../../backend/docs/visitor-management.md) |

Student forms follow the subcategory too (`getStudentFieldLabels` in `lib/roles.ts`):
universities and colleges ask for programme and year of study, primary and secondary
schools for grade and class section, others for level and group.
