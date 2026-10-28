---
name: kmong-sales-package
description: 크몽 판매 패키지(서비스 20개) 제작 완료 기록 — 위치, 가격, 남은 등록 전 작업
metadata:
  type: project
---

2026-10-28 크몽 판매 패키지 제작 완료. 원본은 adbles-agents 저장소 `kmong/` (브랜치 claude/kmong-sales-package, draft PR #26). 아직 크몽에 등록하지 않았다.

- 서비스 20개, 묶음 3개(블로그 운영 자동화 1~8 / 지역 업체 검색 노출 9~14 / 유입·문의 관리 15~20). 정본: `kmong/services.json`, 등록 글: `kmong/listings/`.
- 확정 STANDARD 가격: 전자책 1.5~1.9만, 노션 템플릿 1~1.9만, 리서치 2.9~9.9만, 자동화 9.9~19만, 지역 홈페이지 49만, 랜딩페이지 15만/45만/90만(기존 가격 유지).
- 전자책 「승인만 남기는 콘텐츠 자동화」 원고 완성, PDF 45쪽(`kmong/ebook/dist/`). 리스팅은 70~90쪽으로 잡혀 있어 실제 쪽수로 고쳐야 한다.
- 소개 사이트: https://claude.ai/artifact/5dQRfLfCMdFTiFSxJbwy5Z (비공개, `kmong/site/build.mjs`로 생성).
- 등록 전 할 일: `grep -rn '{{' kmong/` 자리표시자 채우기, 크몽 프로필 주소 넣기, 일부 DELUXE 부속 파일(xlsx·yml) 제작.

관련: [[record-confirmed-facts-to-memory]]
