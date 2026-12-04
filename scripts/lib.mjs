import { createHash } from "node:crypto";
import {
  existsSync,
  readFileSync,
  readdirSync,
  statSync,
} from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { deflateRawSync } from "node:zlib";

export const MARKETPLACE_NAME = "nibi-plugin-catalog";
export const DEFAULT_REPO = process.env.NIBI_PLUGIN_CATALOG_REPO || "Ebonyhtx/nibi-plugin-catalog";
export const DEFAULT_RAW_BASE = `https://raw.githubusercontent.com/${DEFAULT_REPO}/main`;

const PLATFORMS = new Set([
  "windows-x64",
  "windows-arm64",
  "macos-x64",
  "macos-arm64",
  "linux-x64",
  "linux-arm64",
]);
const PUBLISHER_CLASSES = new Set(["nibi", "platform", "community"]);
const MAINTAINERS = new Set(["nibi", "upstream"]);
const CATEGORIES = new Set([
  "developer-tools",
  "productivity",
  "utilities",
  "guides",
  "finance",
  "template",
  "other",
]);
const PERMISSIONS = new Set([
  "filesystem.read",
  "filesystem.write",
  "network",
  "process",
  "code",
  "full-access",
]);
const SEMVER = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;
const ID = /^[a-z0-9][a-z0-9._-]{0,127}$/;
const FORBIDDEN_EXTENSIONS = new Set([
  ".exe",
  ".dll",
  ".so",
  ".dylib",
  ".node",
  ".zip",
  ".tar",
  ".gz",
  ".tgz",
  ".7z",
  ".rar",
  ".log",
]);
const TEXT_EXTENSIONS = new Set([".mjs", ".js", ".cjs", ".json", ".md", ".txt", ".yml", ".yaml"]);
const SECRET_PATTERNS = [
  /AKIA[0-9A-Z]{16}/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\bsk-[A-Za-z0-9]{20,}\b/,
  /\bghp_[A-Za-z0-9]{30,}\b/,
];

export function readEntries(root = process.cwd()) {
  const catalogRoot = join(root, "catalog");
  if (!existsSync(catalogRoot)) return [];
  return readdirSync(catalogRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => {
      const path = join(catalogRoot, entry.name, "entry.json");
      if (!existsSync(path)) return null;
      return { dir: join(catalogRoot, entry.name), path, entry: JSON.parse(readFileSync(path, "utf8")) };
    })
    .filter(Boolean)
    .sort((a, b) => a.entry.name.localeCompare(b.entry.name));
}

function isHttpUrl(value) {
  if (typeof value !== "string") return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

export function validateEntry(entry, { root = process.cwd() } = {}) {
  const errors = [];
  const add = (message) => errors.push(message);
  if (!entry || typeof entry !== "object") return ["entry.json is not an object"];
  if (!ID.test(entry.id || "")) add("id must be a lowercase slug");
  if (!ID.test(entry.name || "")) add("name must be a lowercase slug");
  if (entry.id !== entry.name) add("id and name must match");
  if (!SEMVER.test(entry.version || "")) add("version must be semver");
  if (!PUBLISHER_CLASSES.has(entry.publisherClass)) add("publisherClass must be nibi/platform/community");
  if (!MAINTAINERS.has(entry.maintainedBy)) add("maintainedBy must be nibi/upstream");
  for (const key of ["zh-CN", "en"]) {
    if (!isNonEmptyString(entry.displayName?.[key])) add(`displayName.${key} is required`);
    if (!isNonEmptyString(entry.description?.[key])) add(`description.${key} is required`);
  }
  if (!isNonEmptyString(entry.publisher?.name)) add("publisher.name is required");
  if (entry.publisher?.homepage && !isHttpUrl(entry.publisher.homepage)) {
    add("publisher.homepage must be an http(s) URL");
  }
  if (!isNonEmptyString(entry.branding?.logo) || !entry.branding.logo.startsWith("assets/")) {
    add("branding.logo must be an assets/... path");
  } else if (!existsSync(join(root, entry.branding.logo))) {
    add(`branding.logo file does not exist: ${entry.branding.logo}`);
  }
  if (!isHttpUrl(entry.branding?.logoSource)) add("branding.logoSource must be an http(s) URL");
  if (!isNonEmptyString(entry.branding?.trademarkOwner)) add("branding.trademarkOwner is required");
  if (!isNonEmptyString(entry.legal?.copyright)) add("legal.copyright is required");
  if (!isNonEmptyString(entry.legal?.license)) add("legal.license is required");
  if (entry.legal?.termsUrl && !isHttpUrl(entry.legal.termsUrl)) add("legal.termsUrl must be an http(s) URL");
  if (entry.legal?.privacyUrl && !isHttpUrl(entry.legal.privacyUrl)) add("legal.privacyUrl must be an http(s) URL");
  if (!isHttpUrl(entry.upstream?.homepage)) add("upstream.homepage must be an http(s) URL");
  if (!isHttpUrl(entry.upstream?.installGuide)) add("upstream.installGuide must be an http(s) URL");
  if (entry.upstream?.docs && !isHttpUrl(entry.upstream.docs)) add("upstream.docs must be an http(s) URL");
  if (!isNonEmptyString(entry.upstream?.versionCommand)) add("upstream.versionCommand is required");
  if (!SEMVER.test(entry.upstream?.latestVersion || "")) add("upstream.latestVersion must be semver");
  if (!Array.isArray(entry.upstream?.platforms) || entry.upstream.platforms.length === 0) {
    add("upstream.platforms must be a non-empty array");
  } else {
    for (const platform of entry.upstream.platforms) {
      if (!PLATFORMS.has(platform)) add(`unknown platform: ${platform}`);
    }
  }
  if (!["auto", "guide"].includes(entry.install?.mode)) add("install.mode must be auto/guide");
  if (!SEMVER.test(entry.install?.version || "")) add("install.version must be semver");
  if (entry.install?.version !== entry.upstream?.latestVersion) {
    add("install.version must equal upstream.latestVersion");
  }
  if (!isHttpUrl(entry.install?.releaseBase)) add("install.releaseBase must be an http(s) URL");
  if (!isNonEmptyString(entry.install?.checksums)) add("install.checksums is required");
  if (entry.nibi?.adapterPath !== "adapter") add("nibi.adapterPath must be adapter");
  if (!ID.test(entry.nibi?.pluginName || "")) add("nibi.pluginName must be a lowercase slug");
  if (entry.nibi?.pluginName !== entry.name) add("nibi.pluginName must equal name");
  if (!SEMVER.test(entry.nibi?.minCliVersion || "")) add("nibi.minCliVersion must be semver");
  if (entry.nibi?.category && !CATEGORIES.has(entry.nibi.category)) {
    add(`unknown category: ${entry.nibi.category}`);
  }
  return errors;
}

function parseFrontmatter(text) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  if (!match) return null;
  const fields = {};
  for (const line of match[1].split(/\r?\n/)) {
    const field = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(line);
    if (field) fields[field[1]] = field[2].trim();
  }
  return fields;
}

function walkFiles(root, options = {}) {
  const { skipDirs = new Set(["node_modules", ".git", "__pycache__", ".cache", "dist"]) } = options;
  const files = [];
  const visit = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isSymbolicLink()) throw new Error(`symbolic links are not allowed: ${path}`);
      if (entry.isDirectory()) {
        if (skipDirs.has(entry.name)) continue;
        visit(path);
      } else if (entry.isFile()) {
        files.push(path);
      }
    }
  };
  visit(root);
  return files.sort();
}

export function validateAdapter(entry, adapterDir, { root = process.cwd() } = {}) {
  const errors = [];
  const add = (message) => errors.push(message);
  if (!existsSync(adapterDir)) {
    return [`adapter directory does not exist: ${relative(root, adapterDir)}`];
  }
  const manifestPath = join(adapterDir, "plugin.json");
  if (!existsSync(manifestPath)) {
    add("adapter/plugin.json is required");
  } else {
    let manifest;
    try {
      manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
    } catch (error) {
      add(`adapter/plugin.json is not valid JSON: ${error.message}`);
    }
    if (manifest) {
      if (manifest.name !== entry.name) add("adapter plugin.json name must match entry name");
      if (manifest.version !== entry.version) add("adapter plugin.json version must match entry version");
      if (!isNonEmptyString(manifest.description)) add("adapter plugin.json description is required");
      if (!isNonEmptyString(manifest.author?.name)) add("adapter plugin.json author.name is required");
      if (!isNonEmptyString(manifest.license)) add("adapter plugin.json license is required");
      const extension = manifest.extensions?.["com.nibistudio.nibi"];
      if (!extension || typeof extension !== "object") {
        add("adapter plugin.json must declare extensions['com.nibistudio.nibi']");
      } else {
        if (extension.apiVersion !== "1") add("extensions['com.nibistudio.nibi'].apiVersion must be 1");
        if (extension.permissions !== undefined) {
          if (!Array.isArray(extension.permissions)) {
            add("extensions['com.nibistudio.nibi'].permissions must be an array");
          } else {
            for (const permission of extension.permissions) {
              if (!PERMISSIONS.has(permission)) add(`unknown permission: ${permission}`);
            }
          }
        }
      }
    }
  }

  const mcpPath = join(adapterDir, "mcp.json");
  if (!existsSync(mcpPath)) {
    add("adapter/mcp.json is required");
  } else {
    try {
      const mcp = JSON.parse(readFileSync(mcpPath, "utf8"));
      const server = mcp?.mcpServers?.[entry.name];
      if (!server || typeof server !== "object") {
        add(`mcp.json must declare mcpServers['${entry.name}']`);
      } else {
        if (server.type !== "stdio") add("mcp server type must be stdio");
        if (server.command !== "node") add("mcp server command must be node");
        if (!Array.isArray(server.args) || !server.args.some((arg) => String(arg).includes("${NIBI_PLUGIN_ROOT}/server.mjs"))) {
          add("mcp server args must include ${NIBI_PLUGIN_ROOT}/server.mjs");
        }
      }
    } catch (error) {
      add(`adapter/mcp.json is not valid JSON: ${error.message}`);
    }
  }

  if (!existsSync(join(adapterDir, "server.mjs"))) add("adapter/server.mjs is required");
  const skillPath = join(adapterDir, "skills", entry.name, "SKILL.md");
  if (!existsSync(skillPath)) {
    add(`skill not found: skills/${entry.name}/SKILL.md`);
  } else {
    const frontmatter = parseFrontmatter(readFileSync(skillPath, "utf8"));
    if (!frontmatter?.name) add("SKILL.md frontmatter must include name");
    if (!frontmatter?.description) add("SKILL.md frontmatter must include description");
  }

  let files;
  try {
    files = walkFiles(adapterDir);
  } catch (error) {
    add(error.message);
    files = [];
  }
  const adapterBytes = files.reduce((sum, file) => sum + statSync(file).size, 0);
  if (files.length > 500) add("adapter contains more than 500 files");
  if (adapterBytes > 5 * 1024 * 1024) add("adapter is larger than 5 MiB");

  for (const file of files) {
    const extension = file.slice(file.lastIndexOf(".")).toLowerCase();
    if (FORBIDDEN_EXTENSIONS.has(extension)) {
      add(`forbidden binary/archive in adapter: ${relative(root, file)}`);
    }
    if (!TEXT_EXTENSIONS.has(extension)) continue;
    const text = readFileSync(file, "utf8");
    for (const pattern of SECRET_PATTERNS) {
      if (pattern.test(text)) add(`possible secret in ${relative(root, file)}`);
    }
    const absolute = [
      /[A-Za-z]:\\+Users\\+[A-Za-z0-9._-]{2,32}\\+/,
      /\/Users\/[A-Za-z0-9._-]{2,32}\//,
      /\/home\/[A-Za-z0-9._-]{2,32}\//,
    ];
    for (const pattern of absolute) {
      if (pattern.test(text)) add(`absolute user path in ${relative(root, file)}`);
    }
  }
  return errors;
}

export function sha256(buffer) {
  return createHash("sha256").update(buffer).digest("hex");
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let value = n;
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    table[n] = value >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let value = 0xffffffff;
  for (const byte of buffer) value = CRC_TABLE[(value ^ byte) & 0xff] ^ (value >>> 8);
  return (value ^ 0xffffffff) >>> 0;
}

/** 可重现 ZIP：固定时间戳、固定顺序，便于 release 校验。 */
export function zipDirectory(sourceDir, topName) {
  const files = walkFiles(sourceDir);
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  const dosTime = 0;
  const dosDate = ((2026 - 1980) << 9) | (1 << 5) | 1;
  for (const file of files) {
    const name = `${topName}/${relative(sourceDir, file).split(sep).join("/")}`;
    const data = readFileSync(file);
    const compressed = deflateRawSync(data, { level: 9 });
    const useDeflate = compressed.length < data.length;
    const payload = useDeflate ? compressed : data;
    const method = useDeflate ? 8 : 0;
    const checksum = crc32(data);
    const nameBuffer = Buffer.from(name, "utf8");

    const local = Buffer.alloc(30 + nameBuffer.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(dosTime, 10);
    local.writeUInt16LE(dosDate, 12);
    local.writeUInt32LE(checksum, 14);
    local.writeUInt32LE(payload.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuffer.length, 26);
    local.writeUInt16LE(0, 28);
    nameBuffer.copy(local, 30);
    localParts.push(local, payload);

    const central = Buffer.alloc(46 + nameBuffer.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt16LE(dosTime, 12);
    central.writeUInt16LE(dosDate, 14);
    central.writeUInt32LE(checksum, 16);
    central.writeUInt32LE(payload.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuffer.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE((0o100644 << 16) >>> 0, 38);
    central.writeUInt32LE(offset, 42);
    nameBuffer.copy(central, 46);
    centralParts.push(central);

    offset += local.length + payload.length;
  }
  const central = Buffer.concat(centralParts);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(central.length, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(0, 20);
  return Buffer.concat([...localParts, central, end]);
}

export function buildMarketplaceDoc(entries, options = {}) {
  const {
    repo = DEFAULT_REPO,
    rawBase = DEFAULT_RAW_BASE,
    revision = 1,
    generatedAt = new Date().toISOString(),
  } = options;
  return {
    name: MARKETPLACE_NAME,
    description: "NIBI 插件目录：上游官方 CLI 与工具入口",
    owner: { name: "NIBI" },
    featured: [],
    plugins: entries.map(({ entry }) => ({
      name: entry.name,
      version: entry.version,
      paid: false,
      source: {
        source: "github",
        repo,
        path: `catalog/${entry.id}/adapter`,
      },
      icon: `${rawBase.replace(/\/+$/, "")}/${entry.branding.logo}`,
      // 市场清单位是扁平的：listing 字段必须和官方 marketplace.json 一样放在条目根上，
      // 不能包一层 `listing`。客户端 parseEntryStoreListing 读的是 entry.publisherClass。
      displayName_i18n: entry.displayName,
      description: entry.description.en,
      description_i18n: entry.description,
      category: entry.nibi.category || "other",
      author: { name: entry.publisher.name },
      homepage: entry.upstream.homepage,
      ...(entry.legal.privacyUrl ? { privacyPolicy: entry.legal.privacyUrl } : {}),
      ...(entry.legal.termsUrl ? { termsOfService: entry.legal.termsUrl } : {}),
      publisherType: "community",
      publisherClass: entry.publisherClass,
      maintainedBy: entry.maintainedBy,
      branding: entry.branding,
      legal: entry.legal,
    })),
    revision,
    generatedAt,
  };
}

export function validateAll(root = process.cwd()) {
  const errors = [];
  const entries = readEntries(root);
  if (entries.length === 0) errors.push("no entries found under catalog/");
  const names = new Set();
  for (const { entry, dir } of entries) {
    if (names.has(entry.name)) errors.push(`duplicate entry name: ${entry.name}`);
    names.add(entry.name);
    for (const message of validateEntry(entry, { root })) {
      errors.push(`${entry.id}: ${message}`);
    }
    for (const message of validateAdapter(entry, join(dir, entry.nibi?.adapterPath || "adapter"), { root })) {
      errors.push(`${entry.id}: ${message}`);
    }
  }
  return { entries, errors };
}
