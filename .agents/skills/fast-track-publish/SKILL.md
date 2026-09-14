---
name: fast-track-publish
description: Publish scoped updates quickly through each repository's verified production route. Use automatically after requested updates in managed repositories unless the user says local-only, preview-only, or not to deploy; discover and preserve repository-specific provider, account, build, and verification rules.
---

# Fast Track publish

Use the shortest proven route to production without weakening account, source-of-truth, or verification controls.

## Establish the route

1. Read repository instructions and deployment docs. Inspect actual provider configuration, DNS/proxy/Worker files, CI workflows, linked project metadata, recent deployment commits, and production response headers.
2. Identify the real public serving layer, project or Worker, production branch, account/zone/team, build source, generated artifacts, and authoritative live URL. A secondary provider's successful deployment is not production proof.
3. Preflight credentials against the exact target account before building. Never change a committed account ID, project ID, route, or domain to match whichever token happens to be available.
4. Keep repository-specific facts in a local deployment skill or `AGENTS.md` after the route succeeds so later work does not rediscover it.

Cloudflare account boundaries are strict: `jeakyung.com` and `adbles.com` use Cloudflare accounts distinct from other managed services and from each other. Select credentials by repository and verified target account. Never reuse another service's token merely because authentication succeeds.

## Fast Track eligibility

Use Fast Track for a contained UI, copy, style, static asset, or single-feature change that does not alter dependencies, schemas/migrations, authentication, DNS, provider configuration, routing, secrets, or multiple coupled applications. Otherwise use the repository's full release workflow.

For an eligible change:

1. Preserve unrelated dirty files and confirm the production branch is not unexpectedly divergent.
2. Run focused validation plus the repository's required build integrity check. Do not run unrelated suites.
3. Build exactly once from the source of truth. Do not patch minified/generated deployment files by hand.
4. Use the provider's delta/content-hash upload path so unchanged assets are not resent. Remove obsolete hashed assets only inside an exact validated staging target.
5. Deploy through the real public serving layer immediately after validation. Skip secondary preview providers and unrelated status waits.
6. Verify the provider's deployment/version result and that the public route references the new artifact or behavior. Account for authentication and bot challenges without misreporting a blocked check as success.
7. Commit and push only the requested sources, required generated artifacts, and intentional deployment instructions. Report the live URL, commit/version, and any verification limitation.

If only non-served repository instructions or editor configuration changed, persist them in Git without running a production site deployment.

## Stopping conditions

Stop before production when credentials target the wrong account, validation fails, the branch cannot be reconciled safely, generated output includes unexplained unrelated changes, or completing the release would require DNS, secrets, destructive data work, or provider reconfiguration outside the user's request. Report the precise condition and the smallest action needed to resume.
