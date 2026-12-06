import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  cliEnv,
  compareSemver,
  ensureDataDirs,
  installCli,
  parseChecksums,
  pathLookup,
  platformTarget,
  readInstallState,
  resolveCli,
  sha256Hex,
} from "../catalog/douyin-open-cli/adapter/lib/install.mjs";
import { makeZip, withTempDir } from "./helpers.mjs";

test("platformTarget maps the supported platforms", () => {
  assert.equal(
    platformTarget("1.0.12", "win32", "x64").assetName,
    "douyin-open-cli-1.0.12-windows-amd64.zip",
  );
  assert.equal(
    platformTarget("1.0.12", "darwin", "arm64").assetName,
    "douyin-open-cli-1.0.12-darwin-arm64.tar.gz",
  );
  assert.equal(
    platformTarget("1.0.12", "linux", "x64").binaryName,
    "douyin-open-cli",
  );
  assert.throws(() => platformTarget("1.0.12", "aix", "x64"), /unsupported platform/);
});

test("parseChecksums finds the exact asset", () => {
  const text = [
    "a".repeat(64) + "  other.zip",
    "b".repeat(64) + "  *douyin-open-cli-1.0.12-windows-amd64.zip",
  ].join("\n");
  assert.equal(
    parseChecksums(text, "douyin-open-cli-1.0.12-windows-amd64.zip"),
    "b".repeat(64),
  );
  assert.throws(() => parseChecksums(text, "missing.zip"), /checksum not found/);
});

test("compareSemver orders versions", () => {
  assert.ok(compareSemver("1.0.12", "1.0.1") > 0);
  assert.ok(compareSemver("0.0.39", "1.0.12") < 0);
  assert.equal(compareSemver("1.0.12", "1.0.12"), 0);
});

test("installCli downloads, verifies, extracts and stores the official layout", async () => {
  await withTempDir(async (dir) => {
    const version = "1.0.12";
    const asset = "douyin-open-cli-1.0.12-windows-amd64.zip";
    const archive = makeZip([
      { name: "douyin-open-cli.exe", data: "fake exe" },
      { name: "skills/douyin-open-cli/SKILL.md", data: "skill" },
    ]);
    const digest = sha256Hex(archive);
    const server = createServer((request, response) => {
      if (request.url === `/SHA256SUMS-${version}`) {
        response.end(`${digest}  ${asset}\n`);
        return;
      }
      if (request.url === `/${asset}`) {
        response.end(archive);
        return;
      }
      response.statusCode = 404;
      response.end("not found");
    });
    await new Promise((resolvePromise) => server.listen(0, "127.0.0.1", resolvePromise));
    const { port } = server.address();
    const dataDir = join(dir, "data");
    ensureDataDirs(dataDir);
    try {
      const installed = await installCli({
        dataDir,
        version,
        releaseBase: `http://127.0.0.1:${port}`,
        platform: "win32",
        arch: "x64",
        probe: async () => version,
      });
      assert.equal(installed.version, version);
      assert.equal(installed.reused, false);
      assert.ok(existsSync(join(dataDir, "cli", version, "douyin-open-cli.exe")));
      assert.equal(
        readFileSync(join(dataDir, "cli", version, "skills", "douyin-open-cli", "SKILL.md"), "utf8"),
        "skill",
      );
      const state = readInstallState(dataDir);
      assert.equal(state.version, version);
      assert.equal(state.sha256, digest);

      const reused = await installCli({
        dataDir,
        version,
        releaseBase: `http://127.0.0.1:${port}`,
        platform: "win32",
        arch: "x64",
        probe: async () => version,
      });
      assert.equal(reused.reused, true);
    } finally {
      await new Promise((resolvePromise) => server.close(resolvePromise));
    }
  });
});

test("installCli rejects a checksum mismatch", async () => {
  await withTempDir(async (dir) => {
    const version = "1.0.12";
    const asset = "douyin-open-cli-1.0.12-windows-amd64.zip";
    const archive = makeZip([{ name: "douyin-open-cli.exe", data: "fake exe" }]);
    const server = createServer((request, response) => {
      if (request.url === `/SHA256SUMS-${version}`) {
        response.end(`${"0".repeat(64)}  ${asset}\n`);
        return;
      }
      if (request.url === `/${asset}`) {
        response.end(archive);
        return;
      }
      response.statusCode = 404;
      response.end("not found");
    });
    await new Promise((resolvePromise) => server.listen(0, "127.0.0.1", resolvePromise));
    const { port } = server.address();
    try {
      await assert.rejects(
        installCli({
          dataDir: join(dir, "data"),
          version,
          releaseBase: `http://127.0.0.1:${port}`,
          platform: "win32",
          arch: "x64",
          probe: async () => version,
        }),
        /checksum mismatch/,
      );
    } finally {
      await new Promise((resolvePromise) => server.close(resolvePromise));
    }
  });
});

test("installCli retries transient Windows EPERM rename locks", async () => {
  await withTempDir(async (dir) => {
    const version = "1.0.12";
    const asset = "douyin-open-cli-1.0.12-windows-amd64.zip";
    const archive = makeZip([{ name: "douyin-open-cli.exe", data: "fake exe" }]);
    const digest = sha256Hex(archive);
    const server = createServer((request, response) => {
      if (request.url === `/SHA256SUMS-${version}`) {
        response.end(`${digest}  ${asset}\n`);
        return;
      }
      if (request.url === `/${asset}`) {
        response.end(archive);
        return;
      }
      response.statusCode = 404;
      response.end("not found");
    });
    await new Promise((resolvePromise) => server.listen(0, "127.0.0.1", resolvePromise));
    const { port } = server.address();
    const dataDir = join(dir, "data");
    ensureDataDirs(dataDir);
    let transientErrors = 0;
    const flakyRename = (src, dest) => {
      if (transientErrors < 2) {
        transientErrors += 1;
        const err = new Error("EPERM: operation not permitted");
        err.code = "EPERM";
        throw err;
      }
      return renameSync(src, dest);
    };
    try {
      const installed = await installCli({
        dataDir,
        version,
        releaseBase: `http://127.0.0.1:${port}`,
        platform: "win32",
        arch: "x64",
        probe: async () => version,
        renameImpl: flakyRename,
      });
      assert.equal(installed.version, version);
      assert.equal(transientErrors, 2);
      assert.ok(existsSync(join(dataDir, "cli", version, "douyin-open-cli.exe")));
    } finally {
      await new Promise((resolvePromise) => server.close(resolvePromise));
    }
  });
});

test("pathLookup and resolveCli find an explicit CLI", async () => {
  const dir = mkdtempSync(join(tmpdir(), "nibi-path-test-"));
  const binary = join(dir, process.platform === "win32" ? "douyin-open-cli.exe" : "douyin-open-cli");
  writeFileSync(binary, "fake");
  try {
    assert.equal(
      pathLookup("douyin-open-cli", { PATH: dir, PATHEXT: ".EXE" }).toLowerCase(),
      binary.toLowerCase(),
    );
    const resolved = await resolveCli({
      dataDir: join(dir, "data"),
      env: { ...process.env, DOUYIN_CLI_PATH: binary },
      probeVersionImpl: async () => "1.0.12",
    });
    assert.equal(resolved.path, binary);
    assert.equal(resolved.source, "config");
    assert.equal(resolved.version, "1.0.12");
    assert.equal(cliEnv(join(dir, "data")).DOUYIN_OPEN_CLI_AUTH_DIR, join(dir, "data", "auth"));
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  }
});
