import { createWorkspaceConstraintHandlers } from "@/server/http";

export const dynamic = "force-dynamic";

const { interpretPOST } = createWorkspaceConstraintHandlers();

export const POST = interpretPOST;
