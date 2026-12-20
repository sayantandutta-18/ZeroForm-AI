-- CP-27: Row-Level Security (RLS) and authenticated tenant/owner access policies (PostgreSQL / Supabase)
-- Guarantees no private workspace is readable or mutable by another user or unauthenticated session.

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Session Identity Helper Functions (fail closed to NULL when unauthenticated)
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION zeroform_current_user_id()
RETURNS UUID
LANGUAGE sql
STABLE
AS $$
  SELECT COALESCE(
    NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid,
    NULLIF(current_setting('app.current_user_id', true), '')::uuid
  );
$$;

CREATE OR REPLACE FUNCTION zeroform_current_institution_id()
RETURNS UUID
LANGUAGE sql
STABLE
AS $$
  SELECT COALESCE(
    NULLIF(current_setting('request.jwt.claim.institution_id', true), '')::uuid,
    NULLIF(current_setting('app.current_institution_id', true), '')::uuid
  );
$$;

CREATE OR REPLACE FUNCTION zeroform_is_active_member(target_institution_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM memberships m
    WHERE m.institution_id = target_institution_id
      AND m.user_id = zeroform_current_user_id()
      AND m.status = 'active'
  );
$$;

CREATE OR REPLACE FUNCTION zeroform_can_read_workspace(target_workspace_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM workspaces w
    JOIN memberships m
      ON m.institution_id = w.institution_id
     AND m.user_id = zeroform_current_user_id()
     AND m.status = 'active'
    WHERE w.id = target_workspace_id
      AND (
        w.owner_user_id = zeroform_current_user_id()
        OR m.role IN ('owner', 'admin', 'auditor')
      )
  );
$$;

CREATE OR REPLACE FUNCTION zeroform_can_write_workspace(target_workspace_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM workspaces w
    JOIN memberships m
      ON m.institution_id = w.institution_id
     AND m.user_id = zeroform_current_user_id()
     AND m.status = 'active'
    WHERE w.id = target_workspace_id
      AND (
        w.owner_user_id = zeroform_current_user_id()
        OR m.role IN ('owner', 'admin')
      )
  );
$$;

-- ---------------------------------------------------------------------------
-- 2. Enable & Force Row-Level Security on All Domain Tables
-- ---------------------------------------------------------------------------

ALTER TABLE institutions ENABLE ROW LEVEL SECURITY;
ALTER TABLE institutions FORCE ROW LEVEL SECURITY;

ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE users FORCE ROW LEVEL SECURITY;

ALTER TABLE memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE memberships FORCE ROW LEVEL SECURITY;

ALTER TABLE workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE workspaces FORCE ROW LEVEL SECURITY;

ALTER TABLE workspace_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE workspace_versions FORCE ROW LEVEL SECURITY;

ALTER TABLE import_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE import_batches FORCE ROW LEVEL SECURITY;

ALTER TABLE extraction_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE extraction_records FORCE ROW LEVEL SECURITY;

ALTER TABLE input_datasets ENABLE ROW LEVEL SECURITY;
ALTER TABLE input_datasets FORCE ROW LEVEL SECURITY;

ALTER TABLE constraint_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE constraint_rules FORCE ROW LEVEL SECURITY;

ALTER TABLE generated_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE generated_schedules FORCE ROW LEVEL SECURITY;

ALTER TABLE validation_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE validation_reports FORCE ROW LEVEL SECURITY;

ALTER TABLE approval_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE approval_records FORCE ROW LEVEL SECURITY;

ALTER TABLE audit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_events FORCE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------------
-- 3. Tenancy & User Policies
-- ---------------------------------------------------------------------------

DROP POLICY IF EXISTS institutions_member_select ON institutions;
CREATE POLICY institutions_member_select ON institutions
  FOR SELECT
  USING (zeroform_is_active_member(id));

DROP POLICY IF EXISTS users_self_select ON users;
CREATE POLICY users_self_select ON users
  FOR SELECT
  USING (id = zeroform_current_user_id());

DROP POLICY IF EXISTS memberships_self_or_admin_select ON memberships;
CREATE POLICY memberships_self_or_admin_select ON memberships
  FOR SELECT
  USING (
    user_id = zeroform_current_user_id()
    OR EXISTS (
      SELECT 1
      FROM memberships admin_m
      WHERE admin_m.institution_id = memberships.institution_id
        AND admin_m.user_id = zeroform_current_user_id()
        AND admin_m.status = 'active'
        AND admin_m.role IN ('owner', 'admin')
    )
  );

-- ---------------------------------------------------------------------------
-- 4. Workspace Policies (Owner + Verified Institution Membership)
-- ---------------------------------------------------------------------------

DROP POLICY IF EXISTS workspaces_owner_select ON workspaces;
CREATE POLICY workspaces_owner_select ON workspaces
  FOR SELECT
  USING (
    zeroform_current_user_id() IS NOT NULL
    AND zeroform_is_active_member(institution_id)
    AND (
      owner_user_id = zeroform_current_user_id()
      OR EXISTS (
        SELECT 1
        FROM memberships m
        WHERE m.institution_id = workspaces.institution_id
          AND m.user_id = zeroform_current_user_id()
          AND m.status = 'active'
          AND m.role IN ('owner', 'admin', 'auditor')
      )
    )
  );

DROP POLICY IF EXISTS workspaces_owner_insert ON workspaces;
CREATE POLICY workspaces_owner_insert ON workspaces
  FOR INSERT
  WITH CHECK (
    zeroform_current_user_id() IS NOT NULL
    AND owner_user_id = zeroform_current_user_id()
    AND zeroform_is_active_member(institution_id)
  );

DROP POLICY IF EXISTS workspaces_owner_update ON workspaces;
CREATE POLICY workspaces_owner_update ON workspaces
  FOR UPDATE
  USING (
    zeroform_current_user_id() IS NOT NULL
    AND zeroform_can_write_workspace(id)
  )
  WITH CHECK (
    zeroform_current_user_id() IS NOT NULL
    AND zeroform_is_active_member(institution_id)
  );

DROP POLICY IF EXISTS workspaces_owner_delete ON workspaces;
CREATE POLICY workspaces_owner_delete ON workspaces
  FOR DELETE
  USING (
    zeroform_current_user_id() IS NOT NULL
    AND zeroform_can_write_workspace(id)
    AND status <> 'PUBLISHED'
    AND published_version IS NULL
  );

-- ---------------------------------------------------------------------------
-- 5. Child Table Policies Scoped Through Parent Workspace Ownership
-- ---------------------------------------------------------------------------

DROP POLICY IF EXISTS workspace_versions_select ON workspace_versions;
CREATE POLICY workspace_versions_select ON workspace_versions
  FOR SELECT USING (zeroform_can_read_workspace(workspace_id));
DROP POLICY IF EXISTS workspace_versions_insert ON workspace_versions;
CREATE POLICY workspace_versions_insert ON workspace_versions
  FOR INSERT WITH CHECK (zeroform_can_write_workspace(workspace_id));

DROP POLICY IF EXISTS import_batches_select ON import_batches;
CREATE POLICY import_batches_select ON import_batches
  FOR SELECT USING (zeroform_can_read_workspace(workspace_id));
DROP POLICY IF EXISTS import_batches_write ON import_batches;
CREATE POLICY import_batches_write ON import_batches
  FOR ALL USING (zeroform_can_write_workspace(workspace_id))
  WITH CHECK (zeroform_can_write_workspace(workspace_id));

DROP POLICY IF EXISTS extraction_records_select ON extraction_records;
CREATE POLICY extraction_records_select ON extraction_records
  FOR SELECT USING (zeroform_can_read_workspace(workspace_id));
DROP POLICY IF EXISTS extraction_records_write ON extraction_records;
CREATE POLICY extraction_records_write ON extraction_records
  FOR ALL USING (zeroform_can_write_workspace(workspace_id))
  WITH CHECK (zeroform_can_write_workspace(workspace_id));

DROP POLICY IF EXISTS input_datasets_select ON input_datasets;
CREATE POLICY input_datasets_select ON input_datasets
  FOR SELECT USING (zeroform_can_read_workspace(workspace_id));
DROP POLICY IF EXISTS input_datasets_write ON input_datasets;
CREATE POLICY input_datasets_write ON input_datasets
  FOR ALL USING (zeroform_can_write_workspace(workspace_id))
  WITH CHECK (zeroform_can_write_workspace(workspace_id));

DROP POLICY IF EXISTS constraint_rules_select ON constraint_rules;
CREATE POLICY constraint_rules_select ON constraint_rules
  FOR SELECT USING (zeroform_can_read_workspace(workspace_id));
DROP POLICY IF EXISTS constraint_rules_write ON constraint_rules;
CREATE POLICY constraint_rules_write ON constraint_rules
  FOR ALL USING (zeroform_can_write_workspace(workspace_id))
  WITH CHECK (zeroform_can_write_workspace(workspace_id));

DROP POLICY IF EXISTS generated_schedules_select ON generated_schedules;
CREATE POLICY generated_schedules_select ON generated_schedules
  FOR SELECT USING (zeroform_can_read_workspace(workspace_id));
DROP POLICY IF EXISTS generated_schedules_write ON generated_schedules;
CREATE POLICY generated_schedules_write ON generated_schedules
  FOR ALL USING (zeroform_can_write_workspace(workspace_id))
  WITH CHECK (zeroform_can_write_workspace(workspace_id));

DROP POLICY IF EXISTS validation_reports_select ON validation_reports;
CREATE POLICY validation_reports_select ON validation_reports
  FOR SELECT USING (zeroform_can_read_workspace(workspace_id));
DROP POLICY IF EXISTS validation_reports_write ON validation_reports;
CREATE POLICY validation_reports_write ON validation_reports
  FOR ALL USING (zeroform_can_write_workspace(workspace_id))
  WITH CHECK (zeroform_can_write_workspace(workspace_id));

DROP POLICY IF EXISTS approval_records_select ON approval_records;
CREATE POLICY approval_records_select ON approval_records
  FOR SELECT USING (zeroform_can_read_workspace(workspace_id));
DROP POLICY IF EXISTS approval_records_insert ON approval_records;
CREATE POLICY approval_records_insert ON approval_records
  FOR INSERT WITH CHECK (zeroform_can_write_workspace(workspace_id));

-- ---------------------------------------------------------------------------
-- 6. Audit Events (Append-Only; No UPDATE or DELETE Policies)
-- ---------------------------------------------------------------------------

DROP POLICY IF EXISTS audit_events_select ON audit_events;
CREATE POLICY audit_events_select ON audit_events
  FOR SELECT
  USING (
    zeroform_current_user_id() IS NOT NULL
    AND zeroform_is_active_member(institution_id)
    AND (
      actor_id = zeroform_current_user_id()
      OR (workspace_id IS NOT NULL AND zeroform_can_read_workspace(workspace_id))
      OR EXISTS (
        SELECT 1
        FROM memberships m
        WHERE m.institution_id = audit_events.institution_id
          AND m.user_id = zeroform_current_user_id()
          AND m.status = 'active'
          AND m.role IN ('owner', 'admin', 'auditor')
      )
    )
  );

DROP POLICY IF EXISTS audit_events_insert ON audit_events;
CREATE POLICY audit_events_insert ON audit_events
  FOR INSERT
  WITH CHECK (
    zeroform_current_user_id() IS NOT NULL
    AND actor_id = zeroform_current_user_id()
    AND zeroform_is_active_member(institution_id)
  );

INSERT INTO schema_migrations (version)
VALUES ('0003_rls_and_access_policies')
ON CONFLICT (version) DO NOTHING;

COMMIT;
