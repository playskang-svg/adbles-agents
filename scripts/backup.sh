#!/usr/bin/env bash
# 하루 1회 전체 백업: 저장소(git bundle) + queue/pinda/img + queue/insta/img + logs → <backup_dir>/YYYY-MM-DD/
# backup_dir 은 config/pinda.yml. 상대경로면 저장소 루트 기준. 백업 경로는 logs/pinda-backup.md 에 기록.
cd "$(dirname "$0")/.." || exit 1
dir=$(grep -m1 '^backup_dir:' config/pinda.yml | sed -E 's/^backup_dir:[[:space:]]*//; s/[[:space:]]*#.*$//; s/^["'"'"']//; s/["'"'"']$//')
[ -z "$dir" ] && { echo "config/pinda.yml 에 backup_dir 이 없다" >&2; exit 1; }
dest="$dir/$(date +%F)"
[ -f "$dest/.done" ] && exit 0   # 오늘 이미 백업함

mkdir -p "$dest" || exit 1
git bundle create "$dest/repo.bundle" --all >/dev/null 2>&1 || { echo "bundle 실패" >&2; exit 1; }
cp -r queue/pinda/img "$dest/img" 2>/dev/null
cp -r queue/insta/img "$dest/insta-img" 2>/dev/null
cp -r logs "$dest/logs" 2>/dev/null
touch "$dest/.done"
echo "- [$(date '+%Y-%m-%d %H:%M')] $(cd "$dest" && pwd)" >> logs/pinda-backup.md
