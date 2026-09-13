# gdrivebackup

`playskang-svg` 계정의 GitHub 저장소를 요청할 때 Google Drive로 보관하는 중앙 백업 저장소입니다.

## 백업 위치

```text
Google Drive
└── 내 드라이브
    └── dev_codespace_backup
        └── github
            └── playskang-svg
                └── YYYY/MM/DD/run-<GitHub Actions run ID>-<attempt>
```

rclone 경로는 `gdrive:dev_codespace_backup/github/playskang-svg/...`입니다. `내 드라이브`는 Google Drive 화면에 표시되는 구분이므로 rclone 경로에 넣지 않습니다.

매일 한국시간 00:00에 전체 저장소를 자동 백업하며, 필요할 때 Actions 화면이나 `gh workflow run`으로 즉시 실행할 수도 있습니다.

## 백업 범위

- 소유자가 `playskang-svg`인 저장소를 실행 시점에 자동 조회합니다.
- 중앙 저장소 `gdrivebackup` 자체는 제외합니다.
- Git의 전체 커밋 기록, 브랜치, 태그, 기타 ref를 bare mirror로 보관합니다.
- Git LFS를 사용하는 저장소는 LFS 객체도 함께 내려받습니다.
- 각 압축 파일의 SHA-256과 실행 manifest를 함께 저장합니다.
- 로컬에만 있는 `.env`는 GitHub에 존재하지 않으므로 백업되지 않습니다.
- Git 기록에서 `.env`, `.env.*`, `.dev.vars*`가 발견된 저장소는 압축·업로드하지 않고 안전 차단 목록에 기록합니다. `.env.example`, `.env.sample`, `.env.template`은 허용합니다.

GitHub Issues, Pull Requests, Actions 실행 기록, Packages, Codespaces 자체는 이 소스 백업의 범위에 포함되지 않습니다.

Codespace에만 있는 미커밋·미푸시 파일은 GitHub Actions에서 읽을 수 없습니다. 작업을 마칠 때 각 저장소를 commit·push하면 다음 자정 백업에 최신 코드가 포함됩니다.

## 사용 방법

초기 설정은 [설정 안내](docs/SETUP.md)를 한 번만 완료합니다. 이후 GitHub 저장소의 **Actions → GitHub to Google Drive backup → Run workflow**에서 실행합니다.

ADBLES-ALL Codespace나 로컬 터미널에서는 다음처럼 요청할 수 있습니다.

```bash
gh workflow run backup-to-google-drive.yml \
  --repo playskang-svg/gdrivebackup \
  -f repositories=all
```

특정 저장소만 백업하려면 쉼표로 구분합니다.

```bash
gh workflow run backup-to-google-drive.yml \
  --repo playskang-svg/gdrivebackup \
  -f repositories=repo-one,repo-two
```

## 복구

Google Drive에서 원하는 실행 폴더를 내려받고 체크섬을 확인한 뒤 압축을 풉니다.

```bash
cd downloaded-run-directory
shasum -a 256 -c SHA256SUMS
tar -xzf repository-name.git-mirror.tar.gz
git clone repository-name.git restored-repository
```

새 빈 GitHub 저장소에 전체 기록을 되돌릴 때는 압축을 푼 mirror에서 `git push --mirror`를 사용합니다. 대상 저장소의 refs를 바꾸는 작업이므로 복구 시점에 대상을 다시 확인해야 합니다.

## 보안 원칙

- Google 계정 비밀번호는 사용하지도 저장하지도 않습니다.
- Google OAuth 설정과 토큰은 `RCLONE_CONFIG` GitHub Secret에만 둡니다.
- 다른 비공개 저장소를 읽는 토큰은 `BACKUP_GITHUB_TOKEN` GitHub Secret에만 둡니다.
- workflow 권한은 현재 중앙 저장소에 대해 `contents: read`로 제한합니다.
- 백업은 기존 Drive 파일을 삭제하거나 동기화하지 않고 새 실행 폴더에만 복사합니다.
