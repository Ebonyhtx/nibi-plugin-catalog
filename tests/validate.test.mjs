import test from "node:test";
import assert from "node:assert/strict";
import { buildMarketplaceDoc, readEntries, validateAll } from "../scripts/lib.mjs";

test("catalog entry and adapter pass validation", () => {
  const { entries, errors } = validateAll(process.cwd());
  assert.deepEqual(errors, []);
  assert.equal(entries.length, 1);
  assert.equal(entries[0].entry.id, "douyin-open-cli");
});

test("marketplace document keeps platform classification and community compatibility", () => {
  const entries = readEntries(process.cwd());
  const doc = buildMarketplaceDoc(entries, {
    repo: "Ebonyhtx/nibi-plugin-catalog",
    rawBase: "https://raw.githubusercontent.com/Ebonyhtx/nibi-plugin-catalog/main",
    revision: 1,
    generatedAt: "2026-01-01T00:00:00.000Z",
  });
  assert.equal(doc.name, "nibi-plugin-catalog");
  assert.equal(doc.plugins.length, 1);
  const plugin = doc.plugins[0];
  assert.equal(plugin.name, "douyin-open-cli");
  assert.equal(plugin.source.repo, "Ebonyhtx/nibi-plugin-catalog");
  assert.equal(plugin.source.path, "catalog/douyin-open-cli/adapter");
  assert.equal(plugin.publisherClass, "platform");
  assert.equal(plugin.publisherType, "community");
  assert.equal(plugin.maintainedBy, "upstream");
  assert.equal(plugin.listing, undefined);
  assert.match(plugin.icon, /^https:\/\/raw\.githubusercontent\.com\//);
});
