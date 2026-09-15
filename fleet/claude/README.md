# 공통 Claude 지침 (함대 전역)

여기가 **정본**이다. 각 워크스페이스의 `CLAUDE.md`나 `~/.claude/.../memory/`를 직접 고치지 말고 이 폴더를 고친 뒤 동기화한다.

| 경로 | 배포 대상 |
|---|---|
| `GUIDELINES.md` | `/workspaces/*/CLAUDE.md` 안의 `FLEET:CLAUDE-GUIDELINES` 마커 블록 |
| `memory/*.md` | `~/.claude/projects/-workspaces-<name>/memory/` |
| `memory/MEMORY.md` | 위 폴더의 `MEMORY.md` 안 `FLEET:MEMORY-INDEX` 마커 블록 |

## 사용

```bash
npm run sync:claude:dry     # 무엇이 바뀌는지만 확인
npm run sync:claude         # 실제 배포

node scripts/sync-claude-guidelines.mjs --only=vpn,tipspedia
node scripts/sync-claude-guidelines.mjs --skip-memory
```

## 원칙

- **마커 블록만 교체한다.** 저장소별 기존 `CLAUDE.md` 내용과 프로젝트 고유 메모리 줄은 그대로 남는다.
- **`CLAUDE.md`는 각 저장소에서 따로 커밋해야** PC·Mac 등 다른 기기로 넘어간다. 동기화 스크립트는 파일을 쓸 뿐 커밋하지 않는다.
- **메모리는 컨테이너 홈에만 산다.** Codespace를 재빌드하면 사라지므로 `bootstrap-codespace.sh`가 부팅마다 다시 배포한다. 프로젝트 고유 메모리(마커 밖 줄)는 이때 복구되지 않으니, 오래 남겨야 할 사실은 `CLAUDE.md`나 이 폴더에 올린다.
- 프로젝트 키는 경로에서 나온다: `/workspaces/vpn` → `-workspaces-vpn`. 워크스페이스 경로가 바뀌면 메모리는 새 방으로 인식되어 안 읽힌다.
