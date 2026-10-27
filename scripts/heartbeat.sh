#!/usr/bin/env bash
# 사용법: scripts/heartbeat.sh [running|stopped]  — state/heartbeat.json 갱신 후 커밋·푸시
cd "$(dirname "$0")/.." || exit 1
status="${1:-running}"
printf '{"runner":"desktop","updated_at":"%s","status":"%s"}\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$status" > state/heartbeat.json

git add state/heartbeat.json
git diff --cached --quiet -- state/heartbeat.json && exit 0   # 변경 없으면 건너뜀
git commit -q -m "chore: heartbeat $status" -- state/heartbeat.json || exit 1
git push -q 2>/dev/null || { git pull --rebase --autostash -q && git push -q; } || exit 1
