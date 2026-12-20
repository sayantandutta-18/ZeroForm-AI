-- CP-26: Database indexes, domain check constraints, and ownership integrity keys (PostgreSQL / Supabase)
-- Ensures common workspace/audit reads are indexed and invalid statuses or cross-tenant links fail at DB level.

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Indexes for Owner, Workflow Type, Updated Timestamp & Foreign Keys
-- ---------------------------------------------------------------------------

CREATE INDEX IF NOT EXISTS idx_memberships_user_id
  ON memberships (user_id);

CREATE INDEX IF NOT EXISTS idx_memberships_institution_role
  ON memberships (institution_id, role, status);

CREATE INDEX IF NOT EXISTS idx_workspaces_owner_updated
  ON workspaces (owner_user_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_workspaces_institution_status_updated
  ON workspaces (institution_id, status, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_workspaces_institution_workflow_updated
  ON workspaces (institution_id, workflow_kind, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_workspaces_demo_updated
  ON workspaces (is_demo, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_workspace_versions_workspace_version
  ON workspace_versions (workspace_id, version_number DESC);

CREATE INDEX IF NOT EXISTS idx_import_batches_workspace_created
  ON import_batches (workspace_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_extraction_records_batch_review
  ON extraction_records (import_batch_id, review_status);

CREATE INDEX IF NOT EXISTS idx_extraction_records_workspace
  ON extraction_records (workspace_id);

CREATE INDEX IF NOT EXISTS idx_constraint_rules_workspace_enabled
  ON constraint_rules (workspace_id, is_enabled, confirmation_status);

CREATE INDEX IF NOT EXISTS idx_approval_records_workspace_version
  ON approval_records (workspace_id, version_number, decided_at DESC);

CREATE INDEX IF NOT EXISTS idx_audit_events_institution_created
  ON audit_events (institution_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_audit_events_workspace_created
  ON audit_events (workspace_id, created_at DESC);

-- ---------------------------------------------------------------------------
-- 2. Composite Keys & Cross-Table Ownership Integrity Constraints
-- ---------------------------------------------------------------------------

ALTER TABLE import_batches
  DROP CONSTRAINT IF EXISTS import_batches_id_workspace_unique,
  ADD CONSTRAINT import_batches_id_workspace_unique UNIQUE (id, workspace_id);

ALTER TABLE workspaces
  DROP CONSTRAINT IF EXISTS workspaces_owner_membership_fk,
  ADD CONSTRAINT workspaces_owner_membership_fk
    FOREIGN KEY (institution_id, owner_user_id)
    REFERENCES memberships (institution_id, user_id)
    ON DELETE RESTRICT;

ALTER TABLE extraction_records
  DROP CONSTRAINT IF EXISTS extraction_records_batch_workspace_fk,
  ADD CONSTRAINT extraction_records_batch_workspace_fk
    FOREIGN KEY (import_batch_id, workspace_id)
    REFERENCES import_batches (id, workspace_id)
    ON DELETE CASCADE;

-- ---------------------------------------------------------------------------
-- 3. Domain Enumeration, Lifecycle & Bounds Check Constraints
-- ---------------------------------------------------------------------------

ALTER TABLE users
  DROP CONSTRAINT IF EXISTS users_status_check,
  ADD CONSTRAINT users_status_check
    CHECK (status IN ('active', 'invited', 'suspended'));

ALTER TABLE memberships
  DROP CONSTRAINT IF EXISTS memberships_role_check,
  ADD CONSTRAINT memberships_role_check
    CHECK (role IN ('owner', 'admin', 'scheduler', 'reviewer', 'viewer', 'auditor', 'demo_user')),
  DROP CONSTRAINT IF EXISTS memberships_status_check,
  ADD CONSTRAINT memberships_status_check
    CHECK (status IN ('active', 'invited', 'suspended'));

ALTER TABLE workspaces
  DROP CONSTRAINT IF EXISTS workspaces_workflow_kind_check,
  ADD CONSTRAINT workspaces_workflow_kind_check
    CHECK (workflow_kind IN ('course-planner', 'student-arrangement', 'exam-seating', 'teacher-schedule')),
  DROP CONSTRAINT IF EXISTS workspaces_status_check,
  ADD CONSTRAINT workspaces_status_check
    CHECK (status IN (
      'DRAFT', 'IMPORTING', 'NEEDS_REVIEW', 'READY_TO_SOLVE', 'SOLVING',
      'GENERATED', 'EDITING', 'VALIDATED', 'PENDING_APPROVAL', 'PUBLISHED',
      'ARCHIVED', 'IMPORT_FAILED', 'SOLVER_FAILED', 'VALIDATION_FAILED'
    )),
  DROP CONSTRAINT IF EXISTS workspaces_version_bounds_check,
  ADD CONSTRAINT workspaces_version_bounds_check
    CHECK (
      current_version >= 1
      AND (published_version IS NULL OR (published_version >= 1 AND published_version <= current_version))
    );

ALTER TABLE workspace_versions
  DROP CONSTRAINT IF EXISTS workspace_versions_state_check,
  ADD CONSTRAINT workspace_versions_state_check
    CHECK (lifecycle_state IN (
      'DRAFT', 'IMPORTING', 'NEEDS_REVIEW', 'READY_TO_SOLVE', 'SOLVING',
      'GENERATED', 'EDITING', 'VALIDATED', 'PENDING_APPROVAL', 'PUBLISHED',
      'ARCHIVED', 'IMPORT_FAILED', 'SOLVER_FAILED', 'VALIDATION_FAILED'
    )),
  DROP CONSTRAINT IF EXISTS workspace_versions_number_check,
  ADD CONSTRAINT workspace_versions_number_check
    CHECK (version_number >= 1);

ALTER TABLE import_batches
  DROP CONSTRAINT IF EXISTS import_batches_source_kind_check,
  ADD CONSTRAINT import_batches_source_kind_check
    CHECK (source_kind IN ('csv', 'manual', 'seed', 'pdf', 'image')),
  DROP CONSTRAINT IF EXISTS import_batches_status_check,
  ADD CONSTRAINT import_batches_status_check
    CHECK (status IN ('pending', 'processing', 'needs_review', 'confirmed', 'failed')),
  DROP CONSTRAINT IF EXISTS import_batches_counts_check,
  ADD CONSTRAINT import_batches_counts_check
    CHECK (byte_size >= 0 AND row_count >= 0 AND error_count >= 0);

ALTER TABLE extraction_records
  DROP CONSTRAINT IF EXISTS extraction_records_confidence_check,
  ADD CONSTRAINT extraction_records_confidence_check
    CHECK (confidence >= 0 AND confidence <= 1),
  DROP CONSTRAINT IF EXISTS extraction_records_review_status_check,
  ADD CONSTRAINT extraction_records_review_status_check
    CHECK (review_status IN ('pending', 'confirmed', 'corrected', 'rejected'));

ALTER TABLE input_datasets
  DROP CONSTRAINT IF EXISTS input_datasets_workflow_kind_check,
  ADD CONSTRAINT input_datasets_workflow_kind_check
    CHECK (workflow_kind IN ('course-planner', 'student-arrangement', 'exam-seating', 'teacher-schedule')),
  DROP CONSTRAINT IF EXISTS input_datasets_version_check,
  ADD CONSTRAINT input_datasets_version_check
    CHECK (version_number >= 1);

ALTER TABLE constraint_rules
  DROP CONSTRAINT IF EXISTS constraint_rules_workflow_kind_check,
  ADD CONSTRAINT constraint_rules_workflow_kind_check
    CHECK (workflow_kind IN ('course-planner', 'student-arrangement', 'exam-seating', 'teacher-schedule')),
  DROP CONSTRAINT IF EXISTS constraint_rules_severity_check,
  ADD CONSTRAINT constraint_rules_severity_check
    CHECK (severity IN ('hard', 'soft')),
  DROP CONSTRAINT IF EXISTS constraint_rules_source_type_check,
  ADD CONSTRAINT constraint_rules_source_type_check
    CHECK (source_type IN ('manual', 'ai_interpreted', 'template')),
  DROP CONSTRAINT IF EXISTS constraint_rules_confirmation_check,
  ADD CONSTRAINT constraint_rules_confirmation_check
    CHECK (confirmation_status IN ('pending_confirmation', 'confirmed', 'rejected')),
  DROP CONSTRAINT IF EXISTS constraint_rules_confidence_check,
  ADD CONSTRAINT constraint_rules_confidence_check
    CHECK (confidence IS NULL OR (confidence >= 0 AND confidence <= 1));

ALTER TABLE generated_schedules
  DROP CONSTRAINT IF EXISTS generated_schedules_workflow_kind_check,
  ADD CONSTRAINT generated_schedules_workflow_kind_check
    CHECK (workflow_kind IN ('course-planner', 'student-arrangement', 'exam-seating', 'teacher-schedule')),
  DROP CONSTRAINT IF EXISTS generated_schedules_status_check,
  ADD CONSTRAINT generated_schedules_status_check
    CHECK (status IN ('completed', 'infeasible', 'timed_out', 'failed')),
  DROP CONSTRAINT IF EXISTS generated_schedules_version_check,
  ADD CONSTRAINT generated_schedules_version_check
    CHECK (version_number >= 1),
  DROP CONSTRAINT IF EXISTS generated_schedules_score_check,
  ADD CONSTRAINT generated_schedules_score_check
    CHECK (soft_score >= 0);

ALTER TABLE validation_reports
  DROP CONSTRAINT IF EXISTS validation_reports_version_check,
  ADD CONSTRAINT validation_reports_version_check
    CHECK (version_number >= 1),
  DROP CONSTRAINT IF EXISTS validation_reports_counts_check,
  ADD CONSTRAINT validation_reports_counts_check
    CHECK (hard_violation_count >= 0 AND soft_warning_count >= 0);

ALTER TABLE approval_records
  DROP CONSTRAINT IF EXISTS approval_records_version_check,
  ADD CONSTRAINT approval_records_version_check
    CHECK (version_number >= 1),
  DROP CONSTRAINT IF EXISTS approval_records_decision_check,
  ADD CONSTRAINT approval_records_decision_check
    CHECK (decision IN ('approved', 'rejected'));

INSERT INTO schema_migrations (version)
VALUES ('0002_indexes_and_constraints')
ON CONFLICT (version) DO NOTHING;

COMMIT;
