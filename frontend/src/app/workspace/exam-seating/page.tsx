import type { Metadata } from "next";
import { WorkflowRouteView } from "@/components";
import { getWorkflowModule } from "@/features";

const workflow = getWorkflowModule("exam-seating");

export const metadata: Metadata = {
  title: workflow.title,
  description: workflow.summary,
};

export default function ExamSeatingPage() {
  return <WorkflowRouteView workflow={workflow} />;
}
