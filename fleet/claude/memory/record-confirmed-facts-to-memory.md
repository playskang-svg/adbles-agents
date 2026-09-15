---
name: record-confirmed-facts-to-memory
description: 승인·반려 결과와 사유, 마감일, 수익 확인 금액, 배포 완료, 계약·결제 내역은 확정 즉시 프로젝트 메모리에 기록한다
metadata:
  type: feedback
---

확정된 사실은 항상 메모리에 기록한다. 대상:

- 승인 또는 반려 결과와 그 사유
- 재요청·마감 날짜 (상대 날짜는 절대 날짜로 변환해서 기록)
- 수익 확인 금액
- 배포 완료 건
- 계약·결제 내역

어느 창(Claude.ai, Claude Code, Antigravity)에서 나온 내용이든 해당 프로젝트의 메모리 파일에 남긴다.

**Why:** 여러 창·여러 기기를 오가며 작업하기 때문에 확정 사실이 대화 스크롤에만 남으면 곧 유실된다.

**How to apply:** 위 항목에 해당하는 사실이 확정되는 순간, 답변을 끝내기 전에 메모리 파일을 쓴다. 사용자가 따로 요청하지 않아도 기록한다.

관련: [[automation-and-multidevice-default]]
