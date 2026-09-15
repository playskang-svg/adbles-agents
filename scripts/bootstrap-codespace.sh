#!/usr/bin/env bash
# ==============================================================================
# scripts/bootstrap-codespace.sh
# Codespace 자동 복구 및 개발환경 프로비저닝 스크립트
#
# 사용법:
#   1. 공용 개발도구 및 확장 복구 (기본/postCreateCommand):
#      bash scripts/bootstrap-codespace.sh
#   2. 설치 상태 검증만 수행:
#      bash scripts/bootstrap-codespace.sh --verify
#   3. 현재 설치된 VS Code 확장을 devcontainer.json 에 동기화:
#      bash scripts/bootstrap-codespace.sh --sync-extensions
#   4. 전체 저장소 의존성까지 일괄 설치:
#      bash scripts/bootstrap-codespace.sh --all-project-deps
#   5. Codespace 재시작 후 가벼운 상태 복구:
#      bash scripts/bootstrap-codespace.sh --post-start
# ==============================================================================

set -euo pipefail

MODE="default" # default, all-deps, post-start, verify, sync-extensions

for arg in "$@"; do
  case "$arg" in
    --verify)
      MODE="verify"
      ;;
    --sync-extensions)
      MODE="sync-extensions"
      ;;
    --all-project-deps)
      MODE="all-deps"
      ;;
    --post-start)
      MODE="post-start"
      ;;
    --help|-h)
      echo "사용법: $0 [--verify | --sync-extensions | --all-project-deps | --post-start]"
      echo "  (옵션 없음)       : 공용 개발도구(시스템 패키지, CLI, 런타임, VS Code 확장) 자동 복구"
      echo "  --verify          : 설치 상태 및 버전 점검만 수행 (설치 작업 없음)"
      echo "  --sync-extensions : 현재 설치된 최신 VS Code 확장을 devcontainer 설정에 자동 저장"
      echo "  --all-project-deps: 공용 개발도구 복구 + /workspaces 내 모든 프로젝트 의존성 설치"
      echo "  --post-start      : 재시작 시 확장 및 핵심 명령만 빠르게 확인"
      exit 0
      ;;
    *)
      echo "[ERROR] 알 수 없는 옵션: $arg"
      echo "사용법: $0 [--verify | --sync-extensions | --all-project-deps | --post-start]"
      exit 1
      ;;
  esac
done

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
WORKSPACE_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
WORKSPACES_BASE="$(cd "$WORKSPACE_ROOT/.." && pwd)"

# 컬러 출력
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

log_info() {
  printf "${BLUE}▶ %s${NC}\n" "$1"
}

log_ok() {
  printf "  ${GREEN}✓ %s${NC}\n" "$1"
}

log_warn() {
  printf "  ${YELLOW}⚠ %s${NC}\n" "$1"
}

log_err() {
  printf "  ${RED}✗ %s${NC}\n" "$1"
}

# ------------------------------------------------------------------------------
# 도구 존재 및 버전 확인 헬퍼
# ------------------------------------------------------------------------------
get_tool_version() {
  local cmd="$1"
  if ! command -v "$cmd" >/dev/null 2>&1; then
    return 1
  fi
  local ver
  case "$cmd" in
    firebase)
      ver="$(firebase --version 2>/dev/null | tail -n 1 || echo "installed")"
      ;;
    gcloud)
      ver="$(gcloud --version 2>/dev/null | head -n 1 || echo "installed")"
      ;;
    *)
      ver="$("$cmd" --version 2>/dev/null | head -n 1 || echo "installed")"
      ;;
  esac
  printf "%s" "$ver"
  return 0
}

# ------------------------------------------------------------------------------
# 1. 상태 검증 모드 (--verify)
# ------------------------------------------------------------------------------
verify_environment() {
  echo "=================================================="
  echo "🔍 Codespace 개발환경 및 설치 상태 검증"
  echo "=================================================="

  local missing_count=0

  echo ""
  echo "1. 시스템 도구 & 런타임"
  echo "--------------------------------------------------"
  local sys_tools=("git" "curl" "jq" "zip" "unzip" "rg" "gh" "rclone" "python3" "pip3" "node" "npm" "pnpm" "yarn")
  for tool in "${sys_tools[@]}"; do
    local ver
    if ver=$(get_tool_version "$tool"); then
      log_ok "$(printf "%-12s: %s" "$tool" "$ver")"
    else
      log_err "$(printf "%-12s: 미설치 (NOT INSTALLED)" "$tool")"
      missing_count=$((missing_count + 1))
    fi
  done

  echo ""
  echo "2. 클라우드 & 개발 CLI (Firebase 포함)"
  echo "--------------------------------------------------"
  local cli_tools=("gcloud" "firebase" "vercel" "wrangler" "bun" "supabase")
  for tool in "${cli_tools[@]}"; do
    local ver
    if ver=$(get_tool_version "$tool"); then
      log_ok "$(printf "%-12s: %s" "$tool" "$ver")"
    else
      log_err "$(printf "%-12s: 미설치 (NOT INSTALLED)" "$tool")"
      missing_count=$((missing_count + 1))
    fi
  done

  echo ""
  echo "3. VS Code 확장 프로그램 (원격 컨테이너)"
  echo "--------------------------------------------------"
  if command -v code >/dev/null 2>&1; then
    local installed_exts
    installed_exts="$(code --list-extensions 2>/dev/null || true)"
    local target_exts=(
      "GitHub.copilot"
      "GitHub.copilot-chat"
      "anthropic.claude-code"
      "openai.chatgpt"
      "google.google-antigravity"
      "continue.continue"
      "aryanthakur.ai-code-assit"
      "dbaeumer.vscode-eslint"
      "ms-python.python"
      "ms-python.vscode-pylance"
      "ms-python.debugpy"
      "davidanson.vscode-markdownlint"
      "ms-ceintl.vscode-language-pack-ko"
      "github.codespaces"
      "github.vscode-pull-request-github"
      "github.vscode-github-actions"
      "eamodio.gitlens"
      "ritwickdey.liveserver"
      "wscats.cors-browser"
    )
    for ext in "${target_exts[@]}"; do
      if echo "$installed_exts" | grep -iq "^${ext}$"; then
        log_ok "$ext"
      else
        log_warn "$ext (미설치 또는 UI 클라이언트 전용)"
      fi
    done
  else
    log_warn "code CLI를 찾을 수 없어 VS Code 확장은 건너뜁니다."
  fi

  echo ""
  echo "=================================================="
  if [ "$missing_count" -eq 0 ]; then
    printf "${GREEN}🎉 모든 필수 공용 개발도구가 정상 설치되어 있습니다.${NC}\n"
    return 0
  else
    printf "${RED}⚠ 총 %d개의 도구가 누락되었습니다. 'bash scripts/bootstrap-codespace.sh'를 실행하세요.${NC}\n" "$missing_count"
    return 1
  fi
}

# ------------------------------------------------------------------------------
# 2. 공용 개발환경 복구
# ------------------------------------------------------------------------------
install_system_packages() {
  log_info "시스템 패키지 및 런타임 확인 중..."

  local need_apt=0
  local apt_pkgs=()

  if ! command -v git >/dev/null 2>&1; then apt_pkgs+=("git"); need_apt=1; fi
  if ! command -v curl >/dev/null 2>&1; then apt_pkgs+=("curl"); need_apt=1; fi
  if ! command -v jq >/dev/null 2>&1; then apt_pkgs+=("jq"); need_apt=1; fi
  if ! command -v zip >/dev/null 2>&1; then apt_pkgs+=("zip"); need_apt=1; fi
  if ! command -v unzip >/dev/null 2>&1; then apt_pkgs+=("unzip"); need_apt=1; fi
  if ! command -v rg >/dev/null 2>&1; then apt_pkgs+=("ripgrep"); need_apt=1; fi
  if ! command -v gh >/dev/null 2>&1; then apt_pkgs+=("gh"); need_apt=1; fi
  if ! command -v rclone >/dev/null 2>&1; then apt_pkgs+=("rclone"); need_apt=1; fi
  if ! command -v pip3 >/dev/null 2>&1; then apt_pkgs+=("python3-pip"); need_apt=1; fi
  if ! dpkg -s python3-venv >/dev/null 2>&1; then apt_pkgs+=("python3-venv"); need_apt=1; fi

  if [ "$need_apt" -eq 1 ]; then
    log_info "누락된 시스템 패키지 설치: ${apt_pkgs[*]}"
    sudo apt-get update -qq
    sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -qq "${apt_pkgs[@]}"
    log_ok "시스템 패키지 설치 완료"
  else
    log_ok "모든 시스템 패키지가 이미 설치되어 있습니다."
  fi
}

install_google_cloud_sdk() {
  log_info "Google Cloud SDK (gcloud) 확인 중..."
  if command -v gcloud >/dev/null 2>&1; then
    local ver
    ver="$(gcloud --version 2>/dev/null | head -n 1)"
    log_ok "gcloud가 이미 설치되어 있습니다. ($ver)"
    return 0
  fi

  log_info "gcloud SDK 설치 시작..."
  sudo apt-get update -qq
  sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -qq ca-certificates curl gnupg
  sudo install -d -m 0755 /usr/share/keyrings
  curl -fsSL https://packages.cloud.google.com/apt/doc/apt-key.gpg \
    | gpg --dearmor \
    | sudo tee /usr/share/keyrings/cloud.google.gpg >/dev/null

  printf '%s\n' \
    'deb [signed-by=/usr/share/keyrings/cloud.google.gpg] https://packages.cloud.google.com/apt cloud-sdk main' \
    | sudo tee /etc/apt/sources.list.d/google-cloud-sdk.list >/dev/null

  sudo apt-get update -qq
  sudo env CLOUDSDK_SKIP_PY_COMPILATION=1 DEBIAN_FRONTEND=noninteractive apt-get install -y -qq google-cloud-cli

  if command -v gcloud >/dev/null 2>&1; then
    log_ok "gcloud 설치 완료 ($(gcloud --version | head -n 1))"
  else
    log_err "gcloud 설치 검증 실패"
    return 1
  fi
}

install_npm_global_tools() {
  log_info "npm 전역 CLI 도구 확인 중 (Firebase 포함)..."

  local npm_tools=(
    "firebase:firebase-tools@15.30.0"
    "vercel:vercel@59.16.0"
    "wrangler:wrangler@4.131.1"
    "bun:bun@1.4.2"
    "supabase:supabase@2.117.0"
  )

  local to_install=()
  for item in "${npm_tools[@]}"; do
    local cmd="${item%%:*}"
    local pkg="${item##*:}"
    if command -v "$cmd" >/dev/null 2>&1; then
      local ver
      ver="$(get_tool_version "$cmd")"
      log_ok "$cmd 이미 설치됨 ($ver)"
    else
      to_install+=("$pkg")
    fi
  done

  if [ "${#to_install[@]}" -gt 0 ]; then
    log_info "누락된 npm 전역 도구 설치: ${to_install[*]}"
    sudo npm install -g "${to_install[@]}"
    for item in "${npm_tools[@]}"; do
      local cmd="${item%%:*}"
      if command -v "$cmd" >/dev/null 2>&1; then
        local ver
        ver="$(get_tool_version "$cmd")"
        log_ok "$cmd 설치 완료 ($ver)"
      else
        log_err "$cmd 설치 검증 실패"
      fi
    done
  else
    log_ok "모든 npm 전역 도구가 이미 설치되어 있습니다."
  fi
}

# ------------------------------------------------------------------------------
# 3. VS Code 확장 복구 및 동기화
# ------------------------------------------------------------------------------
install_vscode_extensions() {
  log_info "VS Code 확장 프로그램 상태 확인 및 복구..."
  if ! command -v code >/dev/null 2>&1; then
    log_warn "code CLI를 사용할 수 없습니다. devcontainer.json 자동 주입에 위임합니다."
    return 0
  fi

  local installed
  installed="$(code --list-extensions 2>/dev/null || true)"

  local target_exts=(
    "GitHub.copilot"
    "GitHub.copilot-chat"
    "anthropic.claude-code"
    "openai.chatgpt"
    "google.google-antigravity"
    "continue.continue"
    "aryanthakur.ai-code-assit"
    "dbaeumer.vscode-eslint"
    "ms-python.python"
    "ms-python.vscode-pylance"
    "ms-python.debugpy"
    "davidanson.vscode-markdownlint"
    "ms-ceintl.vscode-language-pack-ko"
    "github.codespaces"
    "github.vscode-pull-request-github"
    "github.vscode-github-actions"
    "eamodio.gitlens"
    "ritwickdey.liveserver"
    "wscats.cors-browser"
  )

  local missing=()
  for ext in "${target_exts[@]}"; do
    if ! echo "$installed" | grep -iq "^${ext}$"; then
      missing+=("$ext")
    fi
  done

  if [ "${#missing[@]}" -gt 0 ]; then
    log_info "누락된 VS Code 확장 복원 설치 중: ${missing[*]}"
    for ext in "${missing[@]}"; do
      code --install-extension "$ext" >/dev/null 2>&1 || true
    done
    log_ok "VS Code 확장 프로그램 복원 완료"
  else
    log_ok "모든 VS Code 확장이 이미 설치되어 있습니다."
  fi
}

patch_antigravity_promise_polyfill() {
  # google-antigravity 1.3.0 은 extension.js 에서 Promise.withResolvers (Node 21+)를
  # 사용하는데, 이 Codespace 컨테이너에는 Node 20 번들 VS Code 서버 빌드가 남아있는 경우가
  # 있어 그 위에서 확장 호스트가 뜨면 활성화가 즉시 예외로 실패해 "ANTIGRAVITY" 로딩
  # 화면에서 영구히 멈춘다. 마켓플레이스 쪽 수정 전까지는 로컬 폴리필로 막는다.
  local ext_dir
  ext_dir="$(find "$HOME/.vscode-remote/extensions" "$HOME/.vscode-server/extensions" \
    -maxdepth 1 -iname "google.google-antigravity-*" -type d 2>/dev/null | head -n 1)"

  if [ -z "$ext_dir" ] || [ ! -f "$ext_dir/extension.js" ]; then
    return 0
  fi

  local target="$ext_dir/extension.js"
  if grep -q "ANTIGRAVITY_NODE20_COMPAT_POLYFILL" "$target" 2>/dev/null; then
    return 0
  fi

  log_info "google-antigravity: Promise.withResolvers 폴리필 적용 중 (구버전 Node 확장호스트 대응)..."
  local tmp
  tmp="$(mktemp)"
  {
    cat <<'POLYFILL_EOF'
/* ANTIGRAVITY_NODE20_COMPAT_POLYFILL */
if (typeof Promise.withResolvers !== "function") {
  Promise.withResolvers = function () {
    let resolve, reject;
    const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
    return { promise, resolve, reject };
  };
}
POLYFILL_EOF
    cat "$target"
  } > "$tmp" && mv "$tmp" "$target"
  log_ok "google-antigravity 폴리필 적용 완료"
}

sync_extensions_to_config() {
  log_info "현재 설치된 VS Code 확장을 devcontainer.json 설정에 자동 동기화..."
  if ! command -v code >/dev/null 2>&1; then
    log_err "code CLI를 찾을 수 없어 확장을 동기화할 수 없습니다."
    return 1
  fi

  python3 - <<'EOF'
import json, subprocess, os

# 1. code --list-extensions 결과 읽기
res = subprocess.run(["code", "--list-extensions"], capture_output=True, text=True)
installed = [line.strip() for line in res.stdout.splitlines() if line.strip() and not line.startswith("Codespaces:")]

# UI 확장은 수동 병합 유지
ui_extensions = ["vscodevim.vim", "techer.open-in-browser"]
all_exts = sorted(list(set(installed + ui_extensions)), key=lambda s: s.lower())

devcontainer_path = "/workspaces/adbles-agents/.devcontainer/devcontainer.json"
if os.path.exists(devcontainer_path):
    with open(devcontainer_path, "r", encoding="utf-8") as f:
        data = json.load(f)
    
    if "customizations" not in data:
        data["customizations"] = {}
    if "vscode" not in data["customizations"]:
        data["customizations"]["vscode"] = {}
    
    data["customizations"]["vscode"]["extensions"] = all_exts
    
    with open(devcontainer_path, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2, ensure_ascii=False)
        f.write("\n")
    print(f"  ✓ {devcontainer_path} 에 {len(all_exts)}개 확장 동기화 완료")

# 2. docs/vscode-extensions.txt 업데이트
txt_path = "/workspaces/adbles-agents/docs/vscode-extensions.txt"
with open(txt_path, "w", encoding="utf-8") as f:
    for ext in all_exts:
        f.write(f"{ext}\n")
print(f"  ✓ {txt_path} 업데이트 완료")
EOF
  log_ok "최신 확장 프로그램 목록이 영구 설정에 저장되었습니다."
}

# ------------------------------------------------------------------------------
# 4. 전체 프로젝트 의존성 설치 모드 (--all-project-deps)
# ------------------------------------------------------------------------------
install_project_dependencies() {
  echo ""
  echo "=================================================="
  echo "📦 전체 저장소 의존성 설치 (--all-project-deps)"
  echo "=================================================="

  if [ ! -d "$WORKSPACES_BASE" ]; then
    log_warn "작업영역 경로($WORKSPACES_BASE)를 찾을 수 없습니다."
    return 1
  fi

  for repo_dir in "$WORKSPACES_BASE"/*; do
    if [ ! -d "$repo_dir" ]; then
      continue
    fi
    local repo_name
    repo_name="$(basename "$repo_dir")"
    if [[ "$repo_name" == .* ]]; then
      continue
    fi

    log_info "프로젝트 확인: $repo_name ($repo_dir)"

    # 1. Bun 프로젝트 (bun.lock 존재 시)
    if [ -f "$repo_dir/bun.lock" ] || [ -f "$repo_dir/bun.lockb" ]; then
      echo "  [Bun] bun install --frozen-lockfile 실행..."
      (cd "$repo_dir" && bun install --frozen-lockfile) || log_warn "$repo_name: bun install 중 경고 발생"
    elif [ -f "$repo_dir/pnpm-lock.yaml" ]; then
      echo "  [pnpm] pnpm install --frozen-lockfile 실행..."
      (cd "$repo_dir" && pnpm install --frozen-lockfile) || log_warn "$repo_name: pnpm install 중 경고 발생"
    elif [ -f "$repo_dir/yarn.lock" ]; then
      echo "  [Yarn] yarn install --frozen-lockfile 실행..."
      (cd "$repo_dir" && yarn install --frozen-lockfile) || log_warn "$repo_name: yarn install 중 경고 발생"
    # 2. Node.js 프로젝트 (package-lock.json 존재 시)
    elif [ -f "$repo_dir/package-lock.json" ]; then
      echo "  [npm] npm ci 실행..."
      (cd "$repo_dir" && npm ci) || log_warn "$repo_name: npm ci 중 경고 발생"
    elif [ -f "$repo_dir/package.json" ]; then
      echo "  [npm] lockfile 없음, npm install --no-package-lock 실행..."
      (cd "$repo_dir" && npm install --no-package-lock) || log_warn "$repo_name: npm install 중 경고 발생"
    fi

    # 하위 디렉터리 내 독립 패키지
    for sub_pkg in "$repo_dir"/*/package.json; do
      if [ -f "$sub_pkg" ]; then
        local sub_dir
        sub_dir="$(dirname "$sub_pkg")"
        if [[ "$sub_dir" != *"node_modules"* ]]; then
          echo "  [npm sub] $(basename "$sub_dir") 의존성 설치..."
          if [ -f "$sub_dir/package-lock.json" ]; then
            (cd "$sub_dir" && npm ci) || log_warn "$sub_dir: npm ci 중 경고 발생"
          else
            (cd "$sub_dir" && npm install --no-package-lock) || log_warn "$sub_dir: npm install 중 경고 발생"
          fi
        fi
      fi
    done

    # 3. Python 프로젝트 (requirements.txt 존재 시)
    if [ -f "$repo_dir/requirements.txt" ]; then
      echo "  [Python] requirements.txt 감지, 가상환경 및 패키지 설치..."
      local venv_dir="$repo_dir/.venv"
      if [ ! -d "$venv_dir" ]; then
        python3 -m venv "$venv_dir"
      fi
      ("$venv_dir/bin/pip" install --quiet -r "$repo_dir/requirements.txt") || log_warn "$repo_name: pip install 중 경고 발생"
      log_ok "$repo_name Python 의존성 설치 완료 (.venv)"
    fi
  done
}

# ------------------------------------------------------------------------------
# 5. Codespace 재시작 복구
# ------------------------------------------------------------------------------
sync_claude_guidelines() {
  # 공통 Claude 지침을 각 워크스페이스 CLAUDE.md와 프로젝트 메모리에 배포한다.
  # 메모리는 컨테이너 홈에만 있어 재빌드 시 사라지므로 부팅마다 다시 깐다.
  local script="/workspaces/adbles-agents/scripts/sync-claude-guidelines.mjs"
  if [ ! -f "$script" ]; then
    log_warn "Claude 지침 동기화 스크립트를 찾지 못했습니다: $script"
    return 0
  fi
  echo ""
  echo "🧠 Claude 공통 지침·메모리 배포"
  node "$script" || log_warn "Claude 지침 동기화에 실패했습니다"
}

restore_after_restart() {
  echo "=================================================="
  echo "🔄 Codespace 재시작 상태 복구"
  echo "=================================================="

  # 컨테이너 재시작에는 설치를 반복하지 않는다. 확장이 누락된 경우에만 복구하고,
  # 재빌드 시에는 postCreateCommand가 전체 도구와 lockfile 의존성을 다시 설치한다.
  install_vscode_extensions

  if [ -n "${CODESPACES:-}" ]; then
    log_ok "Codespaces 환경 주입 확인"
  else
    log_warn "Codespaces 환경 변수를 찾지 못했습니다. 로컬 컨테이너일 수 있습니다."
  fi

  sync_claude_guidelines

  log_ok "재시작 복구 완료"
}

# ------------------------------------------------------------------------------
# 메인 실행 흐름
# ------------------------------------------------------------------------------
main() {
  if [ "$MODE" = "verify" ]; then
    verify_environment
    exit $?
  fi

  if [ "$MODE" = "sync-extensions" ]; then
    sync_extensions_to_config
    exit $?
  fi

  if [ "$MODE" = "post-start" ]; then
    restore_after_restart
    exit $?
  fi

  echo "=================================================="
  echo "🚀 Codespace 개발도구 자동 복구 시작"
  echo "모드: $MODE"
  echo "=================================================="

  install_system_packages
  install_google_cloud_sdk
  install_npm_global_tools
  install_vscode_extensions

  if [ "$MODE" = "all-deps" ]; then
    install_project_dependencies
  fi

  sync_claude_guidelines

  echo ""
  verify_environment
}

main "$@"
