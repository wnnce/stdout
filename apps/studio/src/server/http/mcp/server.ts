/**
 * The MCP endpoint (Design 06 §3.3): Streamable HTTP without sessions, answering in JSON, so each
 * request stands alone and runs the same under Bun and on Workers. Every request gets a server
 * with only the tools its caller may use.
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { CfWorkerJsonSchemaValidator } from "@modelcontextprotocol/sdk/validation/cfworker";
import { allows, type Caller } from "../../domain/access";
import { AppError } from "../../domain/errors";
import type { Logger } from "../../platform/logger";
import type { AgentService } from "../../services/agent";
import { INSTRUCTIONS, TOOLS } from "./tools";

export const MCP_SERVER_NAME = "stdout-studio";
const MCP_SERVER_VERSION = "1.0.0";

export interface McpDeps {
  readonly agent: AgentService;
  readonly logger: Logger;
}

/** A tool's answer, or its failure as the agent should see it. */
async function answer(
  name: string,
  work: () => Promise<string>,
  logger: Logger,
): Promise<CallToolResult> {
  try {
    return { content: [{ type: "text", text: await work() }] };
  } catch (error) {
    if (error instanceof AppError) {
      return {
        content: [{ type: "text", text: `${error.code}: ${error.message}` }],
        isError: true,
      };
    }
    logger.error("mcp tool failed", { tool: name, error });
    return { content: [{ type: "text", text: "服务器出错了，请查看日志" }], isError: true };
  }
}

/** An MCP server offering `caller` the tools its access allows. */
export function createMcpServer(caller: Caller | null, deps: McpDeps): McpServer {
  const server = new McpServer(
    { name: MCP_SERVER_NAME, version: MCP_SERVER_VERSION },
    {
      instructions: INSTRUCTIONS,
      // The default (ajv) compiles schemas to code at runtime, which Workers forbid.
      jsonSchemaValidator: new CfWorkerJsonSchemaValidator(),
    },
  );
  for (const tool of TOOLS) {
    if (!allows(caller, tool.access)) continue;
    tool.attach(
      (name, config, handler) =>
        server.registerTool(name, config, (args) => answer(name, () => handler(args), deps.logger)),
      deps.agent,
    );
  }
  return server;
}

/** Answers one MCP request (POST); the caller has passed the route's access check. */
export async function handleMcpRequest(
  request: Request,
  caller: Caller | null,
  deps: McpDeps,
): Promise<Response> {
  const server = createMcpServer(caller, deps);
  // No session id generator: stateless.
  const transport = new WebStandardStreamableHTTPServerTransport({ enableJsonResponse: true });
  await server.connect(transport);
  try {
    return await transport.handleRequest(request);
  } finally {
    // A JSON answer is complete once returned; nothing outlives the request.
    await server.close();
  }
}
