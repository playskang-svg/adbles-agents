# Local development environment inventory

Snapshot date: 2026-09-13 (Asia/Seoul)

This file records reinstallable development tools. It intentionally contains no
passwords, API keys, SSH keys, `.env` files, package caches, application
binaries, or `node_modules` directories.

## Computer

- macOS 26.6.2 (Build 25G83)
- Apple silicon (`arm64`)
- Apple Git 2.50.1

## Package managers and runtimes

- Homebrew 6.0.20
- Node.js 24.18.0
- npm 11.16.0
- Global npm packages:
  - `corepack@0.35.0`
  - `npm@11.16.0`
- Direct Homebrew packages:
  - `gh`
  - `openjdk@21`

Transitive Homebrew libraries are not listed because Homebrew restores them
automatically with the direct packages.

## Desktop tools

- Visual Studio Code 1.98.0
- GitHub Desktop
- Antigravity IDE
- Antigravity Connector
- Claude
- ChatGPT / Codex

## Restore rules

1. Install the desktop applications from their official distribution pages.
2. Install Homebrew, then run `brew bundle --file docs/Brewfile` from this repository.
3. Install Node.js 24, then run `npm install --global corepack@0.35.0 npm@11.16.0`.
4. Reinstall the VS Code extensions listed in `docs/vscode-extensions.txt`.
5. Restore project source by cloning its GitHub repository. Do not restore
   `node_modules`, build output, or caches; reinstall dependencies from the
   committed package manifest and lockfile in each project.
6. Restore real `.env`, `.env.local`, and `.dev.vars` files only from the local
   secret store. Never commit them to GitHub.

## Required local components for the current backup workflow

The daily Google Drive snapshot depends on the Codex desktop scheduler, the
Google Drive desktop mount, Git/SSH access, and standard archive utilities.
Removing any of those components disables the local scheduled backup until an
equivalent GitHub Actions workflow is configured.
