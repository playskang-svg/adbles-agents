# Codespace 자동 복구 및 개발환경 가이드 (CODESPACE_RECOVERY)

이 문서는 GitHub Codespace가 리빌드(Rebuild)되거나 새 인스턴스로 재생성될 때, VS Code 확장 프로그램과 개발도구 체계가 자동으로 100% 복구되도록 구성된 아키텍처와 사용법을 설명합니다.

---

## 1. 아키텍처 개요

```
[Codespace Rebuild]
       │
       ▼
1. Dev Container 기동
   ├── 베이스 이미지: mcr.microsoft.com/devcontainers/javascript-node:24
   ├── Features: ghcr.io/devcontainers/features/github-cli:1 (GitHub CLI 자동 프로비저닝)
   └── VS Code 확장: 21개 확장 자동 주입 (customizations.vscode.extensions)
       │
       ▼
2. 컨테이너 생성 후 자동 실행 (postCreateCommand)
   └── bash scripts/bootstrap-codespace.sh
       ├── 시스템 패키지 복구: git, curl, jq, zip, unzip, ripgrep(rg), gh, rclone, python3-pip, python3-venv
       ├── 클라우드 SDK 복구: Google Cloud SDK (gcloud)
       ├── npm 글로벌 CLI 복구: firebase-tools(Firebase CLI), vercel, wrangler, bun, supabase
       ├── VS Code 확장 누락분 2차 직접 복원: code --install-extension
       └── 상태 자가 검증: 전체 도구 버전 및 정상 작동 여부 리포트
```

---

## 2. 관리 대상 도구 및 확장 프로그램 목록

### 2.1 VS Code 확장 프로그램 (21개)

`.devcontainer/devcontainer.json`의 `customizations.vscode.extensions`와 `docs/vscode-extensions.txt`에 동기화되어 리빌드 시 자동 설치됩니다.

| 분류 | 확장 ID | 용도 | 동작 위치 |
| :--- | :--- | :--- | :--- |
| **AI 코딩** | `github.copilot` | GitHub Copilot 인라인 자동완성 | 컨테이너 |
| | `github.copilot-chat` | GitHub Copilot 대화형 코딩 도우미 | 컨테이너 |
| | `anthropic.claude-code` | Anthropic Claude Code AI 에이전트 | 컨테이너 |
| | `openai.chatgpt` | OpenAI ChatGPT 통합 에디터 | 컨테이너 |
| | `google.google-antigravity` | Google Antigravity 에이전틱 코딩 지원 | 컨테이너 |
| | `continue.continue` | 오픈소스 인공지능 코드 보조 | 컨테이너 |
| | `aryanthakur.ai-code-assit` | AI 코드 보조 도구 | 컨테이너 |
| **언어 & 린트** | `dbaeumer.vscode-eslint` | JavaScript/TypeScript/Next.js ESLint 검사 | 컨테이너 |
| | `ms-python.python` | Python 언어 개발 지원 | 컨테이너 |
| | `ms-python.vscode-pylance` | Python 고성능 타입 및 코드 분석 (Pylance) | 컨테이너 |
| | `ms-python.debugpy` | Python 원격 디버깅 | 컨테이너 |
| | `davidanson.vscode-markdownlint` | 마크다운 문서 및 프롬프트 문법 검사 | 컨테이너 |
| | `ms-ceintl.vscode-language-pack-ko` | VS Code 한국어 언어팩 | 컨테이너 |
| **Git & GitHub** | `github.codespaces` | Codespace 세션 및 포트포워딩 관리 | 컨테이너 |
| | `github.vscode-pull-request-github` | GitHub 풀 리퀘스트 및 이슈 관리 | 컨테이너 |
| | `github.vscode-github-actions` | GitHub Actions 워크플로 관리/모니터링 | 컨테이너 |
| | `eamodio.gitlens` | Git 변경 이력 및 브랜치 시각화 | 컨테이너 |
| **에디터 & 프리뷰**| `ritwickdey.liveserver` | HTML/정적 웹 실시간 라이브 서버 | 컨테이너 |
| | `wscats.cors-browser` | 브라우저 내장 CORS 테스트 및 웹 뷰 | 컨테이너 |
| | `vscodevim.vim` | Vim 키바인딩 | 로컬 클라이언트 |
| | `techer.open-in-browser` | 브라우저에서 HTML 바로 열기 | 로컬 클라이언트 |

> **참고**: `vscodevim.vim` 및 `techer.open-in-browser`는 브라우저/로컬 클라이언트 전용(UI Extension) 확장으로, 원격 리눅스 데몬 CLI에서는 실행되지 않으나 `devcontainer.json` 설정에 따라 Codespace 웹 또는 로컬 VS Code 접속 시 자동으로 활성화됩니다.

---

### 2.2 시스템 도구 & 런타임

| 도구 | 버전 | 관리 방식 | 용도 |
| :--- | :--- | :--- | :--- |
| `node` | v24.x | Dev Container 베이스 이미지 | 주 런타임 환경 |
| `npm` | 11.x | 베이스 이미지 기본 포함 | 패키지 관리자 |
| `pnpm` | 12.x | 베이스 이미지 기본 포함 | 고속 패키지 매니저 |
| `yarn` | 1.x | 베이스 이미지 기본 포함 | 패키지 매니저 |
| `python3` | 3.13.x | 베이스 이미지 기본 포함 | Python 스크립트 실행 |
| `pip3` | 25.x | apt (`python3-pip`) | Python 패키지 설치 |
| `python3-venv` | 3.13.x | apt (`python3-venv`) | 프로젝트별 가상환경 격리 |
| `git` | 2.55.x | apt 기본 포함 | 소스 버전 관리 |
| `curl` | 8.x | apt 기본 포함 | HTTP 클라이언트 |
| `jq` | 1.7.x | apt (`jq`) | JSON 파싱 및 데이터 조작 |
| `zip` / `unzip` | 최신 | apt (`zip`, `unzip`) | 저장소 압축 및 백업 |
| `ripgrep` (`rg`) | 14.x | apt (`ripgrep`) | 초고속 코드베이스 텍스트 검색 |
| `gh` | 2.x | Dev Container Feature & apt | GitHub CLI, 리포지토리/PR 관리 |
| `rclone` | 1.60.x | apt (`rclone`) | Google Drive 등 클라우드 백업 전송 |

---

### 2.3 클라우드 & 배포 CLI 도구

프로젝트 소스 코드와 워크플로에서 실질적으로 호출하는 핵심 배포 도구입니다.

| CLI | 버전 | 설치 방식 | 근거 및 사용 위치 |
| :--- | :--- | :--- | :--- |
| `gcloud` | 584.x | apt (Google Cloud SDK 저장소) | GCP 리소스 관리 및 배포 |
| `firebase` | 15.x | npm 전역 (`firebase-tools`) | Firebase CLI (프로젝트 배포 및 함수 관리) |
| `vercel` | 59.x | npm 전역 (`vercel`) | `agents/auto_pub_vercel` 및 teogisa 배포 |
| `wrangler` | 4.x | npm 전역 (`wrangler`) | `isatipsadbles`, `teogisa` Cloudflare 배포 |
| `bun` | 1.4.x | npm 전역 (`bun`) | `gajun-onesearch` (bun.lock 프로젝트) |
| `supabase` | 2.x | npm 전역 (`supabase`) | Supabase 로컬 개발 및 마이그레이션 CLI |

---

## 3. 복구 및 검증 스크립트 사용법

모든 복구 로직은 [`scripts/bootstrap-codespace.sh`](file:///workspaces/adbles-agents/scripts/bootstrap-codespace.sh)에 멱등성(Idempotency)을 갖추어 구현되어 있습니다. 여러 번 실행해도 중복 설치가 일어나지 않으며, 이미 설치된 도구는 버전을 확인 후 건너뜁니다.

### 3.1 공용 개발환경 복구 (기본 실행)

새로운 터미널이나 수동 복구가 필요할 때 실행합니다. (시스템 도구 + 클라우드 CLI + VS Code 확장 2차 보장)

```bash
bash scripts/bootstrap-codespace.sh
```

### 3.2 설치 상태만 점검 (--verify)

설치를 진행하지 않고 현재 컨테이너에 필요한 모든 시스템 도구, 클라우드 CLI, VS Code 확장이 정상 설치되었는지 상태표만 확인합니다.

```bash
bash scripts/bootstrap-codespace.sh --verify
```

### 3.3 현재 설치된 확장 프로그램을 영구 설정에 자동 저장 (--sync-extensions)

개발 중 VS Code 마켓플레이스에서 새로운 확장을 추가한 경우, 다음 리빌드 때도 자동으로 유지되도록 현재 확장을 `.devcontainer/devcontainer.json`과 `docs/vscode-extensions.txt`에 즉시 반영합니다.

```bash
bash scripts/bootstrap-codespace.sh --sync-extensions
```

### 3.4 전체 프로젝트 의존성 일괄 설치 (--all-project-deps)

공용 도구 복구뿐만 아니라, `/workspaces`에 존재하는 12개 프로젝트의 의존성을 일괄 설치합니다:
- `package-lock.json` 프로젝트: `npm ci`
- `bun.lock` 프로젝트 (`gajun-onesearch`): `bun install`
- `requirements.txt` 프로젝트 (`blogger-auto-post`): `.venv` 생성 및 `pip install`

```bash
bash scripts/bootstrap-codespace.sh --all-project-deps
```

---

## 4. 보안 및 형상 관리 수칙

1. **비밀 자격증명 절대 커밋 금지**:
   - `.env`, `.env.*`, `.dev.vars`, 서비스 계정 키(`gsc-sa.json`), 토큰, 인증서는 Git 변경사항에 절대 포함되지 않도록 `.gitignore`로 보호됩니다.
2. **바이너리 및 캐시 제외**:
   - `node_modules/`, `.next/`, `dist/`, `build/`, `.venv/` 등의 산출물은 Git에 포함하지 않으며, bootstrap 스크립트와 lock 파일을 통해서만 재현합니다.
3. **무분별한 도구 추가 지양**:
   - 실제 프로젝트 소스 코드 및 워크플로에서 사용되는 도구만을 대상으로 관리합니다.
