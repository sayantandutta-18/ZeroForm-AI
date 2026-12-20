import type {
  ConstraintConfirmationStatus,
  ConstraintRule,
  CoursePlacement,
  CoursePlannerInputPayload,
  GeneratedSchedule,
  PlanLifecycleState,
  RoomResource,
  TimeSlot,
  ValidationReport,
} from "../types/index.ts";

export interface ApiEnvelope<TData> {
  data?: TData;
  error?: {
    code?: string;
    message?: string;
  };
}

export interface CbcsTimetableRow {
  assignmentId: string;
  courseId: string;
  courseCode: string;
  courseTitle: string;
  section: string;
  roomId: string;
  roomLabel: string;
  slotId: string;
  slotLabel: string;
  enrolledCount: number;
  isLocked: boolean;
  hasClash: boolean;
}

export function buildCbcsTimetableRows(
  inputPayload: CoursePlannerInputPayload | null,
  placements: readonly CoursePlacement[]
): CbcsTimetableRow[] {
  const courseMap = new Map((inputPayload?.courses ?? []).map((c) => [c.id, c]));
  const roomMap = new Map<string, RoomResource>((inputPayload?.rooms ?? []).map((r) => [r.id, r]));
  const slotMap = new Map<string, TimeSlot>((inputPayload?.timeSlots ?? []).map((s) => [s.id, s]));

  const roomSlotCounts = new Map<string, number>();
  for (const placement of placements) {
    const key = `${placement.roomId}::${placement.slotId}`;
    roomSlotCounts.set(key, (roomSlotCounts.get(key) ?? 0) + 1);
  }

  return placements.map((placement) => {
    const course = courseMap.get(placement.courseId);
    const room = roomMap.get(placement.roomId);
    const slot = slotMap.get(placement.slotId);
    const key = `${placement.roomId}::${placement.slotId}`;

    return {
      assignmentId: placement.assignmentId,
      courseId: placement.courseId,
      courseCode: placement.courseCode,
      courseTitle: course?.title ?? placement.courseCode,
      section: placement.section,
      roomId: placement.roomId,
      roomLabel: room ? `${room.code} (${room.capacity})` : placement.roomId.slice(0, 8),
      slotId: placement.slotId,
      slotLabel: slot
        ? `${slot.day} ${slot.startTime}–${slot.endTime}`
        : placement.slotId.slice(0, 8),
      enrolledCount: placement.enrolledCount,
      isLocked: placement.isLocked,
      hasClash: (roomSlotCounts.get(key) ?? 0) > 1,
    };
  });
}

export function countCbcsPlacementClashes(placements: readonly CoursePlacement[]): number {
  const roomSlotCounts = new Map<string, number>();
  for (const placement of placements) {
    const key = `${placement.roomId}::${placement.slotId}`;
    roomSlotCounts.set(key, (roomSlotCounts.get(key) ?? 0) + 1);
  }
  let clashes = 0;
  for (const count of roomSlotCounts.values()) {
    if (count > 1) {
      clashes += count;
    }
  }
  return clashes;
}

async function postJson<TData>(
  url: string,
  payload: unknown
): Promise<{ ok: true; data: TData } | { ok: false; message: string }> {
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const body = (await response.json()) as ApiEnvelope<TData>;
    if (!response.ok || !body.data || body.error) {
      return {
        ok: false,
        message: body.error?.message ?? `Request failed with status ${response.status}.`,
      };
    }
    return { ok: true, data: body.data };
  } catch {
    return {
      ok: false,
      message: "Network error while contacting workspace API. Please retry.",
    };
  }
}

export interface ValidateApiResult {
  workspaceId: string;
  workspaceVersion: number;
  status: PlanLifecycleState;
  report: ValidationReport;
}

export interface GenerateApiResult {
  workspaceId: string;
  workspaceVersion: number;
  status: PlanLifecycleState;
  schedule: GeneratedSchedule;
  validationReport: ValidationReport | null;
  warnings: readonly string[];
}

export interface InterpretApiResult {
  workspaceId: string;
  workspaceVersion: number;
  interpretationStatus: "proposed" | "ambiguous" | "unsupported";
  proposedConstraints: readonly ConstraintRule[];
  clarificationPrompt?: string;
  unsupportedReason?: string;
}

export interface ConfirmApiResult {
  workspaceId: string;
  workspaceVersion: number;
  constraints: readonly ConstraintRule[];
}

export function runCbcsValidationApi(workspaceId: string, expectedVersion: number) {
  return postJson<ValidateApiResult>(`/api/v1/workspaces/${workspaceId}/validate`, {
    expectedVersion,
  });
}

export function runCbcsGenerationApi(workspaceId: string, expectedVersion: number) {
  return postJson<GenerateApiResult>(`/api/v1/workspaces/${workspaceId}/generate`, {
    expectedVersion,
    preserveLockedAssignments: true,
    maxIterations: 10000,
    timeoutMs: 5000,
  });
}

export function interpretCbcsConstraintApi(
  workspaceId: string,
  expectedVersion: number,
  instruction: string
) {
  return postJson<InterpretApiResult>(`/api/v1/workspaces/${workspaceId}/constraints/interpret`, {
    expectedVersion,
    instruction,
  });
}

export function confirmCbcsConstraintApi(
  workspaceId: string,
  expectedVersion: number,
  constraintId: string,
  confirmationStatus: Exclude<ConstraintConfirmationStatus, "pending_confirmation">
) {
  return postJson<ConfirmApiResult>(`/api/v1/workspaces/${workspaceId}/constraints/confirm`, {
    expectedVersion,
    constraintId,
    confirmationStatus,
    isEnabled: confirmationStatus === "confirmed",
  });
}

export async function saveCbcsTitleApi(
  workspaceId: string,
  expectedVersion: number,
  title: string
): Promise<{ ok: true; currentVersion: number; title: string } | { ok: false; message: string }> {
  try {
    const response = await fetch(`/api/v1/workspaces/${workspaceId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        expectedVersion,
        reason: "manual_save",
        title,
        changeSummary: "Updated CBCS workspace title",
      }),
    });
    const body = (await response.json()) as ApiEnvelope<{
      workspace: { currentVersion: number; title: string };
    }>;
    if (!response.ok || !body.data || body.error) {
      return {
        ok: false,
        message: body.error?.message ?? `Save failed with status ${response.status}.`,
      };
    }
    return {
      ok: true,
      currentVersion: body.data.workspace.currentVersion,
      title: body.data.workspace.title,
    };
  } catch {
    return {
      ok: false,
      message: "Network error while saving workspace draft.",
    };
  }
}

export function buildCbcsExportDownloadUrl(
  workspaceId: string,
  expectedVersion: number,
  format: "csv" | "ics" | "print"
): string {
  return `/api/v1/workspaces/${workspaceId}/exports?format=${format}&expectedVersion=${expectedVersion}&download=true`;
}

export const runWorkspaceValidationApi = runCbcsValidationApi;
export const runWorkspaceGenerationApi = runCbcsGenerationApi;
export const interpretWorkspaceConstraintApi = interpretCbcsConstraintApi;
export const confirmWorkspaceConstraintApi = confirmCbcsConstraintApi;
export const saveWorkspaceTitleApi = saveCbcsTitleApi;
export const buildWorkspaceExportDownloadUrl = buildCbcsExportDownloadUrl;
