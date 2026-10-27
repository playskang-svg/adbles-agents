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
  # TODO: 게시 봇 1사이클 호출 (queue/pinda 의 도래한 글 처리). 이 저장소에는 아직 게시 봇이 없다
  sleep 60
done
