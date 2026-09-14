---
name: codespaces-continuity
description: Preserve a repository's development environment, editor state, local preview, dependencies, and secret injection across GitHub Codespaces restart or container rebuild. Use when configuring a managed repository or when continuity after restart/rebuild matters; adapt to existing devcontainer settings rather than replacing them blindly.
---

# Codespaces continuity

Make restart and rebuild idempotent while keeping secrets out of the repository.

## Required outcome

- Workspace files and existing local environment files remain untouched.
- A rebuild recreates the pinned runtime and lockfile-based dependencies.
- A restart automatically resumes required local development servers.
- VS Code restores editor groups, files, terminals where supported, and Simple Browser route state without opening a new root preview over the previous page.
- Forwarded ports retain stable labels and use silent auto-forwarding when screen continuity is preferred.
- GitHub Codespaces Secrets are injected again after restart/rebuild and verified before account-specific operations.

## Apply safely

1. Inspect existing `AGENTS.md`, `.devcontainer/`, `.vscode/`, runtime version files, package manager locks, start commands, ports, and dirty worktree state. Extend existing configuration; do not replace a project's image, features, lifecycle commands, tasks, or user changes without reconciling them.
2. Use a repository `.devcontainer/devcontainer.json` with a pinned compatible runtime. Put idempotent dependency and non-secret environment recovery in `postCreateCommand` and `postStartCommand` or a checked-in script called by both.
3. Recovery scripts must preserve existing `.env` files. They may create a missing local file from a committed example or values already public in a client bundle, but must never copy private keys, tokens, passwords, cookies, or service-role credentials into the repository.
4. Store private values in GitHub Codespaces repository or organization secrets. After rebuild, verify the authenticated account or project before any external mutation; the presence of a variable name alone is not proof that its value belongs to the target account.
5. Add a VS Code background task with `runOn: folderOpen` and `instanceLimit: 1` for required dev servers. Use an explicit working directory and the repository's normal start command.
6. Configure hot exit, editor view-state restoration, no startup welcome editor, and stable port forwarding. Prefer `onAutoForward: silent` when an existing Simple Browser tab should reopen on its previous path.
7. Validate JSON, shell syntax, lifecycle-script idempotency, dependency availability, local HTTP response, and that pre-existing environment files are byte-for-byte preserved.

## Limits

Repository settings cannot guarantee restoration of an external browser window, unsaved state owned by a client device, processes outside the devcontainer lifecycle, or transient shell variables. State these limits plainly. Use Simple Browser/editor restoration for repository-controlled screen continuity and Codespaces Secrets for private environment continuity.
