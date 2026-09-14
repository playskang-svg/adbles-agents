#!/usr/bin/env python3
"""
OAuth 2.0 Token Generator for Personal Google Drive Backup
Run this script to obtain GDRIVE_CLIENT_ID, GDRIVE_CLIENT_SECRET, and GDRIVE_REFRESH_TOKEN.
"""

import os
import sys
import json
import argparse
import urllib.parse
import requests

try:
    from google_auth_oauthlib.flow import InstalledAppFlow
except ImportError:
    print("Installing google-auth-oauthlib...")
    import subprocess
    subprocess.check_call([sys.executable, "-m", "pip", "install", "--break-system-packages", "google-auth-oauthlib"])
    from google_auth_oauthlib.flow import InstalledAppFlow

SCOPES = ['https://www.googleapis.com/auth/drive.file', 'https://www.googleapis.com/auth/drive']

def main():
    parser = argparse.ArgumentParser(description="Google Drive OAuth 2.0 Token Generator")
    parser.add_argument("--client-id", help="OAuth Client ID")
    parser.add_argument("--client-secret", help="OAuth Client Secret")
    args = parser.parse_args()

    client_id = args.client_id or os.environ.get("GDRIVE_CLIENT_ID")
    client_secret = args.client_secret or os.environ.get("GDRIVE_CLIENT_SECRET")

    print("=" * 60)
    print("🔑 Google Drive OAuth 2.0 Refresh Token 발급 도구")
    print("=" * 60)

    if not client_id:
        client_id = input("1. Client ID를 붙여넣고 엔터를 치세요: ").strip()
    if not client_secret:
        client_secret = input("2. Client Secret을 붙여넣고 엔터를 치세요: ").strip()

    if not client_id or not client_secret:
        print("❌ Client ID와 Client Secret을 모두 입력해야 합니다.")
        return

    redirect_uri = "http://localhost:8080"
    params = {
        "client_id": client_id,
        "redirect_uri": redirect_uri,
        "response_type": "code",
        "scope": " ".join(SCOPES),
        "access_type": "offline",
        "prompt": "consent"
    }
    auth_url = "https://accounts.google.com/o/oauth2/auth?" + urllib.parse.urlencode(params)

    print("\n" + "=" * 60)
    print("👉 아래 URL 링크를 복사하여 새 탭 브라우저에서 열어주세요:")
    print("=" * 60)
    print(auth_url)
    print("=" * 60)
    print("\n구글 로그인 및 권한 허용 후, 브라우저 주소창의 전체 URL(또는 code=... 값)을")
    print("아래에 붙여넣고 엔터를 쳐주세요.\n")

    code_input = input("주소창 URL 또는 인증코드 붙여넣기: ").strip()

    code = code_input
    if "code=" in code_input:
        parsed = urllib.parse.urlparse(code_input)
        query = urllib.parse.parse_qs(parsed.query)
        code = query.get("code", [code_input])[0]

    # Exchange authorization code for tokens
    token_url = "https://oauth2.googleapis.com/token"
    data = {
        "code": code,
        "client_id": client_id,
        "client_secret": client_secret,
        "redirect_uri": redirect_uri,
        "grant_type": "authorization_code"
    }

    resp = requests.post(token_url, data=data)
    if resp.status_code != 200:
        print(f"\n❌ 토큰 교환 실패: {resp.text}")
        return

    tokens = resp.json()
    refresh_token = tokens.get("refresh_token")
    if not refresh_token:
        print(f"\n⚠️ Refresh Token을 받지 못했습니다. 응답: {tokens}")
        return

    print("\n" + "=" * 60)
    print("🎉 발급 완료! GitHub Secrets에 아래 3개 값을 등록하세요:")
    print("=" * 60)
    print(f"GDRIVE_CLIENT_ID     : {client_id}")
    print(f"GDRIVE_CLIENT_SECRET : {client_secret}")
    print(f"GDRIVE_REFRESH_TOKEN : {refresh_token}")
    print("=" * 60)

if __name__ == "__main__":
    main()
