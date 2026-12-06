---
name: linkmgr
description: 포스팅에 연결할 내부링크, 공식 외부출처(E-E-A-T), 맞춤 제휴링크(숨고·오늘의집·세시간전 아고다/클룩/야놀자·VPN) 및 쿠팡 파트너스 API 상품을 수집·제안·저장하고 postgen과 협업하여 최적의 위치에 연결한다. "링크 수집해줘", "제휴링크 찾아줘", "내부링크 추천해줘", "$linkmgr" 호출.
---

# linkmgr — 링크 수집 및 제휴 연계 전담 에이전트

호출: **`링크 수집해줘`** / **`제휴링크 찾아줘`** / **`내부링크 추천해줘`** / **`$linkmgr`**

체인에서의 자리:
```
rankcheck (상단 노출 잰다)
  └─► goldkey (1위 가능한 황금키워드 찾는다)
        └─► titlegen (타깃 키워드 + 고CTR 후킹 제목 빚는다)
              └─► postgen (본문 뼈대와 본문을 쓴다)
                    ▲
                    │ (양방향 협업)
                    ▼
              🔗 linkmgr (내부링크·외부출처·제휴/쿠팡링크 수집·제안·저장)
                    │
                    ▼
              ship / autopub (검증·빌드·배포·색인 원스톱 발행)
```

---

## 미션

> **"포스팅에 연결할 내부링크와 외부출처를 수집하고, 포스팅 키워드에 필요한 쿠팡 파트너스 API 상품이나 여행·수리 제휴링크를 제안·수집·저장하여 각 사이트의 적재적소에 연결하며, $postgen과 협업한다."**

1. **내부링크 (Internal Links) 수집 & 추천**: 사이트 내 기존 글을 분석하여 검색 의도와 밀접한 연관 글 TOP 3~5 추천, 앵커 텍스트 제안, 고립 문서(Inbound 링크 0건) 우선 연결.
2. **공식 외부 출처 (Authoritative External Sources) 수집**: 정부24, 대법원 등기소, 국가법령정보센터, 일본정부관광국(JNTO), 철도공사 등 검색엔진 E-E-A-T 신뢰도를 극대화하는 1차 공식 링크 매핑.
3. **카테고리별 제휴링크 (Affiliate Links) 매핑 & 저장**:
   - **이사/생활수리 (`isatips`)**: 숨고(LinkPrice) 견적 딥링크, 오늘의집(Tenping) 자재·공구 링크, 서경석의 이사방, 위매치 등
   - **여행 (`japan`, `chonan`)**: 3hoursahead(세시간전) 아고다 숙소, 클룩 입장권/패스, 야놀자·여기어때 실시간 예약
   - **보안/IT (`vpn`)**: NordVPN, ExpressVPN, Surfshark
4. **쿠팡 파트너스 API 실시간 수집**:
   - HMAC-SHA256 공식 서명 기반 실시간 상품 검색
   - 가격, 로켓배송 여부, 제휴 딥링크 수집 및 `data/coupang-cache.json` 캐싱
   - 공정거래위원회 필수 표기 문구 자동 제공
5. **`$postgen` 협업**:
   - postgen이 글을 쓰기 전/중에 원스톱 링크 패키지(`collect`)를 제공하여 본문 맥락에 자연스럽게 녹아들도록 유도
   - 집필 완료 후 `lib/internal-links.ts` 바인딩 점검 및 등록 연계

---

## 1. 실행 명령어

모든 명령은 `~/dev/Agent/linkmgr` 에서 실행하거나 절대 경로로 호출합니다.

### ① 종합 링크 패키지 수집 (`collect`) — ★ postgen 집필 전 필수 실행
내부링크 + 외부 공식 출처 + 제휴 서비스 링크 + (필요시) 쿠팡 실시간 상품을 한 번에 수집하여 마크다운 코드 조각과 함께 출력합니다.

```bash
cd ~/dev/Agent/linkmgr

# 기본 종합 수집 (키워드 분석 후 필요한 링크 일괄 제안)
node scripts/linkmgr.mjs collect --site 이사팁스 --kw "싱크대 수전 교체"

# 슬러그 지정 및 쿠팡 상품 강제 검색
node scripts/linkmgr.mjs collect --site 일본여행 --kw "신주쿠 가성비 호텔" --coupang
```

### ② 내부링크 추천 (`internal`)
사이트 내 기존 글 중 주제와 연관도가 높은 상위 글 및 고립된 글(Orphan pages)을 추천합니다.

```bash
node scripts/linkmgr.mjs internal --site 이사팁스 --kw "원룸 포장이사 비용"
```

### ③ 공식 외부 출처 매핑 (`external`)
E-E-A-T 평가를 높이는 공공기관, 법령, 공항/철도 등 공식 출처를 추천합니다.

```bash
node scripts/linkmgr.mjs external --site 이사팁스 --kw "전입신고 확정일자 차이"
```

### ④ 제휴 서비스 링크 매핑 (`affiliate`)
중앙 저장소 `adbles-agents/registry/affiliate-links.json`(와 `registry/sites/`)에서 수익화 링크를 매핑합니다.
새벽 배치(GitHub Actions)와 맥 로컬이 **같은 파일**을 봅니다.

- 링크를 추가·수정할 때는 맥의 원본 `~/dev/A-factory/affiliate-links.json` 을 고친 뒤
  `node ~/dev/adbles-agents/scripts/sync-registry.mjs` 로 중앙 저장소에 반영하고 커밋합니다.
  registry/ 를 직접 고치면 다음 동기화에 덮어써집니다.
- 원본의 쿠팡·스레드 키는 동기화 때 제거됩니다. CI의 키는 GitHub 시크릿으로만 들어갑니다.
- 레지스트리를 못 찾으면 맥에서는 A-factory 원본으로 떨어지며 경고를 냅니다. 경고가 보이면
  `~/dev/adbles-agents` 에서 `git pull` 하세요.

```bash
node scripts/linkmgr.mjs affiliate --site 이사팁스 --kw "싱크대 수전 교체"
node scripts/linkmgr.mjs affiliate --site 일본여행 --kw "도쿄 신주쿠 호텔"
```

### ⑤ 쿠팡 파트너스 API 실시간 검색 (`coupang`)
키워드에 맞는 쿠팡 실물 상품을 실시간 조회하고 최저가, 로켓배송 여부, 제휴 링크를 추출합니다.

```bash
node scripts/linkmgr.mjs coupang --kw "문틀 보수용 실리콘" --limit 3
node scripts/linkmgr.mjs coupang --kw "여행용 압축 파우치" --limit 3
```

### ⑥ 사이트 링크 현황 진단 (`status`)
사이트 전체 글 수, 내부링크 등록 여부, 유입 링크가 전혀 없는 고립된 글 목록을 진단합니다.

```bash
node scripts/linkmgr.mjs status --site 이사팁스
```

### ⑦ 내부링크 관계 등록 (`register`)
`lib/internal-links.ts`에 출발 글과 도착 글의 링크 관계를 안전하게 등록합니다.

```bash
node scripts/linkmgr.mjs register --site 이사팁스 --from <출발슬러그> --to <도착슬러그>
```

---

## 2. $postgen 과의 협업 프로토콜

`postgen`과 `linkmgr`는 한 팀으로 움직입니다:

```
1. [postgen] 키워드 후보 선정 (plan.mjs pick)
       │
       ▼
2. [linkmgr] 해당 키워드에 대한 종합 링크 패키지 수집
   $ node ~/dev/Agent/linkmgr/scripts/linkmgr.mjs collect --site <사이트> --kw "<키워드>"
       │
       ▼
3. [postgen] linkmgr의 출력 결과를 바탕으로 본문 작성
   - 내부링크: 본문 중간 자연스러운 연계 문맥에 앵커 삽입
   - 외부출처: 신뢰도가 필요한 법령/통계/공식 정보 문단에 각주 또는 링크 삽입
   - 제휴/쿠팡: 문제 해결의 수단으로서 팁 상자나 준비물 카드로 배치
       │
       ▼
4. [linkmgr] 발행 전 lib/internal-links.ts 등록 확인
   $ node ~/dev/Agent/linkmgr/scripts/linkmgr.mjs register --site <사이트> --from <새글슬러그> --to <연관글슬러그>
       │
       ▼
5. [postgen] 발행 전 최종 점검 (plan.mjs verify) 통과 후 ship/autopub에 배포 인계
```

---

## 3. 링크 배치 원칙 (마스터 지침 준수)

1. **검색 의도 우선 원칙**:
   - 정보성 검색어(예: `전입신고 방법`)에 무작정 쇼핑/쿠팡 링크를 상단에 박지 않는다.
   - 쿠팡 상품은 독자가 글을 읽고 **"직접 수리/준비하기 위해 필요한 자재나 물품"**이 명확할 때만 맥락형으로 하단이나 준비물 섹션에 배치한다.
2. **투명한 고지 원칙**:
   - 쿠팡 파트너스 링크 사용 시 **`이 포스팅은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.`** 문구를 반드시 포함한다.
3. **고립 문서 방지 (Orphan Page Rescue)**:
   - 새 글을 쓸 때는 기존 글 중 유입 링크가 0건인 고립 글을 최소 1개 이상 본문 연관 맥락에 포함시켜 사이트 전체 크롤링 효율을 높인다.
4. **자연스러운 앵커 텍스트**:
   - `여기 클릭`, `링크` 같은 무의미한 텍스트 대신 `[싱크대 수전 셀프 교체 가이드] 바로가기`처럼 목적지 페이지의 주제가 명확한 앵커 텍스트를 사용한다.

---

## 4. 데이터 저장소 및 파일 구조

- `scripts/linkmgr.mjs`: 메인 CLI 컨트롤러
- `scripts/coupang-client.mjs`: HMAC-SHA256 쿠팡 파트너스 API 클라이언트
- `scripts/internal-linker.mjs`: 사이트 스캐너 및 내부링크/고립글 추천 엔진
- `scripts/affiliate-matcher.mjs`: 중앙 레지스트리(registry/) 기반 제휴링크 매핑 엔진
- `scripts/external-sources.mjs`: 공공/공식 출처 매핑 엔진
- `data/external-sources.json`: 도메인별 공공 1차 출처 DB
- `data/collected-links.json`: 수집·제안된 링크 패키지 히스토리 아카이브
- `data/coupang-cache.json`: 쿠팡 API 24시간 로컬 캐시
