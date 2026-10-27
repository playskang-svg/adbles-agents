#!/usr/bin/env bash
# 사용법: scripts/notify.sh "<메시지>"
# NOTIFY_WEBHOOK(.env) > Windows 토스트(notify.ps1) > macOS osascript > pending/questions.md 기록. 항상 종료 코드 0.
msg="${1:-}"
[ -z "$msg" ] && exit 0
root="$(cd "$(dirname "$0")/.." && pwd)"

# Windows(Git Bash 등)는 같은 폴더의 notify.ps1 이 기록·웹훅·토스트를 모두 처리한다
if command -v powershell.exe >/dev/null 2>&1; then
  powershell.exe -NoProfile -File "$(cygpath -w "$root/scripts/notify.ps1" 2>/dev/null || echo "$root/scripts/notify.ps1")" "$msg" >/dev/null 2>&1
  exit 0
fi

q="$root/pending/questions.md"
[ -f "$q" ] || printf '## 미답변\n\n## 답변됨\n' > "$q"
awk -v l="- [$(date '+%Y-%m-%d %H:%M')] $msg" '/^## 답변됨/ && !d {print l; print ""; d=1} {print}' "$q" > "$q.tmp" && mv "$q.tmp" "$q"

[ -f "$root/.env" ] && NOTIFY_WEBHOOK="${NOTIFY_WEBHOOK:-$(grep -E '^NOTIFY_WEBHOOK=' "$root/.env" | head -1 | cut -d= -f2- | tr -d '"'"'")}"
if [ -n "${NOTIFY_WEBHOOK:-}" ]; then
  esc="${msg//\\/\\\\}"; esc="${esc//\"/\\\"}"
  curl -fsS -m 10 -H 'Content-Type: application/json' -d "{\"text\":\"$esc\",\"content\":\"$esc\"}" "$NOTIFY_WEBHOOK" >/dev/null 2>&1 && exit 0
fi
command -v osascript >/dev/null 2>&1 && osascript -e "display notification \"${msg//\"/\\\"}\" with title \"핀다유입봇\"" >/dev/null 2>&1
exit 0
