import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { onePixelPng } from "./helpers.mjs";

const serverPath = join(
  process.cwd(),
  "catalog",
  "douyin-open-cli",
  "adapter",
  "server.mjs",
);
const fakeCli = join(process.cwd(), "tests", "fixtures", "fake-cli.mjs");

function startServer(env) {
  const child = spawn(process.execPath, [serverPath], {
    env,
    stdio: ["pipe", "pipe", "pipe"],
    windowsHide: true,
  });
  const lines = createInterface({ input: child.stdout, crlfDelay: Infinity });
  const pending = new Map();
  let nextId = 1;
  let stderr = "";
  child.stderr.on("data", (chunk) => {
    stderr += chunk.toString("utf8");
  });
  lines.on("line", (line) => {
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      return;
    }
    if (message.id !== undefined && pending.has(message.id)) {
      const { resolve, reject } = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) reject(new Error(JSON.stringify(message.error)));
      else resolve(message.result);
    }
  });
  return {
    child,
    stderr: () => stderr,
    request(method, params) {
      const id = nextId;
      nextId += 1;
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
      });
    },
    close() {
      child.stdin.end();
      child.kill("SIGKILL");
    },
  };
}

test("MCP server exposes status, login and guarded publishing", async () => {
  const dir = mkdtempSync(join(tmpdir(), "nibi-mcp-test-"));
  const qrPath = join(dir, "douyin-login-123.png");
  const video = join(dir, "video.mp4");
  writeFileSync(video, "fake video");
  const env = {
    ...process.env,
    NIBI_PLUGIN_DATA: join(dir, "data"),
    DOUYIN_CLI_AUTO_INSTALL: "0",
    DOUYIN_CLI_PATH: process.execPath,
    DOUYIN_CLI_ARGS_PREFIX: JSON.stringify([fakeCli]),
    FAKE_QR_PATH: qrPath,
    FAKE_QR_BASE64: onePixelPng().toString("base64"),
  };
  const server = startServer(env);
  try {
    const initialized = await server.request("initialize", {
      protocolVersion: "2024-11-05",
      capabilities: {},
      clientInfo: { name: "test", version: "1" },
    });
    assert.equal(initialized.serverInfo.name, "douyin-open-cli");

    const listed = await server.request("tools/list", {});
    const names = listed.tools.map((tool) => tool.name);
    for (const name of ["status", "auth_begin", "auth_complete", "video_list", "video_publish"]) {
      assert.ok(names.includes(name), `missing tool ${name}`);
    }

    const status = await server.request("tools/call", { name: "status", arguments: {} });
    assert.equal(status.structuredContent.data.install.status, "ready");
    assert.equal(status.structuredContent.data.auth.logged_in, false);

    const begin = await server.request("tools/call", { name: "auth_begin", arguments: {} });
    assert.equal(begin.structuredContent.data.status, "pending");
    assert.ok(begin.content.some((item) => item.type === "image"));

    const dryRun = await server.request("tools/call", {
      name: "video_publish",
      arguments: { file: video, title: "demo" },
    });
    assert.equal(dryRun.structuredContent.data.dry_run, true);
    assert.ok(dryRun.structuredContent.data.args.includes("--dry-run"));
    assert.ok(!dryRun.structuredContent.data.args.includes("--yes"));

    const confirmed = await server.request("tools/call", {
      name: "video_publish",
      arguments: { file: video, title: "demo", confirm: true },
    });
    assert.equal(confirmed.structuredContent.data.dry_run, false);
    assert.ok(confirmed.structuredContent.data.args.includes("--yes"));

    const search = await server.request("tools/call", {
      name: "search",
      arguments: { keyword: "美食", kind: "video", count: 2 },
    });
    assert.equal(search.structuredContent.data.kind, "video");
    assert.equal(search.structuredContent.data.keyword, "美食");
  } finally {
    server.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  }
});
