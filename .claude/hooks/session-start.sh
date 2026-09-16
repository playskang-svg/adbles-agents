#!/bin/bash
# .claude/hooks/session-start.sh
#
# SessionStart hook for Claude Code on the web.
#
# This repo (adbles-agents) is a Node.js script/automation hub. The root
# package.json currently declares no npm dependencies (all agent scripts use
# only Node built-ins such as node:fs, node:crypto, node:child_process).
# The one nested project with real npm dependencies is
# agents/playskang-svg-backup (a TypeScript Google Drive backup agent).
#
# Running `npm install` here is cheap/idempotent and keeps the container
# ready for both: it no-ops at the root today and future-proofs it for when
# dependencies are added, while it actually installs axios/googleapis/
# typescript etc. for the backup subproject so `tsc`/its scripts work.
#
# Only run in Claude Code on the web (remote) sessions.
set -euo pipefail

if [ "${CLAUDE_CODE_REMOTE:-}" != "true" ]; then
  exit 0
fi

cd "$CLAUDE_PROJECT_DIR"

# Async: let the session start immediately while deps install in the
# background. Trade-off vs. sync: faster session start, at the cost of a
# race if Claude runs a script before npm install finishes.
echo '{"async": true, "asyncTimeout": 300000}'

echo "[session-start] root: npm install (no external deps declared today, kept for future-proofing)"
npm install --no-audit --no-fund

if [ -f "agents/playskang-svg-backup/package.json" ]; then
  echo "[session-start] agents/playskang-svg-backup: npm install"
  (cd agents/playskang-svg-backup && npm install --no-audit --no-fund)
fi

echo "[session-start] done"
