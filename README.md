# adbles-agents — 함대 자동화 중앙 저장소

12개 사이트의 SEO·키워드·포스팅·링크 에이전트 **원본**과, 각 저장소에 파견되는 워크플로 **템플릿**이 여기 있다.

> **여기서만 고친다.** 각 사이트 저장소의 `.github/workflows/agents-*.yml` 은 템플릿에서 생성된 사본이다.
> 사본을 고치면 다음 `sync` 에 덮어써진다.

---

## 구조

```
fleet/
  fleet.json            함대 정본 — 저장소·도메인·크론·파이프라인 사용 여부
  profiles/<key>.json   사이트 특성화 — 페르소나·주제축·제휴망·품질 가드레일·캐던스
agents/
  rankcheck/  순위·색인 측정        goldkey/    황금키워드 발굴
  titlegen/   고CTR 제목            postgen/    본문 집필
  linkmgr/    링크 수집·제휴 연결   linkfix/    링크·구조 무결성 점검·수정
  autoindex/  색인 제출             sitemgr/    관리 에이전트 (파견)
runner/                 워크플로가 부르는 접착제 — 프로필 로드, 자격증명 주입,
                        품질 게이트, 커밋, 라이브 검증, 롤백
templates/workflows/    사이트 저장소에 심는 워크플로 3종
scripts/deploy-fleet.mjs 템플릿 → 각 저장소 배치
```

---

## 함대

| 사이트 | 도메인 | 저장소 | SEO | 발행 | 링크 |
|---|---|---|:-:|:-:|:-:|
| 이사팁스 | isatips.adbles.com | playskang-svg/isatipsadbles | ● | ● | ● |
| 일본여행 | japan.noluga.com | playskang-svg/japantravelsite | ● | ● | ● |
| VPN | vpn.adbles.com | playskang-svg/vpn | ● | ● | ● |
| 천안 동남구 | chonan-dongnamgu.noluga.com | playskang-svg/chonan-dongnamgu | ● | ● | ● |
| 천안놀러가 | cheonan.noluga.com | playskang-svg/cheonan-noluga | ● | ● | ● |
| 배터리콜 | batterycall.kr | playskang-svg/baro-battery | ● | ● | ● |
| 뉴트리핏 | nutrifit.kr | playskang-svg/nutrifit | ● | ● | ● |
| 가전비교연구소 | gajun.kr | playskang-svg/gajun-onesearch | ● | ● | ● |
| 펫피디아 | pet.tipspedia.kr | playskang-svg/pet-tipspedia | ● | ● | ● |
| 애드블스 허브 | adbles.com | psaksg-debug/teogisa | | | ● |
| 퍼니테스트 | funnytest.noluga.com | playskang-svg/funnytest | | | ● |
| 수리위키 | suriwiki.com | playskang-svg/rsuri | | | ● |

---

## 하루가 어떻게 도는가

```
03:00~05:40 KST   agents-daily     rankcheck → goldkey → linkmgr → sitemgr 보고
06:00~08:40 KST   agents-linkfix   크롤 → 결함 분류 → 수정 → 빌드 → 배포 → sitemgr
사이트별 캐던스    agents-publish   titlegen → postgen → 품질게이트 → 커밋 → 배포 → 검증 → 색인
10:00 KST         fleet-report     12개 사이트 롤업 → 「🛰 함대 상태판」 갱신
```

크론은 사이트마다 20분씩 어긋나게 잡혀 있다. 12개가 동시에 몰리면 러너가 밀린다.

---

## 킬스위치

무인 발행이라 멈출 방법이 항상 열려 있어야 한다. 저장소 **변수**(시크릿 아님)로 끈다.

```bash
gh variable set AGENTS_ENABLED     -R <저장소> -b false   # 그 사이트 전부 정지
gh variable set AUTOPUBLISH_ENABLED -R <저장소> -b false   # 발행만 정지 (점검·수집은 계속)
gh variable list -R <저장소>                               # 현재 상태
```

전 저장소를 한 번에 끄려면 `node scripts/deploy-fleet.mjs status` 로 확인하고 하나씩 끈다.

---

## 안전장치

완전 무인 발행이라 사람이 병합 버튼을 누르지 않는다. 그래서 방어선을 여러 겹 둔다.

1. **사전 점검** — `ANTHROPIC_API_KEY` 나 goldkey 결과가 없으면 시작하지 않는다. 빈 글을 발행하느니 멈춘다.
2. **품질 게이트** — 분량·내부링크·외부출처·제휴 고지·면책 문구·자리표시자 잔여물을 기계적으로 검사.
3. **심사관** — 금지 항목(의료 단정, 법률 자문, 안전 위험 유도)은 문자열로 못 잡는다. 글을 쓴 쪽과 분리된 별도 LLM 호출이 판정한다.
4. **타입검사·빌드** — 깨지면 커밋하지 않는다.
5. **라이브 검증** — 배포 뒤 홈·새 글·sitemap·IndexNow 키파일이 실제로 열리는지 확인.
6. **자동 롤백** — 검증이 실패하면 `git revert` 하고 재배포한 뒤 이슈를 연다.

---

## 필요한 시크릿

각 사이트 저장소에 등록한다. 없는 시크릿은 해당 단계를 건너뛰게 만들고, sitemgr가 이슈에 남긴다.

| 시크릿 | 쓰는 곳 | 없으면 |
|---|---|---|
| `AGENTS_DEPLOY_KEY` | 이 저장소 체크아웃 | 워크플로 자체가 못 돈다 |
| `ANTHROPIC_API_KEY` | postgen 집필, 심사관, linkfix 수정 | 발행 정지 · 링크 수정 생략 |
| `CLOUDFLARE_API_TOKEN` / `_ACCOUNT_ID` | 배포 | 배포 정지 |
| `NAVER_AD_API_KEY` / `_SECRET_KEY` / `_CUSTOMER_ID` | goldkey 검색량 | 키워드 발굴 정지 |
| `GOOGLE_SA_KEY` | 서치콘솔 조회·색인 제출 | 구글 색인 제출 생략 |
| `COUPANG_ACCESS_KEY` / `_SECRET_KEY` | linkmgr 상품 수집 | 쿠팡 상품표 생략 |

중앙 저장소에는 추가로 `FLEET_READ_TOKEN`(다른 저장소 실행 이력 읽기용 PAT)이 필요하다.

---

## 명령

```bash
# 배치
node scripts/deploy-fleet.mjs status              # 어느 저장소에 무엇이 깔렸나
node scripts/deploy-fleet.mjs sync --dry-run      # 미리보기
node scripts/deploy-fleet.mjs sync                # 전 저장소 워크플로 갱신
node scripts/deploy-fleet.mjs sync --site isatips # 한 곳만

# 로컬 실행 (Actions와 같은 코드)
node agents/linkfix/scripts/linkfix.mjs scan --site 이사팁스
node agents/sitemgr/scripts/sitemgr.mjs check --site 이사팁스
node agents/sitemgr/scripts/sitemgr.mjs fleet
```

---

## 에이전트 원본은 어디인가

원본이 두 곳으로 갈라지면 어느 쪽이 진짜인지 아무도 모르게 된다. 규칙을 하나로 둔다.

| 에이전트 | 원본 | 반영 방법 |
|---|---|---|
| goldkey · rankcheck · autoindex · linkmgr · postgen · titlegen | `~/dev/Agent/<이름>` | 거기서 고치고 `node scripts/deploy-fleet.mjs pull-agents` |
| **linkfix · sitemgr** | **이 저장소** `agents/<이름>` | 여기서 고친다. `~/dev/Agent/` 에 심볼릭 링크가 걸려 있어 로컬 스킬 탐색도 된다 |
| **keyword-site-builder** | **이 저장소** `agents/keyword-site-builder` | 키워드 홈페이지 빌더(rsuri `bizhelp/`) 운영 스킬. 코드는 rsuri, 여기엔 구조·절차·함정만. `bash agents/keyword-site-builder/scripts/bootstrap.sh` |

```bash
node scripts/deploy-fleet.mjs pull-agents            # ~/dev/Agent → 이 저장소
node scripts/deploy-fleet.mjs pull-agents --dry-run  # 미리보기
```

`pull-agents` 는 `.env`·`.secrets`·`node_modules`·대용량 덤프를 걸러낸다.
자격증명은 절대 이 저장소로 넘어오지 않는다.

---

## 사이트를 추가할 때

1. `fleet/fleet.json` 에 항목 추가 (저장소·도메인·크론·파이프라인)
2. `fleet/profiles/<key>.json` 작성 — **페르소나와 금지 항목을 반드시 채운다.** 이게 비면 다른 사이트 톤이 섞인다
3. `agents/autoindex/data/indexnow-keys.json` 에 IndexNow 키 등록 후 사이트에 `<key>.txt` 배포
4. `node scripts/deploy-fleet.mjs sync --site <key>`
5. 시크릿 등록 후 `agents-daily` 를 수동 실행해서 한 바퀴 확인
