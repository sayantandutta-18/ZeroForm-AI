# Database Design — PostgreSQL

## Why relational
Institutional planning depends on relationships, uniqueness and transactional integrity. PostgreSQL is the system of record. Use JSONB only for flexible extraction metadata, constraint parameters or version snapshots that do not replace normalized core entities.

## Core entities
| Entity | Important fields | Notes |
|---|---|---|
| Institution | id, name, slug, timezone, settings | Tenant root |
| User | id, email, password_hash/provider_id, status | Global identity |
| Membership | id, institution_id, user_id, status | Unique institution/user |
| RoleAssignment | membership_id, role, scope | Role/permission mapping |
| AcademicTerm | institution_id, name, start_date, end_date | Institution calendar |
| Department | institution_id, code, name | Optional organizational unit |
| WorkflowProject | institution_id, type, title, status, created_by | Common project container |
| ImportFile | project_id, object_key, file_type, size, status, checksum | Private object storage reference |
| ExtractionRecord | import_id, record_type, payload_json, confidence, source_ref, review_status | AI output remains reviewable |
| Course | institution_id, code, title, credits, department_id | Catalog entity |
| CourseOffering | term_id, course_id, section, capacity | Term-specific offering |
| FacultyProfile | membership_id, department_id, workload_policy | Faculty attributes |
| StudentProfile | membership_id, student_number, department_id, skills_json | Sensitive fields separated/restricted |
| Room | institution_id, code, capacity, capabilities_json | Physical resource |
| TimeSlot | institution_id, day, start_time, end_time | Time zone context from institution |
| Constraint | project_id, type, severity, parameters_json, source_text, confirmed_by | Typed and versioned |
| Plan | project_id, current_version, status | Plan lifecycle |
| PlanVersion | plan_id, version, snapshot_json, created_by, created_at | Immutable version snapshot |
| Assignment | plan_version_id, entity_type, entity_id, resource_id, slot_id, position_json | Allocation |
| Seat | room_id, label, row, column, is_blocked | Unique room/seat |
| Candidate | exam_id, candidate_number, cohort | Candidate identity |
| ValidationReport | plan_version_id, hard_results_json, soft_score, solver_version, created_at | Evidence for approval |
| Approval | plan_version_id, reviewer_id, decision, reason, decided_at | Human approval |
| AuditEvent | institution_id, actor_id, action, resource_type, resource_id, metadata_json | Append-only |
| Job | institution_id, type, status, attempts, progress, error_code | Durable async status |

## Relationships
```mermaid
erDiagram
  INSTITUTION ||--o{ MEMBERSHIP : has
  USER ||--o{ MEMBERSHIP : joins
  INSTITUTION ||--o{ ACADEMIC_TERM : defines
  INSTITUTION ||--o{ WORKFLOW_PROJECT : owns
  WORKFLOW_PROJECT ||--o{ IMPORT_FILE : receives
  IMPORT_FILE ||--o{ EXTRACTION_RECORD : produces
  WORKFLOW_PROJECT ||--o{ CONSTRAINT : configures
  WORKFLOW_PROJECT ||--o| PLAN : contains
  PLAN ||--o{ PLAN_VERSION : versions
  PLAN_VERSION ||--o{ ASSIGNMENT : contains
  PLAN_VERSION ||--o| VALIDATION_REPORT : validates
  PLAN_VERSION ||--o{ APPROVAL : reviewed_by
  INSTITUTION ||--o{ AUDIT_EVENT : records
```

## Critical constraints and indexes
- Unique `Membership(institution_id, user_id)`.
- Unique `Course(institution_id, code)` where institution policy requires it.
- Unique `Seat(room_id, label)`.
- Unique `Assignment(plan_version_id, resource_id, slot_id)` for resources that cannot be double-booked; model specialized constraints where this generic key is insufficient.
- Unique `Candidate(exam_id, candidate_number)`.
- Index all tenant foreign keys and common filters `(institution_id, status, updated_at)`.
- Index plan/version references and job status.
- Add partial unique indexes for active assignments where applicable.
- Use foreign keys with restrictive deletion for published/audited records.

## Transaction rules
- A move command checks plan version, locks/updates the draft and writes audit data in a transaction.
- Publishing checks current validation report matches the exact plan version and has all hard constraints passed.
- Seat allocation and timetable resource assignment use uniqueness constraints plus transaction-level validation.
- Never delete a published plan's historical versions through normal application paths.

## Migrations and backups
Use Prisma migrations reviewed in CI and applied as a controlled release step. Back up PostgreSQL automatically with point-in-time recovery where the provider supports it. Test restore procedures. Define retention with institution policy and applicable law. Do not run destructive migrations without explicit approval.

## Sensitive data
Store only necessary student/faculty attributes. Restrict sensitive fields in separate tables or narrowly scoped access paths. Encrypt transport and provider-managed storage; evaluate field-level encryption for especially sensitive data. Define deletion/anonymization and audit retention before production.
