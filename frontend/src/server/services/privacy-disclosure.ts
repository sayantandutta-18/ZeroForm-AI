/**
 * Machine-readable privacy and data-handling disclosure for `/api/v1/health` (CP-76).
 * Reflects active persistence, synthetic demo mode, AI minimization, and deletion behavior.
 */

import type { AiProviderStatus } from "../adapters/index.ts";
import type { SafeEnvSummary } from "../env.ts";

export interface DataHandlingDisclosure {
  syntheticDemoOnly: boolean;
  storedCategories: readonly string[];
  aiTransmission: {
    enabled: boolean;
    provider: AiProviderStatus["provider"];
    minimizedAndRedacted: true;
    excludesInternalIdsAndSecrets: true;
  };
  exports: {
    cacheControl: "no-store";
    formulaAndXssProtected: true;
  };
  deletionPolicy: {
    unpublishedCascadeDeletesChildren: true;
    publishedImmutableRequiresArchive: true;
    auditTrailDetachedOnDelete: true;
  };
  documentationPath: "docs/05-operations/PRIVACY_AND_DATA_RETENTION.md";
}

/** Builds a safe runtime data-handling summary without exposing configuration secrets. */
export function getDataHandlingDisclosure(
  envSummary: SafeEnvSummary,
  aiStatus: AiProviderStatus
): DataHandlingDisclosure {
  return {
    syntheticDemoOnly: envSummary.demoMode,
    storedCategories: [
      "workspaces",
      "workspace_versions",
      "import_batches",
      "extraction_records",
      "constraints_and_schedules",
      "audit_events",
    ],
    aiTransmission: {
      enabled: aiStatus.enabled,
      provider: aiStatus.provider,
      minimizedAndRedacted: true,
      excludesInternalIdsAndSecrets: true,
    },
    exports: {
      cacheControl: "no-store",
      formulaAndXssProtected: true,
    },
    deletionPolicy: {
      unpublishedCascadeDeletesChildren: true,
      publishedImmutableRequiresArchive: true,
      auditTrailDetachedOnDelete: true,
    },
    documentationPath: "docs/05-operations/PRIVACY_AND_DATA_RETENTION.md",
  };
}
