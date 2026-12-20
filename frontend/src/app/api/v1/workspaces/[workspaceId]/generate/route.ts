import { createWorkspaceGenerationHandlers } from "@/server/http";

export const dynamic = "force-dynamic";

export const { POST } = createWorkspaceGenerationHandlers();
