# NIBI Plugin Catalog

> [简体中文](README.md) · English

Bring official CLIs and tools from different platforms into NIBI. Install once,
then log in, query and act from inside NIBI.

## Why this catalog exists

Official CLIs usually mean downloading a binary, configuring PATH, remembering
commands and handling login yourself. This catalog turns them into NIBI plugins:

- install from the NIBI plugin store;
- on first use, prepare the CLI from the vendor's official distribution endpoint
  and verify the published SHA256;
- no upstream binary in the plugin package, no system PATH changes, no global
  skill writes;
- uninstalling the plugin removes the CLI inside the plugin data directory.

The product itself is maintained by the upstream vendor. NIBI maintains the
catalog entry and the connector.

## What is available

| Product | Upstream | What you can do | Status |
| --- | --- | --- | --- |
| [Douyin Open CLI](catalog/douyin-open-cli/) | Douyin Open Platform | QR login, list videos, search content, read user profile, publish after confirmation | Available |

More platforms (Cloudflare, GitHub CLI, Tencent Cloud, and others) will follow the
same format.

## Install

1. Open NIBI: **Settings → Plugins → Store**.
2. Search for the product name, for example “Douyin Open CLI”, and install.
3. On first use, NIBI prepares the official CLI; scan the QR code when login is
   required.

If the catalog source is not present, add it under **Settings → Plugins → Add
marketplace source**:

```text
GitHub: Ebonyhtx/nibi-plugin-catalog
```

## Trust and safety

- **Official sources only**: each connector downloads from the vendor's published
  version endpoint and verifies the vendor `SHA256SUMS` before installing.
- **No system changes**: the CLI lives in the plugin data directory; NIBI does
  not modify PATH or write `~/.agents/skills`.
- **Visible permissions**: network and process permissions are shown when the
  connector is installed or enabled; write operations default to preview and
  require explicit confirmation.
- **Not the NIBI official marketplace**: this catalog lists upstream products.
  NIBI-signed official plugins live in `nibi-official`.
- **Copyright and trademarks**: each entry records the upstream, copyright,
  trademark owner and terms. Names and logos are used only to identify the
  upstream product.

## Contributing

- To add your official CLI: read [CONTRIBUTING.md](CONTRIBUTING.md), then open an
  issue or pull request.
- Upstream vendors are not required to maintain NIBI connectors; NIBI maintains
  the connector and welcomes upstream ownership.
- For security issues, use GitHub private vulnerability reporting; do not post
  tokens or account details in a public issue.

## Development

```sh
npm test          # unit tests + MCP smoke
npm run validate  # entries, manifest, connectors, legal fields
npm run build     # generate marketplace.json and dist/*.zip
npm run check     # verify marketplace.json matches the generated result
```

Node.js 22+; no third-party dependencies.

## License

Catalog metadata and connector code are MIT. Upstream products, names and logos
remain the property of their respective owners. This catalog does not imply
affiliation with or endorsement by any upstream vendor.
