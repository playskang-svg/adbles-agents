---
name: project-jaekyung-business-plan
description: 재경물류 회사소개서(웹+PPT, 구 2026 사업계획서) 배포 이력과 내용 기준·미확인 사항
metadata:
  type: project
---

## 배포 이력

- 2026-09-28 1차: 2026 사업계획서 /business-plan/ (15쪽, PPT 15장) — jeakyung-assets PR #114
- 2026-09-28 2차: 사용자 요청으로 **외부 홍보·영업용 회사소개서로 전환** — jeakyung-assets PR #115 (2aa0a76)
  - 웹: https://jeakyung.com/company-profile/ (14쪽)
  - PPT: https://jeakyung.com/company-profile/jaekyung-company-profile-2026.pptx (14장)
  - /business-plan/ 은 /company-profile/ 로 이동(noindex). 내부용 로드맵은 제거
  - 홈 "회사소개서 보기" 버튼, 푸터 "회사소개서 · PPT", sitemap 반영
  - PPT 재생성: `scripts/company-profile/build-pptx.cjs` (웹 문구 수정 시 함께 수정)

## 내용 기준

- 출처: 기존 회사소개서(2025.04, jeakyung.quv.kr/21), 컨설팅 소개서(/48), 홈페이지 연혁
- 핵심 수치: 직영차량 300여 대, 고객·협력사 60여 개, 5개 권역, -20~+15℃ 콜드체인, 365일 간선 (2025.04 기준으로 페이지에 표기)
- 파트너 연표: HL홀딩스 전담 2021.07~, 삼성웰스토리 DC(HL 공동운영)·현대그린푸드 동탄 TC 2023.12~
- 사진: Unsplash 실사 9장(인물 없음). AI 이미지 생성(Higgsfield)은 유료 플랜 필요로 실패

## 의도적 제외 / 사용자 확인 대기

- 프레시지·허닭: 소송 관련으로 제외
- "20년 노하우": 2013 창립과 불일치로 제외 (대표 경력 기준인지 확인 필요)
- 고객사 실명 공개 가능 여부, 거점 현황 최신화 여부는 사용자 확인 대기

관련: [[record-confirmed-facts-to-memory]]
