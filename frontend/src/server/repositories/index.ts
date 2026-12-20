/**
 * Server-side repository layer boundary (CP-28 / CP-30).
 * Services and route handlers use these typed repositories instead of raw persistence logic.
 */

export {
  DEMO_ACTOR_ID,
  DEMO_INSTITUTION_ID,
  type CreateWorkspaceRecordInput,
  type UpdateWorkspaceRecordInput,
  type WorkspaceListFilter,
  type WorkspaceRepository,
  type WorkspaceWithVersion,
} from "./workspace-repository.types.ts";

export {
  PersistenceWorkspaceRepository,
  createWorkspaceRepository,
} from "./workspace.repository.ts";

export {
  DEFAULT_AUTOSAVE_POLICY,
  WorkspaceVersioningManager,
  type SaveDraftInput,
  type SaveDraftResult,
} from "./workspace-versioning.ts";
