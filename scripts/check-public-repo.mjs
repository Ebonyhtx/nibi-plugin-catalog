#!/usr/bin/env node
/**
 * Public-repository policy check.
 *
 * The public source tree must never contain private infrastructure, operator
 * paths, credentials, or internal-only workflows. Dependency-free so it can run
 * before any install step.
 */

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { extname, join } from "node:path";
import { pathToFileURL } from "node:url";

const ROOT = process.cwd();

const TEXT_EXTENSIONS = new Set([
  ".md",
  ".mdx",
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".json",
  ".jsonc",
  ".yml",
  ".yaml",
  ".sh",
  ".bash",
  ".ps1",
  ".cmd",
  ".bat",
  ".py",
  ".toml",
  ".txt",
  ".css",
  ".html",
]);

const SKIP_FILES = new Set([
  "scripts/check-public-repo.mjs",
  "scripts/check-public-history.mjs",
  "scripts/check-commit-messages.mjs",
]);

const BINARY_KEY_EXTENSIONS = new Set([".key", ".p12", ".pfx", ".jks", ".keystore"]);
const FORBIDDEN_BINARY_EXTENSIONS = new Set([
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
]);

export const ALLOWED_SNIPPETS = [
  "127.0.0.1",
  "0.0.0.0",
  "::1",
  "localhost",
  "example.invalid",
  "contact@nibistudio.cn",
  "https://open.douyin.com/",
  "https://lf-aihub.douyinpic.com/",
  "https://lf3-cdn-tos.draftstatic.com/",
  "https://lf3-static.bytednsdoc.com/",
  "https://github.com/Ebonyhtx/nibi-plugin-catalog",
  "https://raw.githubusercontent.com/Ebonyhtx/nibi-plugin-catalog/",
  "nibi-plugin-catalog",
  // Test fixtures use obviously fake values.
  "fake exe",
  "fake video",
  "FAKE_QR_BASE64",
  // Documentation placeholders (CONTRIBUTING.md explains what not to commit).
  "D:\\...",
  "C:\\...",
  "/Users/<name>/",
];

export const RULES = [
  {
    name: "raw public IPv4 URL",
    re: /https?:\/\/(?!127\.|0\.0\.0\.0|localhost|10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|169\.254\.|203\.0\.113\.|198\.51\.100\.|192\.0\.2\.)\d{1,3}(?:\.\d{1,3}){3}/i,
  },
  {
    name: "workspace absolute path",
    re: /(?:[A-Za-z]:[\\/]Users[\\/]|[A-Za-z]:[\\/]NIBI|\/Users\/|\/home\/[A-Za-z])/,
  },
  {
    name: "private key material",
    re: /-----BEGIN (?:RSA |EC |OPENSSH |PGP )?PRIVATE KEY-----/,
  },
  {
    name: "internal container registry",
    re: /\b[A-Za-z0-9.-]+\.(?:cr\.aliyuncs\.com|tencentcloudcr\.com)\b/,
  },
  {
    name: "GitHub token",
    re: /\bgh[pousr]_[A-Za-z0-9]{36}\b/,
  },
  {
    name: "fine-grained GitHub token",
    re: /\bgithub_pat_[A-Za-z0-9_]{40,}\b/,
  },
  {
    name: "openai-style key",
    re: /\bsk-[A-Za-z0-9]{32,}\b/,
  },
  {
    name: "anthropic-style key",
    re: /\bsk-ant-[A-Za-z0-9_-]{24,}\b/,
  },
  {
    name: "AWS access key",
    re: /\bAKIA[0-9A-Z]{16}\b/,
  },
  {
    name: "Alibaba Cloud access key",
    re: /\bLTAI[A-Za-z0-9]{16,24}\b/,
  },
  {
    name: "signed JWT token",
    re: /\beyJ[A-Za-z0-9_-]{12,}\.eyJ[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{12,}\b/,
  },
  {
    name: "keystore password assignment",
    re: /(?:storePassword|keyPassword)\s*[:=]\s*["'][^"']{4,}["']/,
  },
];

function listTrackedFiles() {
  const output = execFileSync("git", ["ls-files", "-z"], {
    cwd: ROOT,
    encoding: "buffer",
    maxBuffer: 32 * 1024 * 1024,
  });
  return output
    .toString("utf8")
    .split("\0")
    .filter(Boolean);
}

function isTextFile(file) {
  if (SKIP_FILES.has(file)) return false;
  if (file.split("/").some((part) => part === "node_modules" || part === "dist" || part === "build")) {
    return false;
  }
  return TEXT_EXTENSIONS.has(extname(file).toLowerCase());
}

export function isAllowed(line) {
  return ALLOWED_SNIPPETS.some((snippet) => line.includes(snippet));
}

function scanWorkflowShape(file, lines) {
  const violations = [];
  const isWorkflow = file.startsWith(".github/workflows/") && /\.ya?ml$/.test(file);
  if (!isWorkflow) return violations;
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (/^\s*#/.test(line)) continue;
    const uses = line.match(/^\s*(?:-\s*)?uses:\s*(\S+)/);
    if (uses) {
      const spec = uses[1];
      const isLocal = spec.startsWith("./") || spec.startsWith("docker://");
      const isPinned = /@[0-9a-f]{40}$/.test(spec);
      if (!isLocal && !isPinned) {
        violations.push({
          file,
          line: index + 1,
          rule: "action not pinned to a full commit SHA",
          text: line.trim(),
        });
      }
    }
    if (/\bsecrets\./.test(line)) {
      violations.push({
        file,
        line: index + 1,
        rule: "public workflow references secrets",
        text: line.trim(),
      });
    }
    if (/\bself-hosted\b/.test(line)) {
      violations.push({
        file,
        line: index + 1,
        rule: "public workflow uses a self-hosted runner",
        text: line.trim(),
      });
    }
    if (/\bpull_request_target\b/.test(line)) {
      violations.push({
        file,
        line: index + 1,
        rule: "public workflow uses pull_request_target",
        text: line.trim(),
      });
    }
    if (/\bpermissions\s*:\s*write-all\b/.test(line)) {
      violations.push({
        file,
        line: index + 1,
        rule: "public workflow requests write-all permissions",
        text: line.trim(),
      });
    }
  }
  return violations;
}

function checkRequiredFiles() {
  const required = [
    "LICENSE",
    "LICENSING.md",
    "NOTICE.md",
    "THIRD-PARTY-NOTICES.md",
    "TRADEMARKS.md",
    "README.md",
    "README.en.md",
    "CONTRIBUTING.md",
    "SECURITY.md",
    "CODE_OF_CONDUCT.md",
    "GOVERNANCE.md",
    "docs/README.md",
    "marketplace.json",
    "schema/entry.schema.json",
  ];
  return required
    .filter((file) => !existsSync(join(ROOT, file)))
    .map((file) => ({
      file,
      line: 0,
      rule: "required public file is missing",
      text: file,
    }));
}

function checkKeyFiles(trackedFiles, violations) {
  for (const file of trackedFiles) {
    const extension = extname(file).toLowerCase();
    let containsPrivateKey = BINARY_KEY_EXTENSIONS.has(extension);
    if (!containsPrivateKey && [".pem", ".crt", ".cer"].includes(extension)) {
      let content;
      try {
        content = readFileSync(join(ROOT, file), "utf8");
      } catch {
        continue;
      }
      containsPrivateKey = /-----BEGIN (?:RSA |EC |OPENSSH |PGP )?PRIVATE KEY-----/.test(content);
    }
    if (!containsPrivateKey) continue;
    violations.push({
      file,
      line: 0,
      rule: "key material must not be committed",
      text: file,
    });
  }
}

function checkRepoHygiene(trackedFiles, violations) {
  for (const file of trackedFiles) {
    if (file === "reference" || file.startsWith("reference/")) {
      violations.push({
        file,
        line: 0,
        rule: "local reference checkout must not be tracked",
        text: file,
      });
    }
    const name = file.split("/").pop() ?? "";
    if (/^\.env($|\.)/.test(name) && !name.endsWith(".example")) {
      violations.push({
        file,
        line: 0,
        rule: "env file must not be committed (use .env.example)",
        text: file,
      });
    }
    const extension = extname(file).toLowerCase();
    if (FORBIDDEN_BINARY_EXTENSIONS.has(extension)) {
      violations.push({
        file,
        line: 0,
        rule: "upstream binary/archive must not be committed",
        text: file,
      });
    }
  }
}

function checkImageMetadata(trackedFiles, violations) {
  const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const MAX_DOC_ASSET_BYTES = 5 * 1024 * 1024;
  for (const file of trackedFiles) {
    const ext = extname(file).toLowerCase();
    if (ext !== ".png" && ext !== ".gif") continue;
    let buf;
    try {
      buf = readFileSync(join(ROOT, file));
    } catch {
      continue;
    }
    if (file.startsWith("docs/assets/") && buf.length > MAX_DOC_ASSET_BYTES) {
      violations.push({
        file,
        line: 0,
        rule: "doc image exceeds 5 MiB limit",
        text: `${buf.length} bytes`,
      });
    }
    if (ext === ".png" && buf.length >= 8 && buf.subarray(0, 8).equals(PNG_SIG)) {
      let offset = 8;
      while (offset + 12 <= buf.length) {
        const len = buf.readUInt32BE(offset);
        const type = buf.subarray(offset + 4, offset + 8).toString("ascii");
        const dataStart = offset + 8;
        const dataEnd = dataStart + len;
        if (dataEnd + 4 > buf.length) break;
        if (type === "eXIf") {
          violations.push({
            file,
            line: 0,
            rule: "PNG contains EXIF metadata (strip before committing)",
            text: "eXIf chunk",
          });
        } else if (type === "tEXt" || type === "iTXt") {
          const text = buf.subarray(dataStart, dataEnd).toString("utf8").replace(/\0/g, " ");
          if (!isAllowed(text)) {
            for (const rule of RULES) {
              if (rule.re.test(text)) {
                violations.push({
                  file,
                  line: 0,
                  rule: `PNG ${type} metadata matched ${rule.name}`,
                  text: text.trim().slice(0, 160),
                });
                break;
              }
            }
          }
        }
        offset = dataEnd + 4;
      }
    }
  }
}

function main() {
  const trackedFiles = listTrackedFiles();
  const files = trackedFiles.filter(isTextFile);
  const violations = [];
  let scanned = 0;

  for (const file of files) {
    let content;
    try {
      content = readFileSync(join(ROOT, file), "utf8");
    } catch {
      continue;
    }
    scanned += 1;
    const lines = content.split(/\r?\n/);
    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index];
      if (isAllowed(line)) continue;
      for (const rule of RULES) {
        if (rule.re.test(line)) {
          violations.push({
            file,
            line: index + 1,
            rule: rule.name,
            text: line.trim().slice(0, 200),
          });
          break;
        }
      }
    }
    violations.push(...scanWorkflowShape(file, lines));
  }

  violations.push(...checkRequiredFiles());
  checkKeyFiles(trackedFiles, violations);
  checkRepoHygiene(trackedFiles, violations);
  checkImageMetadata(trackedFiles, violations);

  const unique = [];
  const seen = new Set();
  for (const violation of violations) {
    const key = `${violation.file}:${violation.line}:${violation.rule}`;
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(violation);
    }
  }

  if (unique.length === 0) {
    console.log(`[public-repo] OK: scanned ${scanned} text files, no policy violations.`);
    return;
  }

  console.error(`[public-repo] FAILED: ${unique.length} violation(s) in ${scanned} files.\n`);
  for (const violation of unique.slice(0, 80)) {
    const location = violation.line ? `${violation.file}:${violation.line}` : violation.file;
    console.error(`- ${location} [${violation.rule}]`);
    if (violation.text) console.error(`    ${violation.text}`);
  }
  if (unique.length > 80) {
    console.error(`\n... and ${unique.length - 80} more.`);
  }
  console.error(
    "\nRemove private infrastructure, credentials, internal paths, or unpinned actions before committing.",
  );
  process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
