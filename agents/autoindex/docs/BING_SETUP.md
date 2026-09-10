# Bing Webmaster API 키 발급

Bing Webmaster Tools API는 무료다. 계정만 있으면 된다.

---

## 1. Bing Webmaster 로그인

<https://www.bing.com/webmasters>

Microsoft 계정으로 로그인. 구글 계정 연동도 가능.
처음이면 사이트를 하나 추가하라는 화면이 나온다 → 일단 건너뛴다.

---

## 2. API 키 생성

1. 우측 상단 톱니바퀴 → **설정 (Settings)**
2. **API 액세스 (API Access)** 탭
3. **API 키 생성 (Generate API Key)** 클릭

긴 문자열 (예: `a1b2c3d4e5f6...`) 이 API 키다.

---

## 3. .env 에 저장

```bash
printf 'BING_API_KEY=<발급된키>\n' >> ~/dev/Agent/autoindex/.env
```

---

## 4. 할당량

| 기능 | 한도 |
|------|------|
| SubmitUrlBatch (색인 요청) | 10,000 URL/일 |
| SubmitSitemap | 제한 없음 |
| AddSite | 제한 없음 |

---

## 소유권 확인

사이트를 처음 추가하면 Bing이 소유권 확인을 요구한다.
`bing-register.mjs`가 자동으로 `BingSiteAuth.xml`을 `public/`에 생성한다.

배포 후 아래 명령으로 소유권 검증을 완료한다:

```bash
node scripts/bing-register.mjs --site 이사팁스 --verify
```
