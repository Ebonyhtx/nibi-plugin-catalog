# Catalog Documentation

This directory documents the public catalog format and the gates that keep it
safe to consume.

## Entry format

- [`schema/entry.schema.json`](../schema/entry.schema.json): catalog entry schema.
- [`catalog/`](../catalog/): one directory per entry.
  - `entry.json`: upstream, legal, branding, version and install metadata.
  - `adapter/`: optional NIBI connector (`plugin.json`, `mcp.json`,
    `server.mjs`, `skills/`).
  - `README.md`: user-facing entry page.

The generated [`marketplace.json`](../marketplace.json) is the file NIBI reads.
It is flat: listing fields such as `publisherClass` and `displayName_i18n` live
on the plugin entry, not under a nested object.

## Gates

- `npm test`: unit tests and MCP smoke tests.
- `npm run validate`: entry, manifest, connector, legal and branding checks.
- `npm run build`: deterministic ZIPs and `marketplace.json`.
- `npm run check`: verifies `marketplace.json` matches the catalog.
- `node scripts/check-public-repo.mjs`: public-tree policy (secrets, private
  paths, unpinned actions, workflow shape).
- `node scripts/check-public-history.mjs <range>`: scans added lines for leaked
  secrets or private infrastructure.
- `node scripts/check-commit-messages.mjs <range>`: conventional commit
  subjects.

CI runs the same commands in `.github/workflows/ci.yml`. The `main` branch
requires `public-repo-policy` and `validate`.

## Trust model

The catalog source is a community-trust marketplace source. A connector may
declare `network` / `process` permissions; NIBI shows them before enabling.
Write operations default to preview and require explicit user confirmation.

Upstream products are not redistributed. Connectors download from the vendor's
official endpoint and verify the vendor SHA256 checksum. See
[`SECURITY.md`](../SECURITY.md) for reporting and scope.
