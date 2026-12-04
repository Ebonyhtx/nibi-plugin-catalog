#!/usr/bin/env node
// Public-history gate: scan only added lines in the given revision range.
//
// Usage:
//   node scripts/check-public-history.mjs [<rev-range>]   # default HEAD~1..HEAD
//   node scripts/check-public-history.mjs --all           # full history audit
//
// The current tree is covered by check-public-repo.mjs; this catches secrets or
// private infrastructure that was added and then removed in the same history.
import { execFileSync } from "node:child_process";

import { isAllowed, RULES } from "./check-public-repo.mjs";

const SKIP_HISTORY_FILES = new Set([
  "scripts/check-public-repo.mjs",
  "scripts/check-public-history.mjs",
  "scripts/check-commit-messages.mjs",
]);

const args = process.argv.slice(2);
const all = args.includes("--all");
const range = all ? "--all" : (args.find((arg) => !arg.startsWith("--")) ?? "HEAD~1..HEAD");

let log;
try {
  log = execFileSync(
    "git",
    ["log", `--format=@@@%H %s`, "-p", "--unified=0", ...(all ? ["--all"] : [range])],
    { encoding: "utf8", maxBuffer: 1024 * 1024 * 1024 },
  );
} catch (error) {
  if (range === "HEAD~1..HEAD") {
    console.log("[public-history] no commit range to scan (HEAD~1 does not exist).");
    process.exit(0);
  }
  console.error(`[public-history] git log failed: ${error.message}`);
  process.exit(1);
}

const violations = [];
let commit = "";
let file = "";
let lineNumber = 0;
for (const raw of log.split("\n")) {
  if (raw.startsWith("@@@")) {
    commit = raw.slice(3);
    file = "";
    lineNumber = 0;
    continue;
  }
  if (raw.startsWith("+++ b/")) {
    file = raw.slice(6);
    continue;
  }
  if (!raw.startsWith("+") || raw.startsWith("+++")) continue;
  lineNumber += 1;
  if (SKIP_HISTORY_FILES.has(file)) continue;
  const text = raw.slice(1);
  if (isAllowed(text)) continue;
  for (const rule of RULES) {
    if (rule.re.test(text)) {
      violations.push({
        commit,
        file: file || "(commit message/diff header)",
        rule: rule.name,
        text: text.trim().slice(0, 200),
      });
      break;
    }
  }
}

if (violations.length === 0) {
  console.log(`[public-history] OK: ${all ? "all history" : range}`);
  process.exit(0);
}

console.error(
  `[public-history] FAILED: ${violations.length} violation(s) in ${all ? "all history" : range}.\n`,
);
for (const violation of violations.slice(0, 80)) {
  console.error(`- ${violation.commit} ${violation.file} [${violation.rule}]`);
  if (violation.text) console.error(`    ${violation.text}`);
}
if (violations.length > 80) console.error(`\n... and ${violations.length - 80} more.`);
console.error("\nRemove private infrastructure, credentials or internal paths from the added lines.");
process.exitCode = 1;
