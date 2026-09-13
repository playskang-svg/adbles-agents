# Security

## 비밀정보 금지

다음 파일과 값은 이 저장소에 커밋하지 않습니다.

- `.env`, `.env.*`, `.dev.vars*`
- Google OAuth client secret 및 refresh/access token
- GitHub personal access token
- `rclone.conf`
- 개인키 및 인증서

백업 실행에는 GitHub Actions Secrets `BACKUP_GITHUB_TOKEN`, `RCLONE_CONFIG`만 사용합니다.

## 권한 최소화

- `BACKUP_GITHUB_TOKEN`은 백업 대상 저장소에 대한 Contents Read-only로 제한합니다.
- 토큰에는 저장소 쓰기, Actions 관리, Administration 권한을 주지 않습니다.
- Google OAuth는 기존 `dev_codespace_backup` 폴더에 접근해야 하므로 Drive 범위를 사용합니다. 해당 토큰은 중앙 저장소 Secret 외부에 공유하지 않습니다.
- 워크플로는 Google Drive에서 삭제 또는 `sync`를 실행하지 않습니다.

비밀정보가 커밋되었다면 단순 파일 삭제만으로는 Git 기록에서 사라지지 않습니다. 즉시 토큰을 폐기·교체하고 기록 정리 여부를 별도로 판단합니다.
