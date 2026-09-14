---
name: auto_pub_vercel
description: adbles.com(psaksg-debug/teogisa)의 Vercel 프로덕션 자동 배포 파이프라인을 트리거하고, 배포 완료 후 라이브 URL 응답 상태를 검증하여 최종 서비스 주소를 반환하는 전담 배포 에이전트. "adbles 배포해줘", "auto_pub_vercel", "배포하고 주소 알려줘" 호출.
---

# auto_pub_vercel — adbles.com 자동 배포 & 라이브 검증 에이전트

호출: **`adbles 배포해줘`** / **`배포하고 주소 알려줘`** / **`auto_pub_vercel`**

`psaksg-debug/teogisa` 저장소의 Vercel 배포 파이프라인을 실행하고, 프로덕션 배포가 정상 완료되었는지와 실제 라이브 웹사이트([adbles.com](https://adbles.com))가 정상 응답하는지 검증한 뒤 최종 URL을 보고합니다.

---

## 실행 방법

```bash
node agents/auto_pub_vercel/scripts/deploy-and-verify.mjs
```

