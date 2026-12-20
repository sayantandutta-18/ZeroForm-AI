"use server";

import { revalidatePath } from "next/cache";
import { getPublicEnv } from "@/lib/env.public";
import type { FieldErrors } from "@/lib/form-validation";
import { mapValidationDetailsToFieldErrors } from "@/lib/form-validation";
import {
  buildWorkspaceCreationRedirectHref,
  type WorkspaceInputMode,
} from "@/lib/workspace-creation";
import { createWorkspaceRequestSchema, validateWithSchema } from "@/schemas";
import { createServerServices, ServiceError } from "@/server/services";
import type { WorkflowKind } from "@/types";

export interface CreateWorkspaceActionInput {
  workflowKind: WorkflowKind;
  title: string;
  description?: string;
  inputMode: WorkspaceInputMode;
}

export type CreateWorkspaceActionResult =
  | {
      ok: true;
      workspaceId: string;
      redirectHref: string;
    }
  | {
      ok: false;
      formError: string;
      fieldErrors: FieldErrors;
    };

export async function createWorkspaceAction(
  rawInput: CreateWorkspaceActionInput
): Promise<CreateWorkspaceActionResult> {
  const publicEnv = getPublicEnv();
  const loadDemoSeed = rawInput.inputMode === "sample";
  const normalizedDescription =
    rawInput.description && rawInput.description.trim() !== ""
      ? rawInput.description.trim()
      : undefined;

  const validated = validateWithSchema(createWorkspaceRequestSchema, {
    workflowKind: rawInput.workflowKind,
    title: rawInput.title,
    description: normalizedDescription,
    loadDemoSeed,
  });

  if (!validated.ok) {
    return {
      ok: false,
      formError: validated.message,
      fieldErrors: mapValidationDetailsToFieldErrors(validated.details),
    };
  }

  try {
    const services = createServerServices();
    const created = await services.workspaces.createWorkspace(
      {
        principal: {
          isAuthenticated: false,
          isDemoMode: publicEnv.demoMode,
        },
        requestId: `action-create-${Date.now()}`,
      },
      validated.data
    );

    revalidatePath("/workspace");

    return {
      ok: true,
      workspaceId: created.workspace.id,
      redirectHref: buildWorkspaceCreationRedirectHref(
        created.workspace.workflowKind,
        created.workspace.id,
        rawInput.inputMode
      ),
    };
  } catch (error) {
    if (error instanceof ServiceError) {
      return {
        ok: false,
        formError: error.message,
        fieldErrors: mapValidationDetailsToFieldErrors(error.details ?? []),
      };
    }
    return {
      ok: false,
      formError: "Unable to create workspace right now. Please retry.",
      fieldErrors: {},
    };
  }
}
