# all.adbles.com — 함대 대시보드

함대 사이트를 클러스터(fleet.json 의 `cluster`)로 묶어 한 화면에서 본다. Cloudflare Worker 하나.

- 공개 화면: 사이트·클러스터·주제축, 실시간 점검(홈 응답 시간·제목·사이트맵 페이지 수·7일 갱신·최근 글), 모바일 미리보기, 네이버/구글 `site:` 바로가기
- 운영 화면(로그인 시): 저장소, sitemgr 롤업의 정상/주의/정지, 차단 사유, 워크플로 결과
- 검색엔진 비노출: `robots.txt` 전면 차단 + `noindex` + 외부 링크 `nofollow`. 사이트 간 연결 흔적(네트워크 footprint)을 남기지 않기 위해서다

## 사이트 추가·클러스터 변경

`fleet/fleet.json` 만 고친다. main 에 머지되면 자동 재배포된다.

## 배포

`.github/workflows/deploy-dashboard.yml` 이 한다(main push, 매일 10:40 KST, 수동 실행).
필요한 저장소 시크릿: `CLOUDFLARE_API_TOKEN`(Workers 편집 + adbles.com 존 DNS 편집), `CLOUDFLARE_ACCOUNT_ID`.
adbles.com 존이 그 계정에 있어야 `all.adbles.com` 커스텀 도메인이 붙는다.

운영 화면 키(선택):

```
cd dashboard && npx wrangler secret put DASH_KEY
```

그다음 `https://all.adbles.com/?key=<키>` 로 한 번 들어가면 30일간 쿠키로 유지된다. 로그아웃은 `/logout`.

## 로컬 확인

```
cd dashboard && npx wrangler dev --var DASH_KEY:test
```
