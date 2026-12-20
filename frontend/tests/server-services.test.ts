import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { LocalDemoPersistenceAdapter, type AccessPrincipal } from "../src/server/adapters/index.ts";
import {
  ExportService,
  GenerationService,
  ImportService,
  InterpretationService,
  ServiceError,
  ValidationService,
  WorkspaceService,
  createServerServices,
  type ServiceContext,
} from "../src/server/services/index.ts";

const DEMO_PRINCIPAL: AccessPrincipal = {
  isAuthenticated: false,
  isDemoMode: true,
};

const CTX: ServiceContext = {
  principal: DEMO_PRINCIPAL,
  requestId: "req-cp31-test",
};

test("CP-31 createServerServices wires all 6 server services cleanly", async () => {
  const services = createServerServices({
    adapter: new LocalDemoPersistenceAdapter(),
  });

  assert.equal(services.workspaces instanceof WorkspaceService, true);
  assert.equal(services.imports instanceof ImportService, true);
  assert.equal(services.interpretation instanceof InterpretationService, true);
  assert.equal(services.validation instanceof ValidationService, true);
  assert.equal(services.generation instanceof GenerationService, true);
  assert.equal(services.exports instanceof ExportService, true);

  // Create workspace with synthetic demo seed
  const created = await services.workspaces.createWorkspace(CTX, {
    workflowKind: "course-planner",
    title: "Service Layer Demo Plan",
    loadDemoSeed: true,
  });
  assert.equal(created.workspace.currentVersion, 2);

  // Import CSV preview
  const imported = await services.imports.importCsvPreview(CTX, created.workspace.id, {
    expectedVersion: 2,
    fileName: "courses.csv",
    mimeType: "text/csv",
    content: "code,title,credits\nCS401,Distributed Systems,4",
  });
  assert.equal(imported.batch.status, "needs_review");
  assert.equal(imported.records.length, 1);
  assert.equal(imported.workspaceVersion, 3);

  // Interpret rule -> stays pending_confirmation until confirmed
  const interpreted = await services.interpretation.interpretInstruction(
    CTX,
    created.workspace.id,
    {
      expectedVersion: imported.workspaceVersion,
      instruction: "Avoid scheduling core labs after 16:00.",
    }
  );
  assert.equal(interpreted.proposedConstraints[0]?.confirmationStatus, "pending_confirmation");

  // Generate schedule (creates pre-generation snapshot v4 -> v5 -> v6)
  const generated = await services.generation.generateSchedule(CTX, created.workspace.id, {
    expectedVersion: interpreted.workspaceVersion,
  });
  assert.equal(generated.workspace.status, "GENERATED");
  assert.equal(generated.workspace.currentVersion, 6);

  // Validate workspace (v6 -> v7): stub solver (pre-CP-38) emits 0 credits so CBCS_CREDIT_MIN triggers
  const report = await services.validation.validateWorkspace(CTX, created.workspace.id, {
    expectedVersion: 6,
  });
  assert.equal(report.isValid, false);
  assert.equal(
    report.findings.some((finding) => finding.ruleCode === "CBCS_CREDIT_MIN"),
    true
  );

  // Export CSV (at v7)
  const exported = await services.exports.exportWorkspace(CTX, created.workspace.id, {
    expectedVersion: 7,
    format: "csv",
  });
  assert.equal(exported.fileName, "course-planner-v7.csv");
  assert.equal(exported.mimeType.includes("text/csv"), true);
});

test("CP-31 services reject invalid input and prevent client-side leakage", async () => {
  const services = createServerServices({
    adapter: new LocalDemoPersistenceAdapter(),
  });

  await assert.rejects(
    () =>
      services.workspaces.createWorkspace(CTX, {
        workflowKind: "invalid-kind",
        title: "",
      }),
    (err: unknown) => err instanceof ServiceError && err.code === "VALIDATION_FAILED"
  );

  // Verify no UI/client component or feature imports server services
  const clientDirs = [
    path.resolve(process.cwd(), "src", "components"),
    path.resolve(process.cwd(), "src", "features"),
  ];
  for (const dir of clientDirs) {
    if (!fs.existsSync(dir)) continue;
    const stack = [dir];
    while (stack.length > 0) {
      const current = stack.pop()!;
      for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
        const full = path.join(current, entry.name);
        if (entry.isDirectory()) {
          stack.push(full);
        } else if (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) {
          const text = fs.readFileSync(full, "utf8");
          assert.equal(text.includes("server/services"), false, `Leak in ${full}`);
        }
      }
    }
  }
});
