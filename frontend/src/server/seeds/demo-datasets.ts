/**
 * Synthetic seed and sample datasets for all four ZeroForm AI workflows (CP-29).
 * Uses strictly synthetic identifiers and names (zero real student or faculty PII).
 */

import { randomUUID } from "node:crypto";
import type {
  ConstraintRule,
  CoursePlannerInputPayload,
  ExamSeat,
  ExamSeatingInputPayload,
  InputDataset,
  RoomResource,
  StudentArrangementInputPayload,
  TeacherScheduleInputPayload,
  TimeSlot,
  Uuid,
  WorkflowInputFor,
  WorkflowKind,
} from "@/types";
import type { AccessPrincipal } from "../adapters/index.ts";
import {
  DEMO_INSTITUTION_ID,
  type WorkspaceRepository,
  type WorkspaceWithVersion,
} from "../repositories/index.ts";

export type SeedVariant = "standard" | "conflict";

export interface WorkflowSeedPreset<TKind extends WorkflowKind = WorkflowKind> {
  workflowKind: TKind;
  variant: SeedVariant;
  title: string;
  description: string;
  inputPayload: WorkflowInputFor<TKind>;
  constraints: readonly ConstraintRule[];
  expectedConflicts: readonly string[];
}

function makeUuid(group: number, index: number): Uuid {
  const g = group.toString(16).padStart(4, "0");
  const n = index.toString(16).padStart(12, "0");
  return `10000000-${g}-4000-8000-${n}`;
}

const DEMO_SLOTS: readonly TimeSlot[] = [
  {
    id: makeUuid(1, 1),
    code: "MON-09",
    day: "MON",
    startTime: "09:00",
    endTime: "10:00",
    label: "Mon 09:00–10:00",
  },
  {
    id: makeUuid(1, 2),
    code: "MON-10",
    day: "MON",
    startTime: "10:00",
    endTime: "11:00",
    label: "Mon 10:00–11:00",
  },
  {
    id: makeUuid(1, 3),
    code: "TUE-09",
    day: "TUE",
    startTime: "09:00",
    endTime: "10:00",
    label: "Tue 09:00–10:00",
  },
  {
    id: makeUuid(1, 4),
    code: "TUE-10",
    day: "TUE",
    startTime: "10:00",
    endTime: "11:00",
    label: "Tue 10:00–11:00",
  },
  {
    id: makeUuid(1, 5),
    code: "WED-09",
    day: "WED",
    startTime: "09:00",
    endTime: "10:00",
    label: "Wed 09:00–10:00",
  },
  {
    id: makeUuid(1, 6),
    code: "WED-11",
    day: "WED",
    startTime: "11:00",
    endTime: "12:00",
    label: "Wed 11:00–12:00",
  },
];

const DEMO_ROOMS: readonly RoomResource[] = [
  {
    id: makeUuid(2, 1),
    code: "LH-101",
    name: "Lecture Hall 101",
    building: "Academic Block A",
    capacity: 70,
    capabilities: ["projector", "audio"],
  },
  {
    id: makeUuid(2, 2),
    code: "LH-102",
    name: "Lecture Hall 102",
    building: "Academic Block A",
    capacity: 55,
    capabilities: ["projector"],
  },
  {
    id: makeUuid(2, 3),
    code: "LAB-301",
    name: "Systems Lab 301",
    building: "Computing Wing",
    capacity: 40,
    capabilities: ["computers", "lab", "projector"],
  },
];

function makeConstraint(
  idIndex: number,
  workspaceId: Uuid,
  workflowKind: WorkflowKind,
  code: string,
  category: string,
  label: string,
  severity: "hard" | "soft",
  parameters: Record<string, string | number | boolean>
): ConstraintRule {
  return {
    id: makeUuid(9, idIndex),
    workspaceId,
    workflowKind,
    code,
    category,
    label,
    severity,
    ...(severity === "soft" ? { weight: 10 } : {}),
    parameters,
    sourceType: "template",
    confirmationStatus: "confirmed",
    confirmedBy: DEMO_INSTITUTION_ID,
    confirmedAt: "2026-12-20T06:00:00.000Z",
    isEnabled: true,
  };
}

function buildCoursePlannerSeed(variant: SeedVariant): WorkflowSeedPreset<"course-planner"> {
  const workspaceId = makeUuid(10, variant === "standard" ? 1 : 2);
  const baseCourses: CoursePlannerInputPayload["courses"] = [
    {
      id: makeUuid(3, 1),
      code: "CS101",
      title: "Foundations of Computing",
      credits: 4,
      departmentCode: "CSE",
      category: "CORE",
      expectedEnrollment: 60,
      requiredCapabilities: ["projector"],
    },
    {
      id: makeUuid(3, 2),
      code: "CS201",
      title: "Data Structures & Algorithms",
      credits: 4,
      departmentCode: "CSE",
      category: "CORE",
      expectedEnrollment: 52,
      requiredCapabilities: ["projector"],
    },
    {
      id: makeUuid(3, 3),
      code: "CS205",
      title: "Systems Programming Lab",
      credits: 2,
      departmentCode: "CSE",
      category: "LAB",
      expectedEnrollment: 35,
      requiredCapabilities: ["computers", "lab"],
    },
    {
      id: makeUuid(3, 4),
      code: "MA102",
      title: "Discrete Mathematics",
      credits: 4,
      departmentCode: "MATH",
      category: "CORE",
      expectedEnrollment: 50,
      requiredCapabilities: ["projector"],
    },
    {
      id: makeUuid(3, 5),
      code: "HS104",
      title: "Technical Communication",
      credits: 2,
      departmentCode: "HUM",
      category: "ABILITY",
      expectedEnrollment: 45,
      requiredCapabilities: ["audio"],
    },
  ];

  if (variant === "standard") {
    return {
      workflowKind: "course-planner",
      variant,
      title: "Demo CBCS Semester Plan (Standard)",
      description: "Synthetic 5-course CBCS schedule across 3 rooms and 6 slots.",
      inputPayload: {
        workflowKind: "course-planner",
        academicTerm: "Demo Fall 2026",
        creditPolicy: { minCredits: 12, maxCredits: 24, allowDecimalCredits: false },
        courses: baseCourses,
        rooms: DEMO_ROOMS,
        timeSlots: DEMO_SLOTS,
      },
      constraints: [
        makeConstraint(
          1,
          workspaceId,
          "course-planner",
          "SYS_ROOM_TIME_OVERLAP",
          "timing",
          "No overlapping time slots",
          "hard",
          { scope: "cohort" }
        ),
        makeConstraint(
          2,
          workspaceId,
          "course-planner",
          "SYS_ROOM_CAPACITY",
          "capacity",
          "Room capacity must fit enrollment",
          "hard",
          { strict: true }
        ),
      ],
      expectedConflicts: [],
    };
  }

  return {
    workflowKind: "course-planner",
    variant,
    title: "Demo CBCS Semester Plan (Conflict Case)",
    description: "Deliberate oversized enrollment and lab capability shortage.",
    inputPayload: {
      workflowKind: "course-planner",
      academicTerm: "Demo Fall 2026",
      creditPolicy: { minCredits: 12, maxCredits: 20, allowDecimalCredits: false },
      courses: [
        ...baseCourses,
        {
          id: makeUuid(3, 6),
          code: "CS399",
          title: "Large Auditorium Seminar",
          credits: 4,
          departmentCode: "CSE",
          category: "ELECTIVE",
          expectedEnrollment: 140,
          requiredCapabilities: ["projector"],
        },
        {
          id: makeUuid(3, 7),
          code: "EE220",
          title: "Embedded Hardware Lab",
          credits: 3,
          departmentCode: "ECE",
          category: "LAB",
          expectedEnrollment: 48,
          requiredCapabilities: ["oscilloscope", "lab"],
        },
      ],
      rooms: DEMO_ROOMS.slice(0, 2),
      timeSlots: DEMO_SLOTS.slice(0, 2),
    },
    constraints: [
      makeConstraint(
        3,
        workspaceId,
        "course-planner",
        "SYS_ROOM_CAPACITY",
        "capacity",
        "Room capacity must fit enrollment",
        "hard",
        { strict: true }
      ),
      makeConstraint(
        4,
        workspaceId,
        "course-planner",
        "SYS_ROOM_CAPABILITY",
        "resource",
        "Room must satisfy required capabilities",
        "hard",
        { strict: true }
      ),
    ],
    expectedConflicts: [
      "CS399 expectedEnrollment (140) exceeds largest available room capacity (70).",
      "EE220 requires oscilloscope capability unavailable in selected rooms.",
      "7 courses cannot fit into 2 rooms x 2 time slots (4 placements max).",
    ],
  };
}

function buildStudentArrangementSeed(
  variant: SeedVariant
): WorkflowSeedPreset<"student-arrangement"> {
  const workspaceId = makeUuid(10, variant === "standard" ? 3 : 4);
  const skillPool = [
    ["frontend", "ui"],
    ["backend", "sql"],
    ["data", "python"],
    ["testing", "docs"],
  ] as const;

  const count = variant === "standard" ? 12 : 10;
  const students: StudentArrangementInputPayload["students"] = Array.from(
    { length: count },
    (_, idx) => {
      const skills =
        variant === "conflict"
          ? idx === 0
            ? ["security", "backend"]
            : [...skillPool[idx % skillPool.length]!]
          : [...skillPool[idx % skillPool.length]!];
      return {
        id: makeUuid(4, idx + 1),
        studentNumber: `STU-DEMO-${String(idx + 1).padStart(3, "0")}`,
        displayName: `Demo Learner ${String(idx + 1).padStart(2, "0")}`,
        cohort: idx < 6 ? "COHORT-A" : "COHORT-B",
        departmentCode: idx % 2 === 0 ? "CSE" : "ECE",
        verifiedSkills: skills,
      };
    }
  );

  if (variant === "standard") {
    return {
      workflowKind: "student-arrangement",
      variant,
      title: "Demo Capstone Team Pods (Standard)",
      description: "12 synthetic learners grouped into balanced 3–4 member teams.",
      inputPayload: {
        workflowKind: "student-arrangement",
        cohortLabel: "Capstone Demo Batch 2026",
        policy: {
          minSize: 3,
          maxSize: 4,
          allowRemainderTeam: true,
          requiredSkillsPerTeam: ["frontend", "backend"],
          enableSensitiveBalanceRules: false,
        },
        students,
      },
      constraints: [
        makeConstraint(
          11,
          workspaceId,
          "student-arrangement",
          "STU_STUDENT_UNIQUE",
          "roster",
          "Each student appears in at most one team",
          "hard",
          { unique: true }
        ),
        makeConstraint(
          12,
          workspaceId,
          "student-arrangement",
          "STU_REQUIRED_SKILL_COVERAGE",
          "skills",
          "Cover frontend and backend in every pod",
          "soft",
          { minCovered: 2 }
        ),
      ],
      expectedConflicts: [],
    };
  }

  return {
    workflowKind: "student-arrangement",
    variant,
    title: "Demo Capstone Team Pods (Conflict Case)",
    description: "Deliberate shortage of verified security skill across 10 learners.",
    inputPayload: {
      workflowKind: "student-arrangement",
      cohortLabel: "Security Track Conflict Demo",
      policy: {
        minSize: 3,
        maxSize: 4,
        allowRemainderTeam: false,
        requiredSkillsPerTeam: ["security"],
        enableSensitiveBalanceRules: false,
      },
      students,
    },
    constraints: [
      makeConstraint(
        13,
        workspaceId,
        "student-arrangement",
        "STU_REQUIRED_SKILL_COVERAGE",
        "skills",
        "Every team must include security skill",
        "hard",
        { requiredSkill: "security" }
      ),
    ],
    expectedConflicts: [
      "Only 1 learner holds verified 'security' skill; cannot cover multiple teams.",
      "10 learners cannot form equal 3–4 member teams cleanly without remainder policy.",
    ],
  };
}

function buildSeats(
  roomId: Uuid,
  rows: number,
  columns: number,
  blockedLabels: Set<string>
): ExamSeat[] {
  const seats: ExamSeat[] = [];
  const roomSeedPrefix = Number.parseInt(roomId.slice(-2), 16) || 1;
  let seq = 1;
  for (let r = 1; r <= rows; r += 1) {
    for (let c = 1; c <= columns; c += 1) {
      const label = `R${r}C${c}`;
      seats.push({
        id: makeUuid(6, roomSeedPrefix * 100 + seq),
        roomId,
        label,
        row: r,
        column: c,
        isBlocked: blockedLabels.has(label),
        isAccessible: r === 1 && c === 1,
      });
      seq += 1;
    }
  }
  return seats;
}

function buildExamSeatingSeed(variant: SeedVariant): WorkflowSeedPreset<"exam-seating"> {
  const workspaceId = makeUuid(10, variant === "standard" ? 5 : 6);
  const candidateCount = variant === "standard" ? 12 : 14;

  const candidates: ExamSeatingInputPayload["candidates"] = Array.from(
    { length: candidateCount },
    (_, idx) => ({
      id: makeUuid(5, idx + 1),
      candidateNumber: `CAND-${String(idx + 101)}`,
      displayName: `Exam Candidate ${String(idx + 1).padStart(2, "0")}`,
      cohort: idx % 2 === 0 ? "CSE-2026" : "ECE-2026",
      courseCode: idx % 2 === 0 ? "CS301" : "EE210",
      requiresAccessibleSeat: idx === 0,
    })
  );

  const hallAId = makeUuid(2, 11);
  const hallBId = makeUuid(2, 12);

  const rooms: ExamSeatingInputPayload["rooms"] =
    variant === "standard"
      ? [
          {
            id: hallAId,
            code: "EXAM-A",
            name: "Exam Hall A",
            rows: 3,
            columns: 3,
            seats: buildSeats(hallAId, 3, 3, new Set(["R2C2"])),
          },
          {
            id: hallBId,
            code: "EXAM-B",
            name: "Exam Hall B",
            rows: 2,
            columns: 3,
            seats: buildSeats(hallBId, 2, 3, new Set()),
          },
        ]
      : [
          {
            id: hallAId,
            code: "EXAM-A",
            name: "Compact Exam Hall",
            rows: 3,
            columns: 4,
            seats: buildSeats(hallAId, 3, 4, new Set(["R1C2", "R2C1", "R2C3", "R3C4"])),
          },
        ];

  if (variant === "standard") {
    return {
      workflowKind: "exam-seating",
      variant,
      title: "Demo End-Sem Exam Seating (Standard)",
      description: "12 synthetic candidates allocated across 14 unblocked seats in 2 halls.",
      inputPayload: {
        workflowKind: "exam-seating",
        session: {
          id: makeUuid(7, 1),
          code: "ENDSEM-2026-S1",
          title: "Morning End-Semester Session",
          examDate: "2026-12-23",
          startTime: "09:30",
          endTime: "12:30",
        },
        policy: {
          enforceCohortAlternation: true,
          enforceCourseSeparation: true,
          minimumSeatGap: 0,
        },
        candidates,
        rooms,
      },
      constraints: [
        makeConstraint(
          21,
          workspaceId,
          "exam-seating",
          "EXAM_SEAT_BLOCKED",
          "seat",
          "Never assign blocked seats",
          "hard",
          { allowBlocked: false }
        ),
        makeConstraint(
          22,
          workspaceId,
          "exam-seating",
          "EXAM_COHORT_ALTERNATION",
          "separation",
          "Alternate cohorts along rows",
          "hard",
          { minimumGap: 1 }
        ),
      ],
      expectedConflicts: [],
    };
  }

  return {
    workflowKind: "exam-seating",
    variant,
    title: "Demo End-Sem Exam Seating (Conflict Case)",
    description: "Deliberate seat shortage: 14 candidates vs 8 unblocked seats.",
    inputPayload: {
      workflowKind: "exam-seating",
      session: {
        id: makeUuid(7, 2),
        code: "ENDSEM-2026-S2",
        title: "Overflow Exam Seating Check",
        examDate: "2026-12-24",
        startTime: "14:00",
        endTime: "17:00",
      },
      policy: {
        enforceCohortAlternation: true,
        enforceCourseSeparation: true,
        minimumSeatGap: 1,
      },
      candidates,
      rooms,
    },
    constraints: [
      makeConstraint(
        23,
        workspaceId,
        "exam-seating",
        "EXAM_ROOM_CAPACITY_EXCEEDED",
        "capacity",
        "Every candidate must fit into unblocked seats",
        "hard",
        { strict: true }
      ),
    ],
    expectedConflicts: [
      "14 candidates exceed 8 unblocked seats in EXAM-A (12 total seats minus 4 blocked).",
    ],
  };
}

function buildTeacherScheduleSeed(variant: SeedVariant): WorkflowSeedPreset<"teacher-schedule"> {
  const workspaceId = makeUuid(10, variant === "standard" ? 7 : 8);
  const faculty: TeacherScheduleInputPayload["faculty"] = [
    {
      id: makeUuid(8, 1),
      facultyCode: "FAC-101",
      displayName: "Prof. Demo Alpha",
      departmentCode: "CSE",
      minWeeklyHours: 2,
      maxWeeklyHours: variant === "standard" ? 6 : 2,
      maxConsecutiveHours: 2,
      availableWindows:
        variant === "standard"
          ? [
              { day: "MON", slotIds: [DEMO_SLOTS[0]!.id, DEMO_SLOTS[1]!.id] },
              { day: "TUE", slotIds: [DEMO_SLOTS[2]!.id, DEMO_SLOTS[3]!.id] },
            ]
          : [{ day: "MON", slotIds: [DEMO_SLOTS[0]!.id, DEMO_SLOTS[1]!.id] }],
    },
    {
      id: makeUuid(8, 2),
      facultyCode: "FAC-102",
      displayName: "Prof. Demo Beta",
      departmentCode: "MATH",
      minWeeklyHours: 2,
      maxWeeklyHours: 6,
      maxConsecutiveHours: 2,
      availableWindows: [
        { day: "TUE", slotIds: [DEMO_SLOTS[2]!.id, DEMO_SLOTS[3]!.id] },
        { day: "WED", slotIds: [DEMO_SLOTS[4]!.id, DEMO_SLOTS[5]!.id] },
      ],
    },
    {
      id: makeUuid(8, 3),
      facultyCode: "FAC-103",
      displayName: "Prof. Demo Gamma",
      departmentCode: "ECE",
      minWeeklyHours: 1,
      maxWeeklyHours: 4,
      maxConsecutiveHours: 2,
      availableWindows: [{ day: "WED", slotIds: [DEMO_SLOTS[4]!.id, DEMO_SLOTS[5]!.id] }],
    },
  ];

  const requirements: TeacherScheduleInputPayload["requirements"] =
    variant === "standard"
      ? [
          {
            id: makeUuid(8, 11),
            courseCode: "CS101",
            classGroup: "CSE-1A",
            facultyId: faculty[0]!.id,
            sessionsPerWeek: 2,
            requiredCapabilities: ["projector"],
            classSize: 60,
          },
          {
            id: makeUuid(8, 12),
            courseCode: "CS201",
            classGroup: "CSE-2A",
            facultyId: faculty[0]!.id,
            sessionsPerWeek: 1,
            requiredCapabilities: ["projector"],
            classSize: 50,
          },
          {
            id: makeUuid(8, 13),
            courseCode: "MA102",
            classGroup: "CSE-1A",
            facultyId: faculty[1]!.id,
            sessionsPerWeek: 2,
            requiredCapabilities: ["projector"],
            classSize: 50,
          },
          {
            id: makeUuid(8, 14),
            courseCode: "EE210",
            classGroup: "ECE-2A",
            facultyId: faculty[2]!.id,
            sessionsPerWeek: 2,
            requiredCapabilities: ["projector"],
            classSize: 45,
          },
        ]
      : [
          {
            id: makeUuid(8, 21),
            courseCode: "CS101",
            classGroup: "CSE-1A",
            facultyId: faculty[0]!.id,
            sessionsPerWeek: 5,
            requiredCapabilities: ["projector"],
            classSize: 60,
          },
        ];

  if (variant === "standard") {
    return {
      workflowKind: "teacher-schedule",
      variant,
      title: "Demo Faculty Timetable (Standard)",
      description: "3 synthetic faculty members scheduled across 6 slots and 3 rooms.",
      inputPayload: {
        workflowKind: "teacher-schedule",
        academicTerm: "Demo Fall 2026",
        faculty,
        requirements,
        rooms: DEMO_ROOMS,
        timeSlots: DEMO_SLOTS,
      },
      constraints: [
        makeConstraint(
          31,
          workspaceId,
          "teacher-schedule",
          "TCH_FACULTY_UNAVAILABLE",
          "availability",
          "Respect faculty availability windows",
          "hard",
          { strict: true }
        ),
        makeConstraint(
          32,
          workspaceId,
          "teacher-schedule",
          "TCH_MAX_CONSECUTIVE_HOURS",
          "workload",
          "Enforce max consecutive teaching hours",
          "hard",
          { maxConsecutiveHours: 2 }
        ),
      ],
      expectedConflicts: [],
    };
  }

  return {
    workflowKind: "teacher-schedule",
    variant,
    title: "Demo Faculty Timetable (Conflict Case)",
    description: "Deliberate workload overload: 5 sessions requested for 2-hour max faculty.",
    inputPayload: {
      workflowKind: "teacher-schedule",
      academicTerm: "Demo Fall 2026",
      faculty,
      requirements,
      rooms: DEMO_ROOMS,
      timeSlots: DEMO_SLOTS,
    },
    constraints: [
      makeConstraint(
        33,
        workspaceId,
        "teacher-schedule",
        "TCH_MAX_WEEKLY_HOURS",
        "workload",
        "Enforce faculty weekly workload cap",
        "hard",
        { strict: true }
      ),
    ],
    expectedConflicts: [
      "FAC-101 requires 5 sessions/week but has maxWeeklyHours = 2 and only 2 available slots.",
    ],
  };
}

export function getWorkflowSeedPreset<TKind extends WorkflowKind>(
  workflowKind: TKind,
  variant: SeedVariant = "standard"
): WorkflowSeedPreset<TKind> {
  switch (workflowKind) {
    case "course-planner":
      return buildCoursePlannerSeed(variant) as WorkflowSeedPreset<TKind>;
    case "student-arrangement":
      return buildStudentArrangementSeed(variant) as WorkflowSeedPreset<TKind>;
    case "exam-seating":
      return buildExamSeatingSeed(variant) as WorkflowSeedPreset<TKind>;
    case "teacher-schedule":
      return buildTeacherScheduleSeed(variant) as WorkflowSeedPreset<TKind>;
  }
}

export function getAllWorkflowSeedPresets(): readonly WorkflowSeedPreset[] {
  return [
    buildCoursePlannerSeed("standard"),
    buildCoursePlannerSeed("conflict"),
    buildStudentArrangementSeed("standard"),
    buildStudentArrangementSeed("conflict"),
    buildExamSeatingSeed("standard"),
    buildExamSeatingSeed("conflict"),
    buildTeacherScheduleSeed("standard"),
    buildTeacherScheduleSeed("conflict"),
  ];
}

export async function seedDemoWorkspacesIfEmpty(
  repository: WorkspaceRepository,
  principal: AccessPrincipal
): Promise<WorkspaceWithVersion[]> {
  const existing = await repository.list(principal, { includeArchived: true });
  if (existing.length > 0) {
    return [];
  }

  const presets: readonly WorkflowSeedPreset[] = [
    buildCoursePlannerSeed("standard"),
    buildStudentArrangementSeed("standard"),
    buildExamSeatingSeed("standard"),
    buildTeacherScheduleSeed("standard"),
  ];

  const created: WorkspaceWithVersion[] = [];
  for (const preset of presets) {
    const initialDataset: InputDataset = {
      id: randomUUID(),
      workspaceId: DEMO_INSTITUTION_ID,
      versionNumber: 1,
      workflowKind: preset.workflowKind,
      payload: preset.inputPayload,
      sourceBatchIds: [],
      normalizationWarnings: [],
      updatedAt: new Date().toISOString(),
    };

    const item = await repository.create(principal, {
      workflowKind: preset.workflowKind,
      title: preset.title,
      description: preset.description,
      isDemo: true,
      initialInputDataset: initialDataset,
      initialConstraints: preset.constraints,
      changeSummary: "Seeded synthetic demo workspace (CP-29)",
    });
    created.push(item);
  }

  return created;
}
