# 📦 Google Drive 자동 백업 설정 가이드

본 저장소의 모든 소스코드를 지정된 Google Drive 폴더로 **하루 3번(UTC 00:00, 08:00, 16:00 / KST 09:00, 17:00, 익일 01:00)** 정기 백업하는 시스템 설정 문서입니다.

- **대상 Google Drive 폴더**: [Google Drive 백업 폴더](https://drive.google.com/drive/folders/1gCKxmsKwmZkoDBuowwjAN-NUyVJMvAJr)
- **대상 폴더 ID**: `1gCKxmsKwmZkoDBuowwjAN-NUyVJMvAJr`

---

## 1. Google Cloud 서비스 계정(Service Account) 생성 및 키 발급

1. [Google Cloud Console](https://console.cloud.google.com/)에 접속합니다.
2. 새 프로젝트 생성 또는 기존 프로젝트를 선택합니다.
3. **API 및 서비스** > **라이브러리**로 이동하여 **`Google Drive API`**를 검색하고 **사용(Enable)**을 클릭합니다.
4. **IAM 및 관리자** > **서비스 계정(Service Accounts)** 메뉴로 이동합니다.
5. **[서비스 계정 만들기]**를 클릭합니다.
   - 이름: `gdrive-backup-bot` (자유롭게 입력)
   - 역할: 기본(선택사항)으로 두고 생성 완료
6. 생성된 서비스 계정의 이메일 주소(예: `gdrive-backup-bot@xxx.iam.gserviceaccount.com`)를 복사합니다.
7. 해당 서비스 계정을 클릭하고 **[키(Keys)]** 탭 > **[키 추가]** > **[새 키 만들기]** > **JSON** 선택 후 다운로드합니다.

---

## 2. Google Drive 대상 폴더에 서비스 계정 권한 부여

1. [Google Drive 백업 폴더](https://drive.google.com/drive/folders/1gCKxmsKwmZkoDBuowwjAN-NUyVJMvAJr)를 엽니다.
2. 폴더 우클릭 > **공유(Share)**를 클릭합니다.
3. 위 1단계에서 복사한 **서비스 계정 이메일 주소**(`xxx@xxx.iam.gserviceaccount.com`)를 입력합니다.
4. 권한을 **'편집자(Editor)'**로 지정하고 공유합니다.

---

## 3. GitHub Repository Secret 등록

1. GitHub 저장소 페이지의 **Settings** > **Secrets and variables** > **Actions** 메뉴로 이동합니다.
2. **[New repository secret]** 버튼을 클릭합니다.
3. 아래 정보를 입력합니다:
   - **Name**: `GDRIVE_SA_KEY`
   - **Secret**: 1단계에서 다운로드받은 **JSON 파일의 내용 전체**를 그대로 붙여넣습니다.
4. **[Add secret]**을 클릭하여 저장합니다.

---

## 4. 백업 수동 실행 및 테스트

- **GitHub Actions에서 즉시 실행**:
  1. 저장소의 **Actions** 탭으로 이동
  2. 좌측 목록에서 **`gdrive-backup`** 선택
  3. **[Run workflow]** 버튼 클릭
- **Codespace / 로컬 터미널에서 실행**:
  ```bash
  export GDRIVE_SA_KEY="/path/to/your-service-account-key.json" # 또는 JSON 문자열
  ./scripts/backup-gdrive.sh
  ```

