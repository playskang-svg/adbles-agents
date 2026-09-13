#!/usr/bin/env bash
set -eu

case "${1:-}" in
  *Username*)
    printf '%s\n' 'x-access-token'
    ;;
  *Password*)
    if [ -z "${BACKUP_GITHUB_TOKEN:-}" ]; then
      printf '%s\n' 'BACKUP_GITHUB_TOKEN is required' >&2
      exit 1
    fi
    printf '%s\n' "$BACKUP_GITHUB_TOKEN"
    ;;
  *)
    exit 1
    ;;
esac
