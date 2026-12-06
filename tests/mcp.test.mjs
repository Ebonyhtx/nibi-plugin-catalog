import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { mkdtempSync, rmSync } from "node:fs";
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

test("MCP server exposes 1.0.12 status, QR login hint, 64-bit video_text and favorites", async () => {
  const dir = mkdtempSync(join(tmpdir(), "nibi-mcp-test-"));
  const qrPath = join(dir, "douyin-login-123.png");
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
    for (const name of [
      "status",
      "auth_begin",
      "auth_complete",
      "video_list",
      "video_text",
      "user_favorites",
    ]) {
      assert.ok(names.includes(name), `missing tool ${name}`);
    }
    for (const removed of ["video_get", "video_publish", "search", "user_profile", "user_follower_count"]) {
      assert.ok(!names.includes(removed), `removed tool ${removed} should not exist`);
    }

    const status = await server.request("tools/call", { name: "status", arguments: {} });
    assert.equal(status.structuredContent.data.install.status, "ready");
    assert.equal(status.structuredContent.data.auth.logged_in, false);

    const begin = await server.request("tools/call", { name: "auth_begin", arguments: {} });
    assert.equal(begin.structuredContent.data.status, "pending");
    assert.ok(begin.content.some((item) => item.type === "image"));
    assert.ok(
      begin.content.some(
        (item) => item.type === "text" && item.text.includes("![抖音登录二维码]("),
      ),
    );

    const longId = "7612345678901234567";
    const textResult = await server.request("tools/call", {
      name: "video_text",
      arguments: { video_id: longId },
    });
    assert.equal(textResult.structuredContent.data.item_id, longId);
    assert.equal(textResult.structuredContent.data.high_quality_text, "测试视频正文");

    const favorites = await server.request("tools/call", {
      name: "user_favorites",
      arguments: { count: 5 },
    });
    assert.equal(favorites.structuredContent.data.count, 5);
    assert.ok(favorites.structuredContent.data.args.includes("favorites"));
  } finally {
    server.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  }
});
