import type { Metadata } from "next";
import { WorkflowEntryLoader } from "@/app/workspace/_shared/WorkflowEntryLoader";
import { getWorkflowModule } from "@/features";

const workflow = getWorkflowModule("student-arrangement");

export const metadata: Metadata = {
  title: workflow.title,
  description: workflow.summary,
};

export default function StudentArrangementPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return <WorkflowEntryLoader workflowId="student-arrangement" searchParams={searchParams} />;
}
