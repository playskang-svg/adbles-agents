---
name: keyword-site-builder
description: 키워드 홈페이지 빌더(수리위키 bizhelp) 운영·확장 스킬. 메인 키워드 1개 = 사이트 1개로 지역 페이지·상담 문자·전후 사진·SEO를 갖춘 정적 사이트를 대량 생성·분양하는 시스템을 다룬다. "키워드 사이트 만들어줘", "새 그룹/지역 추가", "빌더 홍보 페이지", "make 페이지", "SEO 점검", "수리위키 배포", "$keyword-site-builder" 호출.
---

# keyword-site-builder — 키워드 홈페이지 빌더

호출: **`키워드 사이트 만들어줘`** / **`빌더 이어서 작업`** / **`$keyword-site-builder`**

원본 코드는 **`playskang-svg/rsuri` 의 `bizhelp/`** 에 있다. 이 스킬은 코드를 복제하지 않는다(복제하면 어긋난다). 구조·절차·함정만 담고, 작업은 항상 rsuri 에서 한다.

```bash
bash ~/dev/Agent/keyword-site-builder/scripts/bootstrap.sh   # rsuri 를 ~/dev/rsuri 에 받고 sync
```

클라우드 세션이면 `add_repo` 로 `playskang-svg/rsuri` 를 붙인다.

---

## 한 줄 구조

메인 키워드 1개 = 사이트 1개(`<slug>.suriwiki.com`) = 지역 페이지 N개(`/<지역>`) + `/sangdam`.
데이터(그룹·지역·사진·프로필)는 Cloudflare D1, 빌드가 읽어 정적 HTML 로 굳힌다. 상세는 `references/architecture.md`.

| 호스트 | 정체 | 원본 |
|---|---|---|
| `<slug>.suriwiki.com` | 키워드 사이트들 | `scripts/page-template.mjs` + 그룹 데이터 |
| `admin.suriwiki.com` | 관리자·업로드·API | `worker/admin.mjs`, `src/` |
| `builder.suriwiki.com` | 빌더 홍보 페이지 | `promo/index.html` |
| `make.bizhelp.kr` | 애드블스 메이크(구축·교육) 회사 페이지 | `promo/make/index.html` |

## 자주 하는 작업

새 키워드 사이트(그룹) 추가 — 대시보드의 '＋ 새 메인키워드 그룹' 또는 '📥 키워드 일괄 등록'(한 줄: `메인키워드 | 서브키워드 3~8개 | 지역 | 주소이름`). 코드 수정 없음. 반영은 배포 때.

지역 추가 — 업체가 업로드 페이지의 '지역 페이지 만들기'에서 직접. 정적 페이지는 다음 배포 때 굳고, 그 사이는 실시간 렌더가 대신한다.

템플릿 추가 — `scripts/templates.mjs` 에 항목 1개(섹션 순서·히어로 변형·사진 칸 수·테마 CSS). 사이트별 차이는 코드가 아니라 그룹 내용(문구·증상·안내)으로 푼다.

홍보 페이지 수정 — `promo/index.html`, `promo/make/index.html`. 플레이스홀더(`{{SITES}}` `{{PAGES}}` `{{REGIONS}}` `{{TEMPLATES}}` `{{CASES}}` `{{MARQUEE}}` `{{TEMPLATE_ROWS}}` `{{REVIEWS}}`)는 빌드가 실제 값으로 채운다. 수치·후기·가격을 지어 넣지 않는다.

SEO — `references/playbook.md` 의 'SEO' 절. 점검은 `cd bizhelp && node scripts/build.mjs && npm run seo`.

## 배포 (사람이 할 일은 머지뿐)

`main` 푸시 → `.github/workflows/suriwiki-deploy.yml` (admin job → sites job). 매일 05:00 KST 정기 배포. 급하면 Actions 에서 Run workflow. 로컬 `wrangler` 직접 배포 금지.
PR 머지 직후 배포가 취소되던 문제는 concurrency 그룹을 `event_name+ref` 로 분리해 해결했다.

## 공개 전 게이트 — 반드시 먼저 확인

`registry/sites.json` 의 `"noindex": true` 가 전 호스트(robots 메타·robots.txt·`X-Robots-Tag`)를 막고 있다. **공개 결정은 사용자가 한다.** 임의로 `false` 로 바꾸지 않는다.
공개 순서: 네이버 서치어드바이저·구글 서치콘솔 확인 값을 GitHub 변수 `SEO_NAVER_VERIFY`·`SEO_GOOGLE_VERIFY` 로 등록 → `noindex:false` 머지·배포 → 각 호스트 `/sitemap.xml` 제출.

## 원칙 (어기지 않는다)

- 가격·후기·평점·사례 수치·교육 회차를 꾸며 넣지 않는다. 정해지지 않은 것은 '상담 후 확정'.
- 사진은 그 작업과 맞는 실사만. AI 생성 이미지는 '예시'임을 알 수 있게 쓰고 실제 고객 사진처럼 쓰지 않는다.
- 연락처·사업자 정보는 `scripts/site-defaults.mjs` 와 README 의 확정 기록이 기준. 업체가 입력한 값이 우선한다.
- 사업자등록증 OCR 텍스트는 사이트로 내보내지 않는다. 계정 비밀번호 입력란은 만들지 않는다.
- 기존 색인된 URL·slug 는 바꾸지 않는다.
- 확정된 사실(승인·마감·배포 완료·계약·금액)은 `bizhelp/README.md` 에 날짜와 함께 남긴다.

## 막혔을 때

`references/playbook.md` 의 '함정' 절부터 본다. 배포 실패의 대부분은 Cloudflare API 504/malformed response 로 코드와 무관하다 — 로그에서 `Gateway Timeout` 을 확인하고, 재시도는 Cloudflare 복구 뒤 1회만.
