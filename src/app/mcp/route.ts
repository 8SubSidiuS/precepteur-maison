import { mcpRequest } from "@/server/agent/mcp";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export { mcpRequest as POST, mcpRequest as GET, mcpRequest as DELETE };
