# 아키텍처 (2026-10-12 기준)

## 워커 2개
- `bizhelp-admin` (`worker/admin.mjs`, `wrangler.jsonc`): admin.suriwiki.com. 대시보드·업로드 페이지·API(`/api/s/<slug>/…`, `/api/export/*`)·실시간 렌더(`/render/<slug>/…`)·순위 수집 cron(30분마다 30페이지). 저장소 D1, 파일은 R2 바인딩이 있으면 R2 아니면 D1 `blobs`.
- `suriwiki-keyword-sites` (`worker/sites.mjs`, 생성된 `wrangler.sites.generated.jsonc`): 키워드 사이트 전부. 호스트 → `/s/<slug>/…` 정적 에셋 매핑. 서비스 바인딩 `ADMIN` 으로 지역 목록이 배포본과 다르면 실시간 렌더로 대신 응답, 관리자가 죽어 있으면 정적 페이지로 복귀. 고정 호스트 `FIXED = { 'make.bizhelp.kr': 'make' }` (다른 존의 도메인).
- 와일드카드 라우트·DNS는 쓰지 않는다. 호스트마다 커스텀 도메인(빌드가 `routes` 생성, `sites-hosts.txt`). 기존 서브도메인을 가로챈 사고가 있었다. 워크플로가 배포 전 호스트 충돌을 검사한다.

## 빌드 (`scripts/build.mjs`)
입력: 그룹(`/api/export/groups`, 실패 시 `registry/sites.json`) · 프로필(`BIZHELP_PROFILES_URL`) · 전후 사진(`BIZHELP_BA_URL`) · 템플릿(`templates.mjs`).
출력: `dist/`(관리자), `dist-sites/`(키워드 사이트 + `s/builder` + `s/make`), `_headers`, `wrangler.sites.generated.jsonc`.
- `scripts/page-template.mjs`: 홈/지역/상담 렌더. 섹션은 `SEC` 맵 + 템플릿이 순서를 정한다. 관리자의 미리보기·실시간 렌더도 같은 코드.
- `scripts/group-model.mjs`: 주소 이름·키워드·지역 검증 규칙 한 곳(워커와 빌드 공유). 지역 카탈로그 37곳 + `regions_extra`.
- 전후 사진 우선순위: 지역 쌍 > 공통 쌍 > 기본 사진. 둘 다 올린 사례만 사용.
- 사이트마다 `regions.json`(배포에 들어간 지역 목록), `robots.txt`, `sitemap.xml`(lastmod=빌드일).

## 워크플로 (`.github/workflows/suriwiki-deploy.yml`)
`admin` job → `sites` job. 트리거: `bizhelp/**` 변경 main 푸시 / 매일 05:00 KST / workflow_dispatch / PR(검증만, 배포 안 함).
concurrency 그룹: `deploy-suriwiki-${event_name}-${ref}`, cancel-in-progress false.
필수 시크릿: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`. 선택: `NAVER_CLIENT_ID/SECRET`(순위), `GH_DISPATCH_TOKEN`('지금 반영'), `ADMIN_PASSWORD`/`SESSION_SECRET`. SEO 확인 값은 `SEO_NAVER_VERIFY`/`SEO_GOOGLE_VERIFY`(빌드 환경변수).

## 홍보 페이지
- builder: `promo/index.html` → `dist-sites/s/builder/`. 히어로 배경 `promo/img/hero.webp`(AI 생성 예시 이미지), OG `og.jpg`.
- make: `promo/make/index.html` → `dist-sites/s/make/`. tion.kr 구조(서비스·신청 폼·일정 달력·두 가지 방식·회사 푸터). 신청은 서버 저장 없이 문자/카카오(복사)/메일로 보내는 방식.
- 둘 다 canonical·JSON-LD·sitemap 은 빌드의 `seoHead()` 가 붙인다.

## 현재 상태 (2026-10-12)
키워드 사이트 8개, 지역 페이지 약 160개, 템플릿 4종(consult·gallery·guide·simple). 전 호스트 `noindex` 상태(공개 대기).
