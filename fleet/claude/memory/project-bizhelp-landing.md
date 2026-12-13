---
name: project-bizhelp-landing
description: landing.bizhelp.kr(비즈헬프 제작 서비스) 확정 사실 — 가격, 배포 이력, 광고 랜딩
metadata:
  type: project
---

- 저장소 `playskang-svg/landing.bizhelp`, 운영 `https://landing.bizhelp.kr` (Cloudflare Worker `adbles-landing-studio`, main 머지 시 Actions 배포 + verify:live).
- 표기 가격: 기본 페이지 현재 무료 / 맞춤 제작 249,000원부터 / 확장 제작 490,000원부터. 사용자 기준 평균 단가 50만원.
- m.bizhelp.kr은 사용자가 운영하는 제작 서비스 사이트. 광고 랜딩의 상담 버튼이 여기로 연결됨(utm_campaign=interior|repair).
- 2026-11-05 배포 완료: PR #15 머지(3472d31), `/interior/`, `/repair/` 업종 광고 랜딩 라이브. Actions run 57 라이브 파일 대조 통과.
- 2026-11-05 디자인 개편 배포 완료: PR #16 머지(9071c6c), Actions run 59 통과. 시네마틱 히어로(인테리어는 hero-cinematic.mp4, 집수리는 CSS 슬라이드쇼), 폰 목업, 작업 전·후 슬라이더. 이미지는 `web/assets/industry/`(1.1MB webp), 출처는 `concepts/bizhelp/ASSETS.md`.
- 랜딩 문구를 바꾸면 `python3 scripts/subset-font.py`로 서브셋 폰트를 다시 만들어야 한다(안 하면 새 글자가 시스템 폰트로 떨어짐). fonttools·brotli 필요.
- 화면 예시는 가상 브랜드 '온결 인테리어', '한결설비'. 실제 납품 사례가 아니라고 페이지에 표기돼 있으니 실적처럼 쓰지 않는다.
- 남은 일: 하단 사업자 정보(상호·대표·사업자번호·주소) 미기재 → 네이버 광고 심사 전 추가 필요. 광고 문구 "50만원"은 "49만원부터"로 맞출 것.
