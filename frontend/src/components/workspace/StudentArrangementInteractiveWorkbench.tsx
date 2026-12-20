"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  FormSummaryAlert,
  Input,
  ToastContainer,
  useToast,
} from "@/components/ui";
import { WORKFLOW_MODULES } from "@/features";
import {
  confirmWorkspaceConstraintApi,
  interpretWorkspaceConstraintApi,
  runWorkspaceGenerationApi,
  runWorkspaceValidationApi,
  saveWorkspaceTitleApi,
} from "@/lib/cbcs-client";
import {
  buildStudentArrangementView,
  moveStudentBetweenPods,
  toggleTeamPodLocked,
} from "@/lib/student-arrangement-client";
import { useWorkspaceRevision } from "@/lib/useWorkspaceRevision";
import {
  summarizeConstraints,
  summarizeValidation,
  summarizeWorkflowInputs,
  type WorkspaceShellModel,
} from "@/lib/workspace-layout";
import type {
  ConstraintRule,
  GeneratedSchedule,
  PlanLifecycleState,
  StudentArrangementInputPayload,
  StudentTeamPod,
  ValidationReport,
} from "@/types";
import { WorkspaceHeader } from "./WorkspaceHeader";
import { WorkspaceInputPanel } from "./WorkspaceInputPanel";
import { WorkspaceValidationSummary } from "./WorkspaceValidationSummary";
import { UndoRedoAndHistoryPanel } from "./UndoRedoAndHistoryPanel";
import { WorkspaceExportBar } from "./ExportPreviewDialog";

interface StudentArrangementInteractiveWorkbenchProps {
  initialModel: WorkspaceShellModel;
}

export function StudentArrangementInteractiveWorkbench({
  initialModel,
}: StudentArrangementInteractiveWorkbenchProps) {
  const workspace = initialModel.workspace!;
  const [title, setTitle] = useState(workspace.title);
  const [draftTitleInput, setDraftTitleInput] = useState(workspace.title);
  const [status, setStatus] = useState<PlanLifecycleState>(workspace.status);
  const [currentVersion, setCurrentVersion] = useState<number>(workspace.currentVersion);
  const [constraints, setConstraints] = useState<readonly ConstraintRule[]>(
    initialModel.constraints
  );
  const [schedule, setSchedule] = useState<GeneratedSchedule | null>(initialModel.schedule);
  const { toasts, pushToast, dismissToast } = useToast();
  const revision = useWorkspaceRevision<StudentTeamPod[]>({
    workspaceId: workspace.id,
    initialPresent:
      initialModel.schedule?.output.workflowKind === "student-arrangement"
        ? [...initialModel.schedule.output.teams]
        : [],
    initialVersions: initialModel.versionHistory ?? [],
    currentVersion,
    onVersionBump: setCurrentVersion,
    onNotify: (msg, variant = "info") => pushToast({ title: msg, variant }),
  });
  const teams = revision.present;

  useEffect(() => {
    if (!initialModel.workspace) return;
    setTitle(initialModel.workspace.title);
    setDraftTitleInput(initialModel.workspace.title);
    setStatus(initialModel.workspace.status);
    setCurrentVersion(initialModel.workspace.currentVersion);
    setConstraints(initialModel.constraints);
    setSchedule(initialModel.schedule);
    setUnassignedIds(
      initialModel.schedule?.output.workflowKind === "student-arrangement"
        ? initialModel.schedule.output.unassignedStudentIds
        : []
    );
    setValidationReport(initialModel.validationReport);
    revision.resetWithFreshState(
      initialModel.schedule?.output.workflowKind === "student-arrangement"
        ? [...initialModel.schedule.output.teams]
        : []
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialModel.workspace?.currentVersion]);
  const [unassignedIds, setUnassignedIds] = useState<readonly string[]>(
    initialModel.schedule?.output.workflowKind === "student-arrangement"
      ? initialModel.schedule.output.unassignedStudentIds
      : []
  );
  const [validationReport, setValidationReport] = useState<ValidationReport | null>(
    initialModel.validationReport
  );
  const [instruction, setInstruction] = useState("");
  const [busyAction, setBusyAction] = useState<
    "idle" | "validate" | "generate" | "interpret" | "confirm" | "save"
  >("idle");
  const [actionError, setActionError] = useState<string | undefined>(undefined);

  const inputPayload =
    initialModel.inputDataset?.payload.workflowKind === "student-arrangement"
      ? (initialModel.inputDataset.payload as StudentArrangementInputPayload)
      : null;

  const inputSummary = useMemo(
    () => summarizeWorkflowInputs("student-arrangement", initialModel.inputDataset),
    [initialModel.inputDataset]
  );
  const constraintSummary = useMemo(() => summarizeConstraints(constraints), [constraints]);
  const validationSummary = useMemo(
    () => summarizeValidation(initialModel.inputDataset, constraints, validationReport),
    [initialModel.inputDataset, constraints, validationReport]
  );
  const arrangementView = useMemo(
    () => buildStudentArrangementView(inputPayload, teams, unassignedIds),
    [inputPayload, teams, unassignedIds]
  );

  const hasInputs = inputSummary.hasData;
  const otherWorkflows = WORKFLOW_MODULES.filter((item) => item.id !== "student-arrangement");
  const sizeWarningPods = arrangementView.pods.filter((p) => p.isSizeOutOfBounds).length;

  async function handleValidate() {
    setBusyAction("validate");
    setActionError(undefined);
    const res = await runWorkspaceValidationApi(workspace.id, currentVersion);
    setBusyAction("idle");

    if (!res.ok) {
      setActionError(res.message);
      pushToast({ title: res.message, variant: "danger" });
      return;
    }

    setCurrentVersion(res.data.workspaceVersion);
    setStatus(res.data.status);
    setValidationReport(res.data.report);
    revision.appendSessionEvent(
      "validation",
      res.data.report.isValid
        ? "Student arrangement validation passed"
        : `Validation flagged ${res.data.report.hardViolationCount} hard error(s)`,
      res.data.workspaceVersion
    );
    pushToast({
      title: res.data.report.isValid
        ? "Student arrangement validation passed."
        : `Validation flagged ${res.data.report.hardViolationCount} hard error(s).`,
      variant: res.data.report.isValid ? "success" : "warning",
    });
  }

  async function handleGenerate() {
    setBusyAction("generate");
    setActionError(undefined);
    const res = await runWorkspaceGenerationApi(workspace.id, currentVersion);
    setBusyAction("idle");

    if (!res.ok) {
      setActionError(res.message);
      pushToast({ title: res.message, variant: "danger" });
      return;
    }

    setCurrentVersion(res.data.workspaceVersion);
    setStatus(res.data.status);
    setSchedule(res.data.schedule);
    if (res.data.schedule.output.workflowKind === "student-arrangement") {
      revision.resetWithFreshState([...res.data.schedule.output.teams]);
      setUnassignedIds([...res.data.schedule.output.unassignedStudentIds]);
    }
    revision.appendSessionEvent(
      "generation",
      "Generated balanced student team pods",
      res.data.workspaceVersion
    );
    if (res.data.validationReport) {
      setValidationReport(res.data.validationReport);
    }
    pushToast({
      title: `Generated student team pods (v${res.data.workspaceVersion}).`,
      variant: "success",
    });
  }

  async function handleInterpretRule() {
    if (instruction.trim().length < 3) {
      setActionError("Enter a rule instruction (at least 3 characters).");
      return;
    }
    setBusyAction("interpret");
    setActionError(undefined);
    const res = await interpretWorkspaceConstraintApi(
      workspace.id,
      currentVersion,
      instruction.trim()
    );
    setBusyAction("idle");

    if (!res.ok) {
      setActionError(res.message);
      pushToast({ title: res.message, variant: "danger" });
      return;
    }

    setCurrentVersion(res.data.workspaceVersion);
    if (res.data.proposedConstraints.length > 0) {
      setConstraints((prev) => [...prev, ...res.data.proposedConstraints]);
      setInstruction("");
      pushToast({
        title: `Interpreted ${res.data.proposedConstraints.length} rule(s) — confirm to activate.`,
        variant: "info",
      });
    } else {
      const promptMsg =
        res.data.clarificationPrompt ??
        res.data.unsupportedReason ??
        "Could not interpret instruction into a rule.";
      setActionError(promptMsg);
      pushToast({ title: promptMsg, variant: "warning" });
    }
  }

  async function handleConfirmRule(constraintId: string, decision: "confirmed" | "rejected") {
    setBusyAction("confirm");
    setActionError(undefined);
    const res = await confirmWorkspaceConstraintApi(
      workspace.id,
      currentVersion,
      constraintId,
      decision
    );
    setBusyAction("idle");

    if (!res.ok) {
      setActionError(res.message);
      pushToast({ title: res.message, variant: "danger" });
      return;
    }

    setCurrentVersion(res.data.workspaceVersion);
    setConstraints(res.data.constraints);
    pushToast({
      title: `Rule ${decision === "confirmed" ? "confirmed" : "rejected"}.`,
      variant: decision === "confirmed" ? "success" : "warning",
    });
  }

  async function handleSaveTitle() {
    const trimmed = draftTitleInput.trim();
    if (!trimmed) {
      setActionError("Workspace title cannot be empty.");
      return;
    }
    setBusyAction("save");
    setActionError(undefined);
    const res = await saveWorkspaceTitleApi(workspace.id, currentVersion, trimmed);
    setBusyAction("idle");

    if (!res.ok) {
      setActionError(res.message);
      pushToast({ title: res.message, variant: "danger" });
      return;
    }

    setCurrentVersion(res.currentVersion);
    setTitle(res.title);
    revision.appendSessionEvent("save", `Saved draft "${res.title}"`, res.currentVersion);
    pushToast({ title: `Saved draft (v${res.currentVersion}).`, variant: "success" });
  }

  return (
    <div className="space-y-5">
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />

      <WorkspaceHeader
        workflow={initialModel.workflow}
        workspace={{ ...workspace, title, status, currentVersion }}
        hasInputs={hasInputs}
        loadError={initialModel.loadError}
      />

      <section
        aria-label="Student arrangement action toolbar"
        className="space-y-3 rounded-xl border border-border-subtle bg-surface p-4 shadow-sm"
      >
        <div
          role="toolbar"
          aria-label="Student arrangement end-to-end controls"
          className="flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`/workspace/imports?workflow=student-arrangement&workspaceId=${encodeURIComponent(workspace.id)}`}
              className="inline-flex h-9 items-center justify-center rounded-lg border border-border-strong bg-surface px-3 text-xs font-semibold text-ink hover:bg-surface-muted"
            >
              Import CSV
            </Link>
            <Link
              href={`/workspace/manual?workflow=student-arrangement&workspaceId=${encodeURIComponent(workspace.id)}`}
              className="inline-flex h-9 items-center justify-center rounded-lg border border-border-strong bg-surface px-3 text-xs font-semibold text-ink hover:bg-surface-muted"
            >
              Manual Entry
            </Link>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              loading={busyAction === "validate"}
              disabled={!hasInputs || busyAction !== "idle"}
              onClick={handleValidate}
            >
              Validate Rules
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              loading={busyAction === "generate"}
              disabled={!hasInputs || busyAction !== "idle"}
              onClick={handleGenerate}
            >
              Generate Teams
            </Button>
          </div>

          <WorkspaceExportBar
            workspaceId={workspace.id}
            workspaceTitle={title}
            workflowTitle={initialModel.workflow.shortTitle}
            currentVersion={currentVersion}
            hasSchedule={Boolean(schedule)}
            hasUnsavedEdits={revision.undoCount > 0}
          />
        </div>

        <div className="flex flex-wrap items-end gap-2 border-t border-border-subtle pt-3">
          <div className="min-w-[220px] flex-1">
            <Input
              label="Workspace Title"
              value={draftTitleInput}
              onChange={(e) => setDraftTitleInput(e.target.value)}
            />
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            loading={busyAction === "save"}
            disabled={busyAction !== "idle"}
            onClick={handleSaveTitle}
          >
            Save Draft
          </Button>
        </div>

        {actionError ? <FormSummaryAlert formError={actionError} /> : null}
      </section>

      <div className="grid gap-5 lg:grid-cols-12">
        <div className="min-w-0 space-y-5 lg:col-span-5">
          <WorkspaceInputPanel workflow={initialModel.workflow} summary={inputSummary} />

          <Card aria-label="Student grouping constraints">
            <CardHeader>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                    Constraint Panel
                  </p>
                  <CardTitle className="mt-1">Team Size & Skill Rules</CardTitle>
                </div>
                <Badge variant={constraintSummary.totalCount > 0 ? "info" : "neutral"}>
                  {constraintSummary.confirmedCount}/{constraintSummary.totalCount} Confirmed
                </Badge>
              </div>
              <CardDescription>
                Unique membership, team-size bounds, and verified skill coverage rules.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap items-end gap-2">
                <div className="min-w-[200px] flex-1">
                  <Input
                    label="Add Rule Instruction"
                    placeholder="Keep team size between 3 and 4"
                    value={instruction}
                    onChange={(e) => setInstruction(e.target.value)}
                  />
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  loading={busyAction === "interpret"}
                  disabled={busyAction !== "idle"}
                  onClick={handleInterpretRule}
                >
                  Interpret Rule
                </Button>
              </div>

              {constraints.length === 0 ? (
                <p className="rounded-lg border border-dashed border-border-strong bg-surface-muted/60 p-3 text-xs text-ink-secondary">
                  No constraints attached yet. Interpret a rule above or run generation with
                  defaults.
                </p>
              ) : (
                <ul className="space-y-2.5">
                  {constraints.map((rule) => (
                    <li
                      key={rule.id}
                      className="rounded-lg border border-border-subtle bg-canvas p-3 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-ink">{rule.label}</span>
                        <div className="flex items-center gap-1.5">
                          <Badge variant={rule.severity === "hard" ? "accent" : "neutral"}>
                            {rule.severity === "hard" ? "Hard" : `Soft (${rule.weight ?? 1})`}
                          </Badge>
                          <Badge
                            variant={
                              rule.confirmationStatus === "confirmed"
                                ? "success"
                                : rule.confirmationStatus === "rejected"
                                  ? "danger"
                                  : "warning"
                            }
                          >
                            {rule.confirmationStatus.replace("_", " ")}
                          </Badge>
                        </div>
                      </div>
                      {rule.sourceText ? (
                        <p className="mt-1 text-ink-secondary">{rule.sourceText}</p>
                      ) : null}
                      {rule.confirmationStatus === "pending_confirmation" ? (
                        <div className="mt-2 flex gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="primary"
                            disabled={busyAction !== "idle"}
                            onClick={() => handleConfirmRule(rule.id, "confirmed")}
                          >
                            Confirm
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            disabled={busyAction !== "idle"}
                            onClick={() => handleConfirmRule(rule.id, "rejected")}
                          >
                            Reject
                          </Button>
                        </div>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="min-w-0 space-y-5 lg:col-span-7">
          <Card aria-label="Student arrangement results canvas" className="min-w-0">
            <CardHeader>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                    Team Pods Canvas
                  </p>
                  <CardTitle className="mt-1">
                    {schedule
                      ? `${arrangementView.pods.length} Team Pods (${arrangementView.assignedCount}/${arrangementView.totalEligibleCount} Assigned)`
                      : "Student Team Grouping Canvas"}
                  </CardTitle>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Badge
                    variant={arrangementView.duplicateStudentIds.length > 0 ? "danger" : "success"}
                  >
                    {arrangementView.duplicateStudentIds.length} Duplicates
                  </Badge>
                  <Badge
                    variant={
                      arrangementView.unassignedCount > 0 || sizeWarningPods > 0
                        ? "warning"
                        : "neutral"
                    }
                  >
                    {arrangementView.unassignedCount} Unassigned
                  </Badge>
                </div>
              </div>
              <CardDescription>
                Inspect generated team pods, lock teams, or move students between pods while
                maintaining size bounds and zero duplicates.
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-4">
              {sizeWarningPods > 0 ? (
                <FormSummaryAlert
                  formError={`${sizeWarningPods} team pod(s) are currently outside the configured team-size bounds (${inputPayload?.policy.minSize ?? 1}–${inputPayload?.policy.maxSize ?? 10}).`}
                />
              ) : null}

              {arrangementView.pods.length === 0 ? (
                <div className="rounded-lg border border-dashed border-border-strong bg-canvas p-5 text-sm">
                  <p className="font-semibold text-ink">No Team Pods Generated Yet</p>
                  <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                    {hasInputs
                      ? "Student roster is loaded. Click Generate Teams to create balanced team pods."
                      : "Add students via CSV Import or Manual Entry first."}
                  </p>
                  {hasInputs ? (
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      className="mt-3"
                      loading={busyAction === "generate"}
                      onClick={handleGenerate}
                    >
                      Generate Teams Now
                    </Button>
                  ) : null}
                </div>
              ) : (
                <div className="grid gap-4 sm:grid-cols-2">
                  {arrangementView.pods.map((pod) => (
                    <div
                      key={pod.teamId}
                      className={`rounded-xl border p-4 text-xs ${
                        pod.isSizeOutOfBounds
                          ? "border-warning bg-warning-bg/20"
                          : "border-border-subtle bg-canvas"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <p className="text-sm font-semibold text-ink">{pod.teamLabel}</p>
                          <p className="text-[11px] text-ink-secondary">
                            {pod.members.length} members · {pod.coveredSkills.length} covered
                            {pod.missingSkills.length > 0
                              ? ` · Missing: ${pod.missingSkills.join(", ")}`
                              : ""}
                          </p>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant={pod.isLocked ? "primary" : "secondary"}
                          onClick={() =>
                            revision.commitEdit(
                              toggleTeamPodLocked(teams, pod.teamId),
                              `${pod.isLocked ? "Unlocked" : "Locked"} ${pod.teamLabel}`
                            )
                          }
                        >
                          {pod.isLocked ? "Locked" : "Lock Team"}
                        </Button>
                      </div>

                      <ul className="mt-3 space-y-2">
                        {pod.members.map((member) => (
                          <li
                            key={member.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border-subtle bg-surface px-2.5 py-2"
                          >
                            <div className="min-w-0">
                              <p className="font-semibold text-ink">
                                {member.studentNumber} — {member.displayName}
                              </p>
                              <p className="text-[11px] text-ink-muted">
                                {member.departmentCode} ·{" "}
                                {member.verifiedSkills.join(", ") || "No skills"}
                              </p>
                            </div>
                            <select
                              aria-label={`Move ${member.displayName} to team`}
                              value={pod.teamId}
                              onChange={(e) =>
                                revision.commitEdit(
                                  moveStudentBetweenPods(
                                    teams,
                                    member.id,
                                    pod.teamId,
                                    e.target.value
                                  ),
                                  `Moved ${member.displayName} to another team`
                                )
                              }
                              className="h-7 rounded border border-border-strong bg-surface px-2 text-[11px] text-ink"
                            >
                              {arrangementView.pods.map((targetPod) => (
                                <option key={targetPod.teamId} value={targetPod.teamId}>
                                  {targetPod.teamLabel}
                                </option>
                              ))}
                            </select>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <WorkspaceValidationSummary
            workflow={initialModel.workflow}
            summary={validationSummary}
          />

          <UndoRedoAndHistoryPanel
            undoCount={revision.undoCount}
            redoCount={revision.redoCount}
            onUndo={revision.undo}
            onRedo={revision.redo}
            sessionHistory={revision.sessionHistory}
            persistedVersions={revision.persistedVersions}
            currentVersion={currentVersion}
            isRestoring={revision.isRestoring}
            onRestoreVersion={revision.restoreVersion}
          />
        </div>
      </div>

      <section
        data-print-hidden="true"
        aria-labelledby="switch-workflow-heading"
        className="rounded-xl border border-border-subtle bg-surface p-5 shadow-sm"
      >
        <h2 id="switch-workflow-heading" className="text-sm font-semibold text-ink">
          Switch Workflow
        </h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          {otherWorkflows.map((item) => (
            <Link
              key={item.id}
              href={item.href}
              className="rounded-lg border border-border-subtle bg-canvas p-3.5 transition-colors hover:border-accent hover:bg-accent-soft"
            >
              <p className="text-sm font-semibold text-ink">{item.title}</p>
              <p className="mt-1 font-mono text-xs text-ink-muted">{item.href}</p>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
