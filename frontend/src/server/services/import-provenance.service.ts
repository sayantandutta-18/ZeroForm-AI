/**
 * Import provenance inspection, record correction history, and review-gated
 * dataset application service (CP-50).
 */

import { randomUUID } from "node:crypto";
import { z } from "zod";
import type {
  CourseCategory,
  CourseCatalogItem,
  CoursePlannerInputPayload,
  ExamCandidate,
  ExamSeatingInputPayload,
  FacultyMember,
  ImportBatch,
  InputDataset,
  StudentArrangementInputPayload,
  StudentRosterEntry,
  TeacherScheduleInputPayload,
  Uuid,
  WorkflowInputPayload,
} from "@/types";
import type { TrackedExtractionRecord } from "../adapters/index.ts";
import type { WorkspaceRepository } from "../repositories/index.ts";
import {
  correctExtractionRecordRequestSchema,
  uuidSchema,
  validateWithSchema,
} from "../schemas.ts";
import {
  ServiceError,
  assertServerOnlyServiceContext,
  type ServiceContext,
} from "./service.types.ts";

export interface ProvenanceSummaryCounts {
  totalBatches: number;
  totalRecords: number;
  pendingCount: number;
  confirmedCount: number;
  correctedCount: number;
  rejectedCount: number;
  totalCorrections: number;
}

export interface WorkspaceProvenanceResult {
  workspaceId: Uuid;
  workspaceVersion: number;
  batches: readonly ImportBatch[];
  records: readonly TrackedExtractionRecord[];
  appliedSourceBatchIds: readonly Uuid[];
  summary: ProvenanceSummaryCounts;
}

export interface ReviewExtractionRecordResult {
  workspaceId: Uuid;
  workspaceVersion: number;
  record: TrackedExtractionRecord;
}

export interface ApplyReviewedBatchResult {
  workspaceId: Uuid;
  workspaceVersion: number;
  batchId: Uuid;
  appliedCount: number;
  rejectedCount: number;
  inputDataset: InputDataset;
}

const applyReviewedBatchRequestSchema = z.strictObject({
  expectedVersion: z.number().int().min(1),
  batchId: uuidSchema,
});

function summarizeRecords(
  batches: readonly ImportBatch[],
  records: readonly TrackedExtractionRecord[]
): ProvenanceSummaryCounts {
  let pendingCount = 0;
  let confirmedCount = 0;
  let correctedCount = 0;
  let rejectedCount = 0;
  let totalCorrections = 0;

  for (const r of records) {
    totalCorrections += r.correctionHistory.length;
    switch (r.reviewStatus) {
      case "pending":
        pendingCount += 1;
        break;
      case "confirmed":
        confirmedCount += 1;
        break;
      case "corrected":
        correctedCount += 1;
        break;
      case "rejected":
        rejectedCount += 1;
        break;
    }
  }

  return {
    totalBatches: batches.length,
    totalRecords: records.length,
    pendingCount,
    confirmedCount,
    correctedCount,
    rejectedCount,
    totalCorrections,
  };
}

function readStr(payload: Record<string, unknown>, ...keys: string[]): string {
  for (const key of keys) {
    const val = payload[key];
    if (typeof val === "string" && val.trim().length > 0) {
      return val.trim();
    }
    if (typeof val === "number" && Number.isFinite(val)) {
      return String(val);
    }
  }
  return "";
}

function readNum(payload: Record<string, unknown>, fallback: number, ...keys: string[]): number {
  for (const key of keys) {
    const val = payload[key];
    if (typeof val === "number" && Number.isFinite(val)) return val;
    if (typeof val === "string" && val.trim().length > 0) {
      const n = Number(val);
      if (Number.isFinite(n)) return n;
    }
  }
  return fallback;
}

function readStrList(payload: Record<string, unknown>, ...keys: string[]): string[] {
  for (const key of keys) {
    const val = payload[key];
    if (Array.isArray(val)) {
      return val.filter((v): v is string => typeof v === "string" && v.trim().length > 0);
    }
    if (typeof val === "string" && val.trim().length > 0) {
      return val
        .split(/[;|,]/)
        .map((s) => s.trim())
        .filter(Boolean);
    }
  }
  return [];
}

function mergeApprovedRecordsIntoDataset(
  workflowKind: WorkflowInputPayload["workflowKind"],
  existingPayload: WorkflowInputPayload | null,
  approved: readonly TrackedExtractionRecord[]
): WorkflowInputPayload {
  switch (workflowKind) {
    case "course-planner": {
      const current: CoursePlannerInputPayload =
        existingPayload?.workflowKind === "course-planner"
          ? structuredClone(existingPayload)
          : {
              workflowKind: "course-planner",
              academicTerm: "Imported Term",
              creditPolicy: { minCredits: 0, maxCredits: 30, allowDecimalCredits: false },
              courses: [],
              rooms: [],
              timeSlots: [],
            };
      const courses = [...current.courses];
      for (const rec of approved) {
        const p = rec.normalizedPayload as Record<string, unknown>;
        const code = readStr(p, "code", "course_code");
        const title = readStr(p, "title") || code;
        const credits = readNum(p, 0, "credits");
        if (!code) continue;
        const item: CourseCatalogItem = {
          id: rec.id,
          code,
          title,
          credits,
          departmentCode: readStr(p, "departmentCode", "department_code") || "GEN",
          category: (readStr(p, "category") || "CORE") as CourseCategory,
          expectedEnrollment: Math.max(
            0,
            Math.trunc(readNum(p, 30, "expectedEnrollment", "expected_enrollment"))
          ),
          requiredCapabilities: readStrList(p, "requiredCapabilities", "required_capabilities"),
        };
        const idx = courses.findIndex((c) => c.code === item.code);
        if (idx >= 0) courses[idx] = { ...item, id: courses[idx]!.id };
        else courses.push(item);
      }
      return { ...current, courses };
    }

    case "student-arrangement": {
      const current: StudentArrangementInputPayload =
        existingPayload?.workflowKind === "student-arrangement"
          ? structuredClone(existingPayload)
          : {
              workflowKind: "student-arrangement",
              cohortLabel: "Imported Cohort",
              policy: {
                minSize: 2,
                maxSize: 5,
                allowRemainderTeam: true,
                requiredSkillsPerTeam: [],
                enableSensitiveBalanceRules: false,
              },
              students: [],
            };
      const students = [...current.students];
      for (const rec of approved) {
        const p = rec.normalizedPayload as Record<string, unknown>;
        const studentNumber = readStr(p, "studentNumber", "student_number");
        const displayName = readStr(p, "displayName", "display_name") || studentNumber;
        if (!studentNumber) continue;
        const entry: StudentRosterEntry = {
          id: rec.id,
          studentNumber,
          displayName,
          cohort: readStr(p, "cohort") || "IMPORTED",
          departmentCode: readStr(p, "departmentCode", "department_code") || "GEN",
          verifiedSkills: readStrList(p, "verifiedSkills", "verified_skills"),
        };
        const idx = students.findIndex((s) => s.studentNumber === entry.studentNumber);
        if (idx >= 0) students[idx] = { ...entry, id: students[idx]!.id };
        else students.push(entry);
      }
      return { ...current, students };
    }

    case "exam-seating": {
      const current: ExamSeatingInputPayload =
        existingPayload?.workflowKind === "exam-seating"
          ? structuredClone(existingPayload)
          : {
              workflowKind: "exam-seating",
              session: {
                id: randomUUID(),
                code: "IMPORTED-EXAM",
                title: "Imported Exam Session",
                examDate: "2026-12-23",
                startTime: "09:30",
                endTime: "12:30",
              },
              policy: {
                enforceCohortAlternation: true,
                enforceCourseSeparation: true,
                minimumSeatGap: 0,
              },
              candidates: [],
              rooms: [],
            };
      const candidates = [...current.candidates];
      for (const rec of approved) {
        const p = rec.normalizedPayload as Record<string, unknown>;
        const candidateNumber = readStr(p, "candidateNumber", "candidate_number");
        const courseCode = readStr(p, "courseCode", "course_code");
        if (!candidateNumber || !courseCode) continue;
        const item: ExamCandidate = {
          id: rec.id,
          candidateNumber,
          displayName: readStr(p, "displayName", "display_name") || candidateNumber,
          cohort: readStr(p, "cohort") || "IMPORTED",
          courseCode,
          requiresAccessibleSeat: Boolean(p.requiresAccessibleSeat),
        };
        const idx = candidates.findIndex((c) => c.candidateNumber === item.candidateNumber);
        if (idx >= 0) candidates[idx] = { ...item, id: candidates[idx]!.id };
        else candidates.push(item);
      }
      return { ...current, candidates };
    }

    case "teacher-schedule": {
      const current: TeacherScheduleInputPayload =
        existingPayload?.workflowKind === "teacher-schedule"
          ? structuredClone(existingPayload)
          : {
              workflowKind: "teacher-schedule",
              academicTerm: "Imported Term",
              faculty: [],
              requirements: [],
              rooms: [],
              timeSlots: [],
            };
      const faculty = [...current.faculty];
      for (const rec of approved) {
        const p = rec.normalizedPayload as Record<string, unknown>;
        const facultyCode = readStr(p, "facultyCode", "faculty_code");
        const displayName = readStr(p, "displayName", "display_name") || facultyCode;
        if (!facultyCode) continue;
        const member: FacultyMember = {
          id: rec.id,
          facultyCode,
          displayName,
          departmentCode: readStr(p, "departmentCode", "department_code") || "GEN",
          minWeeklyHours: Math.max(
            0,
            Math.trunc(readNum(p, 1, "minWeeklyHours", "min_weekly_hours"))
          ),
          maxWeeklyHours: Math.max(
            1,
            Math.trunc(readNum(p, 8, "maxWeeklyHours", "max_weekly_hours"))
          ),
          maxConsecutiveHours: Math.max(
            1,
            Math.trunc(readNum(p, 2, "maxConsecutiveHours", "max_consecutive_hours"))
          ),
          availableWindows: [],
        };
        const idx = faculty.findIndex((f) => f.facultyCode === member.facultyCode);
        if (idx >= 0) faculty[idx] = { ...member, id: faculty[idx]!.id };
        else faculty.push(member);
      }
      return { ...current, faculty };
    }
  }
}

export class ImportProvenanceService {
  private readonly repository: WorkspaceRepository;

  constructor(repository: WorkspaceRepository) {
    this.repository = repository;
  }

  async getProvenance(ctx: ServiceContext, workspaceId: Uuid): Promise<WorkspaceProvenanceResult> {
    assertServerOnlyServiceContext();
    const { workspace, currentVersionSnapshot } = await this.repository.getById(
      ctx.principal,
      workspaceId
    );
    const provenance = this.repository.getImportProvenance
      ? await this.repository.getImportProvenance(ctx.principal, workspaceId)
      : { batches: [], records: [] };

    return {
      workspaceId: workspace.id,
      workspaceVersion: workspace.currentVersion,
      batches: provenance.batches,
      records: provenance.records,
      appliedSourceBatchIds: currentVersionSnapshot?.inputDataset?.sourceBatchIds ?? [],
      summary: summarizeRecords(provenance.batches, provenance.records),
    };
  }

  async reviewRecord(
    ctx: ServiceContext,
    workspaceId: Uuid,
    recordId: Uuid,
    rawInput: unknown
  ): Promise<ReviewExtractionRecordResult> {
    assertServerOnlyServiceContext();
    const parsed = validateWithSchema(correctExtractionRecordRequestSchema, rawInput);
    if (!parsed.ok) {
      throw new ServiceError("VALIDATION_FAILED", 422, parsed.message, parsed.details);
    }
    if (parsed.data.reviewStatus === "corrected" && !parsed.data.normalizedPayload) {
      throw new ServiceError(
        "VALIDATION_FAILED",
        422,
        "Corrected review status requires normalizedPayload with corrected values."
      );
    }
    if (!this.repository.reviewExtractionRecord) {
      throw new ServiceError(
        "SERVICE_UNAVAILABLE",
        503,
        "Import provenance review storage is unavailable on the active repository."
      );
    }

    const result = await this.repository.reviewExtractionRecord(
      ctx.principal,
      workspaceId,
      recordId,
      {
        expectedVersion: parsed.data.expectedVersion,
        reviewStatus: parsed.data.reviewStatus,
        normalizedPayload: parsed.data.normalizedPayload,
        requestId: ctx.requestId,
      }
    );

    return {
      workspaceId: result.workspace.workspace.id,
      workspaceVersion: result.workspace.workspace.currentVersion,
      record: result.record,
    };
  }

  async applyReviewedBatch(
    ctx: ServiceContext,
    workspaceId: Uuid,
    rawInput: unknown
  ): Promise<ApplyReviewedBatchResult> {
    assertServerOnlyServiceContext();
    const parsed = validateWithSchema(applyReviewedBatchRequestSchema, rawInput);
    if (!parsed.ok) {
      throw new ServiceError("VALIDATION_FAILED", 422, parsed.message, parsed.details);
    }

    const { workspace, currentVersionSnapshot } = await this.repository.getById(
      ctx.principal,
      workspaceId,
      "write"
    );
    const provenance = this.repository.getImportProvenance
      ? await this.repository.getImportProvenance(ctx.principal, workspaceId)
      : { batches: [], records: [] };

    const targetBatch = provenance.batches.find((b) => b.id === parsed.data.batchId);
    if (!targetBatch) {
      throw new ServiceError(
        "NOT_FOUND",
        404,
        `ImportBatch "${parsed.data.batchId}" was not found.`
      );
    }

    const batchRecords = provenance.records.filter((r) => r.importBatchId === targetBatch.id);
    const pending = batchRecords.filter((r) => r.reviewStatus === "pending");
    if (pending.length > 0) {
      throw new ServiceError(
        "VALIDATION_FAILED",
        422,
        `Review required before applying: ${pending.length} pending record(s) in batch "${targetBatch.fileName}" still require confirmation, correction, or rejection.`
      );
    }

    const approved = batchRecords.filter(
      (r) => r.reviewStatus === "confirmed" || r.reviewStatus === "corrected"
    );
    const rejectedCount = batchRecords.length - approved.length;

    const existingDataset = currentVersionSnapshot?.inputDataset ?? null;
    const mergedPayload = mergeApprovedRecordsIntoDataset(
      workspace.workflowKind,
      existingDataset?.payload ?? null,
      approved
    );
    const nextBatchIds = Array.from(
      new Set([...(existingDataset?.sourceBatchIds ?? []), targetBatch.id])
    );

    const nextDataset: InputDataset = {
      id: existingDataset?.id ?? randomUUID(),
      workspaceId: workspace.id,
      versionNumber: parsed.data.expectedVersion + 1,
      workflowKind: workspace.workflowKind,
      payload: mergedPayload,
      sourceBatchIds: nextBatchIds,
      normalizationWarnings: existingDataset?.normalizationWarnings ?? [],
      updatedAt: new Date().toISOString(),
    };

    const updated = await this.repository.update(
      ctx.principal,
      workspaceId,
      parsed.data.expectedVersion,
      {
        status: "READY_TO_SOLVE",
        inputDataset: nextDataset,
        changeSummary: `Applied ${approved.length} reviewed record(s) from "${targetBatch.fileName}" (${rejectedCount} excluded)`,
        requestId: ctx.requestId,
      }
    );

    if (this.repository.markImportBatchStatus) {
      await this.repository.markImportBatchStatus(
        ctx.principal,
        workspaceId,
        targetBatch.id,
        "confirmed"
      );
    }

    return {
      workspaceId: updated.workspace.id,
      workspaceVersion: updated.workspace.currentVersion,
      batchId: targetBatch.id,
      appliedCount: approved.length,
      rejectedCount,
      inputDataset: updated.currentVersionSnapshot?.inputDataset ?? nextDataset,
    };
  }
}
