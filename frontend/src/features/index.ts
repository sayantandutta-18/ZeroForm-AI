import type { WorkflowKind, WorkflowModuleDescriptor } from "@/types";

/**
 * Feature module registry boundary (CP-07 / CP-10).
 * Feature modules may depend on `@/components`, `@/schemas`, `@/types`, and `@/lib/env.public`,
 * never directly on `@/server/*` or `@/lib/env.server`.
 */
export const WORKFLOW_MODULES: readonly WorkflowModuleDescriptor[] = [
  {
    id: "course-planner",
    title: "CBCS Course Planner",
    shortTitle: "Course Planner",
    routeSlug: "course-planner",
    href: "/workspace/course-planner",
    summary:
      "Validate credit bounds, eliminate time-slot clashes, and assign rooms deterministically.",
    inputsSummary: "Course catalogue CSV/PDF, slot grid, credit & timing constraints",
    outputsSummary: "Conflict-free weekly timetable (PDF / ICS)",
  },
  {
    id: "student-arrangement",
    title: "Student Arrangement",
    shortTitle: "Student Arrangement",
    routeSlug: "student-arrangement",
    href: "/workspace/student-arrangement",
    summary:
      "Build balanced project and placement teams from verified roster skills and size policies.",
    inputsSummary: "Normalized student roster CSV, skill coverage & team-size bounds",
    outputsSummary: "Balanced team pods with unmet-constraint report (PDF)",
  },
  {
    id: "exam-seating",
    title: "Exam Seating Arrangement",
    shortTitle: "Exam Seating",
    routeSlug: "exam-seating",
    href: "/workspace/exam-seating",
    summary:
      "Allocate candidates to unblocked room seats while enforcing capacity and separation rules.",
    inputsSummary: "Candidate admit list, room/bench matrix, cohort separation rules",
    outputsSummary: "Room-wise seat grid & attendance sheet (PDF)",
  },
  {
    id: "teacher-schedule",
    title: "Teacher Class Schedule",
    shortTitle: "Teacher Schedule",
    routeSlug: "teacher-schedule",
    href: "/workspace/teacher-schedule",
    summary:
      "Assign faculty lectures respecting availability windows, room fit, and consecutive limits.",
    inputsSummary: "Faculty workload, availability windows, max consecutive hours",
    outputsSummary: "Department & instructor timetables (PDF / ICS)",
  },
] as const;

export function getWorkflowModule(id: WorkflowKind): WorkflowModuleDescriptor {
  const found = WORKFLOW_MODULES.find((item) => item.id === id);
  if (!found) {
    throw new Error(`Unknown workflow module: ${id}`);
  }
  return found;
}
