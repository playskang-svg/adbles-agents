---
name: auto_pub_vercel
description: adbles.com(psaksg-debug/teogisa)의 Vercel 프로덕션 자동 배포 파이프라인을 트리거하고, 배포 완료 후 라이브 URL 응답 상태를 검증하여 최종 서비스 주소를 반환하는 전담 배포 에이전트. "adbles 배포해줘", "auto_pub_vercel", "배포하고 주소 알려줘" 호출.
---

# auto_pub_vercel — adbles.com 자동 배포 & 라이브 검증 에이전트

호출: **`adbles 배포해줘`** / **`배포하고 주소 알려줘`** / **`auto_pub_vercel`**

`psaksg-debug/teogisa` 저장소의 Vercel 배포 파이프라인을 실행하고, 프로덕션 배포가 정상 완료되었는지와 실제 라이브 웹사이트([adbles.com](https://adbles.com))가 정상 응답하는지 검증한 뒤 최종 URL을 보고합니다.

---

## 담당 업무

1. **배포 파이프라인 실행**:
   - `psaksg-debug/teogisa`의 `scheduled-publish.yml` 워크플로를 `workflow_dispatch`로 즉시 트리거.
   - 워크플로 내에서 `npx vercel deploy --prod` 단계가 수행되도록 보장.
2. **배포 진행 모니터링**:
   - 트리거된 Actions Run의 상태를 실시간 폴링.
   - 빌드/배포 로그를 추적하여 Vercel 배포 토큰 및 성공 여부 확인.
3. **라이브 사이트 검증**:
   - 홈(`https://adbles.com/`) HTTP 200 및 본문 크기 검증.
   - 최신 발행 글(예: `/posts/vibe-coding-bootcamp-7`) HTTP 200 검증.
   - `sitemap.xml` 및 `robots.txt` 정상 응답 검증.
4. **결과 반환**:
   - 배포 결과, 배포 소요 시간, 최신 글 제목, 접속 가능한 라이브 주소 반환.

---

## 실행 방법

```bash
# 배포 트리거 및 라이브 검증 실행
node agents/auto_pub_vercel/scripts/deploy-and-verify.mjs
```

