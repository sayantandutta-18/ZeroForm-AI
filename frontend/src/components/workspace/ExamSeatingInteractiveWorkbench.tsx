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
  buildExamSeatingView,
  saveExamSeatingInputApi,
  toggleExamSeatBlocked,
} from "@/lib/exam-seating-client";
import { useWorkspaceRevision } from "@/lib/useWorkspaceRevision";
import {
  summarizeConstraints,
  summarizeValidation,
  summarizeWorkflowInputs,
  type WorkspaceShellModel,
} from "@/lib/workspace-layout";
import type {
  ConstraintRule,
  ExamSeatAllocation,
  ExamSeatingInputPayload,
  GeneratedSchedule,
  InputDataset,
  PlanLifecycleState,
  ValidationReport,
} from "@/types";
import { WorkspaceHeader } from "./WorkspaceHeader";
import { WorkspaceInputPanel } from "./WorkspaceInputPanel";
import { WorkspaceValidationSummary } from "./WorkspaceValidationSummary";
import { UndoRedoAndHistoryPanel } from "./UndoRedoAndHistoryPanel";
import { WorkspaceExportBar } from "./ExportPreviewDialog";

interface ExamSeatingInteractiveWorkbenchProps {
  initialModel: WorkspaceShellModel;
}

export function ExamSeatingInteractiveWorkbench({
  initialModel,
}: ExamSeatingInteractiveWorkbenchProps) {
  const workspace = initialModel.workspace!;
  const [title, setTitle] = useState(workspace.title);
  const [draftTitleInput, setDraftTitleInput] = useState(workspace.title);
  const [status, setStatus] = useState<PlanLifecycleState>(workspace.status);
  const [currentVersion, setCurrentVersion] = useState<number>(workspace.currentVersion);
  const [seatMapDirty, setSeatMapDirty] = useState(false);
  const [constraints, setConstraints] = useState<readonly ConstraintRule[]>(
    initialModel.constraints
  );
  const [schedule, setSchedule] = useState<GeneratedSchedule | null>(initialModel.schedule);
  const { toasts, pushToast, dismissToast } = useToast();
  const revision = useWorkspaceRevision<{
    inputPayload: ExamSeatingInputPayload | null;
    allocations: ExamSeatAllocation[];
  }>({
    workspaceId: workspace.id,
    initialPresent: {
      inputPayload:
        initialModel.inputDataset?.payload.workflowKind === "exam-seating"
          ? (initialModel.inputDataset.payload as ExamSeatingInputPayload)
          : null,
      allocations:
        initialModel.schedule?.output.workflowKind === "exam-seating"
          ? [...initialModel.schedule.output.allocations]
          : [],
    },
    initialVersions: initialModel.versionHistory ?? [],
    currentVersion,
    onVersionBump: setCurrentVersion,
    onNotify: (msg, variant = "info") => pushToast({ title: msg, variant }),
  });
  const { inputPayload, allocations } = revision.present;

  useEffect(() => {
    if (!initialModel.workspace) return;
    setTitle(initialModel.workspace.title);
    setDraftTitleInput(initialModel.workspace.title);
    setStatus(initialModel.workspace.status);
    setCurrentVersion(initialModel.workspace.currentVersion);
    setConstraints(initialModel.constraints);
    setSchedule(initialModel.schedule);
    setUnseatedIds(
      initialModel.schedule?.output.workflowKind === "exam-seating"
        ? initialModel.schedule.output.unseatedCandidateIds
        : []
    );
    setValidationReport(initialModel.validationReport);
    setSeatMapDirty(false);
    revision.resetWithFreshState({
      inputPayload:
        initialModel.inputDataset?.payload.workflowKind === "exam-seating"
          ? (initialModel.inputDataset.payload as ExamSeatingInputPayload)
          : null,
      allocations:
        initialModel.schedule?.output.workflowKind === "exam-seating"
          ? [...initialModel.schedule.output.allocations]
          : [],
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialModel.workspace?.currentVersion]);
  const [unseatedIds, setUnseatedIds] = useState<readonly string[]>(
    initialModel.schedule?.output.workflowKind === "exam-seating"
      ? initialModel.schedule.output.unseatedCandidateIds
      : []
  );
  const [validationReport, setValidationReport] = useState<ValidationReport | null>(
    initialModel.validationReport
  );
  const [selectedRoomId, setSelectedRoomId] = useState<string>(
    initialModel.inputDataset?.payload.workflowKind === "exam-seating"
      ? (initialModel.inputDataset.payload.rooms[0]?.id ?? "")
      : ""
  );
  const [instruction, setInstruction] = useState("");
  const [busyAction, setBusyAction] = useState<
    "idle" | "validate" | "generate" | "interpret" | "confirm" | "save" | "saveMap"
  >("idle");
  const [actionError, setActionError] = useState<string | undefined>(undefined);

  const effectiveDataset: InputDataset | null = useMemo(() => {
    if (!initialModel.inputDataset || !inputPayload) {
      return initialModel.inputDataset;
    }
    return {
      ...initialModel.inputDataset,
      payload: inputPayload,
    };
  }, [initialModel.inputDataset, inputPayload]);

  const inputSummary = useMemo(
    () => summarizeWorkflowInputs("exam-seating", effectiveDataset),
    [effectiveDataset]
  );
  const constraintSummary = useMemo(() => summarizeConstraints(constraints), [constraints]);
  const validationSummary = useMemo(
    () => summarizeValidation(effectiveDataset, constraints, validationReport),
    [effectiveDataset, constraints, validationReport]
  );
  const seatingView = useMemo(
    () => buildExamSeatingView(inputPayload, allocations, unseatedIds),
    [inputPayload, allocations, unseatedIds]
  );

  const activeRoomGrid =
    seatingView.roomGrids.find((g) => g.room.id === selectedRoomId) ?? seatingView.roomGrids[0];
  const hasInputs = inputSummary.hasData;
  const otherWorkflows = WORKFLOW_MODULES.filter((item) => item.id !== "exam-seating");

  async function handleSaveSeatMap(): Promise<number | null> {
    if (!inputPayload) {
      return currentVersion;
    }
    setBusyAction("saveMap");
    setActionError(undefined);
    const res = await saveExamSeatingInputApi(
      workspace.id,
      currentVersion,
      inputPayload,
      "Updated exam room blocked seats"
    );
    setBusyAction("idle");

    if (!res.ok) {
      setActionError(res.message);
      pushToast({ title: res.message, variant: "danger" });
      return null;
    }

    setCurrentVersion(res.currentVersion);
    setSeatMapDirty(false);
    revision.appendSessionEvent("save", "Saved blocked seat map", res.currentVersion);
    pushToast({ title: `Saved seat map (v${res.currentVersion}).`, variant: "success" });
    return res.currentVersion;
  }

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
        ? "Exam seating validation passed"
        : `Validation flagged ${res.data.report.hardViolationCount} hard error(s)`,
      res.data.workspaceVersion
    );
    pushToast({
      title: res.data.report.isValid
        ? "Exam seating validation passed."
        : `Validation flagged ${res.data.report.hardViolationCount} hard error(s).`,
      variant: res.data.report.isValid ? "success" : "warning",
    });
  }

  async function handleGenerate() {
    let targetVersion = currentVersion;
    if (seatMapDirty) {
      const savedVersion = await handleSaveSeatMap();
      if (savedVersion === null) {
        return;
      }
      targetVersion = savedVersion;
    }

    setBusyAction("generate");
    setActionError(undefined);
    const res = await runWorkspaceGenerationApi(workspace.id, targetVersion);
    setBusyAction("idle");

    if (!res.ok) {
      setActionError(res.message);
      pushToast({ title: res.message, variant: "danger" });
      return;
    }

    setCurrentVersion(res.data.workspaceVersion);
    setStatus(res.data.status);
    setSchedule(res.data.schedule);
    if (res.data.schedule.output.workflowKind === "exam-seating") {
      revision.resetWithFreshState({
        inputPayload,
        allocations: [...res.data.schedule.output.allocations],
      });
      setUnseatedIds([...res.data.schedule.output.unseatedCandidateIds]);
    }
    revision.appendSessionEvent(
      "generation",
      "Generated exam seating plan",
      res.data.workspaceVersion
    );
    if (res.data.validationReport) {
      setValidationReport(res.data.validationReport);
    }
    pushToast({
      title: `Generated exam seating plan (v${res.data.workspaceVersion}).`,
      variant:
        res.data.schedule.output.workflowKind === "exam-seating" &&
        res.data.schedule.output.unseatedCandidateIds.length > 0
          ? "warning"
          : "success",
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

  function handleToggleSeatBlock(roomId: string, seatId: string) {
    if (!inputPayload) {
      return;
    }
    revision.commitEdit(
      {
        inputPayload: toggleExamSeatBlocked(inputPayload, roomId, seatId),
        allocations,
      },
      `Toggled seat block (${seatId})`
    );
    setSeatMapDirty(true);
  }

  function handleToggleAllocationLock(assignmentId: string) {
    const target = allocations.find((a) => a.assignmentId === assignmentId);
    revision.commitEdit(
      {
        inputPayload,
        allocations: allocations.map((a) =>
          a.assignmentId === assignmentId ? { ...a, isLocked: !a.isLocked } : a
        ),
      },
      `${target?.isLocked ? "Unlocked" : "Locked"} seat ${target?.candidateNumber ?? assignmentId}`
    );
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
        aria-label="Exam seating action toolbar"
        className="space-y-3 rounded-xl border border-border-subtle bg-surface p-4 shadow-sm"
      >
        <div
          role="toolbar"
          aria-label="Exam seating end-to-end controls"
          className="flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`/workspace/imports?workflow=exam-seating&workspaceId=${encodeURIComponent(workspace.id)}`}
              className="inline-flex h-9 items-center justify-center rounded-lg border border-border-strong bg-surface px-3 text-xs font-semibold text-ink hover:bg-surface-muted"
            >
              Import CSV
            </Link>
            <Link
              href={`/workspace/manual?workflow=exam-seating&workspaceId=${encodeURIComponent(workspace.id)}`}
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
              Generate Seating
            </Button>
            {seatMapDirty ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                loading={busyAction === "saveMap"}
                disabled={busyAction !== "idle"}
                onClick={handleSaveSeatMap}
              >
                Save Seat Map
              </Button>
            ) : null}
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

          <Card aria-label="Exam seating constraints">
            <CardHeader>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                    Constraint Panel
                  </p>
                  <CardTitle className="mt-1">Separation & Seat Rules</CardTitle>
                </div>
                <Badge variant={constraintSummary.totalCount > 0 ? "info" : "neutral"}>
                  {constraintSummary.confirmedCount}/{constraintSummary.totalCount} Confirmed
                </Badge>
              </div>
              <CardDescription>
                Blocked-seat protection, cohort alternation, and minimum gap policies.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap items-end gap-2">
                <div className="min-w-[200px] flex-1">
                  <Input
                    label="Add Rule Instruction"
                    placeholder="Enforce minimum seat gap 1"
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
          <Card aria-label="Exam seating results canvas" className="min-w-0">
            <CardHeader>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                    Seat Map & Results Canvas
                  </p>
                  <CardTitle className="mt-1">
                    {schedule
                      ? `Seated ${seatingView.seatedCount} · Unseated ${seatingView.unseatedCount}`
                      : `Room Seat Inventory (${seatingView.usableSeats} usable / ${seatingView.blockedSeats} blocked)`}
                  </CardTitle>
                </div>
                <Badge
                  variant={
                    seatingView.unseatedCount > 0 ? "warning" : schedule ? "success" : "neutral"
                  }
                >
                  {seatingView.unseatedCount > 0
                    ? `${seatingView.unseatedCount} Unseated`
                    : schedule
                      ? "All Seated"
                      : "Ready to Seat"}
                </Badge>
              </div>
              <CardDescription>
                Toggle blocked seats directly in the room grid, save seat map, and regenerate to
                verify capacity and unseated candidates.
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-4">
              {seatingView.unseatedCount > 0 ? (
                <div
                  role="alert"
                  className="rounded-lg border border-warning bg-warning-bg p-3.5 text-xs text-warning"
                >
                  <p className="font-semibold">
                    Unseated Candidates ({seatingView.unseatedCount}):
                  </p>
                  <ul className="mt-1.5 list-disc space-y-0.5 pl-5">
                    {seatingView.unseatedCandidates.map((cand) => (
                      <li key={cand.id}>
                        <span className="font-semibold">{cand.candidateNumber}</span> —{" "}
                        {cand.displayName} ({cand.courseCode} · {cand.cohort})
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {seatingView.roomGrids.length === 0 ? (
                <div className="rounded-lg border border-dashed border-border-strong bg-canvas p-5 text-sm">
                  <p className="font-semibold text-ink">No Exam Rooms Configured Yet</p>
                  <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                    Add exam rooms and candidates via Manual Entry or CSV Import to view the seat
                    map.
                  </p>
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap gap-2" role="tablist" aria-label="Exam rooms">
                    {seatingView.roomGrids.map((grid) => {
                      const active = grid.room.id === activeRoomGrid?.room.id;
                      return (
                        <button
                          key={grid.room.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => setSelectedRoomId(grid.room.id)}
                          className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                            active
                              ? "bg-accent text-white shadow-sm"
                              : "border border-border-subtle bg-surface-muted text-ink-secondary hover:text-ink"
                          }`}
                        >
                          {grid.room.code} ({grid.assignedCount}/{grid.usableSeats} usable)
                        </button>
                      );
                    })}
                  </div>

                  {activeRoomGrid ? (
                    <div className="overflow-x-auto rounded-xl border border-border-subtle bg-canvas p-3">
                      <div
                        className="grid gap-2"
                        style={{
                          gridTemplateColumns: `repeat(${activeRoomGrid.room.columns}, minmax(105px, 1fr))`,
                        }}
                      >
                        {activeRoomGrid.cells.map((cell) => {
                          const isBlocked = cell.seat.isBlocked;
                          const assigned = cell.allocation;
                          return (
                            <div
                              key={cell.seat.id}
                              className={`rounded-lg border p-2 text-xs ${
                                cell.hasConflict
                                  ? "border-danger bg-danger-bg/40"
                                  : isBlocked
                                    ? "border-border-strong bg-surface-muted opacity-80"
                                    : assigned
                                      ? "border-accent/50 bg-accent-soft/40"
                                      : "border-border-subtle bg-surface"
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1">
                                <span className="font-mono font-semibold text-ink">
                                  {cell.seat.label}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleToggleSeatBlock(activeRoomGrid.room.id, cell.seat.id)
                                  }
                                  className="rounded border border-border-strong bg-surface px-1.5 py-0.5 text-[10px] font-semibold text-ink hover:bg-surface-muted"
                                >
                                  {isBlocked ? "Unblock" : "Block"}
                                </button>
                              </div>
                              {isBlocked ? (
                                <p className="mt-1 font-medium text-ink-muted">Blocked Seat</p>
                              ) : assigned ? (
                                <div className="mt-1 space-y-0.5">
                                  <p className="font-semibold text-ink">
                                    {assigned.candidateNumber}
                                  </p>
                                  <p className="text-[11px] text-ink-secondary">
                                    {cell.candidate?.courseCode ?? "Exam"} ·{" "}
                                    {cell.candidate?.cohort ?? ""}
                                  </p>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleToggleAllocationLock(assigned.assignmentId)
                                    }
                                    className="mt-1 rounded border border-border-subtle bg-surface px-1.5 py-0.5 text-[10px] font-medium text-ink-secondary hover:text-ink"
                                  >
                                    {assigned.isLocked ? "Locked" : "Lock"}
                                  </button>
                                </div>
                              ) : (
                                <p className="mt-1 text-[11px] text-ink-muted">
                                  {cell.seat.isAccessible ? "Open (Accessible)" : "Open"}
                                </p>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ) : null}
                </>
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
