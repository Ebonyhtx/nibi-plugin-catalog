#!/usr/bin/env node
// Conventional commit subject gate for the public catalog.
//
// Usage:
//   node scripts/check-commit-messages.mjs [<rev-range>]   # default HEAD~1..HEAD
//
// Allowed: <type>(<scope>)!: <summary>
// - type: feat | fix | docs | chore | refactor | test | build | ci | perf | revert
// - scope: lowercase slug (optional)
// - summary: English imperative, at most 72 characters
import { execFileSync } from "node:child_process";

const range = process.argv[2] ?? "HEAD~1..HEAD";
const pattern = /^(feat|fix|docs|chore|refactor|test|build|ci|perf|revert)(\([a-z0-9._-]+\))?!?: .{1,72}$/;

let subjects;
try {
  subjects = execFileSync("git", ["log", "--format=%s", range], {
    encoding: "utf8",
    maxBuffer: 8 * 1024 * 1024,
  })
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
} catch (error) {
  console.error(`[commit-messages] git log failed: ${error.message}`);
  process.exit(1);
}

if (subjects.length === 0) {
  console.log(`[commit-messages] no commits in ${range}`);
  process.exit(0);
}

const failures = subjects.filter((subject) => {
  if (subject.startsWith("Merge ")) return false;
  return !pattern.test(subject);
});

if (failures.length === 0) {
  console.log(`[commit-messages] OK: ${subjects.length} commit(s)`);
  process.exit(0);
}

console.error(`[commit-messages] FAILED: ${failures.length} invalid subject(s).\n`);
for (const subject of failures) console.error(`- ${subject}`);
console.error(
  "\nUse <type>(<scope>)!: <summary> with an English imperative summary under 72 characters.",
);
process.exitCode = 1;
