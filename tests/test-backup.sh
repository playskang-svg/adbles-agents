#!/usr/bin/env bash
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
TEST_DIR="$(mktemp -d)"
trap 'rm -rf "$TEST_DIR"' EXIT INT TERM

create_repository() {
  repository_name="$1"
  git init -q "$TEST_DIR/$repository_name"
  git -C "$TEST_DIR/$repository_name" config user.name "Backup Test"
  git -C "$TEST_DIR/$repository_name" config user.email "backup-test@example.invalid"
  printf '# %s\n' "$repository_name" > "$TEST_DIR/$repository_name/README.md"
  git -C "$TEST_DIR/$repository_name" add README.md
  git -C "$TEST_DIR/$repository_name" commit -qm "Initial commit"
  git -C "$TEST_DIR/$repository_name" branch -M main
}

create_repository safe-repo
printf 'EXAMPLE=value\n' > "$TEST_DIR/safe-repo/.env.example"
git -C "$TEST_DIR/safe-repo" add .env.example
git -C "$TEST_DIR/safe-repo" commit -qm "Add safe environment template"
git -C "$TEST_DIR/safe-repo" tag v1.0.0

create_repository unsafe-repo
printf 'DO_NOT_BACK_UP=test-secret\n' > "$TEST_DIR/unsafe-repo/.env"
git -C "$TEST_DIR/unsafe-repo" add .env
git -C "$TEST_DIR/unsafe-repo" commit -qm "Add environment file"
git -C "$TEST_DIR/unsafe-repo" rm -q .env
git -C "$TEST_DIR/unsafe-repo" commit -qm "Remove environment file"

mkdir -p "$TEST_DIR/bin"
cat > "$TEST_DIR/bin/gh" <<EOF
#!/usr/bin/env bash
set -euo pipefail
cat <<'JSON'
[[
  {
    "name": "safe-repo",
    "full_name": "test-owner/safe-repo",
    "visibility": "private",
    "archived": false,
    "default_branch": "main",
    "clone_url": "$TEST_DIR/safe-repo",
    "owner": {"login": "test-owner"}
  },
  {
    "name": "unsafe-repo",
    "full_name": "test-owner/unsafe-repo",
    "visibility": "private",
    "archived": false,
    "default_branch": "main",
    "clone_url": "$TEST_DIR/unsafe-repo",
    "owner": {"login": "test-owner"}
  }
]]
JSON
EOF
chmod 700 "$TEST_DIR/bin/gh"

PATH="$TEST_DIR/bin:$PATH" \
OWNER="test-owner" \
CENTRAL_REPOSITORY="gdrivebackup" \
REPOSITORIES="all" \
OUTPUT_DIR="$TEST_DIR/output" \
RUN_LABEL="test-run" \
BACKUP_GITHUB_TOKEN="test-token" \
  "$PROJECT_DIR/scripts/backup-repositories.sh"

test -f "$TEST_DIR/output/safe-repo.git-mirror.tar.gz"
test ! -f "$TEST_DIR/output/unsafe-repo.git-mirror.tar.gz"
test -f "$TEST_DIR/output/UNSAFE_REPOSITORIES.txt"
test ! -f "$TEST_DIR/output/ERRORS.txt"

jq -e '
  .archive_count == 1
  and .failure_count == 0
  and .unsafe_count == 1
  and ([.repositories[] | select(.repository == "test-owner/safe-repo" and .status == "ok")] | length == 1)
  and ([.repositories[] | select(.repository == "test-owner/unsafe-repo" and .status == "blocked_environment_file")] | length == 1)
' "$TEST_DIR/output/manifest.json" >/dev/null

mkdir -p "$TEST_DIR/restored"
tar -C "$TEST_DIR/restored" -xzf "$TEST_DIR/output/safe-repo.git-mirror.tar.gz"
git -C "$TEST_DIR/restored/safe-repo.git" fsck --full >/dev/null
git -C "$TEST_DIR/restored/safe-repo.git" show-ref --verify --quiet refs/heads/main
git -C "$TEST_DIR/restored/safe-repo.git" show-ref --verify --quiet refs/tags/v1.0.0

printf 'Backup safety and restore tests passed.\n'
