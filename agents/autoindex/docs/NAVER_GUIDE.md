# 네이버 서치어드바이저 등록 가이드

네이버에는 공개 색인 요청 API가 없다.
브라우저에서 직접 등록해야 한다. `naver-guide.mjs`가 브라우저를 열고 이 가이드를 터미널에 출력한다.

---

## 전체 흐름

```
robots.txt 확인 → 사이트 등록 → 소유권 확인 → sitemap 제출 → 수집 요청
```

---

## 1단계: robots.txt 확인

`naver-guide.mjs`가 자동으로 생성한다.
없으면 수동으로:

```
User-agent: *
Allow: /

Sitemap: https://<도메인>/sitemap.xml
```

`public/robots.txt`에 저장하고 배포한다.

---

## 2단계: 사이트 추가

<https://searchadvisor.naver.com/console/board>

1. **사이트 추가** 버튼
2. URL 입력: `https://<도메인>/`
3. **확인**

---

## 3단계: 소유권 확인

방법 3가지 중 **HTML 파일** 방식이 가장 간단하다:

1. 서치어드바이저 → 소유권 확인 → **HTML 파일** 탭
2. `naverXXXXXXXX.html` 다운로드
3. `public/` 에 복사:
   ```bash
   cp ~/Downloads/naverXXXXXXXX.html /Users/sgk/dev/<프로젝트>/public/
   ```
4. 배포
5. 서치어드바이저 → **소유확인** 클릭

---

## 4단계: sitemap.xml 제출

사이트 관리 → 요청 → **사이트맵 제출**

```
https://<도메인>/sitemap.xml
```

---

## 5단계: RSS 제출 (선택)

사이트 관리 → 요청 → **RSS 제출**

```
https://<도메인>/rss.xml
```

---

## 6단계: 수집 요청

사이트 관리 → 요청 → **웹 페이지 수집**

홈 URL부터:
```
https://<도메인>/
```

중요 페이지를 하루 200개씩 제출할 수 있다.

---

## 색인 현황 확인

등록 후 실제 색인은 `rankcheck`로 확인한다:

```bash
cd ~/dev/Agent/rankcheck
node scripts/rank.mjs index --site <약칭>
```

네이버 색인에는 보통 1~2주 걸린다.
