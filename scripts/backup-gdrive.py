#!/usr/bin/env python3
"""
Google Drive Backup Script for adbles-agents
- Archives repository files (excluding git metadata, node_modules, build caches).
- Uploads the archive to the specified Google Drive folder.
- Retains the most recent N backups and cleans up older ones.
"""

import os
import sys
import json
import tarfile
import datetime
from pathlib import Path

# Google API libraries
try:
    from google.oauth2 import service_account
    from googleapiclient.discovery import build
    from googleapiclient.http import MediaFileUpload
except ImportError:
    print("Error: Missing required Python packages. Run: pip install google-api-python-client google-auth")
    sys.exit(1)

SCOPES = ['https://www.googleapis.com/auth/drive.file', 'https://www.googleapis.com/auth/drive']
DEFAULT_FOLDER_ID = "1gCKxmsKwmZkoDBuowwjAN-NUyVJMvAJr"
MAX_KEEP_BACKUPS = 30  # Keep latest 30 backups

# Directories and files to exclude from archive
EXCLUDE_DIRS = {
    '.git',
    'node_modules',
    '.next',
    'dist',
    'build',
    '.cache',
    '__pycache__',
    '.venv',
    'venv',
    'tmp'
}

EXCLUDE_EXTENSIONS = {
    '.tar.gz',
    '.zip',
    '.pyc',
    '.DS_Store'
}

def filter_tar(tarinfo):
    name = Path(tarinfo.name).name
    # Exclude directories
    if any(part in EXCLUDE_DIRS for part in Path(tarinfo.name).parts):
        return None
    # Exclude files by extension
    if any(tarinfo.name.endswith(ext) for ext in EXCLUDE_EXTENSIONS):
        return None
    return tarinfo

def create_archive(root_dir: str, output_path: str):
    print(f"📦 Creating archive from {root_dir} -> {output_path}...")
    with tarfile.open(output_path, "w:gz") as tar:
        for item in os.listdir(root_dir):
            if item in EXCLUDE_DIRS:
                continue
            item_path = os.path.join(root_dir, item)
            tar.add(item_path, arcname=item, filter=filter_tar)
    size_mb = os.path.getsize(output_path) / (1024 * 1024)
    print(f"✅ Archive created: {output_path} ({size_mb:.2f} MB)")

def get_drive_service():
    # 1. Check for OAuth 2.0 Refresh Token credentials (recommended for personal Google Drive)
    client_id = (os.environ.get("GDRIVE_CLIENT_ID") or "").strip()
    client_secret = (os.environ.get("GDRIVE_CLIENT_SECRET") or "").strip()
    refresh_token = (os.environ.get("GDRIVE_REFRESH_TOKEN") or "").strip()

    if client_id and client_secret and refresh_token:
        try:
            from google.oauth2.credentials import Credentials
            credentials = Credentials(
                None,
                refresh_token=refresh_token,
                token_uri="https://oauth2.googleapis.com/token",
                client_id=client_id,
                client_secret=client_secret,
                scopes=SCOPES
            )
            return build('drive', 'v3', credentials=credentials)
        except Exception as e:
            print(f"❌ Failed to authenticate with OAuth 2.0: {e}")
            sys.exit(1)

    # 2. Check for Service Account JSON
    sa_json_raw = os.environ.get("GDRIVE_SA_KEY")
    if sa_json_raw:
        try:
            if sa_json_raw.strip().startswith('{'):
                sa_info = json.loads(sa_json_raw)
                credentials = service_account.Credentials.from_service_account_info(
                    sa_info, scopes=SCOPES
                )
            elif os.path.isfile(sa_json_raw):
                credentials = service_account.Credentials.from_service_account_file(
                    sa_json_raw, scopes=SCOPES
                )
            else:
                raise ValueError("Provided GDRIVE_SA_KEY is invalid.")
            return build('drive', 'v3', credentials=credentials)
        except Exception as e:
            print(f"❌ Failed to authenticate with Service Account: {e}")
            sys.exit(1)

    print("❌ Error: No valid credentials found.")
    print("   Please set either (GDRIVE_CLIENT_ID, GDRIVE_CLIENT_SECRET, GDRIVE_REFRESH_TOKEN) for Personal Drive")
    print("   or GDRIVE_SA_KEY for Shared Drive.")
    sys.exit(1)

def cleanup_old_backups(service, folder_id: str, keep_count: int):
    try:
        query = f"'{folder_id}' in parents and trashed = false and name contains 'adbles-agents-backup-'"
        results = service.files().list(
            q=query,
            orderBy='createdTime desc',
            fields='files(id, name, createdTime)'
        ).execute()
        files = results.get('files', [])
        
        print(f"🔍 Found {len(files)} existing backup(s) in Google Drive.")
        if len(files) > keep_count:
            to_delete = files[keep_count:]
            print(f"🧹 Cleaning up {len(to_delete)} old backup(s) to retain the latest {keep_count}...")
            for f in to_delete:
                service.files().delete(fileId=f['id']).execute()
                print(f"   🗑️ Deleted: {f['name']} ({f['id']})")
    except Exception as e:
        print(f"⚠️ Warning: Could not clean up old backups: {e}")

def upload_file(service, file_path: str, folder_id: str):
    file_name = os.path.basename(file_path)
    file_metadata = {
        'name': file_name,
        'parents': [folder_id]
    }
    media = MediaFileUpload(file_path, mimetype='application/gzip', resumable=True)
    
    print(f"🚀 Uploading {file_name} to Google Drive folder ({folder_id})...")
    file_res = service.files().create(
        body=file_metadata,
        media_body=media,
        fields='id, name, webViewLink, size',
        supportsAllDrives=True
    ).execute()
    
    file_id = file_res.get('id')
    link = file_res.get('webViewLink')
    print(f"🎉 Backup successfully uploaded!")
    print(f"   - File ID: {file_id}")
    print(f"   - Web Link: {link}")
    return file_id

def main():
    folder_id = os.environ.get("GDRIVE_FOLDER_ID", DEFAULT_FOLDER_ID)
    service = get_drive_service()

    repo_root = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
    timestamp = datetime.datetime.now(datetime.timezone.utc).strftime("%Y%m%d_%H%M%S")
    archive_name = f"adbles-agents-backup-{timestamp}.tar.gz"
    output_archive_path = os.path.join("/tmp", archive_name)

    try:
        create_archive(repo_root, output_archive_path)
        upload_file(service, output_archive_path, folder_id)
        cleanup_old_backups(service, folder_id, MAX_KEEP_BACKUPS)
    finally:
        if os.path.exists(output_archive_path):
            os.remove(output_archive_path)

if __name__ == "__main__":
    main()

