import { createHealthHandlers } from "@/server/http";

export const dynamic = "force-dynamic";

export const { GET } = createHealthHandlers();
