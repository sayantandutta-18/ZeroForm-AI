import { createWorkspaceExportHandlers } from "@/server/http";

export const dynamic = "force-dynamic";

export const { GET, POST } = createWorkspaceExportHandlers();
