# 구글 서치콘솔 API 연결 (한 번만)

`scripts/gsc.mjs`가 쓰는 자격증명을 만든다. 서비스 계정 방식이라 브라우저 로그인이 매번 필요하지 않다.

전체 10분 정도 걸리고, 1~3단계는 브라우저에서 사람이 직접 해야 한다.

---

## 1. Google Cloud에서 API 사용 설정

<https://console.cloud.google.com/apis/library/searchconsole.googleapis.com>

프로젝트가 없으면 아무 이름으로 하나 만들고, **사용** 버튼을 누른다.
결제 정보는 필요 없다 — 서치콘솔 API는 무료 할당량만으로 동작한다.

## 2. 서비스 계정과 키 만들기

<https://console.cloud.google.com/iam-admin/serviceaccounts>

1. **서비스 계정 만들기** → 이름 아무거나 (예: `rankcheck`) → 역할은 지정하지 않고 **완료**
   (역할은 Google Cloud 리소스용이다. 서치콘솔 권한은 3단계에서 따로 준다.)
2. 만들어진 계정을 클릭 → **키** 탭 → **키 추가 > 새 키 만들기 > JSON** → 파일이 내려받아진다
3. 그 계정의 이메일 주소를 복사해 둔다. `이름@프로젝트.iam.gserviceaccount.com` 형태다.

## 3. 서치콘솔에 그 계정을 추가

<https://search.google.com/search-console> → 해당 속성 → **설정 > 사용자 및 권한 > 사용자 추가**

- 이메일: 2단계에서 복사한 서비스 계정 주소
- 권한: **전체** (URL 검사 API는 '제한됨' 권한으로는 동작하지 않는다)

속성이 여러 개면 진단할 속성마다 추가한다.

## 4. 키 파일을 자리에 놓고 경로를 적는다

```bash
mkdir -p ~/dev/skill/rankcheck/.secrets
mv ~/Downloads/<내려받은키>.json ~/dev/skill/rankcheck/.secrets/gsc-sa.json
chmod 600 ~/dev/skill/rankcheck/.secrets/gsc-sa.json
printf 'GOOGLE_SA_KEY_FILE=%s/dev/skill/rankcheck/.secrets/gsc-sa.json\n' "$HOME" >> ~/dev/skill/rankcheck/.env
chmod 600 ~/dev/skill/rankcheck/.env
```

이 키는 커밋하지 않는다. `.gitignore`에 `.env`와 `.secrets/`가 들어 있다.

## 5. 확인

```bash
cd ~/dev/skill/rankcheck && node scripts/gsc.mjs sites
```

속성 목록이 나오면 끝이다. 아무것도 안 나오면 3단계의 사용자 추가가 아직 반영되지 않은 것이니 1~2분 뒤 다시 돌린다.

---

## 무엇을 알 수 있나

```bash
node scripts/gsc.mjs inspect --site 이사팁스
```

사이트맵에서 유형별로 고르게 표본을 뽑아 구글에게 URL마다 "왜 이 상태인가"를 묻는다.

| 사유 | 뜻 | 처방 |
|---|---|---|
| `Submitted and indexed` | 정상 | — |
| `Crawled - currently not indexed` | 크롤링은 했고 **색인을 거부**했다 | 품질 문제. 글을 더 쓰지 말고 합치거나 줄인다 |
| `Discovered - currently not indexed` | 크롤링조차 안 했다 | 크롤링 예산. 내부링크·사이트맵 구조를 손본다 |
| `Duplicate ...` | 중복 판정 | 지역명만 바꾼 페이지가 여기 걸린다 |
| `Excluded by 'noindex' tag` | 우리가 막아놨다 | 코드 확인 |

셋 중 무엇이 많은지에 따라 처방이 정반대가 된다. 그래서 손대기 전에 이걸 먼저 본다.

## 할당량

URL 검사는 **하루 2,000회 / 분당 600회**다. 스크립트가 120ms 간격을 두고 호출한다.
429가 오면 거기까지만 집계하고 멈춘다 — 재시도로 밀어붙이지 않는다.

## 네이버는 별개다

서치어드바이저에는 이에 대응하는 공개 API가 없다. 네이버 색인은 `rankcheck index`가
SERP를 직접 조회하는 방식으로 계속 잰다. 이 스크립트는 구글 전용이다.
