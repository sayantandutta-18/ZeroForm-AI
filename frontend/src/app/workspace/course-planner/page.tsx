import type { Metadata } from "next";
import { WorkflowRouteView } from "@/components";
import { getWorkflowModule } from "@/features";

const workflow = getWorkflowModule("course-planner");

export const metadata: Metadata = {
  title: workflow.title,
  description: workflow.summary,
};

export default function CoursePlannerPage() {
  return <WorkflowRouteView workflow={workflow} />;
}
