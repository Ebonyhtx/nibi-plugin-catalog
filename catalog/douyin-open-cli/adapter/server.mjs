import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createCliRunner } from "./lib/cli.mjs";
import {
  DEFAULT_RELEASE_BASE,
  DEFAULT_VERSION,
} from "./lib/install.mjs";
import { runMcpServer } from "./lib/mcp.mjs";
import { createTools } from "./lib/tools.mjs";

function readPackageVersion() {
  try {
    const manifest = JSON.parse(readFileSync(new URL("./plugin.json", import.meta.url), "utf8"));
    return typeof manifest.version === "string" ? manifest.version : "0.1.0";
  } catch {
    return "0.1.0";
  }
}

function parsePrefixArgs(raw) {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.every((item) => typeof item === "string") ? parsed : [];
  } catch {
    return [];
  }
}

function log(message) {
  process.stderr.write(`[douyin-open-cli] ${message}\n`);
}

const dataDir = resolve(
  process.env.NIBI_PLUGIN_DATA || join(tmpdir(), "nibi-douyin-open-cli"),
);
const autoInstall = process.env.DOUYIN_CLI_AUTO_INSTALL !== "0";
const version = process.env.DOUYIN_CLI_VERSION || DEFAULT_VERSION;
const releaseBase = process.env.DOUYIN_CLI_RELEASE_BASE || DEFAULT_RELEASE_BASE;
const prefixArgs = parsePrefixArgs(process.env.DOUYIN_CLI_ARGS_PREFIX);

const runner = createCliRunner({
  dataDir,
  autoInstall,
  version,
  releaseBase,
  prefixArgs,
  logger: log,
});

const tools = createTools({ runner, logger: log });

// 启动即准备官方 CLI；不阻塞 MCP initialize，工具第一次调用时会等待同一个 Promise。
runner.ensure().catch((error) => {
  log(`CLI preparation failed: ${error instanceof Error ? error.message : String(error)}`);
});

process.on("unhandledRejection", (error) => {
  log(`unhandled rejection: ${error instanceof Error ? error.message : String(error)}`);
});

await runMcpServer({
  name: "douyin-open-cli",
  version: readPackageVersion(),
  tools,
  logger: log,
});
