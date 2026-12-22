import { parse as parseMediaType } from "content-type";
import {
  createMcpHandler,
  isJSONRPCErrorResponse,
  isJsonContentType,
  isLegacyRequest,
  parseJSONRPCMessage,
  ProtocolError,
  ProtocolErrorCode,
  Server,
  specTypeSchemas,
  WebStandardStreamableHTTPServerTransport,
  type JSONRPCRequest,
  type Result,
  type ServerContext,
} from "@modelcontextprotocol/server";
import { readJsonLimited } from "@/server/body";
import { jsonNoStore } from "@/server/sync/http";

export const MCP_BODY_LIMIT = 256 * 1024;
// March 2025 requires batches; the 2024 revisions use the older HTTP+SSE transport.
const LEGACY_VERSIONS = ["2025-11-25", "2025-06-18"] as const;
export const MCP_PROTOCOL_VERSIONS: readonly string[] = ["2026-07-28", ...LEGACY_VERSIONS];
const MCP_ACCEPT = "application/json, text/event-stream";

function acceptsMcpResponses(header: string) {
  if (header === MCP_ACCEPT) return true;
  // The media type parser silently drops incomplete quoted parameters, which
  // would turn an unreadable quality value into an implicit q=1.
  if (header.replace(/"(?:[^"\\]|\\.)*"/g, "").includes('"')) return false;
  const preferences = new Map<string, { specificity: number; weight: number }>();
  for (let start = 0; start < header.length;) {
    const { type, parameters, index } = parseMediaType(header, { start, comma: true });
    start = index + 1;
    if (type !== "application/json" && type !== "text/event-stream") continue;
    const { q = "1", charset, ...other } = parameters;
    if (Object.keys(other).length || (charset !== undefined && charset.toLowerCase() !== "utf-8")) continue;
    if (!/^(0(\.\d{0,3})?|1(\.0{0,3})?)$/.test(q)) continue;
    const specificity = charset === undefined ? 0 : 1;
    const weight = Number(q);
    const previous = preferences.get(type);
    if (!previous || specificity > previous.specificity || (specificity === previous.specificity && weight > previous.weight))
      preferences.set(type, { specificity, weight });
  }
  return (preferences.get("application/json")?.weight ?? 0) > 0 && (preferences.get("text/event-stream")?.weight ?? 0) > 0;
}

function transportError(status: number, code: number, message: string, id?: string | number) {
  return jsonNoStore({ jsonrpc: "2.0", id, error: { code, message } }, { status });
}

/** Buffer one MCP message before taking the family lock. Only validated messages enter the SDK. */
export async function readMcpPost(request: Request) {
  if (!acceptsMcpResponses(request.headers.get("accept") ?? ""))
    return transportError(406, -32000, "Accept doit inclure application/json et text/event-stream.");
  if (!isJsonContentType(request.headers.get("content-type")))
    return transportError(415, -32000, "Content-Type doit être application/json.");

  const body = await readJsonLimited(request, MCP_BODY_LIMIT, { fatal: true });
  if (!body.ok) {
    if (body.reason === "too-large") return transportError(413, -32000, "Le message MCP dépasse 256 Kio.");
    return transportError(400, ProtocolErrorCode.ParseError, "Le message doit contenir du JSON encodé en UTF-8.");
  }
  let message: ReturnType<typeof parseJSONRPCMessage>;
  try {
    message = parseJSONRPCMessage(body.body);
  } catch {
    return transportError(400, ProtocolErrorCode.InvalidRequest, "Un seul message JSON-RPC 2.0 est attendu.");
  }

  // Normalize the negotiated MIME types for the 2025 transport's literal Accept check.
  const headers = new Headers(request.headers);
  headers.set("accept", MCP_ACCEPT);
  const sdkRequest = new Request(request.url, { method: request.method, headers, signal: request.signal });
  return { sdkRequest, message };
}

export function unsupportedMcpVersion() {
  return jsonNoStore({ jsonrpc: "2.0", error: {
    code: -32000, message: "Version MCP incompatible.", data: { supported: MCP_PROTOCOL_VERSIONS },
  } }, { status: 400 });
}

const catalogRequests = {
  "tools/call": specTypeSchemas.CallToolRequest,
  "tools/list": specTypeSchemas.ListToolsRequest,
  "resources/list": specTypeSchemas.ListResourcesRequest,
  "resources/templates/list": specTypeSchemas.ListResourceTemplatesRequest,
  "resources/read": specTypeSchemas.ReadResourceRequest,
  "prompts/list": specTypeSchemas.ListPromptsRequest,
  "prompts/get": specTypeSchemas.GetPromptRequest,
};

export class ParentMcpServer extends Server {
  protected override _wrapHandler(
    method: string,
    handler: (request: JSONRPCRequest, ctx: ServerContext) => Promise<Result>,
  ) {
    const wrapped = super._wrapHandler(method, handler);
    if (!Object.hasOwn(catalogRequests, method)) return wrapped;
    const schema = catalogRequests[method as keyof typeof catalogRequests];
    // The SDK's handler validation throws a plain Error for some schema
    // failures. Validate the public fields before dispatch so they stay client errors.
    return async (request: JSONRPCRequest, ctx: ServerContext) => {
      if (schema["~standard"].validate(request).issues)
        throw new ProtocolError(ProtocolErrorCode.InvalidParams, "Paramètres MCP invalides.");
      return wrapped(request, ctx);
    };
  }
}

type McpPost = Exclude<Awaited<ReturnType<typeof readMcpPost>>, Response>;

export async function serveMcpPost({ sdkRequest, message }: McpPost, createServer: () => Server): Promise<Response> {
  if (!await isLegacyRequest(sdkRequest, message)) {
    const handler = createMcpHandler(createServer, {
      legacy: "reject",
      maxRequestBodySize: MCP_BODY_LIMIT,
      // This catalog does not publish subscription events.
      maxSubscriptions: 0,
    });
    return handler.fetch(sdkRequest, { parsedBody: message });
  }

  const version = sdkRequest.headers.get("MCP-Protocol-Version");
  if (version !== null && !LEGACY_VERSIONS.some(supported => supported === version)) return unsupportedMcpVersion();

  let resourceUri: string | undefined;
  if ("id" in message && "method" in message) {
    if (message.method === "initialize") {
      const init = specTypeSchemas.InitializeRequest["~standard"].validate(message);
      if (init.issues)
        return transportError(200, ProtocolErrorCode.InvalidParams, "Paramètres d’initialisation MCP invalides.", message.id);
      if (!LEGACY_VERSIONS.some(version => version === init.value.params.protocolVersion))
        message = { ...message, params: { ...message.params, protocolVersion: LEGACY_VERSIONS[0] } };
    } else if (message.method === "resources/read" && typeof message.params?.uri === "string") {
      resourceUri = message.params.uri;
    } else if (message.method === "tools/call" && message.params?.task !== undefined) {
      return transportError(200, ProtocolErrorCode.MethodNotFound, "Le mode tâche est indisponible pour tools/call.", message.id);
    }
  }

  // Keep the established 2025 JSON response mode. The SDK's built-in 2025 fallback
  // streams its replies, while the OAuth scope challenge here needs the final result.
  const server = createServer();
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
    maxRequestBodySize: MCP_BODY_LIMIT,
  });
  try {
    await server.connect(transport);
    const response = await transport.handleRequest(sdkRequest, { parsedBody: message });
    if (resourceUri === undefined || response.status !== 200) return response;

    // v2 normalizes ResourceNotFound to InvalidParams. Preserve the existing
    // 2025 wire code only for the catalog's typed missing-resource diagnostic.
    const reply: unknown = await response.clone().json();
    if (!isJSONRPCErrorResponse(reply) || reply.error.code !== ProtocolErrorCode.InvalidParams) return response;
    const data = reply.error.data;
    if (!data || typeof data !== "object" || !("uri" in data) || data.uri !== resourceUri || Object.keys(data).length !== 1)
      return response;
    return Response.json({ ...reply, error: { ...reply.error, code: ProtocolErrorCode.ResourceNotFound } }, {
      status: response.status,
      headers: response.headers,
    });
  } finally {
    await server.close();
  }
}
