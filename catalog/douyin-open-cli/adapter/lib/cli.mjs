import { readFileSync, statSync } from "node:fs";
import { basename } from "node:path";
import {
  DEFAULT_RELEASE_BASE,
  DEFAULT_VERSION,
  cliEnv,
  compareSemver,
  installCli,
  resolveCli,
  runProcess,
} from "./install.mjs";

const MAX_QR_BYTES = 5 * 1024 * 1024;

export class CliUnavailableError extends Error {
  constructor(message, state) {
    super(message);
    this.name = "CliUnavailableError";
    this.state = state;
  }
}

/** 官方 CLI 的 stdout 是 JSON；更新提示/二维码 ASCII 在 stderr，直接忽略。 */
export function parseCliOutput(stdout) {
  const text = String(stdout || "").trim();
  if (!text) return { json: null, raw: "" };
  try {
    return { json: JSON.parse(text), raw: text };
  } catch {
    // 兼容命令前面有非 JSON 行的极端情况。
  }
  const lines = text.split(/\r?\n/).reverse();
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) continue;
    try {
      return { json: JSON.parse(trimmed), raw: text };
    } catch {
      // keep scanning
    }
  }
  return { json: null, raw: text };
}

export function cliErrorFromJson(json) {
  const error = json && typeof json === "object" ? json.error : null;
  if (!error || typeof error !== "object") return null;
  return {
    code: typeof error.code === "string" ? error.code : "CLI_ERROR",
    message: typeof error.message === "string" ? error.message : "CLI request failed",
    retryable: Boolean(error.retryable),
    details: error.details ?? null,
  };
}

export function isQrImagePath(value) {
  if (typeof value !== "string" || !value) return false;
  const name = basename(value.replace(/\\/g, "/"));
  return /^douyin-login-\d+\.png$/i.test(name);
}

export function readQrImage(qrPath, dataDir) {
  if (!isQrImagePath(qrPath)) return null;
  try {
    const stats = statSync(qrPath);
    if (!stats.isFile() || stats.size > MAX_QR_BYTES) return null;
    return { buffer: readFileSync(qrPath), mimeType: "image/png" };
  } catch {
    return null;
  }
}

export function createCliRunner(input) {
  const {
    dataDir,
    env = process.env,
    platform = process.platform,
    arch = process.arch,
    fetchImpl = fetch,
    spawnImpl,
    logger = () => {},
    autoInstall = true,
    version = DEFAULT_VERSION,
    releaseBase = DEFAULT_RELEASE_BASE,
    prefixArgs = [],
    resolveCliImpl = resolveCli,
    installCliImpl = installCli,
  } = input;

  let state = { status: "idle", result: null, error: null };
  let promise = null;

  function snapshot() {
    return {
      status: state.status,
      cli: state.result
        ? {
            path: state.result.path,
            version: state.result.version,
            source: state.result.source,
          }
        : null,
      error: state.error ? state.error.message : null,
      data_dir: dataDir,
    };
  }

  function setState(next) {
    state = { ...state, ...next };
  }

  async function doEnsure() {
    setState({ status: "resolving", result: null, error: null });
    const resolved = await resolveCliImpl({ dataDir, env, platform, prefixArgs });
    const needsPluginUpgrade =
      resolved &&
      resolved.source === "plugin" &&
      (!resolved.version || compareSemver(resolved.version, version) < 0);
    if (resolved && (!needsPluginUpgrade || !autoInstall)) {
      setState({ status: "ready", result: resolved, error: null });
      return resolved;
    }
    if (!autoInstall) {
      const error = new Error("douyin-open-cli not found; automatic installation is disabled");
      setState({ status: "failed", result: null, error });
      throw error;
    }
    setState({ status: "installing", result: null, error: null });
    logger(
      needsPluginUpgrade
        ? `installed douyin-open-cli ${resolved.version ?? "unknown"} is older than ${version}; upgrading from the official distribution endpoint`
        : "douyin-open-cli not found; installing from the official distribution endpoint",
    );
    const installed = await installCliImpl({
      dataDir,
      version,
      releaseBase,
      fetchImpl,
      platform,
      arch,
      env,
      logger,
    });
    setState({ status: "ready", result: installed, error: null });
    return installed;
  }

  async function ensure() {
    if (!promise) {
      promise = doEnsure().catch((error) => {
        const normalized = error instanceof Error ? error : new Error(String(error));
        setState({ status: "failed", result: null, error: normalized });
        throw normalized;
      });
    }
    return promise;
  }

  function reset() {
    promise = null;
    state = { status: "idle", result: null, error: null };
  }

  async function get(waitMs = 120000) {
    const pending = ensure();
    if (state.status === "ready" && state.result) return state.result;
    if (waitMs <= 0) {
      throw new CliUnavailableError(
        state.status === "installing"
          ? "official CLI is still installing"
          : "official CLI is not available",
        snapshot(),
      );
    }
    let timer;
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => {
        reject(
          new CliUnavailableError(
            state.status === "installing"
              ? "official CLI is still installing"
              : "official CLI is not available",
            snapshot(),
          ),
        );
      }, waitMs);
      timer.unref?.();
    });
    try {
      return await Promise.race([pending, timeout]);
    } finally {
      clearTimeout(timer);
    }
  }

  async function run(args, options = {}) {
    const { timeoutMs = 120000, waitMs = 120000 } = options;
    const cli = await get(waitMs);
    // 插件自己装的 CLI 用隔离的 auth/config 目录，卸载即清；用户已有的 CLI 沿用其默认
    // 登录态，插件不接管也不破坏用户原来的登录。
    const envForCli = cli.source === "plugin" ? cliEnv(dataDir, env) : env;
    const result = await runProcess(cli.path, [...prefixArgs, ...args], {
      env: envForCli,
      timeoutMs,
      spawnImpl,
    });
    const parsed = parseCliOutput(result.stdout);
    if (result.error) throw result.error;
    if (!parsed.json && result.code !== 0) {
      const message = (result.stderr || result.stdout || `command failed with exit code ${result.code}`)
        .trim()
        .slice(0, 2000);
      throw new Error(message || `douyin-open-cli exited with code ${result.code}`);
    }
    return {
      ...parsed,
      exitCode: result.code,
      stderr: result.stderr,
      cli,
    };
  }

  async function install(options = {}) {
    const { force = false } = options;
    if (!force) {
      await ensure();
      return snapshot();
    }
    setState({ status: "installing", result: null, error: null });
    promise = (async () => {
      const installed = await installCli({
        dataDir,
        version,
        releaseBase,
        fetchImpl,
        platform,
        arch,
        env,
        logger,
        force: true,
      });
      setState({ status: "ready", result: installed, error: null });
      return installed;
    })().catch((error) => {
      const normalized = error instanceof Error ? error : new Error(String(error));
      setState({ status: "failed", result: null, error: normalized });
      throw normalized;
    });
    await promise;
    return snapshot();
  }

  return {
    dataDir,
    ensure,
    get,
    run,
    install,
    reset,
    snapshot,
    state: () => snapshot(),
  };
}
