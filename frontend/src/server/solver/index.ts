/**
 * Pure deterministic scheduling & validation solver boundary (CP-07).
 * Must remain free of UI, network, database, and AI provider imports.
 */
export const SOLVER_LAYER = "deterministic-solver" as const;

export {
  CONSTRAINT_CATEGORIES,
  CONSTRAINT_PRIORITIES,
  CONSTRAINT_PRIORITY_RANK,
  CONSTRAINT_RULE_CATALOGUE,
  DEFAULT_SOFT_SCORE_BASELINE,
  MAX_SOFT_SCORE,
  SOLVER_VERSION,
  VALIDATOR_VERSION,
  buildValidationReport,
  checkRuleCatalogueIntegrity,
  computeConstraintSetHash,
  createFinding,
  deterministicHashHex,
  deterministicUuid,
  evaluateRules,
  filterActiveConstraints,
  formatRuleExplanation,
  getRuleDefinition,
  listRulesByCategory,
  listRulesBySeverity,
  listRulesForWorkflow,
  severityToValidationSeverity,
  sortRulesByPriority,
  stableStringify,
  type BuildValidationReportInput,
  type CatalogueIntegrityIssue,
  type CatalogueIntegrityReport,
  type ConstraintCategory,
  type ConstraintPriority,
  type ConstraintScope,
  type CreateFindingInput,
  type RuleDefinition,
  type RuleEngineOutcome,
  type RuleEvaluationContext,
  type RuleEvaluator,
  type RuleFindingDraft,
  type SkippedConstraint,
} from "./constraints.ts";

export {
  DAYS_OF_WEEK,
  DAY_OF_WEEK_INDEX,
  MINUTES_PER_DAY,
  MINUTES_PER_WEEK,
  areDateRangesAdjacent,
  areIntervalsAdjacent,
  areTimeSlotsAdjacent,
  buildDateRange,
  buildTimeInterval,
  canRoomHost,
  compareZonedInstants,
  countConsecutiveSlotRun,
  countIdleGapsInDay,
  doDateRangesOverlap,
  doIntervalsOverlap,
  doTimeSlotsOverlap,
  findCompatibleRooms,
  findOverlappingSlotPairs,
  formatMinutesToTime,
  getIntervalGapMinutes,
  getTimeSlotDurationMinutes,
  getTimeSlotGapMinutes,
  getZonedLocalDateTime,
  hasRequiredCapabilities,
  intersectAvailabilityWindows,
  isDateInRange,
  isSlotInAvailabilityWindows,
  isValidTimeZone,
  makeRoomSlotKey,
  normalizeResourceKey,
  parseIsoDateToEpochDay,
  parseTimeToMinutes,
  slotToWeeklySegments,
  sortRoomsDeterministically,
  sortTimeSlotsDeterministically,
  type CapabilityCheckResult,
  type DateRange,
  type RoomFitResult,
  type TimeInterval,
  type WeeklySegment,
  type ZonedLocalDateTime,
} from "./time-resources.ts";

export {
  buildCbcsPlannerModel,
  computePlannedCredits,
  createSampleCbcsInput,
  detectPrerequisiteCycles,
  isDecimalCredit,
  roundCredits,
  validateCbcsModelCompleteness,
  type CbcsExtendedContext,
  type CbcsModelCompletenessResult,
  type CbcsModelIssue,
  type CbcsModelIssueCode,
  type CbcsPlannerModel,
  type CbcsPrerequisiteRule,
  type CbcsStudentSelection,
} from "./cbcs-model.ts";

export { validateCbcsSchedule, type ValidateCbcsScheduleInput } from "./cbcs-validator.ts";

export {
  CBCS_GENERATOR_ALGORITHM,
  generateCbcsSchedule,
  type GenerateCbcsScheduleOptions,
  type GenerateCbcsScheduleResult,
} from "./cbcs-generator.ts";

export {
  areSeatsOrthogonallyAdjacent,
  buildExamSeatingModel,
  createSampleExamSeatingInput,
  doesSeatPairViolateGap,
  isSeatUsable,
  makeSeatCoordinateKey,
  validateExamSeatingModel,
  type ExamModelIssue,
  type ExamModelIssueCode,
  type ExamModelValidationResult,
  type ExamRoomSummary,
  type ExamSeatingModel,
} from "./exam-model.ts";

export {
  EXAM_GENERATOR_ALGORITHM,
  generateExamSeating,
  validateExamSeating,
  type GenerateExamSeatingOptions,
  type GenerateExamSeatingResult,
  type ValidateExamSeatingInput,
} from "./exam-seating.ts";

export {
  buildStudentArrangementModel,
  canPartitionWithoutRemainder,
  computeTargetTeamCount,
  createSampleStudentArrangementInput,
  getNormalizedStudentSkills,
  validateStudentArrangementModel,
  type StudentArrangementModel,
  type StudentModelIssue,
  type StudentModelIssueCode,
  type StudentModelValidationResult,
} from "./student-model.ts";

export {
  STUDENT_GROUPING_ALGORITHM,
  generateStudentGroups,
  validateStudentArrangement,
  type GenerateStudentGroupsOptions,
  type GenerateStudentGroupsResult,
  type ValidateStudentArrangementInput,
} from "./student-grouping.ts";

export {
  buildTeacherScheduleModel,
  createSampleTeacherScheduleInput,
  validateTeacherScheduleModel,
  type TeacherModelIssue,
  type TeacherModelIssueCode,
  type TeacherModelValidationResult,
  type TeacherScheduleModel,
} from "./teacher-model.ts";

export {
  TEACHER_GENERATOR_ALGORITHM,
  generateTeacherSchedule,
  validateTeacherSchedule,
  type GenerateTeacherScheduleOptions,
  type GenerateTeacherScheduleResult,
  type ValidateTeacherScheduleInput,
} from "./teacher-schedule.ts";

export {
  DEFAULT_MAX_ITERATIONS,
  DEFAULT_TIMEOUT_MS,
  benchmarkSolverWorkflow,
  createDeterministicSolverPort,
  extractLockedCoursePlacements,
  extractLockedExamAllocations,
  extractLockedStudentTeams,
  extractLockedTeacherAssignments,
  solveWorkflow,
  type SolveWorkflowOptions,
  type SolveWorkflowResult,
  type SolverBenchmarkMetrics,
} from "./shared-solver.ts";

export {
  createDeterministicValidatorPort,
  formatUnifiedValidationReport,
  validateWorkflowSchedule,
  type CrossWorkflowValidationView,
  type UnifiedValidationItem,
  type ValidateWorkflowInput,
} from "./validation-report.ts";

export {
  ManualEditError,
  applyManualAssignmentMove,
  safeRegenerateAroundLocks,
  toggleAssignmentLock,
  type ApplyManualMoveOptions,
  type ManualEditErrorCode,
  type ManualEditResult,
  type MoveDestination,
  type SafeRegenerateOptions,
  type SafeRegenerateResult,
} from "./manual-edits.ts";

export {
  buildGenerationTelemetry,
  buildValidationTelemetry,
  createSafeAuditEvent,
  createSafeErrorLog,
  createStructuredLogEntry,
  redactMetadata,
  redactSensitiveText,
  redactSensitiveValue,
  type CreateSafeAuditEventInput,
  type CreateStructuredLogInput,
  type GenerationTelemetry,
  type LogLevel,
  type StructuredLogEntry,
  type ValidationTelemetry,
} from "./observability.ts";

export {
  PERFORMANCE_BUDGETS,
  evaluateDatasetBudget,
  paginateRenderItems,
  runBoundedSolverWithCancellation,
  type DatasetBudgetCheck,
  type PaginatedSlice,
} from "./resilience.ts";
