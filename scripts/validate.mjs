import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  DEFAULT_RAW_BASE,
  DEFAULT_REPO,
  MARKETPLACE_NAME,
  buildMarketplaceDoc,
  readEntries,
  validateAll,
} from "./lib.mjs";

const root = process.cwd();
const { entries, errors } = validateAll(root);

if (!existsSync(join(root, "marketplace.json"))) {
  errors.push("marketplace.json is missing; run `npm run build`");
} else {
  const existing = JSON.parse(readFileSync(join(root, "marketplace.json"), "utf8"));
  if (existing.name !== MARKETPLACE_NAME) {
    errors.push(`marketplace.json name must be ${MARKETPLACE_NAME}`);
  }
  if (!Number.isInteger(existing.revision) || existing.revision < 1) {
    errors.push("marketplace.json revision must be a positive integer");
  }
  const expected = buildMarketplaceDoc(entries, {
    repo: process.env.NIBI_PLUGIN_CATALOG_REPO || DEFAULT_REPO,
    rawBase: process.env.NIBI_PLUGIN_CATALOG_RAW_BASE || DEFAULT_RAW_BASE,
    revision: existing.revision,
    generatedAt: existing.generatedAt,
  });
  const comparable = (doc) => {
    const copy = { ...doc };
    delete copy.generatedAt;
    return JSON.stringify(copy, null, 2);
  };
  if (comparable(existing) !== comparable(expected)) {
    errors.push("marketplace.json is out of date; run `npm run build`");
  }
}

if (errors.length > 0) {
  for (const error of errors) console.error(`✗ ${error}`);
  process.exit(1);
}

console.log(`✓ ${entries.length} entry/entries validated`);
console.log("✓ marketplace.json matches the catalog");
