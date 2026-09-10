---
name: autoindex
description: 새 사이트 배포 또는 기존 사이트 업데이트 시 구글·빙·IndexNow에 즉시 색인 요청하고, 서치콘솔 속성 등록, sitemap.xml·rss.xml 자동 생성까지 처리한다. "검색엔진 등록해줘", "색인 빨리 해줘", "새 글 색인 요청", "서치콘솔 등록", "$autoindex", "$ping" 호출.
---

# autoindex — 검색엔진 자동등록 전담

호출: **`검색엔진 등록해줘`** / **`색인 빨리 해줘`** / **`새 글 색인 요청`** / **`$autoindex`**

새 사이트를 배포한 직후, 또는 기존 운영 사이트에 새 글을 올렸을 때 실행한다.

---

## ★ 기존 운영 사이트 — 새 글/변경 내용 빠른 색인 요청

```bash
cd ~/dev/Agent/autoindex

# [가장 빠름] 새로 발행한 URL을 직접 지정 → 즉시 제출
node scripts/ping.mjs --site 이사팁스 --urls https://isatips.adbles.com/posts/hello

# 최근 30분 안에 수정된 파일 자동 감지 → 자동 제출
node scripts/ping.mjs --site 이사팁스 --since 30

# 이전 sitemap vs 현재 비교 → 신규 URL만 제출 (발행 후 권장)
node scripts/ping.mjs --site 이사팁스 --diff

# sitemap 전체 재제출 (주의: 할당량 소모)
node scripts/ping.mjs --site 이사팁스 --all

# 특정 엔진만
node scripts/ping.mjs --site 이사팁스 --diff --only indexnow
node scripts/ping.mjs --site 이사팁스 --diff --only google

# 미리보기
node scripts/ping.mjs --site 이사팁스 --since 60 --dry-run
```

---

## 신규 사이트 최초 등록

```bash

# 전체 파이프라인 (sitemap 생성 → 구글 → 빙 → 네이버 가이드)
node scripts/register.mjs --site 이사팁스

# 미리보기 (실제 API 호출 없이 무엇을 할지만 출력)
node scripts/register.mjs --site 이사팁스 --dry-run

# 특정 단계만
node scripts/register.mjs --site 이사팁스 --only sitemap   # sitemap·RSS 생성만
node scripts/register.mjs --site 이사팁스 --only google    # 구글만
node scripts/register.mjs --site 이사팁스 --only bing      # 빙만
node scripts/register.mjs --site 이사팁스 --only naver     # 네이버 가이드만

# 네이버 제외하고 자동화 부분만
node scripts/register.mjs --site 이사팁스 --skip-naver

# ★ 속성 등록 + 색인 요청까지 한번에 (추천)
node scripts/register.mjs --site 이사팁스 --index-urls
node scripts/register.mjs --site 이사팁스 --index-urls --index-limit 50

# 개별 스크립트 직접 실행
node scripts/gsc-register.mjs  --site 이사팁스 [--dry-run] [--index-limit 100]
node scripts/bing-register.mjs --site 이사팁스 [--dry-run] [--index-urls]
node scripts/bing-register.mjs --site 이사팁스 --verify   # 소유권 확인 완료 후
node scripts/indexnow.mjs      --site 이사팁스 [--limit 500]
node scripts/sitemap-gen.mjs   --site 이사팁스 [--dry-run] [--force]
node scripts/rss-gen.mjs       --site 이사팁스 [--dry-run] [--force]
node scripts/naver-guide.mjs   --site 이사팁스
```

---

## 최초 셋업 (한 번만)

자격증명 없으면 스크립트가 멈추고 설정 방법을 안내한다.
자세한 절차는 `docs/SETUP.md`.

```bash
# rankcheck와 같은 서비스 계정 키를 재사용하거나
# 새 키가 있으면 .env에 경로를 적는다
printf 'GOOGLE_SA_KEY_FILE=%s/dev/Agent/rankcheck/.secrets/gsc-sa.json\n' "$HOME" > ~/dev/Agent/autoindex/.env
printf 'BING_API_KEY=여기에키입력\n' >> ~/dev/Agent/autoindex/.env
chmod 600 ~/dev/Agent/autoindex/.env
```

---

## 사이트 목록

`~/dev/Agent/rankcheck/sites.json`을 그대로 참조한다.
새 사이트는 거기에 추가하면 autoindex도 바로 인식한다.

---

## 처리 순서

1. `sites.json`에서 사이트 도메인·디렉터리 확인
2. **sitemap.xml** — 없으면 프로젝트 구조를 스캔해서 생성
3. **rss.xml** — 없으면 sitemap 기반으로 생성
4. **Google** — 속성 추가(이미 있으면 skip) → sitemap 제출 → **Indexing API 색인 요청** (200 URL/일)
5. **Bing** — 사이트 추가 → sitemap 제출 → **SubmitUrlBatch 색인 요청** (500 URL/일)
6. **IndexNow** — `<key>.txt` 배치 → Bing·Yandex·Seznam **동시 색인 요청** (대용량 가능)
7. **Naver** — 브라우저 열기 + 터미널 단계별 가이드

### 색인 요청 엔진별 한도

| 엔진 | 방식 | 한도 |
|------|------|------|
| Google | Indexing API | **200 URL/일** |
| Bing | SubmitUrlBatch | 500 URL/일 |
| IndexNow | Bing·Yandex·Seznam 동시 | 10,000 URL/배치 |
| Naver | 수동 (API 없음) | 200 URL/일 (대시보드) |

`--index-limit` 기본값은 100. Google 한도를 넘지 않게 적절히 조절한다.


---

## ★ 계정과 키 — 틀리면 전부 헛수고 (2026-09-09 실측)

### 구글 계정은 `psaksg@gmail.com`이다

**서치콘솔 속성·애드센스 신청·색인 요청 전부 `psaksg@gmail.com` 계정이다.**
클로드/터미널에 잡히는 `playskang@gmail.com`은 로그인 계정일 뿐이며 검색엔진 작업에 쓰면 안 된다.
브라우저를 여는 단계(네이버 가이드, 서치콘솔 수동 등록)에서 **로그인 계정을 먼저 확인**한다.

### 구글 색인은 isatips 하나만 나간다

서비스계정 `autoindex-sa@gen-lang-client-0203731890.iam.gserviceaccount.com`이
`siteOwner`로 붙어 있는 속성은 `sc-domain:isatips.adbles.com` **한 곳뿐**이다.
나머지 사이트는 Indexing API가 `403 Failed to verify the URL ownership`을 낸다.

```bash
# 권한 있는 속성 확인 (읽기 전용, 제일 먼저 돌릴 것)
# GET https://www.googleapis.com/webmasters/v3/sites  → siteEntry[]
```

풀려면 `psaksg@gmail.com` 서치콘솔에서 해당 속성에 위 서비스계정 주소를 **소유자로 추가**해야 한다.
API로는 안 되고 브라우저 수동 작업이다.

**`data/<사이트>/register-*.json`의 `"google":"done"`을 믿지 마라.**
`gsc-register.mjs`의 `main()`은 속성 추가·sitemap 제출·색인 요청이 모두 실패해도
`console.warn`만 하고 exit 0으로 끝난다. `register.mjs`는 종료코드만 보고 done을 적는다.
성공 여부는 로그가 아니라 **HTTP 응답코드**로 판정한다.

### IndexNow 키는 사이트마다 다르다

`.env`의 `INDEXNOW_KEY` 하나로 전 사이트가 된다는 가정은 **틀렸다.**
사이트별 실제 키는 `data/indexnow-keys.json`에 있다. 제출 전에 반드시 확인한다.

```bash
# 키가 실제로 서빙되는지 (200 아니면 403 SiteVerificationNotCompleted 뜬다)
curl -s -o /dev/null -w '%{http_code}\n' https://<도메인>/<키>.txt
```

| 사이트 | IndexNow 키 |
|---|---|
| isatips.adbles.com | `cc0738…` (env 기본키 아님) |
| japan.noluga.com | `4f285c…` (env 키는 파일이 200이어도 403) |
| vpn.adbles.com | `513f7c…` |
| cheonan / batterycall / gajun / petpedia | env 기본키 `ec0de9…` |
| chonan-dongnamgu, nutrifit | **키 파일 없음 — 생성 후 배포해야 제출 가능** |

키 파일이 200인데도 403 `UserForbiddedToAccessSite`가 나면 그 사이트에 있는 **다른 키**로 재시도한다.

### Bing 직접 API는 못 쓴다

`.env`에 `BING_API_KEY`가 없어 `bing-register.mjs`는 항상 exit 1이다.
IndexNow가 Bing·Yandex·Seznam을 함께 커버하므로 급하지 않다.

---

## 반드시 지킬 것

**Google scope** — `gsc.mjs`(rankcheck)는 `readonly` scope다.
autoindex는 쓰기가 필요하므로 `webmasters` (full) scope로 토큰을 받는다.
같은 서비스 계정 키를 써도 scope가 다르면 별도 토큰이 발급된다.

**Bing 소유권 확인** — 사이트를 처음 추가하면 Bing이 HTML 메타태그나 XML 파일로
소유권을 인증하길 요청한다. `bing-register.mjs`가 이 파일을 `public/`에 자동 생성한다.

**네이버는 API가 없다.** 브라우저에서 직접 해야 한다. `naver-guide.mjs`가
단계별 지시를 출력하고 브라우저를 자동으로 연다.

---

## 결과 기록

`data/<사이트키>/register-<날짜>.json`에 각 엔진의 응답을 저장한다.
재실행하면 이미 등록된 항목은 skip하고 실패한 것만 재시도한다.
