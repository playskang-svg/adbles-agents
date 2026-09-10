#!/usr/bin/env bash
# 시크릿을 함대 저장소에 등록한다.
#
# 값은 화면에도, 셸 히스토리에도, ps 목록에도 남지 않는다 —
# 숨김 입력으로 받아 gh 의 표준입력으로만 흘린다.
# 명령줄 인자로 값을 넘기지 않는 이유: 인자는 `ps` 로 다른 프로세스에서 보인다.
#
#   ./scripts/set-secret.sh ANTHROPIC_API_KEY              # 콘텐츠 파이프라인 9개
#   ./scripts/set-secret.sh ANTHROPIC_API_KEY --all        # 12개 전부
#   ./scripts/set-secret.sh CLOUDFLARE_API_TOKEN --repo playskang-svg/nutrifit
#   ./scripts/set-secret.sh GOOGLE_SA_KEY --file ~/키.json  # 파일 내용을 값으로
set -euo pipefail

NAME="${1:-}"
if [ -z "$NAME" ]; then
  echo "사용법: $0 <시크릿이름> [--all | --repo <owner/name>] [--file <경로>]" >&2
  exit 1
fi
shift

SCOPE="content"; ONE=""; FILE=""
while [ $# -gt 0 ]; do
  case "$1" in
    --all)  SCOPE="all" ;;
    --repo) ONE="$2"; shift ;;
    --file) FILE="$2"; shift ;;
    *) echo "모르는 옵션: $1" >&2; exit 1 ;;
  esac
  shift
done

ROOT="$(cd "$(dirname "$0")/.." && pwd)"

if [ -n "$ONE" ]; then
  REPOS="$ONE"
else
  REPOS=$(node -e "
    const f=require('$ROOT/fleet/fleet.json');
    const all='$SCOPE'==='all';
    console.log(f.sites.filter(s=>all||s.pipeline.seo||s.pipeline.publish).map(s=>s.repo).join('\n'));
  ")
fi

COUNT=$(echo "$REPOS" | grep -c . || true)
echo
echo "▶ $NAME 을 $COUNT 개 저장소에 등록합니다"
echo "$REPOS" | sed 's/^/    /'
echo

if [ -n "$FILE" ]; then
  [ -f "$FILE" ] || { echo "✖ 파일이 없습니다: $FILE" >&2; exit 1; }
  VALUE="$(cat "$FILE")"
  echo "  파일에서 읽음 ($(wc -c < "$FILE" | tr -d ' ') 바이트)"
else
  # -s: 화면에 찍지 않는다. 붙여넣기해도 보이지 않는 것이 정상이다.
  printf "  값을 붙여넣고 Enter (화면에 안 보입니다): "
  read -rs VALUE
  echo
fi

if [ -z "$VALUE" ]; then echo "✖ 값이 비었습니다. 취소합니다." >&2; exit 1; fi
echo "  길이 ${#VALUE}자 · 끝 4자리 ...${VALUE: -4}"
echo

ok=0; fail=0
while IFS= read -r repo; do
  [ -n "$repo" ] || continue
  if printf '%s' "$VALUE" | gh secret set "$NAME" -R "$repo" >/dev/null 2>&1; then
    printf "  ✓ %s\n" "$repo"; ok=$((ok+1))
  else
    printf "  ✖ %s\n" "$repo"; fail=$((fail+1))
  fi
done <<< "$REPOS"

unset VALUE
echo
echo "등록 $ok · 실패 $fail"
[ "$fail" -eq 0 ] && echo "다음: gh workflow run agents-publish.yml -R <저장소> -f dry_run=true 로 한 바퀴 확인하세요."
echo
