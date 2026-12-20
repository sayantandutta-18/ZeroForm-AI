import type { Metadata } from "next";
import { WorkflowRouteView } from "@/components";
import { getWorkflowModule } from "@/features";

const workflow = getWorkflowModule("teacher-schedule");

export const metadata: Metadata = {
  title: workflow.title,
  description: workflow.summary,
};

export default function TeacherSchedulePage() {
  return <WorkflowRouteView workflow={workflow} />;
}
