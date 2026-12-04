# Security Policy

## Supported versions

Security fixes are applied to the current public catalog and its connectors. Older
adapters may not receive fixes; upgrade to the latest entry version before
reporting an issue that may already be resolved.

## Reporting a vulnerability

Please report security issues **privately**:

- Use GitHub's private vulnerability reporting on this repository
  (Security → Report a vulnerability), or
- Email `contact@nibistudio.cn` with the subject `[SECURITY] NIBI Plugin Catalog`.

Do **not** open a public issue, discussion, or pull request that describes an
unfixed vulnerability.

Include, when possible:

- affected entry, adapter version, or commit
- operating system and architecture
- a minimal reproduction or proof of concept
- impact assessment
- whether the issue is in the NIBI connector or in the upstream CLI

Do not include real credentials, personal data, or third-party secrets in the
report. If a credential may have leaked, rotate it first and say so.

## Scope

In scope:

- catalog metadata, schemas, build and validation scripts
- NIBI connectors under `catalog/*/adapter/`
- public CI workflows and release artifacts
- package integrity: SHA256 verification, download source, archive extraction
- permission handling and command execution in connectors

Out of scope:

- vulnerabilities in the upstream CLI or service itself — report those to the
  upstream vendor through their own security channel
- issues that require a compromised operating system, administrator access, or
  physical access
- social engineering, spam, or denial-of-service against hosted infrastructure

## Public repository and CI

This repository never stores upstream binaries, release signing material, or real
provider keys. Public workflows run on GitHub-hosted runners, use
`pull_request` (not `pull_request_target`), declare read-only permissions by
default, pin third-party actions to a full commit SHA, and do not receive
repository secrets from forks.

`scripts/check-public-repo.mjs` enforces the public-tree policy in CI.

## Upstream binaries

Connectors download upstream binaries from the vendor's official distribution
endpoint at install/use time and verify the vendor-published SHA256 checksum.
The binary is not committed to this repository. If a vendor changes its
distribution terms, the catalog entry must be updated or removed.

## What to expect

- We aim to acknowledge reports within a few business days.
- We will confirm the affected versions and scope, then coordinate a fix and a
  disclosure date with you.
- We may ask for a private fork or a minimal patch to validate the issue.
- Credit is given by default unless you ask to remain anonymous.

## Safe harbor

We will not pursue legal action for good-faith security research that:

- stays within the scope above
- avoids privacy violations, data destruction, and service disruption
- gives us reasonable time to fix the issue before public disclosure
- does not access data that is not yours

If you are unsure whether an action is allowed, ask first at
`contact@nibistudio.cn`.
