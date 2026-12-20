/**
 * Persistence access policy guard (CP-27).
 * Enforces owner, tenant, and authentication invariants before adapter operations in authenticated mode,
 * and prevents demo callers from reading non-demo private workspaces.
 */

import type { MembershipRole, Uuid, Workspace } from "@/types";

export type WorkspaceAccessAction = "read" | "write" | "delete";

export interface AccessPrincipal {
  isAuthenticated: boolean;
  isDemoMode: boolean;
  userId?: Uuid;
  institutionId?: Uuid;
  role?: MembershipRole;
}

export class AccessControlError extends Error {
  readonly code: "UNAUTHENTICATED" | "FORBIDDEN";
  readonly statusCode: number;

  constructor(code: "UNAUTHENTICATED" | "FORBIDDEN", statusCode: number, message: string) {
    super(message);
    this.name = "AccessControlError";
    this.code = code;
    this.statusCode = statusCode;
  }
}

export function assertCanCreateWorkspace(
  principal: AccessPrincipal,
  isDemoRequested?: boolean
): void {
  if (principal.isDemoMode && !principal.isAuthenticated) {
    return;
  }

  if (!principal.isAuthenticated || !principal.userId || !principal.institutionId) {
    throw new AccessControlError(
      "UNAUTHENTICATED",
      401,
      "Authentication is required to create a workspace."
    );
  }

  if (principal.role === "demo_user" && isDemoRequested === false) {
    throw new AccessControlError(
      "FORBIDDEN",
      403,
      "Demo accounts can create only synthetic demo workspaces."
    );
  }

  if (
    principal.role === "viewer" ||
    principal.role === "auditor" ||
    principal.role === "reviewer"
  ) {
    throw new AccessControlError(
      "FORBIDDEN",
      403,
      `Role "${principal.role}" does not have permission to create workspaces.`
    );
  }
}

export function assertWorkspaceAccess(
  principal: AccessPrincipal,
  workspace: Pick<Workspace, "id" | "institutionId" | "ownerUserId" | "isDemo">,
  action: WorkspaceAccessAction
): void {
  if (principal.isDemoMode && !principal.isAuthenticated) {
    if (!workspace.isDemo) {
      throw new AccessControlError(
        "UNAUTHENTICATED",
        401,
        "Authentication is required to access private workspaces."
      );
    }
    return;
  }

  if (!principal.isAuthenticated || !principal.userId || !principal.institutionId) {
    throw new AccessControlError(
      "UNAUTHENTICATED",
      401,
      "Authentication is required to access this workspace."
    );
  }

  if (principal.institutionId !== workspace.institutionId) {
    throw new AccessControlError("FORBIDDEN", 403, "Workspace belongs to a different institution.");
  }

  if (principal.role === "demo_user" && !workspace.isDemo) {
    throw new AccessControlError(
      "FORBIDDEN",
      403,
      "Demo accounts can access only synthetic demo workspaces."
    );
  }

  const isOwner = principal.userId === workspace.ownerUserId;
  const isInstitutionAdmin = principal.role === "owner" || principal.role === "admin";
  const isInstitutionAuditor = principal.role === "auditor";
  const isReadOnlyRole =
    principal.role === "viewer" || principal.role === "auditor" || principal.role === "reviewer";

  if (action === "read") {
    if (!isOwner && !isInstitutionAdmin && !isInstitutionAuditor) {
      throw new AccessControlError(
        "FORBIDDEN",
        403,
        "You do not have permission to view another user's private workspace."
      );
    }
    return;
  }

  if (isReadOnlyRole && !isInstitutionAdmin) {
    throw new AccessControlError(
      "FORBIDDEN",
      403,
      `Role "${principal.role}" has read-only workspace permissions.`
    );
  }

  if (!isOwner && !isInstitutionAdmin) {
    throw new AccessControlError(
      "FORBIDDEN",
      403,
      "You do not have permission to modify another user's private workspace."
    );
  }
}
