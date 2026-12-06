import { createInterface } from "node:readline";

function writeMessage(message) {
  process.stdout.write(`${JSON.stringify(message)}\n`);
}

function normalizeToolResult(result) {
  if (result == null) return { content: [] };
  if (typeof result === "string") {
    return { content: [{ type: "text", text: result }] };
  }
  if (Array.isArray(result.content)) {
    return result;
  }
  if (result.structuredContent !== undefined) {
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(result.structuredContent, null, 2),
        },
      ],
      ...result,
    };
  }
  return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
}

export function createMcpServer(input) {
  const { name, version, tools, logger = () => {} } = input;
  const toolsByName = new Map(tools.map((tool) => [tool.name, tool]));

  async function callTool(params) {
    const toolName = params?.name;
    const args = params?.arguments ?? {};
    const tool = toolsByName.get(toolName);
    if (!tool) {
      return {
        content: [{ type: "text", text: `Unknown tool: ${String(toolName)}` }],
        isError: true,
      };
    }
    if (typeof args !== "object" || args === null || Array.isArray(args)) {
      return {
        content: [{ type: "text", text: "Tool arguments must be an object" }],
        isError: true,
      };
    }
    try {
      const result = await tool.handler(args);
      return normalizeToolResult(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      logger(`tool ${toolName} failed: ${message}`);
      return {
        content: [{ type: "text", text: message }],
        isError: true,
      };
    }
  }

  async function dispatch(message) {
    if (!message || typeof message !== "object") {
      return {
        jsonrpc: "2.0",
        id: null,
        error: { code: -32600, message: "Invalid Request" },
      };
    }
    const { id, method, params } = message;
    const isNotification = id === undefined || id === null;

    if (method === "initialize") {
      return {
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: params?.protocolVersion || "2024-11-05",
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name, version },
          instructions:
            "Use these tools to operate the official Douyin Open CLI (1.0.12+): call status first; during QR login, embed data.qr_image_path via Markdown image syntax in the reply body and format data.verification_url as a clickable Markdown link; read-only tools are video_list, video_text, and user_favorites (keep large numeric video_id values as strings).",
        },
      };
    }
    if (method === "notifications/initialized" || method === "initialized") {
      return null;
    }
    if (method === "notifications/cancelled" || method === "notifications/progress") {
      return null;
    }
    if (method === "ping") {
      return { jsonrpc: "2.0", id, result: {} };
    }
    if (method === "tools/list") {
      return {
        jsonrpc: "2.0",
        id,
        result: {
          tools: tools.map((tool) => ({
            name: tool.name,
            description: tool.description,
            inputSchema: tool.inputSchema,
          })),
        },
      };
    }
    if (method === "tools/call") {
      const result = await callTool(params);
      return { jsonrpc: "2.0", id, result };
    }
    if (isNotification) return null;
    return {
      jsonrpc: "2.0",
      id,
      error: { code: -32601, message: `Method not found: ${String(method)}` },
    };
  }

  async function handleMessage(message) {
    if (Array.isArray(message)) {
      const responses = await Promise.all(message.map((item) => dispatch(item)));
      return responses.filter(Boolean);
    }
    return dispatch(message);
  }

  async function handleLine(line) {
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      writeMessage({
        jsonrpc: "2.0",
        id: null,
        error: { code: -32700, message: "Parse error" },
      });
      return;
    }
    try {
      const response = await handleMessage(message);
      if (Array.isArray(response)) {
        if (response.length > 0) writeMessage(response);
      } else if (response) {
        writeMessage(response);
      }
    } catch (error) {
      const messageId = Array.isArray(message) ? null : message?.id ?? null;
      const text = error instanceof Error ? error.message : String(error);
      logger(`protocol error: ${text}`);
      writeMessage({
        jsonrpc: "2.0",
        id: messageId,
        error: { code: -32603, message: "Internal error" },
      });
    }
  }

  return { handleLine, handleMessage, tools };
}

export async function runMcpServer(input) {
  const server = createMcpServer(input);
  const lines = createInterface({ input: process.stdin, crlfDelay: Infinity });
  let chain = Promise.resolve();
  lines.on("line", (line) => {
    if (!line.trim()) return;
    chain = chain.then(() => server.handleLine(line));
  });
  await new Promise((resolvePromise) => lines.on("close", resolvePromise));
  await chain;
  return server;
}
