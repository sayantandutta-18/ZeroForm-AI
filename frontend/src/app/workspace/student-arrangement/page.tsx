import type { Metadata } from "next";
import { WorkflowRouteView } from "@/components";
import { getWorkflowModule } from "@/features";

const workflow = getWorkflowModule("student-arrangement");

export const metadata: Metadata = {
  title: workflow.title,
  description: workflow.summary,
};

export default function StudentArrangementPage() {
  return <WorkflowRouteView workflow={workflow} />;
}
