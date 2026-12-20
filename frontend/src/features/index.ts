import type { WorkflowModuleDescriptor } from "@/types";

/**
 * Feature module registry boundary (CP-07).
 * Feature modules may depend on `@/components`, `@/schemas`, `@/types`, and `@/lib/env.public`,
 * never directly on `@/server/*` or `@/lib/env.server`.
 */
export const WORKFLOW_MODULES: readonly WorkflowModuleDescriptor[] = [
  { id: "course-planner", title: "CBCS Course Planner", routeSlug: "course-planner" },
  { id: "student-arrangement", title: "Student Arrangement", routeSlug: "teams" },
  { id: "exam-seating", title: "Exam Seating Arrangement", routeSlug: "exams" },
  { id: "teacher-schedule", title: "Teacher Class Schedule", routeSlug: "faculty-schedule" },
] as const;
