#!/usr/bin/env bash
set -euo pipefail

OWNER="playskang-svg"
OUTPUT_DIR="${1:?Output directory is required}"
TIMESTAMP="$(TZ=Asia/Seoul date +%Y-%m-%d_%H%M-KST)"
SNAPSHOT_NAME="playskang-svg-github-snapshot-${TIMESTAMP}"

REPOSITORIES=(
  1search
  adbles-agents
  baro-battery
  blogger-auto-post
  chabak
  gajun-onesearch
  isatipsadbles
  jeakyung-assets
  lp-hosting
  nutrifit
  petpedia
  proshot
  receipt
  rsuri
  suriwiki
  teogisa
  test1
  vpn
)

for required_command in git jq rsync zip shasum find grep; do
  command -v "$required_command" >/dev/null 2>&1 || {
    printf 'Required command not found: %s\n' "$required_command" >&2
    exit 1
  }
done

mkdir -p "$OUTPUT_DIR"
OUTPUT_DIR="$(cd "$OUTPUT_DIR" && pwd)"
FINAL_ZIP="$OUTPUT_DIR/${SNAPSHOT_NAME}.zip"
CHECKSUM_FILE="$FINAL_ZIP.sha256"
BUILD_ROOT="$(mktemp -d)"
trap 'rm -rf "$BUILD_ROOT"' EXIT INT TERM
SNAPSHOT_ROOT="$BUILD_ROOT/$SNAPSHOT_NAME"
REPOSITORY_ROOT="$SNAPSHOT_ROOT/repositories"
MANIFEST_ENTRIES="$BUILD_ROOT/manifest-entries.jsonl"
mkdir -p "$REPOSITORY_ROOT"
: > "$MANIFEST_ENTRIES"

for repository in "${REPOSITORIES[@]}"; do
  printf 'Fetching %s/%s\n' "$OWNER" "$repository"
  clone_dir="$BUILD_ROOT/clones/$repository"
  destination="$REPOSITORY_ROOT/$repository"
  mkdir -p "$(dirname "$clone_dir")" "$destination"

  git clone --depth 1 --recurse-submodules --shallow-submodules \
    "git@github.com:$OWNER/$repository.git" "$clone_dir"

  branch="$(git -C "$clone_dir" symbolic-ref --quiet --short HEAD)"
  commit="$(git -C "$clone_dir" rev-parse HEAD)"
  committed_at="$(git -C "$clone_dir" show -s --format=%cI HEAD)"

  if find "$clone_dir" -path "$clone_dir/.git" -prune -o \
    -name '.gitattributes' -type f -exec grep -q 'filter=lfs' {} \; \
    -print -quit | grep -q .; then
    if ! git -C "$clone_dir" lfs version >/dev/null 2>&1; then
      printf '%s uses Git LFS but git-lfs is not installed.\n' "$repository" >&2
      exit 1
    fi
    git -C "$clone_dir" lfs pull
  fi

  rsync -a \
    --exclude='.git' \
    --include='.env.example' \
    --include='.env.sample' \
    --include='.env.template' \
    --exclude='.env' \
    --exclude='.env.*' \
    --exclude='.dev.vars' \
    --exclude='.dev.vars.*' \
    "$clone_dir/" "$destination/"

  tracked_file_count="$(git -C "$clone_dir" ls-files | wc -l | tr -d ' ')"
  copied_file_count="$(find "$destination" -type f | wc -l | tr -d ' ')"
  excluded_environment_file_count="$(git -C "$clone_dir" ls-files | awk -F/ '
    {
      name=$NF
      if (name == ".env" || name == ".dev.vars" || name ~ /^\.dev\.vars\./) count++
      else if (name ~ /^\.env\./ && name != ".env.example" && name != ".env.sample" && name != ".env.template") count++
    }
    END { print count + 0 }
  ')"

  jq -cn \
    --arg repository "$OWNER/$repository" \
    --arg default_branch "$branch" \
    --arg commit "$commit" \
    --arg committed_at "$committed_at" \
    --argjson tracked_file_count "$tracked_file_count" \
    --argjson copied_file_count "$copied_file_count" \
    --argjson excluded_environment_file_count "$excluded_environment_file_count" \
    '{repository:$repository,default_branch:$default_branch,commit:$commit,committed_at:$committed_at,tracked_file_count:$tracked_file_count,copied_file_count:$copied_file_count,excluded_environment_file_count:$excluded_environment_file_count}' \
    >> "$MANIFEST_ENTRIES"
done

created_at="$(TZ=Asia/Seoul date +%Y-%m-%dT%H:%M:%S%z)"
jq -s \
  --arg owner "$OWNER" \
  --arg created_at "$created_at" \
  --arg source "GitHub default branches at their latest pushed commits" \
  --argjson repository_count "${#REPOSITORIES[@]}" \
  '{schema_version:1,owner:$owner,created_at:$created_at,source:$source,repository_count:$repository_count,environment_files_excluded:true,repositories:.}' \
  "$MANIFEST_ENTRIES" > "$SNAPSHOT_ROOT/BACKUP_MANIFEST.json"

printf '%s\n' "${REPOSITORIES[@]}" > "$SNAPSHOT_ROOT/REPOSITORIES.txt"

printf '%s\n' \
  'GitHub source snapshot' \
  '' \
  'This archive contains each repository default branch at the exact pushed commit recorded in BACKUP_MANIFEST.json.' \
  'It does not contain Git history, uncommitted Codespace files, local files, .git directories, .env*, or .dev.vars*.' \
  'Safe templates named .env.example, .env.sample, and .env.template are retained.' \
  > "$SNAPSHOT_ROOT/README_BACKUP.txt"

unsafe_count="$(find "$SNAPSHOT_ROOT" -type f \
  \( -name '.env' -o -name '.env.*' -o -name '.dev.vars' -o -name '.dev.vars.*' \) \
  ! -name '.env.example' ! -name '.env.sample' ! -name '.env.template' \
  | wc -l | tr -d ' ')"
if [ "$unsafe_count" -ne 0 ]; then
  printf 'Safety check failed: %s environment file(s) remained.\n' "$unsafe_count" >&2
  exit 1
fi

(cd "$BUILD_ROOT" && zip -qry "$FINAL_ZIP" "$SNAPSHOT_NAME")
zip_checksum="$(shasum -a 256 "$FINAL_ZIP" | awk '{print $1}')"
printf '%s  %s\n' "$zip_checksum" "$(basename "$FINAL_ZIP")" > "$CHECKSUM_FILE"

unzip -t "$FINAL_ZIP" >/dev/null
jq -e --argjson expected "${#REPOSITORIES[@]}" \
  '.repository_count == $expected and (.repositories | length) == $expected' \
  "$SNAPSHOT_ROOT/BACKUP_MANIFEST.json" >/dev/null

printf 'Created: %s\n' "$FINAL_ZIP"
printf 'Checksum: %s\n' "$CHECKSUM_FILE"
