# 자동 발행 완전 중지 (2026-09-28)

사용자 요청으로 오토포스팅을 완전 중지했다.

- 함대: `fleet/AUTOPOSTING_STOPPED` 파일이 있으면 모든 사이트의 agents-release(재고 방출)가 매 회차 건너뛴다. 재고는 보존. `fleet.json` 의 `pipeline.publish` 전부 false.
- admin-autoposting: 큐의 자동 발행 타이머(`AUTO_PUBLISH_ENABLED = false`) 비활성화.
- 재개하려면 위 파일 삭제 + publish 플래그 복구 + 상수 true. 사용자가 재개를 지시하기 전엔 다시 켜지 않는다.
