# Authorization, RBAC/ABAC and Tenant Isolation

## 1. Objective
Authorization determines which authenticated identity may perform which action on which resource and under what conditions. Enforce it in trusted backend code and, where available, at the database layer. Frontend route guards and hidden buttons are usability features, not security controls.

Default to deny. Every protected operation must have an explicit permission decision.

## 2. Proposed roles
These are initial role proposals and must be confirmed against institutional operating rules.

| Role | Intended scope |
|---|---|
| Platform Operator | Platform-level operations; tenant content access only through approved, time-limited support access |
| Institution Owner | Institution administration and ownership-level settings |
| Institution Admin | User and configuration administration within delegated institution scope |
| Scheduler / Academic Staff | Create and manage permitted academic datasets and draft schedules |
| Reviewer / Approver | Review, comment, approve, reject, or publish eligible outputs |
| Viewer | Read-only access to explicitly permitted resources |
| Auditor | Read audit and compliance evidence within assigned scope |
| Demo User | Synthetic demo workspace only |

Do not assume that every institution uses identical roles. Support configurable permission assignments if the product requirements call for it.

## 3. Permission catalogue
Define granular permissions, for example:
- `institution.read`, `institution.update`
- `membership.read`, `membership.invite`, `membership.change_role`, `membership.suspend`
- `dataset.read`, `dataset.create`, `dataset.update`, `dataset.delete`, `dataset.import`
- `course_plan.generate`, `course_plan.read`, `course_plan.edit`, `course_plan.publish`
- `student_arrangement.generate`, `student_arrangement.read`, `student_arrangement.edit`, `student_arrangement.publish`
- `exam_seating.generate`, `exam_seating.read`, `exam_seating.edit`, `exam_seating.approve`, `exam_seating.publish`
- `teacher_schedule.generate`, `teacher_schedule.read`, `teacher_schedule.edit`, `teacher_schedule.publish`
- `report.export`, `audit.read`, `integration.manage`

Maintain the role-to-permission mapping centrally in a version-controlled policy or controlled database configuration. Avoid scattered checks such as `if role == "admin"` throughout the application.

## 4. RBAC plus ABAC
Evaluate both role and attributes:
- User has active membership in the institution.
- Resource belongs to the active institution.
- User is assigned to the relevant campus, department, term, or workflow when required.
- Resource state permits the requested action.
- Approval rules are satisfied; where required, the creator cannot approve their own work.
- Demo identities can access only demo resources.

## 5. Tenant isolation
**DECISION REQUIRED:** Confirm whether the product is single-institution initially or multi-institution from launch. Even if the hackathon demo is single-institution, preserve a tenant ownership model if multi-institution support is on the roadmap.

Requirements:
1. Every tenant-owned record must have an `institution_id` or an equally strong ownership relationship.
2. Resolve the active institution from verified server-side membership, not from a client-supplied ID alone.
3. For every read, create, update, delete, search, export, file download, and background job, verify membership, permission, and resource ownership.
4. Use database Row-Level Security (RLS) where supported and correctly integrated.
5. Test joins, views, stored procedures, bulk operations, and asynchronous jobs for tenant leakage.
6. A difficult-to-guess record ID is not an access-control boundary.

## 6. Platform support access
Support access to institutional data must be exceptional, approved, reason-coded, time-limited, and audited. Prefer metadata-only diagnostics. Do not implement a hidden universal administrator bypass.

## 7. Workflow authorization
For each of the four academic workflows, document:
- Who may upload or create source data.
- Who may generate a draft.
- Who may edit a generated result.
- Who may review and approve it.
- Who may publish or export it.
- Who may view historical versions.
- Which actions require a reason or second-person approval.

## 8. Acceptance criteria
- Cross-institution access is denied for every resource type.
- Viewers cannot mutate data through direct API calls.
- Users cannot grant themselves higher privileges.
- Inviting users cannot grant a role above the inviter's authority.
- Suspended memberships lose access within the defined revocation window.
- Exports, files, search endpoints, and background jobs enforce the same scope as ordinary API reads.
