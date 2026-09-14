#!/bin/bash
# filepath: /workspaces/adbles-agents/scripts/backup-all-github-repos.sh

set -e

# Load environment variables
source ~/.bashrc

# Define variables
BACKUP_DIR="/tmp/github-backups"
TIMESTAMP=$(date +"%Y%m%d-%H%M%S")
BACKUP_FILE="playskang-svg-all-repos-${TIMESTAMP}-KST.zip"
MANIFEST_FILE="BACKUP_MANIFEST.json"
GDRIVE_FOLDER="dev_codespace_backup"

# Ensure backup directory exists
mkdir -p "$BACKUP_DIR"

# Fetch repositories using GitHub CLI
gh repo list playskang-svg --limit 100 --json name,defaultBranchRef > "$BACKUP_DIR/repos.json"

# Process repositories
echo "Processing repositories..."
for repo in $(jq -r '.[].name' "$BACKUP_DIR/repos.json"); do
  echo "Cloning $repo..."
  gh repo clone "playskang-svg/$repo" "$BACKUP_DIR/$repo"
  # Remove unnecessary files
  rm -rf "$BACKUP_DIR/$repo/.git"
done

# Create backup archive
echo "Creating backup archive..."
cd "$BACKUP_DIR"
zip -r "$BACKUP_FILE" .

# Generate manifest
echo "Generating manifest..."
jq '.' "$BACKUP_DIR/repos.json" > "$BACKUP_DIR/$MANIFEST_FILE"

# Upload to Google Drive using rclone
echo "Uploading to Google Drive..."
rclone copy "$BACKUP_FILE" "remote:$GDRIVE_FOLDER/$(date +%Y/%m/%d/%H00)/"
rclone copy "$MANIFEST_FILE" "remote:$GDRIVE_FOLDER/$(date +%Y/%m/%d/%H00)/"

# Cleanup
echo "Cleaning up..."
rm -rf "$BACKUP_DIR"

echo "Backup completed successfully!"
