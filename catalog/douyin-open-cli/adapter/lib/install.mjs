import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { delimiter, join } from "node:path";
import { extractArchive } from "./archive.mjs";

export const DEFAULT_VERSION = "1.0.12";
export const DEFAULT_RELEASE_BASE =
  "https://lf-aihub.douyinpic.com/obj/developer/douyin-open-cli";
export const DEFAULT_CHECKSUMS = `SHA256SUMS-${DEFAULT_VERSION}`;

const TRANSIENT_FS_ERROR_CODES = new Set(["EPERM", "EACCES", "EBUSY", "ENOTEMPTY"]);

const VERSION_PATTERN = /(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)/;
const MAX_ARCHIVE_BYTES = 256 * 1024 * 1024;
const MAX_TEXT_BYTES = 2 * 1024 * 1024;

export function sha256Hex(buffer) {
  return createHash("sha256").update(buffer).digest("hex");
}

export function platformTarget(version, platform = process.platform, arch = process.arch) {
  let os;
  let ext;
  if (platform === "win32") {
    os = "windows";
    ext = ".zip";
  } else if (platform === "darwin") {
    os = "darwin";
    ext = ".tar.gz";
  } else if (platform === "linux") {
    os = "linux";
    ext = ".tar.gz";
  } else {
    throw new Error(`unsupported platform: ${platform}`);
  }
  const archName = arch === "x64" ? "amd64" : arch === "arm64" ? "arm64" : null;
  if (!archName) throw new Error(`unsupported architecture: ${arch}`);
  return {
    os,
    arch: archName,
    ext,
    assetName: `douyin-open-cli-${version}-${os}-${archName}${ext}`,
    binaryName: platform === "win32" ? "douyin-open-cli.exe" : "douyin-open-cli",
  };
}

export function parseChecksums(text, assetName) {
  for (const line of String(text).split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const match = /^([0-9a-f]{64})\s+\*?(.+)$/i.exec(trimmed);
    if (!match) continue;
    const name = match[2].trim().split(/[\\/]/).pop();
    if (name === assetName) return match[1].toLowerCase();
  }
  throw new Error(`checksum not found for ${assetName}`);
}

export function parseVersionOutput(text) {
  const match = VERSION_PATTERN.exec(String(text));
  return match ? match[1] : null;
}

export function compareSemver(a, b) {
  const parse = (value) => String(value).split("-")[0].split(".").map((part) => Number(part) || 0);
  const left = parse(a);
  const right = parse(b);
  for (let index = 0; index < 3; index += 1) {
    if (left[index] !== right[index]) return left[index] - right[index];
  }
  return 0;
}

export function cliEnv(dataDir, baseEnv = process.env) {
  return {
    ...baseEnv,
    DOUYIN_OPEN_CLI_AUTH_DIR: join(dataDir, "auth"),
    DOUYIN_OPEN_CLI_CONFIG_DIR: join(dataDir, "config"),
  };
}

export function ensureDataDirs(dataDir) {
  mkdirSync(join(dataDir, "auth"), { recursive: true, mode: 0o700 });
  mkdirSync(join(dataDir, "config"), { recursive: true, mode: 0o700 });
  mkdirSync(join(dataDir, "cli"), { recursive: true });
}

export function readInstallState(dataDir) {
  try {
    return JSON.parse(readFileSync(join(dataDir, "install-state.json"), "utf8"));
  } catch {
    return null;
  }
}

function delay(ms) {
  return new Promise((resolvePromise) => setTimeout(resolvePromise, ms));
}

async function renameWithRetry(
  sourcePath,
  targetPath,
  { renameImpl = renameSync, retries = 10, baseDelayMs = 80 } = {},
) {
  let attempt = 0;
  while (true) {
    try {
      renameImpl(sourcePath, targetPath);
      return;
    } catch (error) {
      if (
        !error ||
        typeof error !== "object" ||
        !TRANSIENT_FS_ERROR_CODES.has(error.code) ||
        attempt >= retries
      ) {
        throw error;
      }
      attempt += 1;
      // Windows 刚跑完 `--version` 探针后 Defender 或句柄尚未完全释放，目录重命名易瞬态报 EPERM。
      await delay(Math.min(baseDelayMs * attempt, 500));
    }
  }
}

async function writeInstallState(dataDir, state, renameImpl = renameSync) {
  const path = join(dataDir, "install-state.json");
  const temp = `${path}.tmp-${process.pid}`;
  writeFileSync(temp, `${JSON.stringify(state, null, 2)}\n`, "utf8");
  try {
    await renameWithRetry(temp, path, { renameImpl });
  } catch (error) {
    rmSync(temp, { force: true });
    throw error;
  }
}

export async function downloadBuffer(
  url,
  { fetchImpl = fetch, timeoutMs = 180000, maxBytes = MAX_ARCHIVE_BYTES } = {},
) {
  const response = await fetchImpl(url, {
    redirect: "follow",
    signal: AbortSignal.timeout(timeoutMs),
    headers: { "user-agent": "nibi-douyin-open-cli/0.2.0" },
  });
  if (!response.ok) {
    throw new Error(`download failed: ${response.status} ${response.statusText} (${url})`);
  }
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.length > maxBytes) throw new Error(`download too large: ${url}`);
  return buffer;
}

export async function downloadText(url, options = {}) {
  return (await downloadBuffer(url, { ...options, maxBytes: MAX_TEXT_BYTES })).toString("utf8");
}

export function runProcess(command, args, options = {}) {
  const {
    env = process.env,
    timeoutMs = 15000,
    spawnImpl = spawn,
    maxOutputBytes = 256 * 1024,
  } = options;
  return new Promise((resolvePromise) => {
    let settled = false;
    let stdout = "";
    let stderr = "";
    let child;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      resolvePromise(result);
    };
    try {
      child = spawnImpl(command, args, {
        env,
        windowsHide: true,
        stdio: ["ignore", "pipe", "pipe"],
      });
    } catch (error) {
      finish({ code: null, stdout: "", stderr: "", error });
      return;
    }
    const append = (current, chunk) => {
      if (current.length >= maxOutputBytes) return current;
      return current + chunk.toString("utf8").slice(0, maxOutputBytes - current.length);
    };
    child.stdout?.on("data", (chunk) => {
      stdout = append(stdout, chunk);
    });
    child.stderr?.on("data", (chunk) => {
      stderr = append(stderr, chunk);
    });
    const timer = setTimeout(() => {
      try {
        child.kill("SIGKILL");
      } catch {
        // ignore
      }
      finish({ code: null, stdout, stderr, error: new Error(`process timed out after ${timeoutMs}ms`) });
    }, timeoutMs);
    timer.unref?.();
    child.on("error", (error) => {
      clearTimeout(timer);
      finish({ code: null, stdout, stderr, error });
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      finish({ code, stdout, stderr });
    });
  });
}

export async function probeVersion(binaryPath, options = {}) {
  const { prefixArgs = [], env = process.env, timeoutMs = 15000 } = options;
  const result = await runProcess(binaryPath, [...prefixArgs, "--version"], { env, timeoutMs });
  if (result.error) return null;
  return parseVersionOutput(result.stdout) || parseVersionOutput(result.stderr) || null;
}

function isExecutableFile(path) {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

export function pathLookup(command, env = process.env, platform = process.platform) {
  if (!command) return null;
  if (command.includes("/") || command.includes("\\")) {
    return isExecutableFile(command) ? command : null;
  }
  const dirs = String(env.PATH || "").split(delimiter).filter(Boolean);
  const extensions =
    platform === "win32"
      ? String(env.PATHEXT || ".EXE;.CMD;.BAT;.COM").split(";").filter(Boolean)
      : [""];
  for (const dir of dirs) {
    const exact = join(dir, command);
    if (isExecutableFile(exact)) return exact;
    for (const extension of extensions) {
      const candidate = join(dir, command + extension);
      if (isExecutableFile(candidate)) return candidate;
    }
  }
  return null;
}

function globalCandidates(platform, env) {
  if (platform === "win32") {
    const local = env.LOCALAPPDATA;
    return local ? [join(local, "douyin-open-cli", "bin", "douyin-open-cli.exe")] : [];
  }
  const home = env.HOME || env.USERPROFILE;
  return [
    home ? join(home, ".local", "bin", "douyin-open-cli") : null,
    "/usr/local/bin/douyin-open-cli",
    "/opt/homebrew/bin/douyin-open-cli",
    "/usr/bin/douyin-open-cli",
  ].filter(Boolean);
}

function pluginCandidates(dataDir, platform) {
  const root = join(dataDir, "cli");
  if (!existsSync(root)) return [];
  let versions;
  try {
    versions = readdirSync(root, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && /^\d+\.\d+\.\d+/.test(entry.name))
      .map((entry) => entry.name)
      .sort(compareSemver)
      .reverse();
  } catch {
    return [];
  }
  const binaryName = platform === "win32" ? "douyin-open-cli.exe" : "douyin-open-cli";
  return versions.map((version) => join(root, version, binaryName)).filter(isExecutableFile);
}

export async function resolveCli(input) {
  const {
    dataDir,
    env = process.env,
    platform = process.platform,
    prefixArgs = [],
    probe = true,
    probeVersionImpl = probeVersion,
  } = input;
  const seen = new Set();
  const candidates = [];
  const push = (path, source) => {
    if (!path || seen.has(path)) return;
    seen.add(path);
    candidates.push({ path, source });
  };

  const explicit = env.DOUYIN_CLI_PATH;
  if (explicit) {
    if (explicit.includes("/") || explicit.includes("\\")) push(explicit, "config");
    else push(pathLookup(explicit, env, platform), "config");
  }
  push(pathLookup("douyin-open-cli", env, platform), "path");
  for (const candidate of globalCandidates(platform, env)) push(candidate, "global");
  for (const candidate of pluginCandidates(dataDir, platform)) push(candidate, "plugin");

  for (const candidate of candidates) {
    if (!isExecutableFile(candidate.path)) continue;
    if (!probe) return { ...candidate, version: null };
    const version = await probeVersionImpl(candidate.path, {
      prefixArgs,
      env: cliEnv(dataDir, env),
    });
    if (version) return { ...candidate, version };
  }
  return null;
}

function findFile(root, name, depth = 2) {
  if (depth < 0) return null;
  let entries;
  try {
    entries = readdirSync(root, { withFileTypes: true });
  } catch {
    return null;
  }
  for (const entry of entries) {
    const path = join(root, entry.name);
    if (entry.isFile() && entry.name === name) return path;
    if (entry.isDirectory()) {
      const found = findFile(path, name, depth - 1);
      if (found) return found;
    }
  }
  return null;
}

export async function installCli(input = {}) {
  const {
    dataDir,
    version = DEFAULT_VERSION,
    releaseBase = DEFAULT_RELEASE_BASE,
    checksumsName = `SHA256SUMS-${version}`,
    fetchImpl = fetch,
    platform = process.platform,
    arch = process.arch,
    force = false,
    logger = () => {},
    env = process.env,
    probe = probeVersion,
    renameImpl = renameSync,
  } = input;

  if (!dataDir) throw new Error("dataDir is required");
  ensureDataDirs(dataDir);
  const target = platformTarget(version, platform, arch);
  const finalDir = join(dataDir, "cli", version);
  const finalBinary = join(finalDir, target.binaryName);

  if (!force && isExecutableFile(finalBinary)) {
    const existingVersion = await probe(finalBinary, { env: cliEnv(dataDir, env) });
    if (existingVersion) {
      return { path: finalBinary, version: existingVersion, source: "plugin", reused: true };
    }
  }

  const archiveUrl = `${releaseBase.replace(/\/+$/, "")}/${target.assetName}`;
  const checksumsUrl = `${releaseBase.replace(/\/+$/, "")}/${checksumsName}`;
  logger(`downloading checksums: ${checksumsUrl}`);
  const checksums = await downloadText(checksumsUrl, { fetchImpl });
  const expected = parseChecksums(checksums, target.assetName);
  logger(`downloading archive: ${archiveUrl}`);
  const archive = await downloadBuffer(archiveUrl, { fetchImpl });
  const actual = sha256Hex(archive);
  if (actual !== expected) {
    throw new Error(`checksum mismatch for ${target.assetName}: expected ${expected}, got ${actual}`);
  }

  const staging = join(dataDir, "cli", `.staging-${process.pid}-${Date.now()}`);
  mkdirSync(staging, { recursive: true });
  try {
    extractArchive(archive, target.assetName, staging);
    const extractedBinary = findFile(staging, target.binaryName);
    if (!extractedBinary) throw new Error(`archive does not contain ${target.binaryName}`);
    if (platform !== "win32") chmodSync(extractedBinary, 0o755);
    const probed = await probe(extractedBinary, {
      env: cliEnv(dataDir, env),
      timeoutMs: 30000,
    });
    if (!probed) throw new Error("installed binary failed the --version smoke test");

    if (existsSync(finalDir)) {
      rmSync(finalDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 80 });
    }
    mkdirSync(join(dataDir, "cli"), { recursive: true });
    await renameWithRetry(staging, finalDir, { renameImpl });
    const installedAt = new Date().toISOString();
    await writeInstallState(
      dataDir,
      {
        version,
        sha256: actual,
        path: finalBinary,
        installedAt,
        source: archiveUrl,
      },
      renameImpl,
    );
    return {
      path: finalBinary,
      version: probed,
      source: "plugin",
      sha256: actual,
      installedAt,
      reused: false,
    };
  } finally {
    if (existsSync(staging)) rmSync(staging, { recursive: true, force: true });
  }
}
