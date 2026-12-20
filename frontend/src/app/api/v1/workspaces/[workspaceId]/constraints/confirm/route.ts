import { createWorkspaceConstraintHandlers } from "@/server/http";

export const dynamic = "force-dynamic";

const { confirmPOST } = createWorkspaceConstraintHandlers();

export const POST = confirmPOST;
