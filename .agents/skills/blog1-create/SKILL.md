---
name: blog1-create
description: 애드블스/팁스피디아 함대에 새 블로그 사이트를 만든다 — 저장소 생성부터 Astro 테마 뼈대, 제휴링크 연동, Cloudflare Workers 자동배포(GitHub Actions)까지. "블로그 1 생성", "블로그1생성", "새 사이트 만들어줘", "블로그 새로 만들어" 호출. notebook-tipspedia(notebook.tipspedia.kr)를 만들며 실제로 성공·실패한 절차를 그대로 담았다.
---

# 블로그 1 생성 — 새 사이트 뼈대 + Cloudflare Workers 자동배포

notebook-tipspedia(notebook.tipspedia.kr)를 만든 세션에서 실제로 겪은 절차다. 시행착오(저장소 생성 권한 없음, 빌드가 깨진 이유, 배포가 두 번 실패한 이유)를 전부 포함한다 — 요약하지 않고 순서대로 따라간다.

## 0. 입력값부터 정한다

- `SITE_KEY`: 소문자 영문 키 (예: `notebook`)
- `SITE_LABEL`: 한국어 이름 (예: "노트북피디아")
- `DOMAIN`: 최종 도메인 (예: `notebook.tipspedia.kr`)
- `REPO_NAME`: GitHub 저장소 이름. `tipspedia.kr` 서브도메인이면 `<주제>-tipspedia` 관례(펫피디아 = `pet-tipspedia`)를 따른다. `adbles.com`/`noluga.com` 계열은 `fleet/fleet.json`의 기존 항목을 참고해 고른다.
- `WORKER_NAME`: Cloudflare Worker 이름. 보통 `REPO_NAME`과 같게 둔다(달라도 되지만 헷갈린다 — `isatipsadbles`는 Worker명이 `moving-guide-korea`라 실수로 섞였던 적이 있다).

## 1. 베이스 테마를 고른다

**기본값(권장): [`playskang-svg/blog0001`](https://github.com/playskang-svg/blog0001)** — AstroPaper v6 기반, 웹폰트 없이 시스템 한글 폰트만 써서 Lighthouse 성능이 높다. `pet-tipspedia`·`notebook-tipspedia`가 이미 이 테마로 운영 중이라 실전 검증된 쪽이다. 콘텐츠 컬렉션(zod 스키마: `category`·`keyword`·`decision`·`sourceCheckedAt` 필수)·WebP 게이트·출처 2곳 검증·제휴링크 rehype 자동 주입이 이미 갖춰져 있다.

다른 선택지: [`playskang-svg/astro-theme`](https://github.com/playskang-svg/astro-theme)(astrolus, Tailus 랜딩페이지 템플릿)는 더 가볍지만 **블로그 콘텐츠 컬렉션이 없다** — 처음부터 `src/content/config.ts`·글 목록/상세 페이지·레이아웃을 새로 짜야 한다. SaaS 랜딩 느낌의 원페이지가 필요할 때만 고른다. (이 스킬은 astrolus로 시작했다가 다른 세션이 이미 blog0001로 만들어둔 것과 충돌해 폐기한 적이 있다 — **작업 시작 전에 대상 저장소의 `main`에 이미 뭔가 있는지 먼저 확인한다.**)

## 2. 저장소부터 사람이 만든다 (건너뛸 수 없는 단계)

Claude Code의 GitHub 연동은 `create_repository`가 **항상 403으로 거부된다**(공개/비공개 무관 — 기존 저장소엔 쓸 수 있지만 신규 생성 권한이 애초에 없다). 재시도해도 소용없다. 사람에게 바로 요청한다:

1. https://github.com/new
2. Repository name: `REPO_NAME`
3. Owner: `playskang-svg`
4. Public/Private 선택 확인
5. README/gitignore/license **전부 체크 해제**(완전히 빈 저장소)
6. Create repository

빈 저장소가 만들어지면 `add_repo`(access: push)로 세션에 붙이고 클론한다. **주의**: `add_repo`가 "저장소 있음"으로 응답해도 내용이 비었는지 다시 확인한다 — 다른 세션이 같은 이름으로 먼저 뭔가 커밋해뒀을 수 있다(이번에 실제로 그랬다). `git log --oneline origin/main`으로 먼저 본다.

## 3. 뼈대 채우기

`playskang-svg/blog0001`을 새 저장소로 복사한다(파일만 복사 — fork 대신 새 git 이력으로 시작).

고쳐야 할 곳(blog0001 기준):
- `astro-paper.config.ts`: 사이트 이름·도메인(`site.url`)·설명·저자
- `site.config.mjs`/`src/data/categories.ts`: 데스크·카테고리 구성
- `CLAUDE.md`(새로 작성): 이 스킬의 "지켜야 할 것" 절을 참고해 이 사이트만의 규칙(주제 경계, 금지 주제, 사실 확인 규칙)을 남긴다
- `src/content/pages/{about,privacy,terms,contact}.md`: 사이트 이름·도메인·호스팅 제공자(4단계에서 Cloudflare로 고정) 문구
- `README.md`: 배포처를 Cloudflare Workers로 명시

## 4. 제휴링크 연동

`playskang-svg/affiliatelink`가 원본이다. blog0001에는 이미 패턴이 들어 있다(`scripts/sync-affiliate-links.mjs`, `src/lib/affiliate.ts`, `src/lib/rehype-affiliate-rel.mjs`). 없는 테마로 시작했다면:

```bash
cp affiliatelink/templates/sync-affiliate-links.mjs <새사이트>/scripts/
cp affiliatelink/templates/lib-affiliate.example.ts <새사이트>/src/lib/affiliate.ts  # import 경로만 프로젝트에 맞게 수정
```

`package.json`에 `predev`/`prebuild`로 `sync:affiliate`를 걸어둔다. 새 카테고리(예: `notebook`)로 실제 제휴 링크가 아직 없다면 `<AffiliateButton linkKey="...">` 같은 컴포넌트는 **키가 없으면 조용히 렌더링하지 않도록** 만든다(빌드를 깨뜨리지 않고, 나중에 링크가 생기면 그대로 살아난다).

## 5. Cloudflare Workers 배포 설정 (실제로 검증한 부분)

정적 Astro 빌드(`dist/`)를 Workers 정적 에셋으로 서빙한다 — **Worker 스크립트가 필요 없다.** `templates/wrangler.jsonc`·`templates/_headers`·`templates/_redirects`·`templates/deploy.yml`을 그대로 복사해 값만 바꾼다.

```bash
cp .agents/skills/blog1-create/templates/wrangler.jsonc <새사이트>/wrangler.jsonc
cp .agents/skills/blog1-create/templates/_headers      <새사이트>/public/_headers
cp .agents/skills/blog1-create/templates/_redirects    <새사이트>/public/_redirects
cp .agents/skills/blog1-create/templates/deploy.yml    <새사이트>/.github/workflows/deploy.yml
```

`wrangler.jsonc`에서 `name`(=WORKER_NAME)과 `routes[0].pattern`(=DOMAIN)을 바꾼다. `wrangler`를 devDependency로 추가한다: `npm install -D wrangler@^4`.

기존에 Firebase Hosting 등 다른 배포처가 있었다면 그 설정(`firebase.json`·`.firebaserc`·해당 배포 워크플로)을 지운다 — 두 배포처가 같이 있으면 어느 쪽이 진짜인지 헷갈리고, DNS 레코드가 충돌할 수 있다.

### 5-1. AstroPaper 계열 테마의 알려진 빌드 버그

blog0001(AstroPaper 파생)의 `src/utils/resolveDefaultOgImagePath.ts`는 다음처럼 되어 있다:

```ts
const publicFiles = import.meta.glob("/public/*", { eager: false });
```

이게 `public/` 안의 **모든 파일**(방금 넣은 `_redirects`·`_headers`, 나중에 넣을 `ads.txt` 포함)을 JS 모듈로 파싱하려다 빌드가 깨진다(`[PARSE_ERROR] Unexpected flag t in regular expression literal` 같은 에러로 나타난다 — 원인이 전혀 안 보이는 에러라 헤매기 쉽다). 이미지 확장자로 좁혀서 고친다:

```ts
const publicFiles = import.meta.glob(
  "/public/*.{png,jpg,jpeg,webp,avif,gif,svg}",
  { eager: false }
);
```

다른 AstroPaper 파생 테마를 쓴다면 같은 파일을 먼저 찾아서 미리 고쳐둔다.

## 6. 로컬 검증 (CI가 돌기 전에 미리 잡는다)

```bash
npm ci
npm run lint
npm run format:check
npm run build            # dist/ 생성 확인
npx wrangler deploy --dry-run   # 에셋 목록·바인딩만 확인, 실제 배포 안 함
npx wrangler dev --port 8787 --ip 127.0.0.1   # 로컬에서 실제 라우팅 확인
```

`wrangler dev`로 확인할 것: 홈 200, 글 상세 200, 슬래시 없는 주소가 슬래시 붙은 주소로 리다이렉트(테마가 `trailingSlash: true`라면), 없는 주소는 404, `_headers`에 정의한 캐시·보안 헤더가 응답에 실제로 붙는지, `_headers`/`_redirects` 파일 자체가 404로 비노출되는지.

## 7. 커밋 · 푸시 · PR

```bash
git checkout -B <작업브랜치>
git add -A && git commit -m "..."
git push -u origin <작업브랜치>
```

`create_pull_request`로 PR을 연다. **Cloudflare 시크릿이 아직 없으면 draft로 연다** — 시크릿 없이 머지하면 배포 단계가 실패한 채로 main에 올라간다. PR 본문에 "머지 전 필요한 것: 저장소 Secrets에 `CLOUDFLARE_API_TOKEN`·`CLOUDFLARE_ACCOUNT_ID` 등록"을 체크리스트로 남긴다.

## 8. Cloudflare 시크릿 (사람이 직접 등록)

저장소 Settings → Secrets and variables → Actions에 등록:
- `CLOUDFLARE_API_TOKEN` — 이 Worker를 배포할 권한 + 사이트가 쓸 존(`tipspedia.kr` 등)의 DNS 편집 권한이 같이 있어야 커스텀 도메인이 자동 연결된다.
- `CLOUDFLARE_ACCOUNT_ID` — 32자리 영숫자. Cloudflare 대시보드에서 아무 사이트나 클릭하면 오른쪽 사이드바에 "Account ID"로 나온다.

### 8-1. 실제로 두 번 겪은 실패: "Invalid account ID"

```
✘ Invalid account ID "***" set in the CLOUDFLARE_ACCOUNT_ID environment variable.
  Account IDs may only contain alphanumeric characters, hyphens, and underscores.
```

wrangler가 **토큰 인증을 시도하기도 전에** 계정 ID 형식 검사에서 막힌다. 즉 이 에러가 나오면 `CLOUDFLARE_API_TOKEN`이 맞는지는 아직 검증된 게 아니다. 원인은 거의 항상 복사·붙여넣기 때 값 끝에 딸려온 줄바꿈/공백이다 — GitHub Actions 시크릿은 붙여넣은 내용을 글자 그대로 저장한다. 사람에게: "기존 값을 전부 지우고(Ctrl+A → Delete) 32자리 값만 다시 입력"을 명확히 요청한다. 고쳤다고 해도 **같은 에러가 또 나올 수 있다**(이번에 실제로 두 번 났다) — 재실행해서 로그를 다시 확인하기 전까진 고쳐졌다고 보고하지 않는다.

재배포는 실패한 job만 다시 돌린다(전체 워크플로를 새로 트리거하지 않아도 됨):

```
actions_run_trigger(method: "rerun_failed_jobs", run_id: <실패한 run_id>)
```

## 9. 머지 · 배포 확인 · 라이브 검증

시크릿이 준비됐으면 PR을 ready로 바꾸고 머지한다. `main` push로 배포 워크플로가 자동으로 돈다 — job 상태를 폴링해서 지켜본다(`actions_list` → `list_workflow_jobs`를 몇 초 간격으로, 또는 `Monitor` 도구에 `$GITHUB_TOKEN`으로 GitHub API를 poll하는 루프를 맡긴다 — 로컬 `curl`은 이 환경에서 인증 없이 GitHub API를 못 부른다).

배포 성공 후 직접 확인한다:

```bash
curl -sS -o /dev/null -w "%{http_code}\n" https://<DOMAIN>/
curl -sSI https://<DOMAIN>/ | grep -iE "cache-control|x-content-type|referrer-policy|server"
curl -sS -o /dev/null -w "%{http_code}\n" https://<DOMAIN>/<글슬러그>/
```

`server: cloudflare`와 200이 나오고, `_headers`에서 정의한 헤더가 실제로 붙어 있으면 끝이다. 도메인은 `wrangler.jsonc`의 `routes[].custom_domain`이 첫 배포 때 Cloudflare 존에 자동으로 레코드를 만든다 — Firebase 때처럼 별도 도메인 연결 스크립트가 필요 없다.

## 10. (선택) 함대 콘텐츠 자동화에 편입

여기까지는 "사이트 뼈대 + 배포"만이다. `rankcheck`/`goldkey`/`postgen`/`linkfix` 같은 매일·발행 자동화(펫피디아가 쓰는 것)까지 붙이려면 별도 결정이다:

- `fleet/fleet.json`에 항목 추가(key·label·domain·repo·localDir·pipeline·cron)
- `fleet/profiles/<key>.json` 작성(persona·topics·keywords·affiliate·cadence·quality — `petpedia.json`을 템플릿으로 복사해 고친다)
- `scripts/deploy-fleet.mjs sync`로 `templates/workflows/agents-*.yml`을 새 사이트 저장소에 배치

이 단계는 사람 승인 없이 진행하지 않는다 — 매일 자동 발행이 시작되므로.

## 체크리스트 (요약)

- [ ] 사람이 빈 GitHub 저장소 생성 (1단계, `create_repository` 안 됨)
- [ ] `main`에 이미 다른 작업이 없는지 확인
- [ ] blog0001 뼈대 복사 + 사이트 정보 수정
- [ ] 제휴링크 연동(`sync:affiliate`)
- [ ] `wrangler.jsonc`·`_headers`·`_redirects`·`deploy.yml` 템플릿 적용
- [ ] `resolveDefaultOgImagePath.ts` glob 버그 미리 고침
- [ ] `npm run build` + `wrangler deploy --dry-run` + `wrangler dev` 로컬 검증
- [ ] PR 생성(시크릿 없으면 draft, 체크리스트에 명시)
- [ ] 사람이 `CLOUDFLARE_API_TOKEN`·`CLOUDFLARE_ACCOUNT_ID` 등록
- [ ] 머지 → 배포 job 지켜보기 → "Invalid account ID" 나오면 8-1 참고
- [ ] 라이브 curl로 최종 확인
