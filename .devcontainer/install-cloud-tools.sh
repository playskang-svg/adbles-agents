#!/usr/bin/env bash
# ==============================================================================
# .devcontainer/install-cloud-tools.sh
# 하위 호환성을 위해 scripts/bootstrap-codespace.sh를 호출합니다.
# ==============================================================================

set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$DIR/.." && pwd)"

exec bash "$ROOT_DIR/scripts/bootstrap-codespace.sh" "$@"
