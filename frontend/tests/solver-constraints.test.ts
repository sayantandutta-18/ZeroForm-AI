import assert from "node:assert/strict";
import test from "node:test";
import { uuidSchema, validationReportSchema } from "../src/schemas/index.ts";
import {
  CONSTRAINT_RULE_CATALOGUE,
  DEFAULT_SOFT_SCORE_BASELINE,
  MAX_SOFT_SCORE,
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
  type RuleDefinition,
  type RuleEvaluator,
} from "../src/server/solver/index.ts";
import { WORKFLOW_KINDS, type ConstraintRule } from "../src/types/index.ts";

const WORKSPACE_ID = "11111111-1111-4111-8111-111111111111";
const ENTITY_A = "22222222-2222-4222-8222-222222222222";
const ENTITY_B = "33333333-3333-4333-8333-333333333333";
const USER_ID = "44444444-4444-4444-8444-444444444444";
const FIXED_TIMESTAMP = "2026-12-20T07:00:00.000Z";

function makeRule(overrides: Partial<ConstraintRule> = {}): ConstraintRule {
  return {
    id: deterministicUuid("test-rule", overrides.code ?? "CBCS_CREDIT_MIN"),
    workspaceId: WORKSPACE_ID,
    workflowKind: "course-planner",
    code: "CBCS_CREDIT_MIN",
    category: "credit_policy",
    label: "Minimum credit bound",
    severity: "hard",
    parameters: {},
    sourceType: "template",
    confirmationStatus: "confirmed",
    confirmedBy: USER_ID,
    confirmedAt: FIXED_TIMESTAMP,
    isEnabled: true,
    ...overrides,
  };
}

test("CP-51 rule catalogue passes integrity audit with zero duplicates or conflicts", () => {
  const integrity = checkRuleCatalogueIntegrity();
  assert.equal(integrity.isValid, true, JSON.stringify(integrity.issues, null, 2));
  assert.equal(integrity.issues.length, 0);
  assert.ok(integrity.hardRuleCount > 0);
  assert.ok(integrity.softRuleCount > 0);
  assert.equal(integrity.ruleCount, integrity.hardRuleCount + integrity.softRuleCount);
});

test("CP-51 rule catalogue covers shared scope and all four workflows", () => {
  for (const kind of WORKFLOW_KINDS) {
    const workflowRules = listRulesForWorkflow(kind);
    const scopedRules = workflowRules.filter((r) => r.scope === kind);
    const sharedRules = workflowRules.filter((r) => r.scope === "shared");

    assert.ok(sharedRules.length >= 5, `Expected shared rules for ${kind}`);
    assert.ok(scopedRules.length >= 5, `Expected dedicated rules for ${kind}`);

    const hard = listRulesBySeverity("hard", kind);
    const soft = listRulesBySeverity("soft", kind);
    assert.ok(hard.length > 0, `Expected hard rules for ${kind}`);
    assert.ok(soft.length > 0, `Expected soft rules for ${kind}`);
  }

  assert.ok(listRulesByCategory("capacity").length >= 3);
  assert.ok(listRulesByCategory("conflict").length >= 5);
  assert.ok(listRulesByCategory("separation", "exam-seating").length >= 3);
  assert.ok(listRulesByCategory("workload", "teacher-schedule").length >= 3);
});

test("CP-51 checkRuleCatalogueIntegrity detects duplicates, bad weights, and prefix mismatches", () => {
  const base = CONSTRAINT_RULE_CATALOGUE[0];
  assert.ok(base);
  const badCatalogue: RuleDefinition[] = [
    base,
    { ...base }, // duplicate code & testCaseId
    {
      ...base,
      code: "WRONG_PREFIX",
      testCaseId: "CP51-BAD-001",
      defaultWeight: 10, // hard rule with non-zero weight
      label: "   ", // empty metadata
    },
    {
      ...base,
      code: "SYS_BAD_SOFT",
      severity: "soft",
      defaultWeight: 0, // soft rule with invalid weight
      testCaseId: "CP51-BAD-002",
    },
  ];

  const report = checkRuleCatalogueIntegrity(badCatalogue);
  assert.equal(report.isValid, false);
  const issueTypes = new Set(report.issues.map((i) => i.type));
  assert.equal(issueTypes.has("duplicate_code"), true);
  assert.equal(issueTypes.has("duplicate_test_case_id"), true);
  assert.equal(issueTypes.has("scope_prefix_mismatch"), true);
  assert.equal(issueTypes.has("invalid_weight"), true);
  assert.equal(issueTypes.has("empty_field"), true);
});

test("CP-51 sorting orders hard rules before soft rules and by priority rank", () => {
  const sorted = sortRulesByPriority(listRulesForWorkflow("course-planner"));
  let seenSoft = false;
  for (const rule of sorted) {
    if (rule.severity === "soft") {
      seenSoft = true;
    } else {
      assert.equal(seenSoft, false, "Hard rules must precede all soft rules");
    }
  }
  assert.equal(sorted[0]?.priority, "CRITICAL");
});

test("CP-51 deterministic UUID and hash helpers satisfy Zod uuidSchema", () => {
  const uuid1 = deterministicUuid("zeroform-finding", "entity-1");
  const uuid2 = deterministicUuid("zeroform-finding", "entity-1");
  const uuid3 = deterministicUuid("zeroform-finding", "entity-2");

  assert.equal(uuid1, uuid2);
  assert.notEqual(uuid1, uuid3);
  assert.equal(uuidSchema.safeParse(uuid1).success, true);
  assert.equal(uuidSchema.safeParse(uuid3).success, true);
  assert.equal(deterministicHashHex("abc"), deterministicHashHex("abc"));
  assert.notEqual(deterministicHashHex("abc"), deterministicHashHex("abd"));
});

test("CP-51 formatRuleExplanation interpolates known placeholders and preserves unknown ones", () => {
  const def = getRuleDefinition("SYS_ROOM_CAPACITY");
  assert.ok(def);
  const text = formatRuleExplanation(def.explanationTemplate, {
    roomCode: "LH-101",
    capacity: 40,
    required: 52,
  });
  assert.equal(text, "Room LH-101 has capacity 40, which is smaller than required size 52.");

  const partial = formatRuleExplanation("Room {roomCode} lacks {unknownKey}.", {
    roomCode: "LH-202",
  });
  assert.equal(partial, "Room LH-202 lacks {unknownKey}.");
  assert.equal(severityToValidationSeverity("hard"), "error");
  assert.equal(severityToValidationSeverity("soft"), "warning");
});

test("CP-51 filterActiveConstraints skips disabled, unconfirmed, rejected, and out-of-scope rules", () => {
  const rules: ConstraintRule[] = [
    makeRule({ id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1", code: "CBCS_CREDIT_MIN" }),
    makeRule({
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2",
      code: "CBCS_CREDIT_MAX",
      isEnabled: false,
    }),
    makeRule({
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3",
      code: "CBCS_DUPLICATE_COURSE",
      confirmationStatus: "pending_confirmation",
    }),
    makeRule({
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4",
      code: "CBCS_COURSE_OVERLAP",
      confirmationStatus: "rejected",
    }),
    makeRule({
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5",
      code: "EXAM_SEAT_UNIQUE",
      workflowKind: "exam-seating",
    }),
  ];

  const { active, skipped } = filterActiveConstraints(rules, "course-planner");
  assert.deepEqual(
    active.map((r) => r.code),
    ["CBCS_CREDIT_MIN"]
  );
  assert.deepEqual(skipped.map((s) => s.reason).sort(), [
    "disabled",
    "out_of_scope",
    "rejected",
    "unconfirmed",
  ]);
});

test("CP-51 evaluateRules is pure, deterministic, validates report schema, and never drops unknown codes", () => {
  interface MockContext {
    plannedCredits: number;
    minCredits: number;
    daySpreadExceeded: boolean;
  }

  const evaluators: Record<string, RuleEvaluator<MockContext>> = {
    CBCS_CREDIT_MIN: (data, _rule, def) => {
      if (data.plannedCredits < data.minCredits) {
        return [
          {
            ruleCode: def.code,
            entityRefs: [ENTITY_A],
            message: "Planned credits below minimum policy.",
            explanation: formatRuleExplanation(def.explanationTemplate, {
              planned: data.plannedCredits,
              minimum: data.minCredits,
            }),
          },
        ];
      }
      return [];
    },
    CBCS_BALANCED_DAY_SPREAD: (data, _rule, def) => {
      if (data.daySpreadExceeded) {
        return [
          {
            ruleCode: def.code,
            entityRefs: [ENTITY_B],
            message: "Courses clustered on Monday.",
            explanation: formatRuleExplanation(def.explanationTemplate, {
              day: "MON",
              count: 5,
              target: 3,
            }),
          },
        ];
      }
      return [];
    },
  };

  const ruleMin = makeRule({ code: "CBCS_CREDIT_MIN", severity: "hard" });
  const ruleSpread = makeRule({
    code: "CBCS_BALANCED_DAY_SPREAD",
    category: "preference",
    severity: "soft",
    weight: 35,
  });

  // Soft-only violation keeps isValid === true
  const softOnly = evaluateRules(
    {
      workspaceId: WORKSPACE_ID,
      versionNumber: 1,
      workflowKind: "course-planner",
      rules: [ruleMin, ruleSpread],
      data: { plannedCredits: 20, minCredits: 16, daySpreadExceeded: true },
      validatedAt: FIXED_TIMESTAMP,
    },
    evaluators
  );

  assert.equal(softOnly.isValid, true);
  assert.equal(softOnly.hardViolationCount, 0);
  assert.equal(softOnly.softWarningCount, 1);
  assert.equal(softOnly.softScore, DEFAULT_SOFT_SCORE_BASELINE - 35);
  assert.equal(validationReportSchema.safeParse(softOnly.report).success, true);

  // Hard + soft violation sets isValid === false, order-independent determinism
  const runA = evaluateRules(
    {
      workspaceId: WORKSPACE_ID,
      versionNumber: 2,
      workflowKind: "course-planner",
      rules: [ruleMin, ruleSpread],
      data: { plannedCredits: 12, minCredits: 16, daySpreadExceeded: true },
      validatedAt: FIXED_TIMESTAMP,
    },
    evaluators
  );
  const runB = evaluateRules(
    {
      workspaceId: WORKSPACE_ID,
      versionNumber: 2,
      workflowKind: "course-planner",
      rules: [ruleSpread, ruleMin], // reversed input order
      data: { plannedCredits: 12, minCredits: 16, daySpreadExceeded: true },
      validatedAt: FIXED_TIMESTAMP,
    },
    evaluators
  );

  assert.deepEqual(runA, runB);
  assert.equal(runA.isValid, false);
  assert.equal(runA.hardViolationCount, 1);
  assert.equal(runA.softWarningCount, 1);
  assert.equal(validationReportSchema.safeParse(runA.report).success, true);
  assert.equal(
    computeConstraintSetHash([ruleMin, ruleSpread]),
    computeConstraintSetHash([ruleSpread, ruleMin])
  );

  // Unknown enabled confirmed rule produces explicit error finding
  const unknownOutcome = evaluateRules(
    {
      workspaceId: WORKSPACE_ID,
      versionNumber: 3,
      workflowKind: "course-planner",
      rules: [makeRule({ code: "CBCS_NON_EXISTENT_RULE" })],
      data: { plannedCredits: 20, minCredits: 16, daySpreadExceeded: false },
      validatedAt: FIXED_TIMESTAMP,
    },
    evaluators
  );
  assert.equal(unknownOutcome.isValid, false);
  assert.equal(
    unknownOutcome.findings.some((f) => f.ruleCode === "SYS_UNKNOWN_RULE_CODE"),
    true
  );

  // Score clamping check
  const clamped = evaluateRules(
    {
      workspaceId: WORKSPACE_ID,
      versionNumber: 4,
      workflowKind: "course-planner",
      rules: [ruleSpread],
      data: { plannedCredits: 20, minCredits: 16, daySpreadExceeded: true },
      validatedAt: FIXED_TIMESTAMP,
      baselineSoftScore: 10,
    },
    evaluators
  );
  assert.equal(clamped.softScore, 0);
  assert.ok(clamped.softScore <= MAX_SOFT_SCORE);
});

test("CP-51 buildValidationReport sorts findings deterministically and passes schema", () => {
  const f1 = createFinding({
    workspaceId: WORKSPACE_ID,
    versionNumber: 1,
    ruleCode: "EXAM_SEAT_UNIQUE",
    severity: "error",
    entityRefs: [ENTITY_B, ENTITY_A],
    message: "Seat A1 assigned twice.",
    explanation: "Seat A1 is assigned to two candidates.",
  });
  const f2 = createFinding({
    workspaceId: WORKSPACE_ID,
    versionNumber: 1,
    ruleCode: "CBCS_CREDIT_MIN",
    severity: "error",
    entityRefs: [ENTITY_A],
    message: "Credits below min.",
    explanation: "Planned credits 12 < 16.",
  });

  const report = buildValidationReport({
    workspaceId: WORKSPACE_ID,
    versionNumber: 1,
    findings: [f1, f2],
    validatedAt: FIXED_TIMESTAMP,
  });

  assert.equal(report.isValid, false);
  assert.equal(report.hardViolationCount, 2);
  assert.equal(report.findings[0]?.ruleCode, "CBCS_CREDIT_MIN");
  assert.deepEqual(report.findings[1]?.entityRefs, [ENTITY_A, ENTITY_B]);
  assert.equal(validationReportSchema.safeParse(report).success, true);
});
