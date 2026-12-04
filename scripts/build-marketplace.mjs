import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import {
  DEFAULT_RAW_BASE,
  DEFAULT_REPO,
  MARKETPLACE_NAME,
  buildMarketplaceDoc,
  readEntries,
  sha256,
  validateAll,
  zipDirectory,
} from "./lib.mjs";

const root = process.cwd();
const check = process.argv.includes("--check");
const marketplacePath = join(root, "marketplace.json");

const { entries, errors } = validateAll(root);
if (errors.length > 0) {
  for (const error of errors) console.error(`✗ ${error}`);
  process.exit(1);
}

const existing = existsSync(marketplacePath)
  ? JSON.parse(readFileSync(marketplacePath, "utf8"))
  : null;

function comparable(doc) {
  const copy = { ...doc };
  delete copy.generatedAt;
  return JSON.stringify(copy, null, 2);
}

const baseDoc = buildMarketplaceDoc(entries, {
  repo: process.env.NIBI_PLUGIN_CATALOG_REPO || existing?.sourceRepo || DEFAULT_REPO,
  rawBase: process.env.NIBI_PLUGIN_CATALOG_RAW_BASE || DEFAULT_RAW_BASE,
  revision: existing?.revision || 0,
  generatedAt: existing?.generatedAt || new Date(0).toISOString(),
});

const changed = !existing || comparable(existing) !== comparable(baseDoc);

if (check) {
  if (changed) {
    console.error("✗ marketplace.json is out of date; run `npm run build`");
    process.exit(1);
  }
  console.log(`✓ ${entries.length} entry/entries validated; marketplace.json is up to date`);
  process.exit(0);
}

let doc;
if (changed) {
  doc = buildMarketplaceDoc(entries, {
    repo: process.env.NIBI_PLUGIN_CATALOG_REPO || DEFAULT_REPO,
    rawBase: process.env.NIBI_PLUGIN_CATALOG_RAW_BASE || DEFAULT_RAW_BASE,
    revision: (existing?.revision || 0) + 1,
    generatedAt: new Date().toISOString(),
  });
  writeFileSync(marketplacePath, `${JSON.stringify(doc, null, 2)}\n`, "utf8");
  console.log(`✓ marketplace.json updated to revision ${doc.revision}`);
} else {
  doc = existing;
  console.log(`✓ marketplace.json already up to date (revision ${doc.revision})`);
}

const distDir = join(root, "dist");
mkdirSync(distDir, { recursive: true });
for (const { entry, dir } of entries) {
  const adapterDir = join(dir, entry.nibi.adapterPath);
  const archive = zipDirectory(adapterDir, entry.name);
  const target = join(distDir, `${entry.name}-${entry.version}.zip`);
  writeFileSync(target, archive);
  console.log(
    `✓ ${relative(root, target)} (${archive.length} bytes, sha256 ${sha256(archive).slice(0, 16)}…)`,
  );
}
console.log(`✓ ${MARKETPLACE_NAME}: ${entries.length} entry/entries ready`);
