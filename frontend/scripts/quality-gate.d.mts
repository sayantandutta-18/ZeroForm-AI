export interface QualityGateStage {
  name: string;
  command: string;
  args: string[];
}

export interface QualityGateStageResult {
  name: string;
  status: "passed" | "failed" | "skipped";
  durationMs: number;
  exitCode: number | null;
}

export interface QualityGateReport {
  status: "passed" | "failed";
  exitCode: 0 | 1;
  failedStage: string | null;
  stages: QualityGateStageResult[];
}

export interface RunQualityGateOptions {
  cwd?: string;
  executor?: (stage: QualityGateStage) => { status: number | null };
}

export function buildDefaultStages(options?: { withInstall?: boolean }): QualityGateStage[];
export function runQualityGate(
  stages: QualityGateStage[],
  options?: RunQualityGateOptions
): QualityGateReport;
