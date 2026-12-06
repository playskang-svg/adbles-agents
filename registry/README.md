# registry — 제휴링크 중앙 레지스트리

12개 사이트 에이전트가 제휴링크를 꺼내 쓰는 **유일한 곳**이다. 새벽 배치(GitHub Actions)도,
맥 로컬 스킬도 이 파일을 본다.

## 들어 있는 것

| 파일 | 내용 |
|---|---|
| `affiliate-links.json` | 제휴링크 전체 (`links`), 글 슬러그 → 링크 지정 (`slug_map`), 주제 → 링크 (`topic_map`) |
| `affiliate-link.md` | 사람이 읽는 문서 — 제휴사별 요율·정책·링크 형식·검증 상태 |
| `sites/*-links-result.txt` | 사이트별 실측 링크 (`키 \| 플랫폼 \| URL`) — 천안 숙박, 일본여행 |
| `sites/*-worklist.md` | 위 링크를 어떻게 모았는지 작업 기록 |
| `index.mjs` | 에이전트용 로더 |

## 에이전트에서 꺼내 쓰기

```js
import { findLinks, getLink, getLinkForSlug, registryInfo } from "../../registry/index.mjs";

findLinks({ category: "moving", keyword: "포장이사" });   // 카테고리·키워드로 후보
getLink("vpn-nordvpn");                                  // link_key 로 한 건
getLinkForSlug("moving-day-checklist");                  // 글에 지정된 링크
registryInfo();                                          // { version, syncedAt, linkCount, categories }
```

- 경로를 하드코딩하지 않는다. 예전 linkmgr가 `/Users/sgk/dev/A-factory/...` 를 박아 둬서
  CI에서는 파일이 없어 링크 매칭이 **조용히 0건**이었다.
- `status` 가 `review`·`retired` 인 링크는 로더가 내보내지 않는다.
- 레지스트리가 없으면 로더는 **던진다**. 빈 결과로 넘어가면 제휴링크 없는 글이 발행된다.
- `~/dev/Agent` 에서 도는 스킬은 상대경로가 안 맞아 `index.mjs` 를 import 할 수 없다.
  linkmgr 의 `affiliate-matcher.mjs` 처럼 `~/dev/adbles-agents/registry/` 를 후보로 찾는다.

## 링크를 추가·수정하는 법

**원본은 맥의 `~/dev/A-factory/affiliate-links.json` 이다.** 여기(registry/)는 원본에서
키를 뺀 사본이라 직접 고치면 다음 동기화에 덮어써진다.

```bash
node scripts/sync-registry.mjs          # A-factory → registry/ (맥 전용)
node scripts/sync-registry.mjs --check  # registry/ 에 키가 섞였는지만 검사
git add registry/ && git commit -m "chore(registry): 제휴링크 동기화"
```

## 키는 여기 없다

원본의 `coupang`·`threads` 블록에는 API 키가 평문으로 있다. 동기화는

1. 두 블록에서 **허용목록 필드만** 남기고 (`api`·`env`(환경변수 이름)·`rules`·`guide`·`status`),
2. 원본의 실제 키 값이 결과물에 남았는지 한 글자 단위로 대조하고,
3. 키 모양 문자열(UUID·40자 hex·Meta/Threads 토큰·개인키)이 보이면 **아무것도 쓰지 않고** 멈춘다.

CI의 쿠팡 키는 각 사이트 저장소의 GitHub 시크릿 `COUPANG_ACCESS_KEY`·`COUPANG_SECRET_KEY` 로만 들어간다.

## 사이트별 자체 링크는 여기 두지 않는다

사이트 저장소 안에서 코드가 직접 쓰는 링크(예: 뉴트리핏 `src/data/affiliateLinks.ts` 의
쿠팡 상품 100종)는 그 저장소가 원본이다. 쿠팡 링크에는 `subId`(예: `nutrifit-vit-d3`)가 박혀
있어 다른 사이트가 가져다 쓰면 성과가 엉뚱한 사이트로 잡힌다. 다른 사이트에서 같은 상품이
필요하면 linkmgr 의 `--coupang` 으로 그 사이트 subId 를 붙여 새로 받는다.
