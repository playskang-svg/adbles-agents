#!/usr/bin/env bash
#
# Codespace / Local backup execution helper
#
set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"

# Check python3
if ! command -v python3 &> /dev/null; then
    echo "❌ Error: python3 is required."
    exit 1
fi

# Install dependencies if missing
python3 -c "import google.oauth2, googleapiclient" 2>/dev/null || {
    echo "📦 Installing required dependencies (google-api-python-client, google-auth)..."
    pip install --quiet google-api-python-client google-auth
}

export GDRIVE_FOLDER_ID="${GDRIVE_FOLDER_ID:-1gCKxmsKwmZkoDBuowwjAN-NUyVJMvAJr}"

python3 "$SCRIPT_DIR/backup-gdrive.py"

