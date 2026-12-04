import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { extractTarGz, extractZip } from "../catalog/douyin-open-cli/adapter/lib/archive.mjs";
import { makeTarGz, makeZip, withTempDir } from "./helpers.mjs";

test("extractZip reads stored and deflated entries", async () => {
  await withTempDir(async (dir) => {
    const zip = makeZip(
      [
        { name: "hello.txt", data: "hello" },
        { name: "dir/world.txt", data: "world", method: 8 },
      ],
      { deflate: true },
    );
    const out = join(dir, "out");
    extractZip(zip, out);
    assert.equal(readFileSync(join(out, "hello.txt"), "utf8"), "hello");
    assert.equal(readFileSync(join(out, "dir", "world.txt"), "utf8"), "world");
  });
});

test("extractZip rejects path traversal", async () => {
  await withTempDir(async (dir) => {
    const zip = makeZip([{ name: "../evil.txt", data: "nope" }]);
    assert.throws(() => extractZip(zip, join(dir, "out")), /unsafe archive path/);
  });
});

test("extractTarGz reads files and directories", async () => {
  await withTempDir(async (dir) => {
    const archive = makeTarGz([
      { name: "bin/douyin-open-cli", data: "binary" },
      { name: "skills/douyin-open-cli/SKILL.md", data: "skill" },
    ]);
    const out = join(dir, "out");
    extractTarGz(archive, out);
    assert.equal(readFileSync(join(out, "bin", "douyin-open-cli"), "utf8"), "binary");
    assert.equal(
      readFileSync(join(out, "skills", "douyin-open-cli", "SKILL.md"), "utf8"),
      "skill",
    );
  });
});

test("extractTarGz rejects path traversal", async () => {
  await withTempDir(async (dir) => {
    const archive = makeTarGz([{ name: "../../evil.txt", data: "nope" }]);
    assert.throws(() => extractTarGz(archive, join(dir, "out")), /unsafe archive path/);
  });
});
