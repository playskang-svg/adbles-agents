---
name: linkfix
description: 사이트의 메뉴가 실제로 열리는지, 구조가 검색엔진에게 읽히는지, 거짓 링크·죽은 링크가 남아 있는지 크롤해서 점검하고 고칠 수 있는 유형만 소스에서 수정한다. "링크 점검해줘", "메뉴 잘 열리는지 봐줘", "깨진 링크 찾아줘", "$linkfix" 호출. 대상은 약칭으로 지정한다(이사팁스, 일본여행 등).
---

# linkfix — 링크·구조 무결성 전담

호출: **`링크 점검해줘`** / **`메뉴 잘 열리는지 봐줘`** / **`깨진 링크 고쳐줘`** / **`$linkfix`**

체인에서의 자리 — [[linkmgr]]가 **붙일 링크를 모은다면**, linkfix는 **붙어 있는 링크가 실제로 살아 있는지 잰다.**
둘은 반대 방향이다. 섞지 않는다.

```
linkmgr (수집·제안)  ──►  postgen (본문에 삽입)  ──►  ship (배포)
                                                        │
                                                        ▼
                                              linkfix (사후 검증·수정)
                                                        │
                                                        ▼
                                              sitemgr (이슈로 보고)
```

---

## 이 스킬이 잡는 것

**메뉴가 안 열린다** — 가장 급하다. 헤더·푸터 링크가 404면 방문자가 첫 클릭에서 튕긴다.

**거짓 링크** — 404보다 잡기 어렵고 신뢰를 더 깎는다. 링크는 살아 있는데 사람을 속인다.

| 유형 | 무엇 |
|---|---|
| `empty-href` | `href="#"` 또는 빈 href. 눌러도 아무 일이 없다 |
| `javascript-void` | `javascript:void(0)`. 동작 없는 껍데기 |
| `placeholder-url` | example.com, localhost, TODO가 그대로 남았다 |
| `dead-anchor` | `#섹션` 링크인데 그 id가 문서에 없다 |
| `http-to-https` | http 링크. 혼합 콘텐츠 경고를 부른다 |
| `double-slash` | 경로에 슬래시가 겹쳤다 |

**구조 결함** — 검색엔진이 문서를 못 읽는 상태.

`no-title` · `no-h1` · `multiple-h1` · `no-meta-description` · `no-canonical` · `canonical-mismatch` ·
`noindex`(의도치 않은 색인 차단) · `no-sitemap` · `orphan-page`(사이트맵엔 있는데 아무도 링크 안 함) ·
`client-rendered-shell`(HTML이 빈 껍데기라 크롤러가 빈 페이지를 본다) · `redirect-chain`

---

## 명령

```bash
cd ~/dev/adbles-agents/agents/linkfix

node scripts/linkfix.mjs scan   --site 이사팁스              # 크롤 + 점검
node scripts/linkfix.mjs scan   --site 이사팁스 --max 300    # 크롤 범위
node scripts/linkfix.mjs scan   --site 이사팁스 --no-external # 외부링크 건너뜀 (빠름)
node scripts/linkfix.mjs report --site 이사팁스              # 마지막 결과 다시 보기
```

결과는 `data/<사이트>/latest.json` 과 `linkfix-<날짜>.json` 에 남는다.
종료코드 **2 = 치명 결함**(메뉴가 안 열리거나 페이지가 비어 있다).

---

## 재는 일과 고치는 일을 분리한다 — 여기가 핵심이다

이 스크립트는 **소스를 고치지 않는다.**

링크가 왜 깨졌는지는 소스 구조를 봐야 안다. 메뉴 항목 하나가 404인 이유는
라우트가 사라져서일 수도, 메뉴 정의의 오타일 수도, 슬러그가 바뀌어서일 수도 있다.
정규식 치환으로 일괄 수정하면 멀쩡한 링크까지 같이 망가진다.

그래서 수정은 `runner/linkfix-triage.mjs` 가 분류한 **자동 수정 가능 유형만** 별도 단계에서 한다.

**고친다**: 앵커 불일치, 빈 링크, 플레이스홀더, http→https, 슬래시 중복, 내부 404, 메뉴 링크, 제목·h1·메타 누락

**고치지 않고 보고만 한다**: 죽은 외부 링크, 고아 문서, 리다이렉트 체인, noindex

> 외부 링크를 "고치라"고 시키면 그럴듯한 대체 URL을 지어낸다.
> 고아 문서를 "고치라"고 시키면 아무 데나 링크를 박는다. 그래서 사람에게 남긴다.

사이트별로 무엇을 고칠지는 `fleet/profiles/<사이트>.json` 의 `linkfix.autoFix` / `linkfix.reportOnly` 가 정한다.

---

## 오탐을 만들지 않는 규칙

무인으로 도는 점검기는 오탐 하나가 리포트 전체의 신뢰를 깎는다. 그래서:

- **HEAD 한 번으로 판정하지 않는다.** HEAD를 405로 막는 서버, 봇을 403으로 막는 서버, 한 번 끊긴 연결이 전부 섞인다. HEAD → GET → 재시도 순으로 확인한다.
- **403·429·401은 죽은 링크가 아니다.** 봇 차단일 뿐이다.
- **응답 없음(status 0)은 "확인 실패"이지 "죽음"이 아니다.** 낮은 등급으로 남기고 다음 회차에 다시 본다.
- **href의 HTML 엔티티를 푼다.** `&amp;`를 그대로 두고 요청하면 멀쩡한 링크가 죽은 것으로 잡힌다.
- **`<nav>` 가 없다고 메뉴가 없는 것이 아니다.** role·class로도 찾는다. 그래도 없으면 `no-semantic-nav`(보통)이지 결함(높음)이 아니다.

---

## 상시 가동

각 저장소의 `.github/workflows/agents-linkfix.yml` 이 매일 돌린다.
치명 결함이 나오면 [[sitemgr]]가 그 저장소에 이슈를 연다.

멈추려면 저장소 변수 `AGENTS_ENABLED` 를 `false` 로 둔다.
점검만 하고 수정을 막으려면 워크플로를 `scan_only` 로 수동 실행한다.
