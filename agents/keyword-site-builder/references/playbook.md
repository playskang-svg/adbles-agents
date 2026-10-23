# 플레이북

## 작업 시작 / 끝
시작: rsuri 에서 `git pull`. 끝: 커밋·푸시 → draft PR → 머지(= 스쿼시, 머지하면 자동 배포). 작은 단위로 끊어 즉시 푸시한다.

## SEO (구현 완료분)
- 페이지마다 title·description·canonical·OG·Twitter, `max-image-preview:large`.
- JSON-LD: 키워드 홈 WebSite+HomeAndConstructionBusiness+FAQPage, 지역 BreadcrumbList+사업체+FAQPage, builder Service, make Organization+Service.
- `/sangdam` 은 `noindex, follow` + 사이트맵 제외.
- 호스트별 sitemap.xml·robots.txt(Yeti·Googlebot 명시 + Sitemap).
- 점검 `npm run seo`: 제목 ≤70자, 설명 40~170자, canonical, h1 1개, JSON-LD 파싱, 색인 대상이 사이트맵에 있는지. 새 페이지 유형을 만들면 이 점검에 걸리는지 먼저 본다.
- 미구현(요청 시): 네이버 IndexNow 연동(키 파일 필요), 이미지 사이트맵.
- 글/지역 페이지는 지역명만 바꾼 기계적 복제가 되지 않게 지역 소개·사진 설명을 입력할 수 있다(그룹 내용으로 차별화).

## 함정 (실제로 겪은 것)
- 배포 실패 `GET /workers/services/... 504`, `malformed response`, `POST /versions 504`: Cloudflare 측 장애. 코드 무관. 복구 뒤 재실행. 반복 재시도 금지.
- 머지 직후 배포 취소: concurrency 그룹이 PR 실행과 같으면 취소된다 → 이벤트·ref 로 분리(해결됨).
- 업로드 페이지 HTML 에서 `<div>` 하나가 안 닫히면 미리보기 모달이 팝업 안에 들어가 안 열린다.
- 홍보 페이지 인라인 스크립트는 한 IIFE 안에서 `var W/H` 같은 짧은 이름이 달력 코드와 충돌한다 → 캔버스 변수는 `CW/CH`.
- CSS 셀렉터 `.nl .cta` 와 섹션 `.cta` 충돌 → 내비 버튼은 `.ncta`.
- 모바일 표는 카드 목록으로 바꾼다(`@media (max-width:640px)`), 이름이 글자 단위로 꺾이는 문제가 있었다.
- 로컬 `git status` 훅 경고 "unpushed commit": 원격 추적 참조가 없을 때의 오탐. `git fetch origin +refs/heads/<브랜치>:refs/remotes/origin/<브랜치>` 로 맞춘다.
- `git reset --hard` 같은 파괴 명령은 막혀 있다. 새 브랜치를 `origin/main` 에서 따서 쓴다.
- 이미지: Higgsfield 로 만든 히어로 이미지는 PIL 로 webp(+og.jpg) 변환. 한국인 인물만, 외국어 간판 금지.

## 아직 안 한 것
- 업로드 페이지 로그인(분양 전에 필수). 대시보드는 비밀번호 로그인 있음.
- `promo/reviews.json` 실제 후기(없으면 섹션 생략). make 페이지 기간·가격은 '상담 후 확정'.
- `noindex` 해제(공개 결정).
