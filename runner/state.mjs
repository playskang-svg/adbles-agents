#!/usr/bin/env node
/**
 * 에이전트 산출물을 사이트 저장소의 `.fleet/state/` 와 중앙 체크아웃 사이에서 옮긴다.
 *
 * 왜 사이트 저장소에 두는가 — 9개 저장소가 중앙 저장소 한 곳에 동시에 푸시하면
 * 충돌만 난다. 각자 자기 저장소에 쌓고, 함대 롤업은 GitHub API로 읽는다.
 *
 *   node state.mjs restore --site <key>          # .fleet/state → 에이전트 data 디렉터리
 *   node state.mjs save    --site <key> [--commit]
 */
import { cpSync, mkdirSync, existsSync, readdirSync, statSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { ROOT, WORKSPACE, site, arg, flag } from "./profile.mjs";

// affkey: 히스토리(firstSeen/lastSeen)를 신호에 담는다 — 저장소를 오가며 유지돼야 델타가 의미있다.
const AGENTS = ["rankcheck", "goldkey", "linkmgr", "linkfix", "autoindex", "sitemgr", "affkey"];
const s = site();
const STATE = process.env.AGENT_STATE_DIR || join(WORKSPACE, ".fleet", "state");

const sh = (cmd, args, opts = {}) => {
  try { return execFileSync(cmd, args, { encoding: "utf8", cwd: WORKSPACE, stdio: ["ignore", "pipe", "pipe"], ...opts }).trim(); }
  catch (e) { if (opts.allowFail !== false) return null; throw e; }
};

/** 결과 파일이 무한히 쌓이면 저장소가 부푼다. 사이트별 에이전트별로 최근 것만 남긴다. */
function prune(dir, keep = 14) {
  if (!existsSync(dir)) return 0;
  const files = readdirSync(dir)
    .filter((f) => f.endsWith(".json") && f !== "latest.json")
    .map((f) => ({ f, t: statSync(join(dir, f)).mtimeMs }))
    .sort((a, b) => b.t - a.t);
  let n = 0;
  for (const { f } of files.slice(keep)) { unlinkSync(join(dir, f)); n++; }
  return n;
}

function restore() {
  let n = 0;
  for (const a of AGENTS) {
    const from = join(STATE, a, s.key);
    if (!existsSync(from)) continue;
    const to = join(ROOT, "agents", a, "data", s.key);
    mkdirSync(to, { recursive: true });
    cpSync(from, to, { recursive: true });
    n += readdirSync(from).length;
  }
  console.log(n ? `  이전 상태 복원 — ${n}개 파일` : "  이전 상태 없음 (첫 실행)");
}

function save() {
  let n = 0, pruned = 0;
  for (const a of AGENTS) {
    const from = join(ROOT, "agents", a, "data", s.key);
    if (!existsSync(from)) continue;
    const to = join(STATE, a, s.key);
    mkdirSync(to, { recursive: true });
    cpSync(from, to, { recursive: true });
    pruned += prune(to);
    n += readdirSync(to).length;
  }
  console.log(`  상태 저장 — ${n}개 파일${pruned ? ` (오래된 ${pruned}개 정리)` : ""}`);

  if (!flag("commit")) return;
  if (!sh("git", ["status", "--porcelain", ".fleet"])) { console.log("  변경 없음 — 커밋 건너뜀"); return; }
  sh("git", ["config", "user.name", "adbles-agents[bot]"]);
  sh("git", ["config", "user.email", "adbles-agents@users.noreply.github.com"]);
  sh("git", ["add", ".fleet"]);
  sh("git", ["commit", "-m", `chore(agents): ${s.label} 에이전트 상태 갱신 [skip ci]`]);
  // 같은 저장소의 다른 워크플로가 먼저 푸시했을 수 있다. rebase로 얹는다.
  const branch = process.env.GITHUB_REF_NAME || "main";
  sh("git", ["pull", "--rebase", "--autostash", "origin", branch]);
  const pushed = sh("git", ["push"], { allowFail: true });
  console.log(pushed === null ? "  ::warning::상태 푸시 실패 — 다음 회차에 다시 시도합니다" : "  상태 커밋·푸시 완료");
}

const cmd = process.argv[2];
({ restore, save }[cmd] || (() => {
  console.error("사용법: node state.mjs restore|save --site <key> [--commit]");
  process.exit(1);
}))();
