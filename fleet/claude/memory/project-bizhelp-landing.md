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
- 남은 일: 하단 사업자 정보(상호·대표·사업자번호·주소) 미기재 → 네이버 광고 심사 전 추가 필요. 광고 문구 "50만원"은 "49만원부터"로 맞출 것.
