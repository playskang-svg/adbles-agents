#!/usr/bin/env bash
# 데스크톱 봇 진입점: sync → (봇 1사이클) 반복 + 5분 heartbeat + 하루 1회 백업. 종료·크래시 시 status=stopped 푸시.
cd "$(dirname "$0")/.." || exit 1
export RUNNER=desktop

( while true; do scripts/heartbeat.sh running; sleep 300; done ) &
hb=$!
trap 'kill $hb 2>/dev/null; scripts/heartbeat.sh stopped' EXIT
trap 'exit 130' INT TERM

backed=""
while true; do
  scripts/sync.sh
  [ "$backed" != "$(date +%F)" ] && scripts/backup.sh && backed=$(date +%F)
  # 스레드 게시는 Cloudflare Worker(worker/)가 5분마다 한다. 데스크톱 전용 작업(pending/desktop-tasks.md)을 여기서 처리
  # 인스타 큐는 스레드와 독립 — 실패해도 루프는 계속 돈다
  python3 scripts/insta_publish.py || scripts/notify.sh "[인스타봇] 게시 실행기 오류 종료"
  sleep 60
done
