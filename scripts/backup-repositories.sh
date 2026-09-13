#!/usr/bin/env bash
set -uo pipefail

OWNER="${OWNER:-playskang-svg}"
CENTRAL_REPOSITORY="${CENTRAL_REPOSITORY:-gdrivebackup}"
REPOSITORIES="${REPOSITORIES:-all}"
OUTPUT_DIR="${OUTPUT_DIR:-backup-output}"
RUN_LABEL="${RUN_LABEL:-local-$(date -u +%Y%m%dT%H%M%SZ)}"

require_command() {
  if ! command -v "$1" >/dev/null 2>&1; then
    printf 'Required command not found: %s\n' "$1" >&2
    exit 1
  fi
}

for command_name in git gh jq tar; do
  require_command "$command_name"
done

if [ -z "${BACKUP_GITHUB_TOKEN:-}" ]; then
  printf 'BACKUP_GITHUB_TOKEN is required.\n' >&2
  exit 1
fi

umask 077
mkdir -p "$OUTPUT_DIR"
OUTPUT_DIR="$(cd "$OUTPUT_DIR" && pwd)"
WORK_DIR="$(mktemp -d)"
trap 'rm -rf "$WORK_DIR"' EXIT INT TERM

INVENTORY_FILE="$WORK_DIR/repositories.jsonl"
ENTRIES_FILE="$WORK_DIR/manifest-entries.jsonl"
ERRORS_FILE="$OUTPUT_DIR/ERRORS.txt"
UNSAFE_FILE="$OUTPUT_DIR/UNSAFE_REPOSITORIES.txt"
: > "$ENTRIES_FILE"
: > "$ERRORS_FILE"
: > "$UNSAFE_FILE"

export GH_TOKEN="$BACKUP_GITHUB_TOKEN"
export GIT_TERMINAL_PROMPT=0
export GIT_ASKPASS="$(cd "$(dirname "$0")" && pwd)/git-askpass.sh"

validate_repository_name() {
  case "$1" in
    ''|*[!A-Za-z0-9_.-]*) return 1 ;;
    *) return 0 ;;
  esac
}

repository_metadata_json() {
  jq -c '{name,full_name,visibility,archived,default_branch:(.default_branch // ""),clone_url}'
}

if [ "$REPOSITORIES" = "all" ]; then
  if ! gh api --paginate --slurp --method GET /user/repos \
    -f affiliation=owner \
    -f per_page=100 > "$WORK_DIR/repository-pages.json"; then
    printf 'Could not list repositories for %s.\n' "$OWNER" >&2
    exit 1
  fi

  jq -r --arg owner "$OWNER" --arg central "$CENTRAL_REPOSITORY" '
    .[][]
    | select(.owner.login == $owner and .name != $central)
    | {name,full_name,visibility,archived,default_branch:(.default_branch // ""),clone_url}
    | @json
  ' "$WORK_DIR/repository-pages.json" | sort > "$INVENTORY_FILE"
else
  printf '%s\n' "$REPOSITORIES" \
    | tr ', ' '\n\n' \
    | sed '/^$/d' \
    | sort -u > "$WORK_DIR/requested.txt"

  : > "$INVENTORY_FILE"
  while IFS= read -r repository_name; do
    if ! validate_repository_name "$repository_name"; then
      printf 'Invalid repository name: %s\n' "$repository_name" >&2
      exit 1
    fi
    if [ "$repository_name" = "$CENTRAL_REPOSITORY" ]; then
      printf 'The central repository is intentionally excluded: %s\n' "$repository_name" >&2
      exit 1
    fi
    if ! gh api "repos/$OWNER/$repository_name" | repository_metadata_json >> "$INVENTORY_FILE"; then
      printf 'Could not read repository: %s/%s\n' "$OWNER" "$repository_name" >&2
      exit 1
    fi
  done < "$WORK_DIR/requested.txt"
fi

if [ ! -s "$INVENTORY_FILE" ]; then
  printf 'No repositories were selected. Check token repository access.\n' >&2
  exit 1
fi

has_disallowed_environment_file() {
  mirror_path="$1"
  found=1
  git -C "$mirror_path" rev-list --objects --all \
    | cut -d' ' -f2- \
    | while IFS= read -r object_path; do
        base_name="${object_path##*/}"
        case "$base_name" in
          .env.example|.env.sample|.env.template)
            ;;
          .env|.env.*|.dev.vars|.dev.vars.*)
            printf '%s\n' "$object_path"
            ;;
        esac
      done > "$WORK_DIR/disallowed-paths.txt"

  if [ -s "$WORK_DIR/disallowed-paths.txt" ]; then
    found=0
  fi
  return "$found"
}

archive_count=0
failure_count=0
unsafe_count=0

while IFS= read -r repository_json; do
  repository_name="$(jq -r '.name' <<< "$repository_json")"
  full_name="$(jq -r '.full_name' <<< "$repository_json")"
  visibility="$(jq -r '.visibility' <<< "$repository_json")"
  archived="$(jq -r '.archived' <<< "$repository_json")"
  default_branch="$(jq -r '.default_branch' <<< "$repository_json")"
  clone_url="$(jq -r '.clone_url' <<< "$repository_json")"
  printf 'Backing up %s\n' "$full_name"
  mirror_dir="$WORK_DIR/$repository_name.git"
  archive_name="$repository_name.git-mirror.tar.gz"
  archive_path="$OUTPUT_DIR/$archive_name"

  if ! git clone --mirror "$clone_url" "$mirror_dir"; then
    printf '%s: mirror clone failed\n' "$full_name" >> "$ERRORS_FILE"
    jq -cn --arg repository "$full_name" --arg status "clone_failed" \
      '{repository:$repository,status:$status}' >> "$ENTRIES_FILE"
    failure_count=$((failure_count + 1))
    continue
  fi

  if ! git -C "$mirror_dir" fsck --full; then
    printf '%s: git fsck failed\n' "$full_name" >> "$ERRORS_FILE"
    jq -cn --arg repository "$full_name" --arg status "integrity_failed" \
      '{repository:$repository,status:$status}' >> "$ENTRIES_FILE"
    failure_count=$((failure_count + 1))
    rm -rf "$mirror_dir"
    continue
  fi

  if has_disallowed_environment_file "$mirror_dir"; then
    printf '%s: disallowed environment filename exists in Git history\n' "$full_name" >> "$UNSAFE_FILE"
    jq -cn --arg repository "$full_name" --arg status "blocked_environment_file" \
      '{repository:$repository,status:$status}' >> "$ENTRIES_FILE"
    unsafe_count=$((unsafe_count + 1))
    rm -rf "$mirror_dir"
    continue
  fi

  lfs_object_count=0
  if git lfs version >/dev/null 2>&1; then
    if ! git -C "$mirror_dir" lfs fetch --all; then
      printf '%s: Git LFS fetch failed\n' "$full_name" >> "$ERRORS_FILE"
      jq -cn --arg repository "$full_name" --arg status "lfs_failed" \
        '{repository:$repository,status:$status}' >> "$ENTRIES_FILE"
      failure_count=$((failure_count + 1))
      rm -rf "$mirror_dir"
      continue
    fi
    if [ -d "$mirror_dir/lfs/objects" ]; then
      lfs_object_count="$(find "$mirror_dir/lfs/objects" -type f | wc -l | tr -d ' ')"
    fi
  fi

  ref_count="$(git -C "$mirror_dir" for-each-ref --format='%(refname)' | wc -l | tr -d ' ')"
  head_commit=""
  if [ -n "$default_branch" ]; then
    head_commit="$(git -C "$mirror_dir" rev-parse "refs/heads/$default_branch" 2>/dev/null || true)"
  fi

  if ! tar -C "$WORK_DIR" -czf "$archive_path" "$repository_name.git"; then
    printf '%s: archive creation failed\n' "$full_name" >> "$ERRORS_FILE"
    jq -cn --arg repository "$full_name" --arg status "archive_failed" \
      '{repository:$repository,status:$status}' >> "$ENTRIES_FILE"
    failure_count=$((failure_count + 1))
    rm -rf "$mirror_dir"
    continue
  fi

  if command -v sha256sum >/dev/null 2>&1; then
    sha256="$(sha256sum "$archive_path" | awk '{print $1}')"
  else
    sha256="$(shasum -a 256 "$archive_path" | awk '{print $1}')"
  fi
  bytes="$(wc -c < "$archive_path" | tr -d ' ')"

  jq -cn \
    --arg repository "$full_name" \
    --arg status "ok" \
    --arg visibility "$visibility" \
    --argjson archived "$archived" \
    --arg default_branch "$default_branch" \
    --arg head_commit "$head_commit" \
    --arg archive "$archive_name" \
    --arg sha256 "$sha256" \
    --argjson bytes "$bytes" \
    --argjson ref_count "$ref_count" \
    --argjson lfs_object_count "$lfs_object_count" \
    '{repository:$repository,status:$status,visibility:$visibility,archived:$archived,default_branch:$default_branch,head_commit:$head_commit,archive:$archive,sha256:$sha256,bytes:$bytes,ref_count:$ref_count,lfs_object_count:$lfs_object_count}' \
    >> "$ENTRIES_FILE"

  archive_count=$((archive_count + 1))
  rm -rf "$mirror_dir"
done < "$INVENTORY_FILE"

timestamp="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
jq -s \
  --arg owner "$OWNER" \
  --arg run_label "$RUN_LABEL" \
  --arg created_at "$timestamp" \
  --argjson archive_count "$archive_count" \
  --argjson failure_count "$failure_count" \
  --argjson unsafe_count "$unsafe_count" \
  '{schema_version:1,owner:$owner,run_label:$run_label,created_at:$created_at,archive_count:$archive_count,failure_count:$failure_count,unsafe_count:$unsafe_count,repositories:.}' \
  "$ENTRIES_FILE" > "$OUTPUT_DIR/manifest.json"

if command -v sha256sum >/dev/null 2>&1; then
  (cd "$OUTPUT_DIR" && sha256sum ./*.tar.gz > SHA256SUMS) 2>/dev/null || :
else
  (cd "$OUTPUT_DIR" && shasum -a 256 ./*.tar.gz > SHA256SUMS) 2>/dev/null || :
fi

if [ ! -s "$ERRORS_FILE" ]; then
  rm -f "$ERRORS_FILE"
fi
if [ ! -s "$UNSAFE_FILE" ]; then
  rm -f "$UNSAFE_FILE"
fi

printf 'Created %s archive(s); %s failure(s); %s safety block(s).\n' \
  "$archive_count" "$failure_count" "$unsafe_count"
