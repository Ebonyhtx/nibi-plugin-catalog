import { createHash } from "node:crypto";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const distDir = join(process.cwd(), "dist");
const files = readdirSync(distDir)
  .filter((name) => name.endsWith(".zip"))
  .sort();
if (files.length === 0) {
  console.error("no dist/*.zip artifacts found; run npm run build first");
  process.exit(1);
}

const lines = files.map((name) => {
  const digest = createHash("sha256").update(readFileSync(join(distDir, name))).digest("hex");
  return `${digest}  ${name}`;
});
const target = join(distDir, "SHA256SUMS");
writeFileSync(target, `${lines.join("\n")}\n`, "utf8");
console.log(`wrote ${target} (${files.length} artifact(s))`);
