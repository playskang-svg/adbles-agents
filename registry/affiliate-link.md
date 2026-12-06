# A-Factory 제휴링크 · API 통합 색인

> 모든 프로젝트에서 제휴링크/API를 참조할 때 **이 문서 하나만** 보면 되도록 유지한다.
> 새 링크가 생기면 여기에 먼저 추가하고, 개별 폴더 문서는 원본 보관용으로만 둔다.
>
> - 최종 갱신: 2026-09-10
> - 사람이 읽는 문서: `A-factory/affiliate-link.md` (이 파일)
> - **기계가 읽는 단일 소스: `A-factory/affiliate-links.json`** — 다른 사이트는 이 JSON을 가져다 쓴다. 두 파일은 항상 함께 갱신한다.
> - 원본 소스: `A-factory/VPN/VPN 제휴 링크 모음.md`, Google Docs 2건, `dev/isatipsadbles/lib/*.ts` (코드 내 하드코딩 링크)

---

## 1. 빠른 참조표 (Quick Lookup)

| 키 (link_key) | 카테고리 | 대상 | URL | 원본 |
|---|---|---|---|---|
| `vpn-nordvpn` | VPN | NordVPN | https://lpweb.kr/click.php?m=nordvpn2&a=A100702444&l=0000 | 직접 지정 (2026-09-04 교체) |
| `vpn-expressvpn` | VPN | ExpressVPN | https://lpweb.kr/click.php?m=exvpn&a=A100702444&l=9999&l_cd1=3&l_cd2=0&tu=https%3A%2F%2Fwww.expressvpn.com%2Fkr%2Fpricing%3Fproduct_type%3Dvpn | 직접 지정 (2026-09-04 교체) |
| `vpn-surfshark` | VPN | Surfshark VPN | https://linkmoa.kr/click.php?m=surfshark&a=A100702444&l=0000 | 직접 지정 (2026-09-04 교체) |
| `move-compare-multi` | 이사 | 이사 비교업체(다중 견적) | https://ocayn.info/t7rujwdigo | GDoc: 이사 제휴 링크 |
| `move-compare-2` | 이사 | 이사 2곳 견적 비교 | https://ocayn.info/t8gy97bt69 | GDoc: 이사 제휴 링크 |
| `move-packing` | 이사 | 포장이사 전문 | https://ocayn.info/t7rujwdigl | GDoc: 이사 제휴 링크 |
| `move-cleaning` | 이사 | 이사 청소 전문 | https://ocayn.info/t8g28gdow0 | GDoc: 이사 제휴 링크 |
| `move-cleaning-compare` | 이사 | 이사·입주청소 견적 비교 | http://app.ac/vtGA0lM83 | isatipsadbles/lib/incheon-articles.ts |
| `repair-install` | 집수리 | 설치·수리 견적 비교 | http://app.ac/jjw6cka73 | isatipsadbles/lib/services.ts |
| `repair-install-aircon` | 집수리 | 에어컨 설치·수리 견적 (지역페이지) | http://app.ac/63MI0AJ93 | isatipsadbles/lib/regional-articles.ts |
| `repair-move-defect` | 집수리 | 집이사+하자보수 실시간 견적 | http://app.ac/t3MIJPJ73 | isatipsadbles/lib/regional-articles.ts |
| `repair-interior` | 집수리 | 인테리어 사례·견적 | https://ocayn.info/t8gcget9ab | isatipsadbles/lib/services.ts |
| `coupon-agoda-global` | 여행쿠폰 | 아고다 전세계 5% 할인코드 | https://3ha.in/r/684222 | 세시간전 (travelcoupon.tipspedia.kr) |
| `coupon-tripcom-mega` | 여행쿠폰 | 트립닷컴 메가세일 70% 특가 | https://3ha.in/r/684441 | 세시간전 (travelcoupon.tipspedia.kr) |
| `coupon-klook-tours` | 여행쿠폰 | 클룩 투어·액티비티 6% 할인 | https://3ha.in/r/684262 | 세시간전 (travelcoupon.tipspedia.kr) |
| `coupon-yeogi-domestic` | 여행쿠폰 | 여기어때 국내 숙박 10% 특가 | https://3ha.in/r/686503 | 세시간전 (travelcoupon.tipspedia.kr) |
| `coupon-yanolja-stay` | 여행쿠폰 | 야놀자 호캉스·레저 15% 할인 | https://3ha.in/r/686504 | 세시간전 (travelcoupon.tipspedia.kr) |

`link_key`는 콘텐츠 본문에 삽입하는 내부 키 규칙(PRD 기준: 본문에 실 URL을 직접 쓰지 않고 키/단축코드만 삽입)에 맞춰 이 문서에서 임의 부여한 값이다. 실제 시스템 구축 시 그대로 승계 가능.

---

## 2. VPN 제휴 링크

플랫폼: **lpweb.kr** (NordVPN·ExpressVPN) / **linkmoa.kr** (Surfshark)

두 도메인 모두 링크 형식은 `click.php?m={머천트}&a={파트너ID}&l={랜딩코드}`이며, 파트너 ID는 `A100702444`로 동일하다.

| 서비스 | 표기명 | URL |
|---|---|---|
| NordVPN | 노드VPN | https://lpweb.kr/click.php?m=nordvpn2&a=A100702444&l=0000 |
| ExpressVPN | 익스프레스VPN | https://lpweb.kr/click.php?m=exvpn&a=A100702444&l=9999&l_cd1=3&l_cd2=0&tu=https%3A%2F%2Fwww.expressvpn.com%2Fkr%2Fpricing%3Fproduct_type%3Dvpn |
| Surfshark | 서프샤크 | https://linkmoa.kr/click.php?m=surfshark&a=A100702444&l=0000 |

활용 맥락: 일본여행(해외 IP·공용 와이파이 보안), 해외 스트리밍, 보안 키워드 콘텐츠.

체크: VPN 3종 모두 2026-09-04에 https 추적 링크로 교체 완료 (기존 app.ac 링크 폐기). `a=A100702444`가 파트너 식별자이므로 링크 편집 시 이 파라미터를 절대 제거하지 않는다. HTML 삽입 시 `&`는 `&amp;`로 이스케이프한다.

---

## 3. 이사 제휴 링크

플랫폼: **ocayn.info** (링크 형식 `https://ocayn.info/{code}`)

| 상품/서비스 | URL | 매칭 키워드 예시 |
|---|---|---|
| 이사 비교업체 주소 | https://ocayn.info/t7rujwdigo | 이사견적, 이사업체비교, 이사비용 |
| 이사 2곳 견적 비교 | https://ocayn.info/t8gy97bt69 | 이사견적비교, 반포장이사 견적 |
| 포장이사 전문 | https://ocayn.info/t7rujwdigl | 포장이사, 포장이사 비용, 원룸포장이사 |
| 이사 청소 전문 | https://ocayn.info/t8g28gdow0 | 입주청소, 이사청소, 새집청소 |

연계 프로젝트: 이사준비백서(isatips.adbles.com) — 이사 관련 글 발행 시 위 4개를 문제 해결 단계별로 배치. 입주청소는 4장의 `move-cleaning-compare`와 중복되므로 하나로 정리할 것.


### 이사·청소 CPA 캠페인 (텐핑 참여형 · 수집 2026-09-05)

**건당 정액 CPA다.** 오늘의집 같은 요율(%) 적립이 아니라 견적/상담 신청 1건당 금액이 꽂힌다. isatips.adbles.com 이사 콘텐츠에 가장 수익성이 높은 링크군.

| link_key | 캠페인 | 건당 단가 | 최소 승인율 | 검증기간 | URL |
|---|---|---|---|---|---|
| `move-compare-2` | 이사마켓 | **20,750원** | 60% | 3영업일 | https://ocayn.info/t8gy97bt69 |
| `move-cpa-isastory` | 이사스토리 | **20,750원** | 60% | 7영업일 | https://ocayn.info/t8g3e0q7ih |
| `move-cleaning` | 청소대장 두식이 | **19,500원** | 100% | 3영업일 | https://ocayn.info/t8g28gdow0 |
| `move-packing` | 모두이사 | **19,200원** | 60% | 7영업일 | https://ocayn.info/t7rujwdigl |
| `move-cpa-isatime` | 이사타임 | **19,200원** | 100% | 2영업일 | https://ocayn.info/t8g3e0qkda |
| `move-cpa-wematch` | 위매치다이사 | **18,000원** | 65% | 3영업일 | https://ocayn.info/t7rt9471u7 |
| `move-cpa-isabang-main` | 서경석의 이사방 | **15,400원** | 60% | 3영업일 | https://ocayn.info/t7rujwdign |
| `move-compare-multi` | 서경석의 이사방 청소서비스 | **8,333원** | 60% | 3영업일 | https://ocayn.info/t7rujwdigo |
| `move-cpa-cleandays` | 클린데이즈 | **7,200원** | 60% | 3영업일 | https://ocayn.info/t73brwzpph |
| `move-cpa-isabang-oneroom` | 이사방 (원룸/용달) | **7,000원** | 60% | 3영업일 | https://ocayn.info/t8g3e0qzsq |
| `move-cpa-cleanmania` | 청소매니아 | **6,000원** | 70% | 3영업일 | https://ocayn.info/t8g3e0q7ig |

**전환 조건**: 견적/상담 신청 완료. 승인율 미달 시 사후 캐시 차감이 있으므로 무분별한 유입보다 의도가 맞는 트래픽이 중요하다.

**키워드 매핑**

- **이사마켓** — 이사견적, 이사업체비교, 이사비용, 포장이사 견적
- **이사스토리** — 이사비용, 이사업체 추천, 이사 상담, 우수업체 비교
- **청소대장 두식이** — 입주청소, 이사청소, 새집증후군, 입주청소 비용
- **모두이사** — 포장이사, 포장이사 비용, 맞춤 비교견적
- **이사타임** — 이사견적비교, 이사업체 3곳, 이사견적플랫폼
- **위매치다이사** — 이사업체 비교, 나쁜이사 피하기, 내주변 이사업체, 에어컨 설치업체
- **서경석의 이사방** — 이사방, 서경석 이사방, 이사 우수지점 견적
- **서경석의 이사방 청소서비스** — 이사청소, 입주청소 상담, 청소서비스
- **클린데이즈** — 청소비용, 무료 청소견적, 공간살균
- **이사방 (원룸/용달)** — 원룸이사, 용달이사, 소형이사, 1인가구 이사
- **청소매니아** — 청소업체, 무료견적, 청소 플랫폼

> **오늘의집과 구조가 다르다.** 참여형 CPA는 캠페인당 랜딩페이지가 고정이라 키워드별 딥링크를 만들 수 없다. 캠페인 1개 = 링크 1개이며, 대신 위 키워드 매핑으로 어느 글에 붙일지 정한다.
>
> **기존 이사 링크 4개의 정체가 확인됐다.** `t8gy97bt69`=이사마켓, `t7rujwdigl`=모두이사, `t7rujwdigo`=서경석의 이사방 청소서비스, `t8g28gdow0`=청소대장 두식이. 기존 `link_key`는 그대로 두고 캠페인명·단가만 보강했으므로 콘텐츠는 수정할 필요 없다.
>
> **텐핑에 숨고는 없다.** 제휴몰 63개와 캠페인 검색(숨고/고수/수리/설치) 모두 결과 없음 — 2026-09-05 확인.

---

## 4. 집수리 · 설치/수리 제휴 링크

> **2026-09-05 개편 완료.** app.ac `http://` 링크 4종(`repair-install`, `repair-install-aircon`, `repair-move-defect`, `move-cleaning-compare`)을 전량 `retired` 처리하고 숨고 https 키워드 딥링크로 교체했다. 이사준비백서 667개 페이지 전체에 http 제휴링크는 0건이다.
>
> 은퇴 사유는 각 링크의 `issue` 필드에 남겼다. 코드에서 `getLink()`가 retired 키를 만나면 빌드가 즉시 실패하므로 되살려 쓰려면 status부터 되돌려야 한다.

### 이사준비백서 매칭 규칙 (2026-09-05)

규칙 구현: `dev/isatipsadbles/lib/affiliate-match.ts` · 문서화된 매핑: 이 JSON의 `slug_map`과 `topic_map`

| 페이지 유형 | 붙는 링크 | 기준 |
|---|---|---|
| 수리·설치 키워드 페이지 (`repair-keyword-*`) | 숨고 견적 1 + 오늘의집 자재 0~1 | 슬러그 끝의 토픽 id |
| 수리·설치 지역 페이지 (`regional-repair-*`) | 위와 동일 | 원본 글의 토픽 id |
| 경기 지역 페이지 (`gyeonggi-*`) | 이사 CPA 1 + 에어컨 1 + 누수·설비 1 + 입주청소 1 | 이사 CPA는 그 페이지 1순위 키워드로 결정 |
| 수원·인천·천안 동 단위 페이지 | 해당 페이지 포커스 1개 | 포커스(이사/청소/에어컨/TV/원룸)별 고정 |

이사 CPA 선택 규칙 (지역 페이지 1순위 키워드 기준)

- `원룸·오피스텔·용달·소형` → `move-cpa-isabang-oneroom`
- `업체 비교` → `move-cpa-wematch`
- `포장이사` → `move-packing`
- 그 외 → `move-compare-2` (이사마켓, 건당 20,750원)

토픽 id → 숨고 견적 딥링크

| 토픽 id | link_key |
|---|---|
| door-hole · fire-door · interior-door · bathroom-door | `repair-soomgo-door-repair` |
| door-hardware | `repair-soomgo-doorlock` |
| sliding-middle-door | `repair-soomgo-middle-door` |
| entrance-steel-gate · custom-door-install | `repair-soomgo-door-build` |
| automatic-glass-door · custom-glass-mirror | `repair-soomgo-glass` |
| sink-faucet · bathroom-fixture | `repair-soomgo-plumbing` |
| sash-folding-door | `repair-soomgo-sash` |
| home-repair-plumbing | `repair-soomgo-leak` |

토픽 id → 오늘의집 자재 딥링크 (자재 교체가 실제로 선택지인 토픽만. 키워드에 도어락·변기·샤워·방충망·줄눈·실리콘·문풍지가 직접 들어가면 그쪽이 우선)

| 토픽 id | link_key |
|---|---|
| door-hardware · interior-door | `repair-ohouse-door-handle` |
| entrance-steel-gate | `repair-ohouse-doorlock` |
| sink-faucet | `repair-ohouse-kitchen-faucet` |
| bathroom-fixture | `repair-ohouse-bath-faucet` |
| bathroom-door | `repair-ohouse-silicone` |
| sash-folding-door | `repair-ohouse-screen-door` |
| door-hole | `repair-ohouse-sheet` |

> **숨고 이사 4종은 보류다.** `move-soomgo-home/oneroom/truck/movein-clean`은 같은 수요를 텐핑 건당 정액 CPA(이사마켓 20,750원 등)가 이미 받고 있어 중복이다. 텐핑 승인율이 떨어지면 교체 후보로 꺼낸다.
>
> **`move-compare-multi`는 이사 비교 링크가 아니다.** 캠페인 실체가 "서경석의 이사방 청소서비스"(청소 CPA, 8,333원)라서 이사업체 비교 앵커에 쓰면 키워드가 어긋난다. 청소 수요는 단가가 높은 `move-cleaning`(청소대장 두식이, 19,500원)이 받는다. 현재 `collected`로 내려두었다.

### 기존 링크 이력

플랫폼: **app.ac** / **ocayn.info**
운영 사이트: 이사준비백서(isatips.adbles.com) — `dev/isatipsadbles/lib/` 안에 하드코딩되어 있다.

| link_key | 용도 | URL | 코드 내 상수명 |
|---|---|---|---|
| `repair-install` | 설치·수리 견적 비교 (문/수전/욕실/창호/거울/배관/세탁기) | http://app.ac/jjw6cka73 | `INSTALL_REPAIR` |
| `repair-install-aircon` | 에어컨·벽걸이TV 설치·수리 견적 | http://app.ac/63MI0AJ93 | `INSTALL_REPAIR_URL` |
| `repair-move-defect` | 집이사 + 하자보수 실시간 견적 (도배·바닥·수전 등 복합공정) | http://app.ac/t3MIJPJ73 | `MOVE_REPAIR` / `MOVE_REPAIR_URL` |
| `repair-interior` | 인테리어 사례·견적 확인 | https://ocayn.info/t8gcget9ab | `interiorGuide` |
| `move-cleaning-compare` | 이사·입주청소 견적 비교 | http://app.ac/vtGA0lM83 | `CLEANING_COMPARE` |

연결된 콘텐츠 슬러그 (`lib/services.ts` 매핑): `interior-door-hole-repair-guide`, `interior-door-replacement-cost-guide`, `fire-door-repair-replacement-guide`, `door-handle-hinge-sagging-repair`, `sliding-middle-door-repair-installation`, `entrance-steel-gate-repair-cost`, `commercial-glass-automatic-door-repair-cost`, `custom-door-installation-construction-guide`, `kitchen-sink-faucet-replacement-guide`, `bathroom-toilet-shower-renovation-guide`, `window-sash-folding-door-repair-guide`, `custom-mirror-glass-installation-guide`, `home-repair-plumbing-estimate-guide`, `washer-dryer-moving-installation-cost`, `repair-keyword-*` (prefix 전체)

> ⚠️ **확인 필요 3건**
> 1. **전부 `http://` 링크다.** VPN 3종은 lpweb.kr·linkmoa.kr https로 교체했는데 집수리 5종 중 4종은 아직 app.ac http다. 같은 제휴사면 https 링크 재발급이 가능할 것이다.
> 2. **`repair-install`과 `repair-install-aircon`이 용도가 겹친다.** 둘 다 "설치·수리 견적"으로 쓰이는데 코드 파일마다 다른 코드를 쓴다 (`services.ts`·`incheon`·`cheonan` → jjw6cka73 / `regional`·`suwon`·`repair-regional-pages` → 63MI0AJ93). 의도적 A/B 분리인지, 실수로 갈린 건지 확인 필요. 실수라면 성과 좋은 쪽으로 통일한다.
> 3. **청소 링크가 2개로 갈려 있다.** `move-cleaning`(ocayn.info/t8g28gdow0)과 `move-cleaning-compare`(app.ac/vtGA0lM83)가 같은 입주청소 수요를 받는다.


### 오늘의집 딥링크 (텐핑 · 수집완료 2026-09-05)

제휴사 **오늘의집**, 네트워크 **텐핑**, 적립 **최대 3.2%**, 유효성 검증 **구매확정 당일**.
전부 `status: "collected"` — 아직 어느 콘텐츠에도 안 붙었다. 셀프시공 글 쓸 때 꺼내 쓴다.

| link_key | 검색어 | 상품수 | URL |
|---|---|---|---|
| `repair-ohouse-silicone` | 실리콘 보수 | 206개 | https://ocayn.info/t8g3e0kr1f |
| `repair-ohouse-caulking-gun` | 코킹건 | 118개 | https://ocayn.info/t8g3e0mpg6 |
| `repair-ohouse-door-handle` | 문손잡이 | 5,842개 | https://ocayn.info/t8g3e0mpg7 |
| `repair-ohouse-doorlock` | 도어락 | 1,195개 | https://ocayn.info/t8g3e0mw60 |
| `repair-ohouse-kitchen-faucet` | 주방 수전 | 1,896개 | https://ocayn.info/t8g3e0nkb7 |
| `repair-ohouse-bath-faucet` | 욕실수전 | 4,412개 | https://ocayn.info/t8g3e0mw61 |
| `repair-ohouse-showerhead` | 샤워헤드 | 2,253개 | https://ocayn.info/t8g3e0ncni |
| `repair-ohouse-toilet-parts` | 변기부속 | 426개 | https://ocayn.info/t8g3e0mw62 |
| `repair-ohouse-wallpaper` | 셀프도배 벽지 | 946개 | https://ocayn.info/t8g3e0mw63 |
| `repair-ohouse-flooring` | 장판 바닥재 | 334개 | https://ocayn.info/t8g3e0ncnj |
| `repair-ohouse-paint` | 셀프페인트 | 518개 | https://ocayn.info/t8g3e0mhrk |
| `repair-ohouse-molding` | 몰딩 | 2,682개 | https://ocayn.info/t8g3e0nr2g |
| `repair-ohouse-sheet` | 시트지 | 6,867개 | https://ocayn.info/t8g3e0mhrl |
| `repair-ohouse-grout` | 줄눈 | 345개 | https://ocayn.info/t8g3e0m4wq |
| `repair-ohouse-screen-door` | 방충망 | 1,782개 | https://ocayn.info/t8g3e0ncnh |
| `repair-ohouse-draft-strip` | 문풍지 | 464개 | https://ocayn.info/t8g3e0mw65 |

대표몰 링크가 아니라 오늘의집 **검색결과 딥링크**다. 사용자가 바로 관련 상품 목록을 보게 되므로 대표 링크보다 전환이 높다.
링크 생성 방식: 텐핑 → 제휴몰 → 오늘의집 → 친구에게 소문내기 → `https://ohou.se/productions/feed?query=검색어` 입력 → 소문내기 URL 생성.

> **텐핑 소문내기 금지 지면**: 네이버 카페, 다음 카페, 디시인사이드, 성인사이트, 커뮤니티. 티스토리·블로그스팟 자체 발행은 해당 없으나, 카페에 퍼갈 때 주의.
> 문자·메신저 발송 시 맨 위 `(광고)` 표기와 수신거부 문구가 의무다.


### 숨고 딥링크 (링크프라이스 · 수집 2026-09-05)

머천트 **숨고(soomgo)**, 네트워크 **링크프라이스**, 요율 **최대 44.1%** — 현재 보유 링크 중 가장 높다. 승인완료 상태.

| link_key | 서비스 | 도메인 |
|---|---|---|
| `repair-soomgo-door-repair` | 문 설치 및 수리 | lpweb.kr |
| `repair-soomgo-door-build` | 도어 시공 | linkmoa.kr |
| `repair-soomgo-middle-door` | 중문 시공 | lpweb.kr |
| `repair-soomgo-doorlock` | 열쇠·도어락 설치 및 수리 | linkmoa.kr |
| `repair-soomgo-doorlock-urgent` | (긴급) 도어락 고장 | lpweb.kr |
| `repair-soomgo-screen-door` | 방충망 설치 및 수리 | linkmoa.kr |
| `repair-soomgo-sash` | 샷시 설치 및 수리 | lpweb.kr |
| `repair-soomgo-glass` | 유리 제작 및 시공 | linkmoa.kr |
| `repair-soomgo-plumbing` | 수도 관련 설치 및 수리 | lpweb.kr |
| `repair-soomgo-leak` | 누수 탐지·공사 | linkmoa.kr |
| `repair-soomgo-washer` | 세탁기 설치 및 수리 | lpweb.kr |
| `repair-soomgo-aircon` | 에어컨 설치 및 수리 | linkmoa.kr |
| `repair-soomgo-tv-mount` | 벽걸이TV 설치 및 철거 | lpweb.kr |
| `repair-soomgo-light` | 전등 교체·설치 | linkmoa.kr |
| `repair-soomgo-boiler` | 보일러 설치 및 수리 | lpweb.kr |
| `repair-soomgo-draft` | 외풍차단·틈막이 시공 | linkmoa.kr |
| `move-soomgo-home` | 가정이사 (투룸 이상) | lpweb.kr |
| `move-soomgo-oneroom` | 원룸·소형 이사 | linkmoa.kr |
| `move-soomgo-truck` | 용달·화물 운송 | lpweb.kr |
| `move-soomgo-movein-clean` | 이사·입주 청소업체 | linkmoa.kr |

**키워드 매핑**

- **문 설치 및 수리** — 문수리, 방문수리, 문 교체, 문짝 수리
- **도어 시공** — 도어시공, 현관문 시공, 문 시공
- **중문 시공** — 중문, 중문 시공, 중문 설치 비용
- **열쇠·도어락 설치 및 수리** — 도어락 교체, 디지털도어락 설치, 열쇠 수리
- **(긴급) 도어락 고장** — 도어락 고장, 도어락 긴급출동, 문 안열림
- **방충망 설치 및 수리** — 방충망 교체, 방충망 수리, 창문 방충망
- **샷시 설치 및 수리** — 샷시 교체, 창호 시공, 창문 수리
- **유리 제작 및 시공** — 유리 교체, 거울 시공, 강화유리 제작
- **수도 관련 설치 및 수리** — 수전 교체, 싱크대 수도, 수도 수리
- **누수 탐지·공사** — 누수 탐지, 천장 누수, 누수 공사 비용
- **세탁기 설치 및 수리** — 세탁기 설치, 건조기 설치, 세탁기 이전설치
- **에어컨 설치 및 수리** — 에어컨 설치, 에어컨 이전설치, 에어컨 수리
- **벽걸이TV 설치 및 철거** — 벽걸이TV 설치, TV 벽걸이 시공, TV 철거
- **전등 교체·설치** — 전등 교체, 조명 설치, LED 교체
- **보일러 설치 및 수리** — 보일러 교체, 보일러 수리, 지역난방
- **외풍차단·틈막이 시공** — 외풍차단, 틈막이 시공, creak 단열
- **가정이사 (투룸 이상)** — 가정이사, 포장이사, 투룸 이사, 쓰리룸 이사
- **원룸·소형 이사** — 원룸이사, 소형이사, 1인가구 이사
- **용달·화물 운송** — 용달이사, 화물운송, 짐 옮기기
- **이사·입주 청소업체** — 입주청소, 이사청소, 새집 청소

**링크 형식**

```
https://{도메인}/click.php?m=soomgo&a=A100702444&l=9999&l_cd1=3&l_cd2=0&tu={인코딩된 목적지}
```

`a=A100702444`가 파트너 식별자, `tu=`가 최종 목적지다. `l=9999&l_cd1=3&l_cd2=0`은 딥링크 공통 상수로, ExpressVPN 링크와 값이 동일한 것을 확인했다. 도메인은 계정에서 동작이 확인된 `lpweb.kr`·`linkmoa.kr` 두 개를 번갈아 썼다.

> **검증 상태**: `repair-soomgo-door-repair` 1건은 링크프라이스에서 직접 생성한 실측값이다(`verified` 필드). 나머지 19건은 그 실측값의 파라미터 패턴으로 생성했다. 발행 전 2~3건을 링크프라이스 딥링크 도구로 재생성해 대조하면 확실하다.

---

## 5. 쿠팡파트너스 API

- 사용 API: **쿠팡파트너스 API** (쿠팡 판매자 Open API 아님)
- 기능: 상품 검색 API / 딥링크 API / 리포팅 API
- 공식 가이드: https://partners.coupangcdn.com/partners-guide/partners-guide-20241216163254.pdf

### 자격증명 (직접 입력)

| 항목 | 값 | 비고 |
|---|---|---|
| Access Key | ✅ `affiliate-links.json` + `dev/isatipsadbles/.env` | 값은 JSON의 `coupang` 블록 참조 |
| Secret Key | ✅ `affiliate-links.json` + `dev/isatipsadbles/.env` | 값은 JSON의 `coupang` 블록 참조 |
| 파트너 ID / 채널 ID | | 딥링크 subId 트래킹용 |
| subId 규칙 | | 예: `{사이트}-{글슬러그}` |
| 키 발급일 | | |
| 최근 키 회전일 | | |
| 보관 위치 | | `dev/isatipsadbles/.env` (`COUPANG_ACCESS_KEY` / `COUPANG_SECRET_KEY`, `.env.example`에 빈 칸 준비됨) |

### 남은 조치

| 상태 | 항목 |
|---|---|
| ⬜ | Cloudflare 환경변수에 두 키 등록 (`wrangler secret put COUPANG_SECRET_KEY`). `.env`는 로컬 전용이라 배포본에서는 안 읽힌다 |
| ✅ | isatipsadbles에 동기화 스크립트 적용 완료 (`scripts/sync-affiliate-links.mjs`) |
| ⬜ | **쿠팡파트너스에서 키 재발급 + 기존 키 폐기** (아래 경고) |
| ⬜ | 재발급 후 Google Docs `API & 제휴 링크`의 평문 키 삭제 |

> **보안 경고 (PRD 15.6 출시 차단 조건)**
> 기존 Access Key / Secret Key는 평문 보관 상태였고 이 폴더는 Google Drive 동기화 경로다. 실제 연동 전에 **쿠팡파트너스에서 키를 재발급하고 기존 키를 폐기**해야 한다.
> 재발급 후 값은 Secret Manager(또는 `.env` + gitignore)에만 저장하고, 이 문서에는 "어디에 있는지"만 적는다. 특히 Secret Key는 이 표에도 값을 쓰지 않는다.

### 호출 원칙 (PRD 10.14 요약)

- HMAC 서명은 **서버에서만** 생성. 브라우저·WordPress·정적 사이트에 Secret Key 전달 금지.
- 상품 검색 결과는 TTL 캐시. 동일 검색어 반복 호출 금지.
- 기능별(상품/딥링크/리포트) 시간당 호출 예산을 따로 관리.
- 429·403·인증 오류 시 지수 백오프, 동일 요청 무한 재시도 금지.
- 검색 결과는 **편집자 승인 전 자동 삽입 금지**.
- 딥링크 생성 시 원본 URL과 제휴 URL을 함께 저장.
- 상품 판매 중단 시 fallback 순서: 승인된 대체 상품 → 쿠팡 검색 결과 → 비상업 정보 페이지.

---

## 6. API 없는 제휴사 (MANUAL 어댑터 대상)

PRD에서 수동 운영 대상으로 정의된 채널. 링크 확보 시 1장 표에 추가한다.

| 채널 | 카테고리 | 현재 상태 |
|---|---|---|
| 세시간전 | 여행 예약 | 링크 미확보 |
| Klook | 투어·입장권 | 링크 미확보 |
| Agoda | 숙소 | 링크 미확보 |
| KKday | 투어·입장권 | 링크 미확보 |
| eSIM 사업자 | 통신 | 링크 미확보 |
| 렌터카 / 여행자보험 | 서비스 | 링크 미확보 |


### 천안 숙박 제휴 링크 (여기어때 · 야놀자 · 2026-09-07 확보)

세시간전 스튜디오를 통해 백그라운드 발급된 천안 권역(동남구 터미널/신부동, 천안역/대흥동, 서북구 불당동, 성정동, 목천읍) 주요 호텔·모텔 제휴링크 26건.

| link_key | 카테고리 | 숙소명 | 제휴사 | URL |
|---|---|---|---|---|
| `hotel-urbanstay-cheonan-yeogi` | 숙박 | 천안 어반스테이 | 여기어때 | https://3ha.in/r/686503 |
| `hotel-oncity-cheonan-yanolja` | 숙박 | 천안 오엔시티 호텔 | 야놀자 | https://3ha.in/r/686504 |
| `resort-sonobelle-cheonan-yeogi` | 숙박 | 소노벨 천안 | 여기어때 | https://3ha.in/r/686507 |
| `resort-sonobelle-cheonan-yanolja` | 숙박 | 소노벨 천안 | 야놀자 | https://3ha.in/r/686537 |
| `hotel-mansion-bridge-cheonan-yeogi` | 숙박 | 천안 맨션브릿지 호텔 | 여기어때 | https://3ha.in/r/686509 |
| `hotel-mansion-bridge-cheonan-yanolja` | 숙박 | 천안 맨션브릿지 호텔 | 야놀자 | https://3ha.in/r/686539 |
| `hotel-pognan-cheonan-yeogi` | 숙박 | 천안 호텔 포그난 | 여기어때 | https://3ha.in/r/686518 |
| `hotel-pognan-cheonan-yanolja` | 숙박 | 천안 호텔 포그난 | 야놀자 | https://3ha.in/r/686540 |
| `hotel-rium-cheonan-yeogi` | 숙박 | 천안 호텔리움 | 여기어때 | https://3ha.in/r/686519 |
| `hotel-dongbaek-cheonan-yeogi` | 숙박 | 천안 동백호텔 | 여기어때 | https://3ha.in/r/686520 |
| `hotel-nox-cheonan-yeogi` | 숙박 | 천안 녹스호텔 | 여기어때 | https://3ha.in/r/686523 |
| `hotel-yosuguri-cheonan-yeogi` | 숙박 | 천안 요수구리 아늑료칸 호텔 | 여기어때 | https://3ha.in/r/686524 |
| `hotel-yosuguri-cheonan-yanolja` | 숙박 | 천안 요수구리 아늑료칸 호텔 | 야놀자 | https://3ha.in/r/686541 |
| `hotel-view-cheonan-yeogi` | 숙박 | 천안 뷰 호텔 | 여기어때 | https://3ha.in/r/686526 |
| `hotel-view-cheonan-yanolja` | 숙박 | 천안 뷰 호텔 | 야놀자 | https://3ha.in/r/686542 |
| `hotel-havenue-cheonan-yanolja` | 숙박 | 천안 H 에비뉴 호텔 | 야놀자 | https://3ha.in/r/686543 |
| `hotel-jtop-cheonan-yeogi` | 숙박 | 천안 제이탑 호텔 | 여기어때 | https://3ha.in/r/686527 |
| `hotel-justsleep-cheonan-yeogi` | 숙박 | 천안 저스트슬립호텔 천안역점 | 여기어때 | https://3ha.in/r/686529 |
| `hotel-justsleep-cheonan-yanolja` | 숙박 | 천안 저스트슬립호텔 천안역점 | 야놀자 | https://3ha.in/r/686544 |
| `hotel-nu-cheonan-yanolja` | 숙박 | 천안 NU(엔유) 호텔 | 야놀자 | https://3ha.in/r/686545 |
| `hotel-urbant-cheonan-yeogi` | 숙박 | 천안 어반트 모텔/온화호텔 | 여기어때 | https://3ha.in/r/686532 |
| `hotel-urbant-cheonan-yanolja` | 숙박 | 천안 어반트 모텔/온화호텔 | 야놀자 | https://3ha.in/r/686548 |
| `hotel-hound-buldang-yeogi` | 숙박 | 천안 하운드호텔 불당점 | 여기어때 | https://3ha.in/r/686534 |
| `hotel-hound-buldang-yanolja` | 숙박 | 천안 하운드호텔 불당점 | 야놀자 | https://3ha.in/r/686549 |
| `hotel-loge-cheonan-yeogi` | 숙박 | 천안 아산 로지호텔 | 여기어때 | https://3ha.in/r/686535 |
| `hotel-loge-cheonan-yanolja` | 숙박 | 천안 아산 로지호텔 | 야놀자 | https://3ha.in/r/686550 |

---

## 7. 카테고리 ↔ 프로젝트 매핑

| 카테고리 | 연결 프로젝트 | 비고 |
|---|---|---|
| 이사 | 이사준비백서(isatips.adbles.com) | 이사 4종 + 청소비교 1종 |
| 집수리 | 이사준비백서 지역·수리 페이지, 티스토리 셀프시공 | 5종 확보 — `dev/isatipsadbles/lib/`에 하드코딩 |
| VPN | 일본여행 사이트, 보안/스트리밍 키워드 | 3종 |
| 쿠팡 상품 | 일본여행 준비물, 이사 준비물, 집수리 자재·공구 | 실물 준비물에 우선 사용. API 연동 후 자동 |
| 여행 서비스 | 일본여행 사이트 | 숙소·교통·입장권·eSIM — 링크 확보 필요 |

원칙(PRD 9.7): **실물 준비물 = 쿠팡**, **서비스(숙소·교통·입장권·eSIM·VPN·보험) = 각 서비스 제휴 오퍼**. 한 글 안에서도 문제 해결 단계가 다르면 둘을 함께 배치한다.

---

## 8. 관련 문서

| 문서 | 위치 | 내용 |
|---|---|---|
| Affiliate Link Manager PRD v1.2 | `A-factory/affiliate-link-manager-prd.md` | 링크 중앙관리 시스템 제품 요구사항 |
| VPN 제휴 링크 모음 | `A-factory/VPN/VPN 제휴 링크 모음.md` | VPN 원본 |
| 이사 제휴 링크 | Google Docs (`1yrTzQ5pv7ODugAoxUZh-E1XlV-tFBGKE9ETncXEtrVU`) | 이사 원본 |
| API & 제휴 링크 | Google Docs (`1GxtfqI3upeAwf3wXyWaPct_RHwvVrgWzMDUm6e2PZZ8`) | 쿠팡 키 원본 |
| 이사준비백서 코드 | `dev/isatipsadbles/lib/services.ts` | 슬러그↔제휴링크 매핑 (`serviceByArticle`) |
| 지역 페이지 생성기 | `dev/isatipsadbles/lib/regional-articles.ts`, `suwon-articles.ts`, `incheon-articles.ts`, `cheonan-articles.ts`, `repair-regional-pages.ts` | 링크 상수 하드코딩 위치 |
| 환경변수 템플릿 | `dev/isatipsadbles/.env.example` | 쿠팡 키 입력 위치 |

---

## 9. 다른 사이트에서 꺼내 쓰는 법

모든 링크는 `affiliate-links.json` 하나에 있다. 각 사이트가 URL을 직접 하드코딩하지 않고 `link_key`로 조회한다.

### 에이전트는 중앙 저장소에서 꺼낸다 (2026-09-10~)

12개 사이트 에이전트(새벽 GitHub Actions 포함)는 이 파일이 아니라 중앙 저장소
`adbles-agents/registry/affiliate-links.json` 을 읽는다. 이 폴더는 맥에만 있어서 CI에서는
안 보이기 때문이다. 레지스트리는 이 파일에서 **쿠팡·스레드 키를 뺀 사본**이다.

```bash
cd ~/dev/adbles-agents
node scripts/sync-registry.mjs            # 이 파일 → registry/ (키 제거·유출 검사 후 기록)
git add registry/ && git commit -m "chore(registry): 제휴링크 동기화" && git push
```

에이전트 코드에서는 `registry/index.mjs` 의 `findLinks` / `getLink` / `getLinkForSlug` 를 쓴다.
사용법은 `adbles-agents/registry/README.md`.

### JSON 구조

```
{
  "partner_id": "A100702444",
  "links": [ { "key", "category", "label", "cta", "url", "network", "status", "updated" } ],
  "slug_map":        { "글슬러그": "link_key" },
  "slug_prefix_map": { "슬러그접두사": "link_key" }
}
```

`status` 값: `active` = 사용 가능 / `review` = 문제 있음(`issue` 필드 참조, 교체 대상).

### 소비 방법 A — 빌드 시 복사 (Next.js 사이트 권장)

JSON에는 쿠팡 키가 들어 있으므로 **그대로 복사하지 말고 `coupang` 블록을 빼고** 복사한다.

```bash
# 각 사이트 package.json의 prebuild 스크립트
jq 'del(.coupang)' ~/dev/A-factory/affiliate-links.json > ./data/affiliate-links.json
```

`jq`가 없으면:

```bash
node -e "const d=require(process.env.HOME+'/dev/A-factory/affiliate-links.json');delete d.coupang;require('fs').writeFileSync('./data/affiliate-links.json',JSON.stringify(d,null,2))"
```

`coupang` 블록은 파일 맨 끝에 있다. 위 명령을 prebuild에 넣어두면 실수로 키가 빌드에 섞일 일이 없다.

```ts
// lib/affiliate.ts — 사이트마다 이 파일 하나만 두면 된다
import data from "@/data/affiliate-links.json";

const byKey = new Map(data.links.map((l) => [l.key, l]));

export function getLink(key: string) {
  const link = byKey.get(key);
  if (!link) throw new Error(`unknown affiliate link_key: ${key}`);
  return link;
}

export function getLinkBySlug(slug: string) {
  const key =
    data.slug_map[slug] ??
    Object.entries(data.slug_prefix_map).find(([p]) => slug.startsWith(p))?.[1];
  return key ? getLink(key) : undefined;
}
```

```tsx
// 사용
const link = getLinkBySlug(slug);
{link && <a href={link.url} rel="sponsored nofollow" target="_blank">{link.cta}</a>}
```

### 쿠팡 키 꺼내 쓰기

`affiliate-links.json`의 `coupang` 블록에 Access/Secret Key 값이 들어 있다 (파일 맨 끝). 새 사이트에서 쿠팡 API를 붙일 때 여기서 값을 가져다 그 사이트 `.env`에 넣는다.

```jsonc
"coupang": {
  "access_key": "...",
  "secret_key": "...",
  "env": { "access_key": "COUPANG_ACCESS_KEY", "secret_key": "COUPANG_SECRET_KEY" }
}
```

**코드에서는 JSON이 아니라 `.env`로 읽는다.** JSON을 직접 import하면 키가 번들에 섞여 브라우저로 나간다.

```ts
// 서버에서만 실행되는 코드 (라우트 핸들러 / Worker)
const accessKey = process.env.COUPANG_ACCESS_KEY!;
const secretKey = process.env.COUPANG_SECRET_KEY!;
```

배포 환경은 `.env`를 안 읽으므로 호스트 환경변수에도 같은 이름으로 등록해야 한다 (`wrangler secret put COUPANG_SECRET_KEY`).

### 소비 방법 B — 정적 HTML / 티스토리 / 블로그스팟

JSON을 import할 수 없으므로 발행 시점에 값을 치환한다. 본문에는 `{{link:repair-install}}` 형태의 플레이스홀더를 쓰고, 발행 스크립트가 JSON을 읽어 URL로 바꾼 뒤 업로드한다.

### 링크 교체 시

1. `affiliate-links.json`의 해당 `url`과 `updated`를 수정한다. **`key`는 바꾸지 않는다.**
2. `affiliate-link.md`의 표도 같이 수정한다.
3. 각 사이트는 다음 빌드에서 자동 반영된다. 콘텐츠는 손대지 않는다.

### 연결 현황

| 프로젝트 | 상태 |
|---|---|
| **isatipsadbles** | ✅ 전체 연결 (2026-09-04). 6개 파일 22곳 전부 JSON 참조. 하드코딩 0 |
| **adbles** | ✅ 배선 완료 (2026-09-04). 아직 사용 링크 없음 — VPN 콘텐츠 붙일 때 바로 쓸 수 있음 |
| **traveldiscount** | ✅ 배선 완료 (2026-09-04). 정적 사이트용 `affiliate-links.js` 방식 |

**정적 사이트(traveldiscount) 사용법**

```html
<script src="/affiliate-links.js" defer></script>
...
<a data-aff="vpn-nordvpn">노드VPN 요금 확인하기</a>
```

`data-aff`에 link_key만 쓰면 스크립트가 `href`, `rel="sponsored nofollow noopener"`, `target="_blank"`를 자동으로 채운다. 텍스트를 비워두면 JSON의 `cta`가 들어간다. 링크 교체 시 `node scripts/sync-affiliate-links.mjs`만 다시 돌리면 된다.

**isatipsadbles 연결 구조**

```
A-factory/affiliate-links.json          ← 단일 소스 (쿠팡 키 포함)
        │  npm run sync:affiliate  (coupang 블록 제거)
        ▼
isatipsadbles/data/affiliate-links.json ← 커밋됨. CI 빌드는 이 사본 사용
        │  import
        ▼
isatipsadbles/lib/affiliate.ts          ← getLink / linkUrl / getLinkBySlug
        │
        ▼
isatipsadbles/lib/services.ts           ← linkUrl("move-packing") 형태
```

- 동기화 스크립트: `scripts/sync-affiliate-links.mjs`. `prebuild`·`predev`에 연결돼 있어 빌드·개발 서버 시작 시 자동 실행된다.
- 소스 경로는 `../A-factory/affiliate-links.json` (상대경로). 다른 기기·경로면 `AFFILIATE_SOURCE` 환경변수로 지정한다.
- 소스를 못 찾으면 커밋된 `data/affiliate-links.json`으로 폴백한다. Cloudflare CI 빌드는 항상 이 경로를 탄다.
- 스크립트가 `link_key` 중복과 빈 배열을 검사하고, `status: review`인 링크를 빌드 로그에 경고로 출력한다.

**전환 완료 파일 (총 22곳)**: `services.ts`(5), `incheon-articles.ts`(6), `cheonan-articles.ts`(5), `regional-articles.ts`(3), `suwon-articles.ts`(2), `repair-regional-pages.ts`(1). 코드베이스에 남은 하드코딩 제휴 URL은 0건이다.

검증: `npx tsc --noEmit` 통과. 코드가 참조하는 9개 키가 모두 JSON에 존재함을 확인.

---

## 10. 갱신 규칙

**이 문서는 상시 갱신 대상이다.** 새 제휴링크가 생기면 대화 중 바로 이 파일에 반영한다.

1. 링크를 확보하면 **`affiliate-links.json` + 1장 빠른 참조표 + 해당 카테고리 절** 세 곳을 함께 수정한다.
   고친 뒤 **중앙 레지스트리로 동기화**한다(9장). 안 하면 에이전트는 옛 링크를 계속 쓴다.
2. `link_key`는 `{카테고리}-{서비스}` 소문자 하이픈 형식으로 고정. 한 번 부여하면 변경하지 않는다.
3. 링크 교체 시 키는 유지하고 URL만 바꾼다. 콘텐츠 본문은 수정하지 않는다.
4. 원본 열에 출처와 교체일을 남긴다. 예: `직접 지정 (2026-09-04 교체)`.
5. 새 카테고리는 절을 신설하고 7장 프로젝트 매핑에도 추가한다.
6. 수정할 때마다 상단 **최종 갱신** 날짜를 함께 고친다.
7. Secret/토큰류는 값이 아니라 **보관 위치**만 기재한다.
8. 월 1회 링크 생존 확인(리디렉션·만료·404)을 수행한다.

### 링크 등록 전 체크리스트

- [ ] **추적 파라미터가 있는가** — lpweb.kr·linkmoa.kr 계열은 `a=A100702444`가 파트너 식별자다. 없으면 수수료가 적립되지 않는다.
- [ ] **https인가** — `http://` 링크는 리디렉션 과정에서 파라미터가 유실될 수 있다.
- [ ] 기존 링크를 교체하는 경우 **이전 링크를 백업으로 기록**했는가.
- [ ] 게시할 때 `rel="sponsored nofollow"`를 적용할 것 (구글 정책, 누락 시 검색 노출 타격).
- [ ] HTML 삽입 시 `&`를 `&amp;`로 이스케이프할 것.

### 등록 양식

```
| link_key | 카테고리 | 대상 | URL | 원본 |
```
