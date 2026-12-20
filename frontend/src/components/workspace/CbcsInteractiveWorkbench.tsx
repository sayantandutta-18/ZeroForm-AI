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
  buildCbcsTimetableRows,
  confirmCbcsConstraintApi,
  countCbcsPlacementClashes,
  interpretCbcsConstraintApi,
  runCbcsGenerationApi,
  runCbcsValidationApi,
  saveCbcsTitleApi,
} from "@/lib/cbcs-client";
import { useWorkspaceRevision } from "@/lib/useWorkspaceRevision";
import {
  summarizeConstraints,
  summarizeValidation,
  summarizeWorkflowInputs,
  type WorkspaceShellModel,
} from "@/lib/workspace-layout";
import type {
  ConstraintRule,
  CoursePlacement,
  CoursePlannerInputPayload,
  GeneratedSchedule,
  PlanLifecycleState,
  ValidationReport,
} from "@/types";
import { WorkspaceHeader } from "./WorkspaceHeader";
import { WorkspaceInputPanel } from "./WorkspaceInputPanel";
import { WorkspaceValidationSummary } from "./WorkspaceValidationSummary";
import { UnifiedResultCanvasFrame } from "./UnifiedResultCanvasFrame";
import { WeeklyTimetableGrid } from "./WeeklyTimetableGrid";
import { UndoRedoAndHistoryPanel } from "./UndoRedoAndHistoryPanel";
import { WorkspaceExportBar } from "./ExportPreviewDialog";

interface CbcsInteractiveWorkbenchProps {
  initialModel: WorkspaceShellModel;
}

export function CbcsInteractiveWorkbench({ initialModel }: CbcsInteractiveWorkbenchProps) {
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
  const revision = useWorkspaceRevision<CoursePlacement[]>({
    workspaceId: workspace.id,
    initialPresent:
      initialModel.schedule?.output.workflowKind === "course-planner"
        ? [...initialModel.schedule.output.placements]
        : [],
    initialVersions: initialModel.versionHistory ?? [],
    currentVersion,
    onVersionBump: setCurrentVersion,
    onNotify: (msg, variant = "info") => pushToast({ title: msg, variant }),
  });
  const placements = revision.present;

  useEffect(() => {
    if (!initialModel.workspace) return;
    setTitle(initialModel.workspace.title);
    setDraftTitleInput(initialModel.workspace.title);
    setStatus(initialModel.workspace.status);
    setCurrentVersion(initialModel.workspace.currentVersion);
    setConstraints(initialModel.constraints);
    setSchedule(initialModel.schedule);
    setValidationReport(initialModel.validationReport);
    revision.resetWithFreshState(
      initialModel.schedule?.output.workflowKind === "course-planner"
        ? [...initialModel.schedule.output.placements]
        : []
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialModel.workspace?.currentVersion]);
  const [validationReport, setValidationReport] = useState<ValidationReport | null>(
    initialModel.validationReport
  );
  const [instruction, setInstruction] = useState("");
  const [canvasView, setCanvasView] = useState<string>("grid");
  const [busyAction, setBusyAction] = useState<
    "idle" | "validate" | "generate" | "interpret" | "confirm" | "save"
  >("idle");
  const [actionError, setActionError] = useState<string | undefined>(undefined);

  const inputPayload =
    initialModel.inputDataset?.payload.workflowKind === "course-planner"
      ? (initialModel.inputDataset.payload as CoursePlannerInputPayload)
      : null;

  const inputSummary = useMemo(
    () => summarizeWorkflowInputs("course-planner", initialModel.inputDataset),
    [initialModel.inputDataset]
  );
  const constraintSummary = useMemo(() => summarizeConstraints(constraints), [constraints]);
  const validationSummary = useMemo(
    () => summarizeValidation(initialModel.inputDataset, constraints, validationReport),
    [initialModel.inputDataset, constraints, validationReport]
  );
  const timetableRows = useMemo(
    () => buildCbcsTimetableRows(inputPayload, placements),
    [inputPayload, placements]
  );
  const clashCount = useMemo(() => countCbcsPlacementClashes(placements), [placements]);

  const hasInputs = inputSummary.hasData;
  const otherWorkflows = WORKFLOW_MODULES.filter((item) => item.id !== "course-planner");

  async function handleValidate() {
    setBusyAction("validate");
    setActionError(undefined);
    const res = await runCbcsValidationApi(workspace.id, currentVersion);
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
        ? "Validation passed with zero hard errors"
        : `Validation flagged ${res.data.report.hardViolationCount} hard error(s)`,
      res.data.workspaceVersion
    );
    pushToast({
      title: res.data.report.isValid
        ? "Validation passed with zero hard errors."
        : `Validation found ${res.data.report.hardViolationCount} hard error(s).`,
      variant: res.data.report.isValid ? "success" : "warning",
    });
  }

  async function handleGenerate() {
    setBusyAction("generate");
    setActionError(undefined);
    const res = await runCbcsGenerationApi(workspace.id, currentVersion);
    setBusyAction("idle");

    if (!res.ok) {
      setActionError(res.message);
      pushToast({ title: res.message, variant: "danger" });
      return;
    }

    setCurrentVersion(res.data.workspaceVersion);
    setStatus(res.data.status);
    setSchedule(res.data.schedule);
    if (res.data.schedule.output.workflowKind === "course-planner") {
      revision.resetWithFreshState([...res.data.schedule.output.placements]);
    }
    revision.appendSessionEvent(
      "generation",
      "Generated CBCS course timetable",
      res.data.workspaceVersion
    );
    if (res.data.validationReport) {
      setValidationReport(res.data.validationReport);
    }
    pushToast({
      title: `Generated CBCS timetable (v${res.data.workspaceVersion}).`,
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
    const res = await interpretCbcsConstraintApi(workspace.id, currentVersion, instruction.trim());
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
    const res = await confirmCbcsConstraintApi(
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
    const res = await saveCbcsTitleApi(workspace.id, currentVersion, trimmed);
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

  function handlePlacementEdit(
    assignmentId: string,
    patch: Partial<Pick<CoursePlacement, "roomId" | "slotId" | "isLocked">>
  ) {
    const target = placements.find((item) => item.assignmentId === assignmentId);
    const next = placements.map((item) =>
      item.assignmentId === assignmentId ? { ...item, ...patch } : item
    );
    const label = target?.courseCode ?? assignmentId;
    const summary =
      patch.isLocked !== undefined
        ? `${patch.isLocked ? "Locked" : "Unlocked"} ${label}`
        : patch.roomId !== undefined
          ? `Changed room for ${label}`
          : `Changed slot for ${label}`;
    revision.commitEdit(next, summary);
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
        aria-label="CBCS workflow action toolbar"
        className="space-y-3 rounded-xl border border-border-subtle bg-surface p-4 shadow-sm"
      >
        <div
          role="toolbar"
          aria-label="CBCS end-to-end controls"
          className="flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`/workspace/imports?workflow=course-planner&workspaceId=${encodeURIComponent(workspace.id)}`}
              className="inline-flex h-9 items-center justify-center rounded-lg border border-border-strong bg-surface px-3 text-xs font-semibold text-ink hover:bg-surface-muted"
            >
              Import CSV
            </Link>
            <Link
              href={`/workspace/manual?workflow=course-planner&workspaceId=${encodeURIComponent(workspace.id)}`}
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
              Generate Timetable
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

          <Card aria-label="CBCS interactive constraints">
            <CardHeader>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                    Constraint Panel
                  </p>
                  <CardTitle className="mt-1">Rules & AI Interpretation</CardTitle>
                </div>
                <Badge variant={constraintSummary.totalCount > 0 ? "info" : "neutral"}>
                  {constraintSummary.confirmedCount}/{constraintSummary.totalCount} Confirmed
                </Badge>
              </div>
              <CardDescription>
                Add natural-language CBCS rules or confirm pending constraints before solving.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap items-end gap-2">
                <div className="min-w-[200px] flex-1">
                  <Input
                    label="Add Rule Instruction"
                    placeholder="No classes after 16:00"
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
          <UnifiedResultCanvasFrame
            ariaLabel="CBCS timetable results canvas"
            eyebrow="Results Canvas"
            title={
              schedule
                ? `CBCS Timetable (${timetableRows.length} Placements)`
                : "CBCS Timetable Canvas"
            }
            description={
              schedule
                ? `Algorithm: ${schedule.metadata.algorithm} · Duration: ${schedule.metadata.durationMs}ms · Soft score: ${schedule.softScore}`
                : "Run Generate Timetable to compute deterministic room and slot assignments."
            }
            statusBadge={{
              label: schedule
                ? clashCount > 0
                  ? `${clashCount} Clash(es)`
                  : "Conflict-Free"
                : "Not Generated",
              variant: schedule ? (clashCount > 0 ? "warning" : "success") : "neutral",
            }}
            errorMessage={
              clashCount > 0
                ? `${clashCount} placement(s) currently share a room and time slot after manual edit. Adjust room/slot or regenerate.`
                : undefined
            }
            viewOptions={[
              { id: "grid", label: "Timetable Grid" },
              { id: "list", label: "List & Edit" },
            ]}
            activeView={canvasView}
            onViewChange={setCanvasView}
            isEmpty={timetableRows.length === 0}
            emptyTitle="No CBCS Timetable Generated Yet"
            emptyDescription={
              hasInputs
                ? "Your courses, rooms, and time slots are loaded. Click Generate Timetable to solve."
                : "Add courses, rooms, and time slots via CSV Import or Manual Entry first."
            }
            canGenerate={hasInputs}
            generateLabel="Generate Timetable Now"
            isGenerating={busyAction === "generate"}
            onGenerate={handleGenerate}
          >
            {canvasView === "grid" && inputPayload ? (
              <WeeklyTimetableGrid
                caption="CBCS weekly timetable grid"
                timeSlots={inputPayload.timeSlots}
                entries={timetableRows.map((row) => ({
                  id: row.assignmentId,
                  slotId: row.slotId,
                  title: `${row.courseCode} (${row.section})`,
                  subtitle: `${row.roomLabel} · ${row.enrolledCount} students`,
                  badge: row.hasClash ? "Clash" : undefined,
                  isLocked: row.isLocked,
                  hasConflict: row.hasClash,
                }))}
              />
            ) : (
              <div className="overflow-x-auto rounded-xl border border-border-subtle">
                <table className="min-w-full border-collapse text-left text-xs">
                  <thead className="border-b border-border-subtle bg-surface-muted text-[11px] font-semibold uppercase tracking-wider text-ink-secondary">
                    <tr>
                      <th className="px-3 py-2.5">Course</th>
                      <th className="px-3 py-2.5">Room</th>
                      <th className="px-3 py-2.5">Time Slot</th>
                      <th className="px-3 py-2.5">Enrolled</th>
                      <th className="px-3 py-2.5">Lock</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle bg-surface">
                    {timetableRows.map((row) => (
                      <tr
                        key={row.assignmentId}
                        className={row.hasClash ? "bg-danger-bg/30" : undefined}
                      >
                        <td className="px-3 py-2.5">
                          <p className="font-semibold text-ink">
                            {row.courseCode} ({row.section})
                          </p>
                          <p className="text-[11px] text-ink-muted">{row.courseTitle}</p>
                        </td>
                        <td className="px-3 py-2.5">
                          {inputPayload ? (
                            <select
                              aria-label={`Room for ${row.courseCode}`}
                              value={row.roomId}
                              onChange={(e) =>
                                handlePlacementEdit(row.assignmentId, { roomId: e.target.value })
                              }
                              className="h-8 rounded-md border border-border-strong bg-surface px-2 text-xs text-ink"
                            >
                              {inputPayload.rooms.map((room) => (
                                <option key={room.id} value={room.id}>
                                  {room.code} ({room.capacity})
                                </option>
                              ))}
                            </select>
                          ) : (
                            row.roomLabel
                          )}
                        </td>
                        <td className="px-3 py-2.5">
                          {inputPayload ? (
                            <select
                              aria-label={`Time slot for ${row.courseCode}`}
                              value={row.slotId}
                              onChange={(e) =>
                                handlePlacementEdit(row.assignmentId, { slotId: e.target.value })
                              }
                              className="h-8 rounded-md border border-border-strong bg-surface px-2 text-xs text-ink"
                            >
                              {inputPayload.timeSlots.map((slot) => (
                                <option key={slot.id} value={slot.id}>
                                  {slot.day} {slot.startTime}–{slot.endTime}
                                </option>
                              ))}
                            </select>
                          ) : (
                            row.slotLabel
                          )}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-ink">{row.enrolledCount}</td>
                        <td className="px-3 py-2.5">
                          <Button
                            type="button"
                            size="sm"
                            variant={row.isLocked ? "primary" : "ghost"}
                            onClick={() =>
                              handlePlacementEdit(row.assignmentId, { isLocked: !row.isLocked })
                            }
                          >
                            {row.isLocked ? "Locked" : "Unlock"}
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </UnifiedResultCanvasFrame>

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
