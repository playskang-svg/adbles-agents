# japan.noluga.com 제휴링크 발급 작업지시서

- 대상 사이트: japan.noluga.com (`~/dev/japantravelsite`)
- 반영 파일: `lib/affiliate-links.ts` (현재 `affiliateLinks = {}` 로 완전히 비어 있음 → 구매 버튼이 렌더링되지 않는 상태)
- 발급처: 세시간전 스튜디오 https://3hoursahead.com/ko/studio/affiliate/programs
- 계정: Steve Kang / AID 136206

## 발급 방법 (세시간전)

1. `programs` 목록에서 프로그램 선택 → `programs/{머천트}` 진입 (예: `/programs/agoda`)
2. "상품명 또는 지역명으로 검색해보세요" 칸에 상품명 입력
3. 검색 결과에서 해당 행의 **제휴링크 만들기** 클릭
4. 모달에서 상품명 자동 입력됨. 메모칸에 `japan.noluga.com _ {itemId}` 입력
5. **제휴링크 만들기** 눌러 생성 → `제휴링크·코드 목록`에서 URL 복사

## 발급할 17개

### 호텔 8개 — 아고다(최대 4%) 권장 / 대안: 부킹닷컴 3%, 호텔스컴바인 4%

| itemId | 검색어 | 도시 |
|---|---|---|
| `hotel-gracery-shinjuku` | 호텔 그레이스리 신주쿠 | 도쿄 |
| `shibuya-excel-hotel-tokyu` | 시부야 엑셀 호텔 도큐 | 도쿄 |
| `hotel-monterey-grasmere-osaka` | 호텔 몬터레이 그라스미어 오사카 | 오사카 |
| `hotel-hankyu-respire-osaka` | 호텔 한큐 레스피레 오사카 | 오사카 |
| `park-front-hotel-usj` | 파크 프론트 호텔 유니버설 스튜디오 재팬 | 오사카 |
| `jr-kyushu-hotel-blossom-hakata-chuo` | JR큐슈 호텔 블로썸 하카타 추오 | 후쿠오카 |
| `the-blossom-hakata-premier` | 더 블로썸 하카타 프리미어 | 후쿠오카 |
| `hotel-monterey-fukuoka` | 호텔 몬터레이 라 수르 후쿠오카 | 후쿠오카 |

### 입장권·패스 9개 — 클룩(최대 5%) 또는 KKday(최대 5%) 권장 / 요율 우선이면 와그·Tiqets 7%

| itemId | 검색어 | 도시 |
|---|---|---|
| `shibuya-sky-ticket` | 시부야 스카이 | 도쿄 |
| `tokyo-skytree-combo-ticket` | 도쿄 스카이트리 | 도쿄 |
| `teamlab-planets-entrance-pass` | 팀랩 플래닛 | 도쿄 |
| `usj-one-day-studio-pass` | 유니버설 스튜디오 재팬 1일권 | 오사카 |
| `usj-universal-express-pass` | USJ 익스프레스 패스 | 오사카 |
| `osaka-amazing-pass` | 오사카 어메이징 패스 | 오사카 |
| `fukuoka-tourist-city-pass` | 후쿠오카 투어리스트 시티패스 | 후쿠오카 |
| `fukuoka-tower-observation-ticket` | 후쿠오카 타워 | 후쿠오카 |
| `marine-world-uminonakamichi-ticket` | 마린월드 우미노나카미치 | 후쿠오카 |

## 결과 기록 형식

발급한 링크를 아래 형식으로 적어 돌려주면 코드/JSON 반영은 자동으로 처리한다.

```
hotel-gracery-shinjuku | 아고다 | https://...
shibuya-sky-ticket     | 클룩   | https://...
```

## 참고: 세시간전 프로그램 요율 (2026-09-05 확인, 37개 중 주요)

호텔·숙소: 마이리얼트립 7% / 여기어때 6% / 아고다 4% / 호텔스컴바인 4% / 익스피디아 4% / 호텔스닷컴 4% / 스테이앤모어 4% / 부킹닷컴 3% / 라쿠텐트래블 3%
투어·액티비티: 와그 7% / 줌줌투어 7% / Tiqets 7% / 피크타임 6.5% / 클룩 5% / KKday 5% / 땡처리닷컴 3.5% / 하나투어 2.5%
교통·기타: 찜카 6% / 올라플라이 7% / 트래블로카 3.5% / 트립닷컴 5% / NOL(야놀자) 2.8% / 트립스토어 1.5%
부가: 노드VPN 15% / 유심사 10% (eSIM — 일본여행 준비물 글에 적합) / 캡컷 20%
