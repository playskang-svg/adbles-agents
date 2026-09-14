#!/usr/bin/env python3
"""
OAuth 2.0 Token Generator for Personal Google Drive Backup
Run this script to obtain GDRIVE_CLIENT_ID, GDRIVE_CLIENT_SECRET, and GDRIVE_REFRESH_TOKEN.
"""

import sys
import json

try:
    from google_auth_oauthlib.flow import InstalledAppFlow
except ImportError:
    print("Installing google-auth-oauthlib...")
    import subprocess
    subprocess.check_call([sys.executable, "-m", "pip", "install", "google-auth-oauthlib"])
    from google_auth_oauthlib.flow import InstalledAppFlow

SCOPES = ['https://www.googleapis.com/auth/drive.file', 'https://www.googleapis.com/auth/drive']

def main():
    print("=" * 60)
    print("🔑 Google Drive OAuth 2.0 Refresh Token 발급 도구")
    print("=" * 60)
    print("\n1. Google Cloud Console > [사용자 인증 정보] > [사용자 인증 정보 만들기] > [OAuth 클라이언트 ID]")
    print("2. 애플리케이션 유형: '데스크톱 앱(Desktop App)' 선택")
    print("3. 생성 후 발급된 Client ID와 Client Secret을 입력해주세요.\n")

    client_id = input("Client ID: ").strip()
    client_secret = input("Client Secret: ").strip()

    if not client_id or not client_secret:
        print("❌ Client ID와 Client Secret을 모두 입력해야 합니다.")
        return

    client_config = {
        "installed": {
            "client_id": client_id,
            "client_secret": client_secret,
            "auth_uri": "https://accounts.google.com/o/oauth2/auth",
            "token_uri": "https://oauth2.googleapis.com/token",
            "redirect_uris": ["urn:ietf:wg:oauth:2.0:oob", "http://localhost"]
        }
    }

    flow = InstalledAppFlow.from_client_config(client_config, scopes=SCOPES)
    creds = flow.run_local_server(port=0, open_browser=False)

    print("\n" + "=" * 60)
    print("✅ 발급 완료! GitHub Secrets에 아래 3개 값을 등록하세요:")
    print("=" * 60)
    print(f"1. GDRIVE_CLIENT_ID     : {client_id}")
    print(f"2. GDRIVE_CLIENT_SECRET : {client_secret}")
    print(f"3. GDRIVE_REFRESH_TOKEN : {creds.refresh_token}")
    print("=" * 60)

if __name__ == "__main__":
    main()
