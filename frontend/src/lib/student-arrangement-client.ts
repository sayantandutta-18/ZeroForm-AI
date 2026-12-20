import type {
  StudentArrangementInputPayload,
  StudentRosterEntry,
  StudentTeamPod,
} from "../types/index.ts";

export interface StudentPodView {
  teamId: string;
  teamLabel: string;
  isLocked: boolean;
  members: readonly StudentRosterEntry[];
  coveredSkills: readonly string[];
  missingSkills: readonly string[];
  isSizeOutOfBounds: boolean;
}

export interface StudentArrangementViewSummary {
  pods: readonly StudentPodView[];
  unassignedStudents: readonly StudentRosterEntry[];
  duplicateStudentIds: readonly string[];
  totalEligibleCount: number;
  assignedCount: number;
  unassignedCount: number;
}

export function buildStudentArrangementView(
  inputPayload: StudentArrangementInputPayload | null,
  teams: readonly StudentTeamPod[],
  unassignedIds: readonly string[]
): StudentArrangementViewSummary {
  if (!inputPayload) {
    return {
      pods: [],
      unassignedStudents: [],
      duplicateStudentIds: [],
      totalEligibleCount: 0,
      assignedCount: 0,
      unassignedCount: 0,
    };
  }

  const studentMap = new Map(inputPayload.students.map((s) => [s.id, s]));
  const eligibleStudents = inputPayload.students.filter((s) => !s.isExcluded);
  const membershipCounts = new Map<string, number>();

  for (const team of teams) {
    for (const memberId of team.memberStudentIds) {
      membershipCounts.set(memberId, (membershipCounts.get(memberId) ?? 0) + 1);
    }
  }

  const duplicateStudentIds = Array.from(membershipCounts.entries())
    .filter(([, count]) => count > 1)
    .map(([id]) => id);

  const requiredSkills = inputPayload.policy.requiredSkillsPerTeam;
  const { minSize, maxSize, allowRemainderTeam } = inputPayload.policy;

  const pods: StudentPodView[] = teams.map((team, idx) => {
    const members = team.memberStudentIds
      .map((id) => studentMap.get(id))
      .filter((s): s is StudentRosterEntry => Boolean(s));

    const skillSet = new Set(members.flatMap((m) => m.verifiedSkills));
    const coveredSkills = requiredSkills.filter((skill) => skillSet.has(skill));
    const missingSkills = requiredSkills.filter((skill) => !skillSet.has(skill));

    const isRemainderCandidate = allowRemainderTeam && idx === teams.length - 1;
    const isSizeOutOfBounds =
      members.length > maxSize || (!isRemainderCandidate && members.length < minSize);

    return {
      teamId: team.teamId,
      teamLabel: team.teamLabel,
      isLocked: team.isLocked,
      members,
      coveredSkills,
      missingSkills,
      isSizeOutOfBounds,
    };
  });

  const assignedSet = new Set(teams.flatMap((t) => t.memberStudentIds));
  const explicitUnassigned = new Set(unassignedIds);
  const unassignedStudents =
    teams.length > 0 || unassignedIds.length > 0
      ? eligibleStudents.filter((s) => explicitUnassigned.has(s.id) || !assignedSet.has(s.id))
      : [];

  return {
    pods,
    unassignedStudents,
    duplicateStudentIds,
    totalEligibleCount: eligibleStudents.length,
    assignedCount: assignedSet.size,
    unassignedCount: unassignedStudents.length,
  };
}

export function moveStudentBetweenPods(
  teams: readonly StudentTeamPod[],
  studentId: string,
  fromTeamId: string,
  toTeamId: string
): StudentTeamPod[] {
  if (fromTeamId === toTeamId) {
    return [...teams];
  }
  const targetExists = teams.some((t) => t.teamId === toTeamId);
  if (!targetExists) {
    return [...teams];
  }

  return teams.map((team) => {
    if (team.teamId === fromTeamId) {
      return {
        ...team,
        memberStudentIds: team.memberStudentIds.filter((id) => id !== studentId),
      };
    }
    if (team.teamId === toTeamId) {
      if (team.memberStudentIds.includes(studentId)) {
        return team;
      }
      return {
        ...team,
        memberStudentIds: [...team.memberStudentIds, studentId],
      };
    }
    return team;
  });
}

export function toggleTeamPodLocked(
  teams: readonly StudentTeamPod[],
  teamId: string
): StudentTeamPod[] {
  return teams.map((team) =>
    team.teamId === teamId ? { ...team, isLocked: !team.isLocked } : team
  );
}
