#!/usr/bin/env python3
"""인스타봇 예약 시각 배정 — config/insta.yml 의 3패턴 간격 규칙으로 다음 24시간 분량의 scheduled_at 을 낸다.

사용법: python3 scripts/insta_schedule.py <feed> <reel> <story> <engage> [--from YYYY-MM-DDTHH:MM] [--dry-run]
출력: 유형별 시각 JSON. --dry-run 이 아니면 config/insta.yml 의 story_index·engage_index 를 갱신한다.
"""
import json
import re
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CONFIG = ROOT / "config" / "insta.yml"
QUEUE = ROOT / "queue" / "insta"
KST = timezone(timedelta(hours=9))


def load_config():
    import yaml
    return yaml.safe_load(CONFIG.read_text(encoding="utf-8"))


def save_indices(story_index, engage_index):
    # 주석을 살리려고 yaml 덤프 대신 해당 줄만 바꾼다
    text = CONFIG.read_text(encoding="utf-8")
    text = re.sub(r"^story_index: *\d+", f"story_index: {story_index}", text, flags=re.M)
    text = re.sub(r"^engage_index: *\d+", f"engage_index: {engage_index}", text, flags=re.M)
    CONFIG.write_text(text, encoding="utf-8")


def hm(s):
    h, m = s.split(":")
    return int(h), int(m)


def jitter(day, salt, span):
    # 날짜마다 다른 오프셋. 하루 지나면 +17 (mod 2*span+1) 만큼 움직여 전날과 같은 분이 되지 않는다
    width = 2 * span + 1
    return (day.toordinal() * 17 + salt * 29) % width - span


def slot(day, base, salt, span):
    h, m = hm(base)
    return datetime(day.year, day.month, day.day, h, m, tzinfo=KST) + timedelta(minutes=jitter(day, salt, span))


def queued_times(kind):
    """큐에 이미 있는 해당 유형의 예약 시각들."""
    out = []
    folder = QUEUE / "engage" if kind == "engage" else QUEUE
    for p in folder.glob("*.md"):
        text = p.read_text(encoding="utf-8")
        t = re.search(r"^type: *(\w+)", text, re.M)
        at = re.search(r"^scheduled_at: *(\S+)", text, re.M)
        st = re.search(r"^status: *(\w+)", text, re.M)
        if t and at and t.group(1) == kind and st and st.group(1) in ("queued", "posted"):
            out.append(datetime.fromisoformat(at.group(1)))
    return sorted(out)


def plan(n_feed, n_reel, n_story, n_engage, start, cfg):
    end = start + timedelta(hours=24)
    days = [start.date() + timedelta(days=i) for i in range(3)]

    def fixed(base, span, salts, taken):
        res = []
        for d in days:
            for salt, b in salts:
                t = slot(d, b, salt, span)
                if start <= t < end and t not in taken:
                    res.append(t)
        return sorted(res)

    taken_feed = set(queued_times("feed"))
    taken_reel = set(queued_times("reel"))
    feeds = fixed(None, cfg["feed_jitter"], list(enumerate(cfg["feed_slots"])), taken_feed)[:n_feed]
    reels = fixed(None, cfg["reel_jitter"], [(7, cfg["reel_slot"])], taken_reel)[:n_reel]
    posts = sorted(feeds + reels + [t for t in taken_feed | taken_reel if start <= t < end])

    w0, w1 = cfg["story_window"].split("-")

    def window(t):
        lo = t.replace(hour=hm(w0)[0], minute=hm(w0)[1])
        hi = t.replace(hour=hm(w1)[0], minute=hm(w1)[1])
        return lo, hi

    def into_window(t):
        lo, hi = window(t)
        if t < lo:
            return lo
        if t > hi:
            nlo, _ = window(t + timedelta(days=1))
            return nlo
        return t

    # 스토리: 마지막 스토리(없으면 시작 시각)에서 간격 순환
    gap = cfg["story_post_gap"]
    last = max([t for t in queued_times("story")] + [start - timedelta(minutes=1)])
    si = cfg["story_index"]
    stories = []
    t = last
    for _ in range(n_story):
        t = into_window(t + timedelta(minutes=cfg["story_intervals"][si % 3]))
        si += 1
        # 피드·릴스와 20분 이내면 그 게시 뒤 20분으로 민다
        for p in posts:
            if abs((t - p).total_seconds()) < gap * 60:
                t = into_window(p + timedelta(minutes=gap))
        stories.append(t)

    # 참여: 간격 순환, 게시 직후 10분 금지, 하루 15건 한도
    quiet = cfg["engage_quiet_after_post"]
    all_posts = sorted(posts + stories)
    last = max(queued_times("engage") + [start - timedelta(minutes=1)])
    ei = cfg["engage_index"]
    engages = []
    t = last
    limit = cfg["daily_limits"]["comment"]
    for _ in range(min(n_engage, limit)):
        t = into_window(t + timedelta(minutes=cfg["engage_intervals"][ei % 3]))
        ei += 1
        for p in all_posts:
            if p <= t < p + timedelta(minutes=quiet):
                t = p + timedelta(minutes=quiet)
        engages.append(t)

    fmt = lambda ts: [x.strftime("%Y-%m-%dT%H:%M+09:00") for x in ts]
    return {"feed": fmt(feeds), "reel": fmt(reels), "story": fmt(stories), "engage": fmt(engages)}, si % 3, ei % 3


def main(argv):
    start = datetime.now(KST).replace(second=0, microsecond=0)
    if "--from" in argv:
        i = argv.index("--from")
        start = datetime.fromisoformat(argv[i + 1]).replace(tzinfo=KST)
        argv = argv[:i] + argv[i + 2:]
    counts = [int(a) for a in argv if not a.startswith("--")]
    n = (counts + [2, 1, 10, 12][len(counts):])[:4]  # 기본: 피드 2, 릴스 1, 스토리 10, 댓글 12
    cfg = load_config()
    out, si, ei = plan(*n, start, cfg)
    if "--dry-run" not in argv:
        save_indices(si, ei)
    print(json.dumps(out, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main(sys.argv[1:])
