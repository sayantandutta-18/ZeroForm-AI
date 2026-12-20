import type { Metadata } from "next";
import { WorkflowEntryLoader } from "@/app/workspace/_shared/WorkflowEntryLoader";
import { getWorkflowModule } from "@/features";

const workflow = getWorkflowModule("exam-seating");

export const metadata: Metadata = {
  title: workflow.title,
  description: workflow.summary,
};

export default function ExamSeatingPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return <WorkflowEntryLoader workflowId="exam-seating" searchParams={searchParams} />;
}
