#!/usr/bin/env node
/**
 * 재고 — 맥에서 미리 써둔 글을 쌓아두고, Actions가 하루치씩 꺼내 발행한다.
 *
 * 왜 재고를 두는가
 *   맥은 켜져 있을 때만 쓸 수 있다. 몰아서 열 편을 써도 한 번에 다 내보내면
 *   발행이 뭉치고 그다음 열흘이 빈다. 검색엔진은 꾸준한 쪽을 좋아한다.
 *   그래서 쓰는 시점과 내보내는 시점을 떼어 놓는다.
 *
 * 왜 패치로 쌓는가
 *   사이트마다 글 저장 형식이 다르다 — 어떤 곳은 마크다운 파일, 어떤 곳은
 *   타입스크립트 배열에 append, 어떤 곳은 정적 HTML. "예약 발행" 개념을 9개 사이트에
 *   각각 심으면 9번 구현해야 하고 9번 다르게 깨진다.
 *   패치는 저장 형식을 몰라도 된다. 한 가지 방식으로 전부 처리한다.
 *
 *   node inventory.mjs stash   --site <key> --title "..."   # 맥: 작업트리 변경을 재고로
 *   node inventory.mjs list    --site <key>
 *   node inventory.mjs release --site <key> [--n 1]         # Actions: 다음 것 꺼내 적용
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { WORKSPACE, site, arg, die, setOutput, autopostingStopped } from "./profile.mjs";

const s = site();
const INV = join(WORKSPACE, ".fleet", "inventory");

const git = (args, allowFail = true) => {
  try { return execFileSync("git", ["--no-optional-locks", ...args], { cwd: WORKSPACE, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] }); }
  catch (e) { if (allowFail) return null; throw e; }
};

const items = () => (existsSync(INV) ? readdirSync(INV).filter((f) => f.endsWith(".json")).sort() : []);

function stash() {
  mkdirSync(INV, { recursive: true });

  // 새 파일은 -N 으로 추적에 올려야 diff 에 잡힌다. 안 그러면 새 글이 통째로 빠진다.
  git(["add", "-N", "--", ".", ":!.fleet"]);
  const patch = git(["diff", "--binary", "--", ".", ":!.fleet"]) || "";
  if (!patch.trim()) { console.log("\n재고에 넣을 변경이 없습니다.\n"); setOutput("stashed", "0"); return; }

  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const seq = String(items().length + 1).padStart(3, "0");
  const base = `${stamp}-${seq}`;

  const files = (git(["diff", "--name-only", "--", ".", ":!.fleet"]) || "").split("\n").filter(Boolean);
  const meta = {
    site: s.key, label: s.label, domain: s.domain,
    title: arg("title", null),
    slug: arg("slug", null),
    keyword: arg("keyword", null),
    createdAt: new Date().toISOString(),
    createdOn: git(["rev-parse", "HEAD"])?.trim() || null,
    files, patch: `${base}.patch`,
  };
  writeFileSync(join(INV, `${base}.patch`), patch);
  writeFileSync(join(INV, `${base}.json`), JSON.stringify(meta, null, 2));

  // 재고로 옮겼으니 작업 트리는 되돌린다. 재고와 트리에 같은 글이 이중으로 남으면
  // 다음 글을 쓸 때 그 위에 겹쳐 쓰게 된다.
  git(["reset", "--", ".", ":!.fleet"]);
  git(["checkout", "--", "."]);
  for (const f of files) if (existsSync(join(WORKSPACE, f)) && !git(["ls-files", "--error-unmatch", f])) rmSync(join(WORKSPACE, f));

  console.log(`\n▶ 재고 추가 — ${meta.title || base}`);
  console.log(`  파일 ${files.length}개 · ${(patch.length / 1024).toFixed(1)}KB`);
  console.log(`  현재 재고 ${items().length}건\n`);
  setOutput("stashed", "1");
}

function list() {
  const list = items();
  if (!list.length) { console.log(`\n${s.label} 재고 없음\n`); return; }
  console.log(`\n▶ ${s.label} 재고 ${list.length}건\n`);
  for (const [i, f] of list.entries()) {
    const m = JSON.parse(readFileSync(join(INV, f), "utf8"));
    const age = Math.round((Date.now() - new Date(m.createdAt)) / 86400000);
    console.log(`  ${String(i + 1).padStart(2)}. ${m.title || m.patch}`);
    console.log(`      ${age}일 전 · 파일 ${m.files.length}개${m.blocked ? `  ⚠ 막힘: ${m.blocked}` : ""}`);
  }
  console.log();
}

/**
 * 다음 재고를 작업 트리에 적용한다.
 *
 * --3way 를 쓰는 이유 — 재고를 쌓아둔 사이 사이트가 바뀐다. 특히 글을 배열에 append 하는
 * 사이트는 여러 재고가 같은 자리를 건드린다. 3-way 병합이면 대부분 붙는다.
 * 그래도 충돌하면 그 건은 막힌 것으로 표시하고 다음 것으로 넘어간다 —
 * 하나가 막혔다고 재고 전체가 멈추면 안 된다.
 */
function release() {
  if (autopostingStopped()) { console.log("\n⏸ 자동 발행 중지됨 (fleet/AUTOPOSTING_STOPPED) — 방출하지 않습니다.\n"); setOutput("released", "0"); return; }
  const want = Number(arg("n", 1));
  const list = items();
  if (!list.length) { console.log(`\n${s.label} 재고 없음 — 발행할 것이 없습니다.\n`); setOutput("released", "0"); return; }

  const released = [], blocked = [];
  for (const f of list) {
    if (released.length >= want) break;
    const mp = join(INV, f);
    const m = JSON.parse(readFileSync(mp, "utf8"));
    if (m.blocked) continue;

    const patchPath = join(INV, m.patch);
    if (!existsSync(patchPath)) {
      m.blocked = "패치 파일이 없다"; writeFileSync(mp, JSON.stringify(m, null, 2)); blocked.push(m); continue;
    }
    const applied = git(["apply", "--3way", "--whitespace=nowarn", patchPath]);
    if (applied === null) {
      // 이 글이 건드린 파일만 되돌린다. 전체를 되돌리면 같은 회차에 앞서 방출한 글까지 지워진다.
      for (const f of m.files || []) {
        git(["reset", "-q", "--", f]);
        if (git(["ls-files", "--error-unmatch", f]) !== null) git(["checkout", "-q", "--", f]);
        else if (existsSync(join(WORKSPACE, f))) rmSync(join(WORKSPACE, f));
      }
      m.blocked = "현재 소스와 충돌 — 맥에서 다시 써야 한다";
      m.blockedAt = new Date().toISOString();
      writeFileSync(mp, JSON.stringify(m, null, 2));
      blocked.push(m);
      console.log(`  ⚠ 막힘: ${m.title || m.patch}`);
      continue;
    }
    rmSync(patchPath); rmSync(mp);
    released.push(m);
    console.log(`  ✓ 방출: ${m.title || m.patch}`);
  }

  const left = items().filter((f) => !JSON.parse(readFileSync(join(INV, f), "utf8")).blocked).length;
  console.log(`\n방출 ${released.length}건 · 막힘 ${blocked.length}건 · 남은 재고 ${left}건\n`);
  setOutput("released", String(released.length));
  setOutput("blocked", String(blocked.length));
  setOutput("remaining", String(left));
  setOutput("title", released[0]?.title || "");
  if (blocked.length) {
    console.log("::warning::재고 일부가 현재 소스와 충돌합니다. 맥에서 다시 써야 합니다.");
  }
  writeFileSync(join(process.env.RUNNER_TEMP || "/tmp", "released.json"), JSON.stringify(released, null, 2));
}

/**
 * 재고 목표(하루 발행량 × 버퍼 일수)까지 몇 편이 모자라는가.
 * daily 가 이만큼만 대기열에 넣는다 — 넘치게 넣으면 요금제 한도만 먹고 재고가 썩는다.
 */
function need() {
  const c = s.profile.cadence || {};
  const perDay = c.perDay || 1, buffer = c.bufferDays || 7;
  const ready = items().filter((f) => { try { return !JSON.parse(readFileSync(join(INV, f), "utf8")).blocked; } catch { return false; } }).length;
  const qf = join(WORKSPACE, ".fleet", "queue", "publish.json");
  const queued = existsSync(qf) ? (JSON.parse(readFileSync(qf, "utf8")).titles || []).length : 0;
  const want = Math.max(0, Math.min(perDay * buffer - ready - queued, perDay * 3));
  console.log(`\n  재고 ${ready} · 대기 ${queued} · 목표 ${perDay * buffer} → 이번에 ${want}편 추가\n`);
  if (ready < perDay * (c.reserveAlarmDays || 2)) console.log(`::warning::재고가 ${ready}편 — ${c.reserveAlarmDays || 2}일치(${perDay * (c.reserveAlarmDays || 2)}편) 아래입니다. 발행이 곧 멈춥니다.`);
  setOutput("need", String(want));
  setOutput("ready", String(ready));
}

const table = { stash, list, release, need };
(table[process.argv[2]] || (() => {
  console.error(`사용법:
  node inventory.mjs stash   --site <key> [--title "제목"] [--slug s] [--keyword k]
  node inventory.mjs list    --site <key>
  node inventory.mjs release --site <key> [--n 1]`);
  process.exit(1);
}))();
