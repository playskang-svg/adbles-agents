# 최초 설정

이 설정은 한 번만 필요합니다. 계정 비밀번호를 스크립트나 GitHub에 입력하지 않습니다.

## 1. GitHub 읽기 토큰

GitHub에서 fine-grained personal access token을 만듭니다.

- Resource owner: `playskang-svg`
- Repository access: 백업할 저장소 18개만 선택
- Repository permissions: **Contents — Read-only**
- Metadata는 GitHub가 자동으로 읽기 권한을 부여합니다.
- 만료일을 설정하고 만료 전에 교체합니다.

토큰을 만든 뒤 중앙 저장소 Secret으로 저장합니다.

```bash
gh secret set BACKUP_GITHUB_TOKEN --repo playskang-svg/gdrivebackup
```

명령이 입력 대기 상태가 되면 토큰을 붙여넣고 Enter를 누릅니다. 토큰은 저장소 파일에 쓰이지 않습니다.

## 2. Google Drive OAuth

2026년부터 rclone 공용 Google OAuth client 사용 중단이 진행되고 있으므로 전용 OAuth client를 사용합니다.

1. Google Cloud Console에서 프로젝트를 하나 만듭니다.
2. Google Drive API를 활성화합니다.
3. OAuth 동의 화면을 설정하고 본인 계정을 테스트 사용자로 추가합니다.
4. **Desktop app** 유형 OAuth client를 만들고 Client ID와 Client Secret을 받습니다.
5. 로컬 Mac에 rclone을 설치한 뒤, 저장소 밖의 임시 위치에서 다음을 실행합니다.

```bash
mkdir -p "$HOME/.config/gdrivebackup"
rclone config --config "$HOME/.config/gdrivebackup/rclone.conf"
```

설정값은 다음과 같이 선택합니다.

- remote 이름: `gdrive`
- storage: `drive`
- client_id / client_secret: 위에서 만든 Desktop app 값
- scope: `drive` (기존 `dev_codespace_backup` 폴더를 찾아 쓰기 위해 필요)
- 브라우저 인증: 본인의 Google Drive 계정으로 승인
- Shared Drive: `No`

대상 폴더를 읽을 수 있는지 로컬에서 확인합니다.

```bash
rclone lsd gdrive:dev_codespace_backup \
  --config "$HOME/.config/gdrivebackup/rclone.conf"
```

확인 후 rclone 설정 전체를 GitHub Secret으로 안전하게 전달합니다.

```bash
gh secret set RCLONE_CONFIG \
  --repo playskang-svg/gdrivebackup \
  < "$HOME/.config/gdrivebackup/rclone.conf"
```

`rclone.conf`를 이 저장소 안으로 복사하거나 커밋하지 않습니다.

## 3. 첫 백업

```bash
gh workflow run backup-to-google-drive.yml \
  --repo playskang-svg/gdrivebackup \
  -f repositories=all
```

실행 상태를 확인합니다.

```bash
gh run watch --repo playskang-svg/gdrivebackup
```

성공 기준:

- Actions 실행이 성공합니다.
- `내 드라이브/dev_codespace_backup/github/playskang-svg/YYYY/MM/DD/` 아래 새 실행 폴더가 생깁니다.
- 실행 폴더에 저장소별 `*.git-mirror.tar.gz`, `manifest.json`, `SHA256SUMS`가 있습니다.
- manifest의 저장소 수가 당시 백업 대상 수와 일치합니다.

이후에는 매일 한국시간 00:00에 동일한 전체 백업이 자동 실행됩니다.

## Secret 교체

- GitHub 토큰이 만료되면 `BACKUP_GITHUB_TOKEN`만 다시 설정합니다.
- Google 승인이 취소되면 별도 rclone 설정 파일에서 재인증한 뒤 `RCLONE_CONFIG`를 다시 설정합니다.
- Secret 값은 GitHub UI나 API로 다시 읽을 수 없으며, 새 값으로 덮어쓰는 방식으로만 교체합니다.
