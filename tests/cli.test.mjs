import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  createCliRunner,
  isQrImagePath,
  parseCliOutput,
  readQrImage,
} from "../catalog/douyin-open-cli/adapter/lib/cli.mjs";
import { onePixelPng, withTempDir } from "./helpers.mjs";

const fakeCli = join(process.cwd(), "tests", "fixtures", "fake-cli.mjs");

test("parseCliOutput accepts pure JSON and ignores extra lines", () => {
  assert.deepEqual(parseCliOutput('{"ok":true,"data":{"x":1}}').json, { ok: true, data: { x: 1 } });
  assert.deepEqual(
    parseCliOutput('upgrade notice\n{"ok":false,"error":{"code":"AUTH_REQUIRED"}}\n').json,
    { ok: false, error: { code: "AUTH_REQUIRED" } },
  );
  assert.equal(parseCliOutput("not json").json, null);
});

test("QR path validation only accepts douyin login PNGs", async () => {
  await withTempDir(async (dir) => {
    const png = join(dir, "douyin-login-123.png");
    writeFileSync(png, onePixelPng());
    assert.equal(isQrImagePath(png), true);
    assert.equal(isQrImagePath(join(dir, "other.png")), false);
    const image = readQrImage(png, dir);
    assert.equal(image.mimeType, "image/png");
    assert.ok(image.buffer.length > 0);
  });
});

test("createCliRunner uses the resolved CLI and parses JSON", async () => {
  const dir = mkdtempSync(join(tmpdir(), "nibi-cli-runner-"));
  const qrPath = join(dir, "douyin-login-123.png");
  const env = {
    ...process.env,
    DOUYIN_CLI_PATH: process.execPath,
    DOUYIN_CLI_ARGS_PREFIX: JSON.stringify([fakeCli]),
    FAKE_QR_PATH: qrPath,
    FAKE_QR_BASE64: onePixelPng().toString("base64"),
  };
  try {
    const runner = createCliRunner({
      dataDir: join(dir, "data"),
      env,
      autoInstall: false,
      prefixArgs: [fakeCli],
    });
    const cli = await runner.ensure();
    assert.equal(cli.version, "1.0.12");

    const status = await runner.run(["auth", "status", "--output", "json"]);
    assert.equal(status.json.data.logged_in, false);

    const list = await runner.run(["video", "list", "--output", "json"]);
    assert.equal(list.json.data.items[0].title, "demo");

    const begin = await runner.run(["auth", "login", "--begin", "--output", "json"]);
    assert.equal(begin.json.data.status, "pending");
    assert.equal(begin.json.data.qr_image_path, qrPath);
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  }
});

test("createCliRunner upgrades outdated plugin-managed 1.0.1 CLI automatically", async () => {
  await withTempDir(async (dir) => {
    let upgradedTo = null;
    const runner = createCliRunner({
      dataDir: dir,
      version: "1.0.12",
      autoInstall: true,
      resolveCliImpl: async () => ({ path: join(dir, "cli", "1.0.1", "douyin"), version: "1.0.1", source: "plugin" }),
      installCliImpl: async ({ version }) => {
        upgradedTo = version;
        return { path: join(dir, "cli", version, "douyin"), version, source: "plugin", reused: false };
      },
    });
    const cli = await runner.ensure();
    assert.equal(upgradedTo, "1.0.12");
    assert.equal(cli.version, "1.0.12");
  });
});
