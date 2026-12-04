## Summary

<!-- What changed and why? Keep it focused. -->

## Behavior

<!-- Before / after. For connector behavior, include the tool or CLI path affected. -->

## Verification

<!-- Commands you ran and their results. Do not mark a check as passing if it was skipped. -->

- [ ] `npm test`
- [ ] `npm run validate`
- [ ] `npm run build`
- [ ] `npm run check`
- [ ] `node scripts/check-public-repo.mjs`
- [ ] real CLI/MCP smoke test for a new or changed connector (or state why not possible)

## Public repository checklist

- [ ] No credentials, private keys, internal hostnames/IPs, or machine-specific paths
- [ ] No upstream binaries or archives committed to the repository
- [ ] Upstream names, logos, copyright and terms are recorded in `entry.json`
- [ ] No self-hosted runners, repository secrets, or `pull_request_target` in workflows
- [ ] New or changed actions are pinned to a full commit SHA
- [ ] Documentation is public-facing and does not describe internal operations

## Related issues

<!-- Link issues with `Closes #...` when applicable. -->
