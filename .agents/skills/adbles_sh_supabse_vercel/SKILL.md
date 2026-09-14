---
name: adbles_sh_supabse_vercel
description: "Vercel 배포 스킬 (서희 계정 전용). 'adbles_sh', '애드블스서희계정 배포 태워' 호출 시 사용. GitHub 원격 환경의 Vercel Token을 사용하여 자동 배포 파이프라인을 실행합니다."
---

# `adbles_sh_supabse_vercel` 배포 스킬

## 💡 개요
이 스킬은 애드블스 서희계정(adbles_sh)의 Supabase + Vercel 연동 배포 환경에서 최신 소스코드를 GitHub Actions 기반의 프로덕션 파이프라인을 통해 즉시 Vercel 서버에 배포하는 전담 워크플로입니다.
Codespaces 로컬 환경에서 Vercel 인증 에러(`No existing credentials found`)가 발생하더라도, GitHub 환경의 저장소 Secrets(`VERCEL_TOKEN`)를 활용해 무중단 배포를 달성합니다.

## 🎯 트리거 (언제 사용하는가?)
사용자가 다음과 같이 지시할 때 **반드시** 이 스킬을 호출(실행)합니다.
- `"adbles_sh 배포해줘"`
- `"애드블스서희계정 배포 태워"`
- `"adbles_sh_supabse_vercel"`
- Vercel 자동 배포 파이프라인 실행이 필요할 때

## 🛠 실행 방법 (명령어)

이 스킬은 `deploy.mjs` 스크립트를 사용하여 GitHub 원격의 배포 워크플로를 트리거하거나 코드베이스 푸시 및 배포 상태를 관리합니다.

**실행 명령어:**
```bash
node /workspaces/adbles-agents/agents/adbles_sh_supabse_vercel/scripts/deploy.mjs
```

### 동작 원리 및 확장성
1. **GitHub 연동**: 로컬에서 변경된 코드를 푸시합니다 (이 스킬은 푸시 후 실행되는 것이 권장됩니다).
2. **동일 구조 복제 지원**: `deploy.mjs`는 현재 디렉토리의 git upstream 저장소를 동적으로 파악하여, 하드코딩된 특정 저장소가 아닌 **어떤 클론/복제 사이트에서든 동일하게 배포 워크플로를 트리거**할 수 있게 설계되었습니다.
3. **Secret 독립성**: 로컬 Codespace에 토큰을 저장할 필요 없이 `gh workflow run` 방식으로 위임하여 보안과 확장성을 모두 만족합니다.

