#!/usr/bin/env bash
# git pull --rebase 후 큐 충돌 규칙 적용: 같은 큐 파일이 양쪽에서 바뀌면 scheduled_at 이 빠른 쪽을 남긴다.
# 진 쪽은 pending/reassign/ 에 보관 — 새 시각 재배정은 pinda-traffic 이 다음 실행 때 한다.
cd "$(dirname "$0")/.." || exit 1
git pull --rebase --autostash -q && exit 0

sched() { git show "$1" 2>/dev/null | grep -m1 '^scheduled_at:' | cut -d' ' -f2; }
for f in $(git diff --name-only --diff-filter=U); do
  case "$f" in
    queue/pinda/*.md|queue/insta/*.md|queue/insta/engage/*.md) ;;
    *) git rebase --abort; scripts/notify.sh "sync 충돌, 수동 해결 필요: $f"; exit 1 ;;
  esac
  up=$(sched ":2:$f"); lo=$(sched ":3:$f")   # rebase 중 :2 = 원격(upstream), :3 = 내 로컬 커밋
  if [ -z "$up" ] || [ -z "$lo" ]; then git rebase --abort; scripts/notify.sh "sync 충돌, scheduled_at 없음: $f"; exit 1; fi
  mkdir -p pending/reassign
  if [[ "$up" < "$lo" ]]; then keep=원격; git checkout --ours -- "$f"; git show ":3:$f" > "pending/reassign/$(basename "$f")"
  else keep=로컬; git checkout --theirs -- "$f"; git show ":2:$f" > "pending/reassign/$(basename "$f")"; fi
  printf -- '- [%s] 큐 충돌 %s: %s 유지(원격 %s / 로컬 %s), 나머지는 pending/reassign/ 에서 재배정 대기\n' \
    "$(date '+%Y-%m-%d %H:%M')" "$f" "$keep" "$up" "$lo" >> logs/pinda-decisions.md
  git add "$f" pending/reassign logs/pinda-decisions.md
done
GIT_EDITOR=true git rebase --continue
