import { configuredMcpOrigin } from "@/server/agent/service";
import { agentError } from "@/server/agent/http";
import { jsonNoStore } from "@/server/sync/http";
import { SCOPE } from "@/server/agent/auth";
export const dynamic = "force-dynamic";
export function GET() {
  try {
    const origin = configuredMcpOrigin();
    return jsonNoStore({
      issuer: origin,
      authorization_response_iss_parameter_supported: true,
      authorization_endpoint: `${origin}/oauth/authorize`,
      token_endpoint: `${origin}/api/agent/oauth/token`,
      response_types_supported: ["code"],
      grant_types_supported: ["authorization_code", "refresh_token"],
      code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: [
        "client_secret_post",
        "client_secret_basic",
        "none",
      ],
      client_id_metadata_document_supported: true,
      scopes_supported: SCOPE.split(" "),
    });
  } catch (e) {
    return agentError(e);
  }
}
