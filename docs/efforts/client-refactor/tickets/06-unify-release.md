# Ticket 06: Unify Release Path

## Status: pending

## Spec
docs/efforts/client-refactor/spec.md

## Description
Delete local .bat publish scripts, rely solely on GitHub Release -> publish.yml (OIDC). Add version-bump script and npm run publish:* scripts.

## Acceptance Criteria
- Remove scripts/publish-alpha.bat, publish-latest.bat, promote-alpha.bat
- Add scripts/bump-version.ps1 that updates package.json, manifest.json, dsh.plugin.json, lib/client.js version
- Add npm scripts: publish:alpha, publish:latest
- publish.yml verified working (OIDC trusted publishing)
- Governance arch check ALL CLEAR

## Dependencies
None (independent of other tickets)

## Notes
Can be done in parallel with other tickets.
