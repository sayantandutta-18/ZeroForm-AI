import { WORKFLOW_MODULES } from "../features/index.ts";
import type { PlanLifecycleState, WorkflowKind, WorkspaceSummary } from "../types/index.ts";

export type DataOriginState = "sample" | "saved" | "unsaved";
export type DashboardViewMode = "first-time" | "populated" | "empty";

export interface DashboardWorkspaceItem {
  id: string;
  title: string;
  workflowKind: WorkflowKind;
  workflowTitle: string;
  href: string;
  status: PlanLifecycleState;
  currentVersion: number;
  publishedVersion: number | null;
  dataState: DataOriginState;
  updatedAtLabel: string;
}

export interface DashboardViewModel {
  mode: DashboardViewMode;
  items: DashboardWorkspaceItem[];
  savedCount: number;
  sampleCount: number;
  unsavedCount: number;
  hasAnySaved: boolean;
}

const WORKFLOW_LOOKUP = new Map(WORKFLOW_MODULES.map((item) => [item.id, item]));

export const SAMPLE_WORKSPACES: readonly DashboardWorkspaceItem[] = [
  {
    id: "sample-cbcs-2026",
    title: "Fall 2026 CSE CBCS Course Plan (Sample)",
    workflowKind: "course-planner",
    workflowTitle: "CBCS Course Planner",
    href: "/workspace/course-planner?sample=1",
    status: "GENERATED",
    currentVersion: 1,
    publishedVersion: null,
    dataState: "sample",
    updatedAtLabel: "Synthetic seed",
  },
  {
    id: "sample-teams-2026",
    title: "Capstone Project Team Roster (Sample)",
    workflowKind: "student-arrangement",
    workflowTitle: "Student Arrangement",
    href: "/workspace/student-arrangement?sample=1",
    status: "VALIDATED",
    currentVersion: 2,
    publishedVersion: null,
    dataState: "sample",
    updatedAtLabel: "Synthetic seed",
  },
  {
    id: "sample-exam-2026",
    title: "Mid-Semester Hall Seating Block C (Sample)",
    workflowKind: "exam-seating",
    workflowTitle: "Exam Seating Arrangement",
    href: "/workspace/exam-seating?sample=1",
    status: "NEEDS_REVIEW",
    currentVersion: 1,
    publishedVersion: null,
    dataState: "sample",
    updatedAtLabel: "Synthetic seed",
  },
  {
    id: "sample-teacher-2026",
    title: "Department Faculty Weekly Timetable (Sample)",
    workflowKind: "teacher-schedule",
    workflowTitle: "Teacher Class Schedule",
    href: "/workspace/teacher-schedule?sample=1",
    status: "DRAFT",
    currentVersion: 1,
    publishedVersion: null,
    dataState: "unsaved",
    updatedAtLabel: "Local unsaved draft",
  },
] as const;

export function getDataStateMeta(dataState: DataOriginState): {
  label: string;
  description: string;
  variant: "success" | "info" | "warning";
} {
  if (dataState === "saved") {
    return {
      label: "Saved",
      description: "Persisted in workspace repository",
      variant: "success",
    };
  }
  if (dataState === "unsaved") {
    return {
      label: "Unsaved",
      description: "Local draft not yet saved to repository",
      variant: "warning",
    };
  }
  return {
    label: "Sample",
    description: "Synthetic demo dataset",
    variant: "info",
  };
}

export function getLifecycleBadgeVariant(
  status: PlanLifecycleState
): "neutral" | "accent" | "success" | "warning" | "danger" | "info" {
  if (status === "VALIDATED" || status === "PUBLISHED") {
    return "success";
  }
  if (status === "NEEDS_REVIEW" || status === "PENDING_APPROVAL" || status === "EDITING") {
    return "warning";
  }
  if (status === "IMPORT_FAILED" || status === "SOLVER_FAILED" || status === "VALIDATION_FAILED") {
    return "danger";
  }
  if (status === "IMPORTING" || status === "SOLVING" || status === "READY_TO_SOLVE") {
    return "info";
  }
  if (status === "GENERATED") {
    return "accent";
  }
  return "neutral";
}

function mapSummaryToDashboardItem(summary: WorkspaceSummary): DashboardWorkspaceItem {
  const workflow = WORKFLOW_LOOKUP.get(summary.workflowKind);
  const baseHref = workflow?.href ?? "/workspace";
  return {
    id: summary.id,
    title: summary.title,
    workflowKind: summary.workflowKind,
    workflowTitle: workflow?.title ?? summary.workflowKind,
    href: `${baseHref}?workspaceId=${encodeURIComponent(summary.id)}`,
    status: summary.status,
    currentVersion: summary.currentVersion,
    publishedVersion: summary.publishedVersion,
    dataState: summary.isDemo ? "sample" : "saved",
    updatedAtLabel: summary.updatedAt.slice(0, 10),
  };
}

export function buildDashboardViewModel(
  persistedWorkspaces: readonly WorkspaceSummary[],
  requestedMode?: string
): DashboardViewModel {
  const mappedPersisted = persistedWorkspaces.map(mapSummaryToDashboardItem);

  if (requestedMode === "empty") {
    return {
      mode: "empty",
      items: [],
      savedCount: 0,
      sampleCount: 0,
      unsavedCount: 0,
      hasAnySaved: false,
    };
  }

  if (requestedMode === "populated") {
    const populatedItems: DashboardWorkspaceItem[] = [
      {
        id: "demo-saved-01",
        title: "Autumn 2026 B.Tech ECE Schedule",
        workflowKind: "course-planner",
        workflowTitle: "CBCS Course Planner",
        href: "/workspace/course-planner",
        status: "VALIDATED",
        currentVersion: 3,
        publishedVersion: 2,
        dataState: "saved",
        updatedAtLabel: "2026-12-20",
      },
      ...SAMPLE_WORKSPACES,
    ];
    const items = [...mappedPersisted, ...populatedItems];
    return summarizeDashboard("populated", items, mappedPersisted.length > 0);
  }

  if (mappedPersisted.length > 0) {
    return summarizeDashboard("populated", mappedPersisted, true);
  }

  return summarizeDashboard("first-time", [...SAMPLE_WORKSPACES], false);
}

function summarizeDashboard(
  mode: DashboardViewMode,
  items: DashboardWorkspaceItem[],
  hasPersisted: boolean
): DashboardViewModel {
  const savedCount = items.filter((item) => item.dataState === "saved").length;
  const sampleCount = items.filter((item) => item.dataState === "sample").length;
  const unsavedCount = items.filter((item) => item.dataState === "unsaved").length;
  return {
    mode,
    items,
    savedCount,
    sampleCount,
    unsavedCount,
    hasAnySaved: hasPersisted || savedCount > 0,
  };
}

export function filterDashboardItems(
  items: readonly DashboardWorkspaceItem[],
  workflowFilter: WorkflowKind | "all"
): DashboardWorkspaceItem[] {
  if (workflowFilter === "all") {
    return [...items];
  }
  return items.filter((item) => item.workflowKind === workflowFilter);
}
