import { configuredMcpOrigin } from "@/server/agent/service";
import { agentError } from "@/server/agent/http";
import { jsonNoStore } from "@/server/sync/http";
import { SCOPE } from "@/server/agent/auth";
export const dynamic = "force-dynamic";
export function GET() {
  try {
    const origin = configuredMcpOrigin();
    return jsonNoStore({
      resource: `${origin}/mcp`,
      authorization_servers: [origin],
      scopes_supported: SCOPE.split(" "),
      bearer_methods_supported: ["header"],
    });
  } catch (e) {
    return agentError(e);
  }
}
