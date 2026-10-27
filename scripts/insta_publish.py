#!/usr/bin/env python3
"""인스타봇 게시 실행기 — queue/insta/ 에서 시각이 지난 queued 항목을 Instagram Graph API 로 게시한다.

사용법: python3 scripts/insta_publish.py [--dry-run] [--check]
  --dry-run  큐 파싱·유형 분기·한도 계산만 하고 아무것도 올리지 않는다
  --check    계정이 Graph API 게시 가능한 상태인지만 점검한다
환경변수(.env): IG_ACCESS_TOKEN, IG_USER_ID, 선택 IG_API_HOST(기본 graph.instagram.com — 페이스북 로그인 토큰이면 graph.facebook.com),
            GITHUB_TOKEN(없으면 gh auth token) — 이미지를 공개 저장소에 올려 URL 로 넘기는 데 쓴다.
실행당 1개만 게시한다(스레드 Worker 와 같은 이유: 밀린 글이 몰려 간격 규칙이 깨지지 않게). 스레드 큐와는 독립.
"""
import base64
import json
import os
import random
import re
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
QUEUE = ROOT / "queue" / "insta"
KST = timezone(timedelta(hours=9))
API_VER = "v21.0"
BLOCK_HINTS = ("action is blocked", "temporarily blocked", "restricted", "spam")


def load_env():
    env = ROOT / ".env"
    if env.exists():
        for line in env.read_text(encoding="utf-8").splitlines():
            if "=" in line and not line.lstrip().startswith("#"):
                k, v = line.split("=", 1)
                os.environ.setdefault(k.strip(), v.strip().strip("'\""))


def cfg():
    import yaml
    return yaml.safe_load((ROOT / "config" / "insta.yml").read_text(encoding="utf-8"))


# ---------- 큐 파일 ----------

def parse(path):
    text = path.read_text(encoding="utf-8")
    m = re.match(r"^---\r?\n(.*?)\r?\n---\r?\n?(.*)$", text, re.S)
    if not m:
        return None
    meta = {}
    for line in m.group(1).splitlines():
        if ":" in line:
            k, v = line.split(":", 1)
            meta[k.strip()] = v.strip()
    return {"path": path, "meta": meta, "body": m.group(2).strip()}


def set_fields(path, fields):
    text = path.read_text(encoding="utf-8")
    end = text.index("\n---", 3)
    head, rest = text[:end], text[end:]
    for k, v in fields.items():
        line = f"{k}: {str(v).replace(chr(10), ' ')}"
        if re.search(rf"^{k}:.*$", head, re.M):
            head = re.sub(rf"^{k}:.*$", lambda _: line, head, flags=re.M)
        else:
            head += "\n" + line
    path.write_text(head + rest, encoding="utf-8")


def images_of(meta):
    return [s.strip() for s in meta.get("images", "").strip("[]").split(",") if s.strip()]


def load_queue():
    items = [parse(p) for p in sorted(QUEUE.glob("*.md")) + sorted((QUEUE / "engage").glob("*.md"))]
    return [i for i in items if i]


def now_kst():
    return datetime.now(KST)


def at(meta):
    try:
        return datetime.fromisoformat(meta.get("scheduled_at", ""))
    except ValueError:
        return None


def posted_since(items, hours, kinds):
    since = now_kst() - timedelta(hours=hours)
    n = 0
    for i in items:
        m = i["meta"]
        if m.get("status") == "posted" and m.get("type") in kinds and m.get("posted_at"):
            if datetime.fromisoformat(m["posted_at"]) >= since:
                n += 1
    return n


# ---------- Graph API ----------

def api(method, path, params=None):
    host = os.environ.get("IG_API_HOST", "graph.instagram.com")
    params = dict(params or {}, access_token=os.environ["IG_ACCESS_TOKEN"])
    url = f"https://{host}/{API_VER}/{path}"
    data = None
    if method == "GET":
        url += "?" + urllib.parse.urlencode(params)
    else:
        data = urllib.parse.urlencode(params).encode()
    try:
        with urllib.request.urlopen(urllib.request.Request(url, data=data, method=method), timeout=60) as r:
            return json.loads(r.read())
    except urllib.error.HTTPError as e:
        body = json.loads(e.read() or b"{}")
        raise RuntimeError(f"Graph {e.code} {body.get('error', {}).get('message', '')}".strip()) from None


def wait_ready(container, video=False):
    # 컨테이너는 FINISHED 가 된 뒤에만 게시할 수 있다. 릴스는 인코딩이 길다
    for _ in range(60 if video else 12):
        r = api("GET", container, {"fields": "status_code,status"})
        if r.get("status_code") == "FINISHED":
            return
        if r.get("status_code") in ("ERROR", "EXPIRED"):
            raise RuntimeError(f"미디어 처리 실패: {r.get('status', r.get('status_code'))}")
        time.sleep(10 if video else 5)
    raise RuntimeError("미디어 처리 시간 초과")


def human_pause():
    time.sleep(random.uniform(2, 6))  # 동작 간 2~6초 랜덤 대기


def publish(item, host_file):
    m, uid = item["meta"], os.environ["IG_USER_ID"]
    kind = m["type"]
    caption = item["body"]
    if kind == "feed":
        urls = [host_file(p) for p in images_of(m)]
        if not urls:
            raise RuntimeError("피드에 이미지가 없다")
        if len(urls) == 1:
            c = api("POST", f"{uid}/media", {"image_url": urls[0], "caption": caption})["id"]
        else:
            kids = []
            for u in urls[:10]:
                kids.append(api("POST", f"{uid}/media", {"image_url": u, "is_carousel_item": "true"})["id"])
                human_pause()
            for k in kids:
                wait_ready(k)
            c = api("POST", f"{uid}/media", {"media_type": "CAROUSEL", "children": ",".join(kids), "caption": caption})["id"]
        wait_ready(c)
    elif kind == "reel":
        video = m.get("video")
        if not video or not (QUEUE / video).exists():
            raise RuntimeError("릴스 영상 없음 — 캐러셀 대체는 에이전트가 큐를 다시 써서 처리")
        c = api("POST", f"{uid}/media", {"media_type": "REELS", "video_url": host_file(video), "caption": caption, "share_to_feed": "true"})["id"]
        wait_ready(c, video=True)
    elif kind == "story":
        imgs = images_of(m)
        if not imgs:
            raise RuntimeError("스토리 이미지 없음 — API 는 글자만 있는 스토리를 받지 않는다")
        c = api("POST", f"{uid}/media", {"media_type": "STORIES", "image_url": host_file(imgs[0])})["id"]
        wait_ready(c)
    else:
        raise RuntimeError(f"게시할 수 없는 유형: {kind}")
    human_pause()
    media_id = api("POST", f"{uid}/media_publish", {"creation_id": c})["id"]
    extra = {}
    if kind == "reel" and m.get("pinned_comment", "none") != "none":
        human_pause()
        extra["pinned_comment_id"] = api("POST", f"{media_id}/comments", {"message": m["pinned_comment"]})["id"]
        extra["pin_manual"] = "true"  # 댓글 고정은 API 로 안 된다 — 앱에서 고정
    if kind == "story" and m.get("sticker", "none") != "none":
        extra["sticker_manual"] = "true"  # 스티커는 API 로 못 붙인다
    return media_id, extra


# ---------- 이미지 호스팅 (공개 저장소) ----------

def make_host(conf, dry):
    repo, folder = conf["media_repo"], conf["media_dir"]

    def token():
        t = os.environ.get("GITHUB_TOKEN")
        if t:
            return t
        return subprocess.run(["gh", "auth", "token"], capture_output=True, text=True, check=True).stdout.strip()

    def host(rel):
        name = f"{folder}/{rel.removeprefix('img/')}"
        url = f"https://raw.githubusercontent.com/{repo}/main/{name}"
        if dry:
            return url
        hdr = {"Authorization": f"Bearer {token()}", "Accept": "application/vnd.github+json", "User-Agent": "insta-traffic"}
        api_url = f"https://api.github.com/repos/{repo}/contents/{urllib.parse.quote(name)}"
        try:
            urllib.request.urlopen(urllib.request.Request(api_url, headers=hdr), timeout=30)
            return url  # 이미 올라가 있다
        except urllib.error.HTTPError as e:
            if e.code != 404:
                raise
        body = json.dumps({"message": f"add {name}", "content": base64.b64encode((QUEUE / rel).read_bytes()).decode()}).encode()
        urllib.request.urlopen(urllib.request.Request(api_url, data=body, headers=hdr, method="PUT"), timeout=120)
        return url

    return host


# ---------- 행동 차단 대응 ----------

def defer_all(items, hours=48):
    for i in items:
        if i["meta"].get("status") == "queued" and at(i["meta"]):
            set_fields(i["path"], {"scheduled_at": (at(i["meta"]) + timedelta(hours=hours)).strftime("%Y-%m-%dT%H:%M+09:00")})


def notify(msg):
    subprocess.run([str(ROOT / "scripts" / "notify.sh"), msg], check=False)


def commit(message):
    paths = ["queue/insta"]
    subprocess.run(["git", "add", *paths], cwd=ROOT, check=False)
    if subprocess.run(["git", "diff", "--cached", "--quiet", "--", *paths], cwd=ROOT).returncode == 0:
        return
    subprocess.run(["git", "commit", "-q", "-m", message, "--", *paths], cwd=ROOT, check=False)
    if subprocess.run(["git", "push", "-q"], cwd=ROOT).returncode != 0:
        subprocess.run(["git", "pull", "--rebase", "--autostash", "-q"], cwd=ROOT, check=False)
        subprocess.run(["git", "push", "-q"], cwd=ROOT, check=False)


# ---------- 진입점 ----------

def check():
    if not os.environ.get("IG_ACCESS_TOKEN") or not os.environ.get("IG_USER_ID"):
        print("IG_ACCESS_TOKEN·IG_USER_ID 없음 — Graph API 게시 불가")
        return 1
    me = api("GET", os.environ["IG_USER_ID"], {"fields": "username,account_type"})
    lim = api("GET", f"{os.environ['IG_USER_ID']}/content_publishing_limit", {"fields": "quota_usage,config"})
    print(json.dumps({"account": me, "publishing_limit": lim}, ensure_ascii=False))
    return 0 if me.get("account_type") in ("BUSINESS", "MEDIA_CREATOR", "CREATOR") else 1


def main(argv):
    load_env()
    if "--check" in argv:
        return check()
    dry = "--dry-run" in argv
    conf = cfg()
    items = load_queue()
    lim = conf["daily_limits"]
    due = sorted(
        (i for i in items if i["meta"].get("status") == "queued" and at(i["meta"]) and at(i["meta"]) <= now_kst()),
        key=lambda i: at(i["meta"]),
    )
    counts = {k: sum(1 for i in items if i["meta"].get("type") == k) for k in ("feed", "reel", "story", "engage")}
    if dry:
        print(json.dumps({"queue": counts, "due": [i["path"].name for i in due],
                          "next": sorted(((at(i["meta"]).isoformat(), i["meta"]["type"], i["path"].name)
                                          for i in items if i["meta"].get("status") == "queued" and at(i["meta"])))[:12]},
                         ensure_ascii=False, indent=1))
    if not due:
        return 0
    item = due[0]
    kind = item["meta"]["type"]

    if kind == "engage":
        # Graph API 는 남의 게시물에 댓글을 달 수 없다. 사람이 달도록 넘긴다
        if not dry:
            set_fields(item["path"], {"status": "manual"})
            commit(f"chore(insta): manual {item['path'].name}")
        return 0
    if kind in ("feed", "reel") and posted_since(items, 24, ("feed", "reel")) >= lim["feed_reel"]:
        return 0  # 하루 한도 — 다음 날로 넘어갈 때까지 대기
    if kind == "story" and posted_since(items, 24, ("story",)) >= lim["story"]:
        return 0
    if dry:
        print(f"게시 예정: {item['path'].name} ({kind}) — dry-run 이라 올리지 않음")
        return 0
    if not os.environ.get("IG_ACCESS_TOKEN") or not os.environ.get("IG_USER_ID"):
        return 0  # 토큰 전에는 큐만 쌓인다

    uid = os.environ["IG_USER_ID"]
    quota = api("GET", f"{uid}/content_publishing_limit", {"fields": "quota_usage,config"}).get("data", [{}])[0]
    if quota.get("quota_usage", 0) >= quota.get("config", {}).get("quota_total", lim["api_publish_24h"]):
        return 0
    try:
        media_id, extra = publish(item, make_host(conf, dry=False))
        set_fields(item["path"], {"status": "posted", "posted_at": now_kst().strftime("%Y-%m-%dT%H:%M+09:00"), "media_id": media_id, **extra})
        commit(f"chore(insta): posted {item['path'].name}")
    except Exception as e:  # noqa: BLE001 — 실패 사유를 큐에 남기는 게 목적
        msg = str(e)
        if any(h in msg.lower() for h in BLOCK_HINTS):
            defer_all(items)
            notify(f"[인스타봇] 행동 차단 감지 — 전체 큐 48시간 연기: {msg}")
        set_fields(item["path"], {"status": "failed", "failed_reason": msg})
        notify(f"[인스타봇] 게시 실패 {item['path'].name}: {msg}")
        commit(f"chore(insta): failed {item['path'].name}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
