# autoindex 셋업 가이드 (한 번만)

새 사이트마다 반복하는 게 아니다. 이 과정은 처음 한 번만 하면 된다.

---

## 1. Google 서비스 계정

rankcheck agent에서 이미 만들었으면 **그 키를 그대로 재사용**한다.

```bash
# rankcheck 키를 그대로 연결
printf 'GOOGLE_SA_KEY_FILE=%s/dev/Agent/rankcheck/.secrets/gsc-sa.json\n' "$HOME" \
  >> ~/dev/Agent/autoindex/.env
```

rankcheck 키가 없으면 새로 만든다:

1. <https://console.cloud.google.com/apis/library/searchconsole.googleapis.com> → **사용** 설정
2. <https://console.cloud.google.com/apis/library/indexing.googleapis.com> → **사용** 설정 ← 색인 요청용
3. <https://console.cloud.google.com/iam-admin/serviceaccounts> → 서비스 계정 만들기 → JSON 키 발급
4. 키 파일을 안전한 위치에 놓는다:

```bash
mkdir -p ~/dev/Agent/rankcheck/.secrets
mv ~/Downloads/<내려받은키>.json ~/dev/Agent/rankcheck/.secrets/gsc-sa.json
chmod 600 ~/dev/Agent/rankcheck/.secrets/gsc-sa.json
```

5. `.env` 에 경로를 적는다:

```bash
printf 'GOOGLE_SA_KEY_FILE=%s/dev/Agent/rankcheck/.secrets/gsc-sa.json\n' "$HOME" \
  >> ~/dev/Agent/autoindex/.env
chmod 600 ~/dev/Agent/autoindex/.env
```

### ⚠ scope 차이

| 스크립트 | scope |
|---------|-------|
| rankcheck `gsc.mjs` | `webmasters.readonly` (읽기) |
| autoindex `gsc-register.mjs` | `webmasters` (쓰기) + `indexing` |

같은 키 파일로 scope만 다르게 토큰을 발급한다. 키를 바꿀 필요 없다.

---

## 2. Bing Webmaster API 키

1. <https://www.bing.com/webmasters> 로그인 (Microsoft 계정)
2. 우측 상단 **설정** → **API 액세스** → **API 키 생성**
3. 발급된 키를 `.env`에 추가:

```bash
printf 'BING_API_KEY=<발급된키>\n' >> ~/dev/Agent/autoindex/.env
```

자세한 절차: `docs/BING_SETUP.md`

---

## 3. IndexNow 키

별도 발급 불필요. 처음 실행할 때 자동 생성되고 `.env`에 저장된다.

```bash
node scripts/indexnow.mjs --site 이사팁스 --dry-run
# INDEXNOW_KEY=<32자hex> 가 .env에 추가됨
```

생성된 `<key>.txt` 파일을 `public/`에 배포해야 Bing이 소유권을 인정한다.

---

## 4. 네이버

API 없음. `naver-guide.mjs`가 브라우저를 열고 단계를 안내한다.
별도 키 발급 불필요.

---

## 5. 확인

```bash
cd ~/dev/Agent/autoindex

# 연결 확인 (API 호출 없이 미리보기)
node scripts/register.mjs --site 이사팁스 --dry-run

# 전체 실행
node scripts/register.mjs --site 이사팁스

# 색인 요청까지 (사이트 등록 + sitemap 제출 + URL별 색인 요청)
node scripts/register.mjs --site 이사팁스 --index-urls --index-limit 100
```

---

## .env 최종 형태

```env
GOOGLE_SA_KEY_FILE=/Users/<사용자명>/dev/Agent/rankcheck/.secrets/gsc-sa.json
BING_API_KEY=여기에빙키
INDEXNOW_KEY=<자동생성32자>
```

이 파일은 절대 커밋하지 않는다. `.gitignore`에 `.env`가 포함돼 있다.
