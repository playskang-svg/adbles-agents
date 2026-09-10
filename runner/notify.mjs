#!/usr/bin/env node
/**
 * 알림과 생존신호 — 자동화가 조용히 멈추는 것을 막는다.
 *
 * 무인 시스템에서 가장 나쁜 실패는 "아무 일도 안 일어나는데 아무도 모르는 것"이다.
 * 로그인이 풀리면 전 파이프라인이 멈추는데, 멈춘 쪽은 알릴 힘조차 없다.
 * 그래서 양쪽에서 본다.
 *
 *   로컬 → 중앙 : 살아 있다는 신호를 주기적으로 남긴다 (heartbeat)
 *   중앙 → 사람 : 신호가 끊기면 GitHub 이슈를 연다
 *   로컬 → 사람 : 로그인이 풀리면 맥 알림으로 바로 알린다 (화면을 뺏지 않는다)
 *
 *   node notify.mjs check      # 인증 상태 점검 — 풀린 게 있으면 알림
 *   node notify.mjs beat       # 생존신호 기록
 *   node notify.mjs watch      # (중앙/Actions) 신호가 끊겼는지 보고 이슈
 *   node notify.mjs send --title "..." --body "..." [--level warn|error]
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync, appendFileSync } from "node:fs";
import { join } from "node:path";
import { homedir, hostname } from "node:os";
import { execFileSync, spawnSync } from "node:child_process";
import { ROOT, arg, flag } from "./profile.mjs";

const SIGNALS = join(ROOT, "signals");
const BEAT = join(SIGNALS, "heartbeat.json");
const LOG = join(homedir(), ".adbles-agents", "notify.log");
const CENTRAL = process.env.CENTRAL_REPO || "playskang-svg/adbles-agents";
const IS_CI = Boolean(process.env.GITHUB_ACTIONS);

const gh = (args) => {
  try { return execFileSync("gh", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim(); }
  catch { return null; }
};

function log(line) {
  mkdirSync(join(homedir(), ".adbles-agents"), { recursive: true });
  appendFileSync(LOG, `${new Date().toISOString()} ${line}\n`);
}

/**
 * 맥 알림. 화면을 뺏지 않는다 — 알림 센터에만 뜬다.
 * 사용자 규칙: 브라우저·앱 창을 임의로 활성화하지 않는다.
 */
function macNotify(title, body, { sound = false } = {}) {
  if (IS_CI || process.platform !== "darwin") return false;
  const esc = (x) => String(x).replace(/["\\]/g, "\\$&").slice(0, 500);
  const script = `display notification "${esc(body)}" with title "${esc(title)}"${sound ? ' sound name "Basso"' : ""}`;
  const r = spawnSync("osascript", ["-e", script], { encoding: "utf8" });
  return r.status === 0;
}

/** 같은 문제로 매번 새 이슈를 열지 않는다. 고정 제목 한 장을 갱신한다. */
function issue(title, body) {
  const found = gh(["issue", "list", "-R", CENTRAL, "--state", "open", "--search", `in:title "${title}"`, "--json", "number,title"]);
  let num = null;
  try { num = (JSON.parse(found || "[]").find((i) => i.title === title) || {}).number; } catch { /* 조회 실패는 무시 */ }
  const tmp = join(process.env.RUNNER_TEMP || "/tmp", `notify-${Date.now()}.md`);
  writeFileSync(tmp, body);
  if (num) { gh(["issue", "edit", String(num), "-R", CENTRAL, "--body-file", tmp]); return num; }
  return gh(["issue", "create", "-R", CENTRAL, "--title", title, "--body-file", tmp]);
}

function send(title, body, level = "warn") {
  const icon = level === "error" ? "🔴" : "🟡";
  console.log(`\n${icon} ${title}\n${body}\n`);
  log(`[${level}] ${title} — ${body.split("\n")[0]}`);
  macNotify(title, body.split("\n")[0], { sound: level === "error" });
  issue(`${icon} ${title}`, `${body}\n\n---\n<sub>notify — ${IS_CI ? "Actions" : hostname()} · ${new Date().toISOString()}</sub>`);
}

// ── 인증 점검 ───────────────────────────────────────────────────────────────
// 로그인이 풀리면 그 단계가 통째로 죽는다. 무엇이 풀렸는지 이름을 대야 고칠 수 있다.
const CHECKS = [
  {
    name: "Claude Code 요금제",
    critical: true,
    why: "집필·심사·링크수정이 전부 멈춥니다",
    fix: "터미널에서 `claude` 를 실행해 로그인하세요.",
    run: () => {
      const env = { ...process.env };
      delete env.ANTHROPIC_API_KEY; delete env.ANTHROPIC_AUTH_TOKEN;
      const r = spawnSync("claude", ["--print", "ok", "--model", "claude-haiku-4-5",
        "--allowedTools", "", "--disallowedTools", "Read Write Edit Bash WebFetch Grep Glob"],
        { env, encoding: "utf8", timeout: 120000 });
      if (r.error) return { ok: false, detail: `claude 실행 불가 — ${r.error.message}` };
      const out = `${r.stdout || ""}${r.stderr || ""}`;
      if (r.status !== 0) {
        if (/login|authenticat|credential|expired|unauthorized|401/i.test(out)) {
          return { ok: false, detail: "로그인이 풀렸습니다" };
        }
        return { ok: false, detail: `종료코드 ${r.status} — ${out.trim().split("\n").slice(-1)[0]?.slice(0, 160)}` };
      }
      if (/usage limit|rate limit|한도/i.test(out)) return { ok: false, detail: "사용 한도에 걸렸습니다 (한도가 풀리면 재개됩니다)", soft: true };
      return { ok: true };
    },
  },
  {
    name: "GitHub CLI",
    critical: true,
    why: "커밋·푸시·이슈 보고가 멈춥니다",
    fix: "`gh auth login` 으로 다시 로그인하세요.",
    run: () => {
      const r = spawnSync("gh", ["auth", "status"], { encoding: "utf8", timeout: 30000 });
      const out = `${r.stdout || ""}${r.stderr || ""}`;
      if (r.status !== 0) return { ok: false, detail: out.trim().split("\n").slice(0, 2).join(" ").slice(0, 160) };
      return { ok: true, detail: (out.match(/Logged in to github\.com account (\S+)/) || [])[1] || null };
    },
  },
  {
    name: "네이버 검색광고 API",
    critical: false,
    why: "키워드 발굴(goldkey)이 검색량을 못 잽니다",
    fix: "~/dev/Agent/goldkey/.env 의 키를 확인하세요. 네이버 검색광고 콘솔에서 재발급할 수 있습니다.",
    run: () => {
      const f = join(homedir(), "dev", "Agent", "goldkey", ".env");
      if (!existsSync(f)) return { ok: false, detail: ".env 가 없습니다" };
      const txt = readFileSync(f, "utf8");
      const need = ["NAVER_AD_API_KEY", "NAVER_AD_SECRET_KEY", "NAVER_AD_CUSTOMER_ID"];
      const missing = need.filter((k) => !new RegExp(`^${k}=.+`, "m").test(txt));
      return missing.length ? { ok: false, detail: `누락: ${missing.join(", ")}` } : { ok: true };
    },
  },
  {
    name: "구글 서치콘솔 서비스계정",
    critical: false,
    why: "색인 제출과 서치콘솔 조회가 멈춥니다",
    fix: "~/dev/Agent/autoindex/.secrets/gsc-sa.json 을 확인하세요.",
    run: () => {
      const f = join(homedir(), "dev", "Agent", "autoindex", ".secrets", "gsc-sa.json");
      if (!existsSync(f)) return { ok: false, detail: "키 파일이 없습니다" };
      try {
        const j = JSON.parse(readFileSync(f, "utf8"));
        return j.client_email ? { ok: true, detail: j.client_email } : { ok: false, detail: "client_email 이 없습니다" };
      } catch { return { ok: false, detail: "JSON 파싱 실패" }; }
    },
  },
];

function check() {
  console.log(`\n▶ 인증 점검 — ${IS_CI ? "Actions" : hostname()}\n`);
  const broken = [];
  const results = [];
  for (const c of CHECKS) {
    // Actions 에서는 로컬 파일 기반 검사가 의미 없다 — 시크릿으로 주입되기 때문이다.
    if (IS_CI && /네이버|구글|Claude/.test(c.name)) { console.log(`  · ${c.name.padEnd(22)} 건너뜀 (Actions)`); continue; }
    const r = c.run();
    results.push({ name: c.name, ...r });
    console.log(`  ${r.ok ? "✓" : r.soft ? "△" : "✖"} ${c.name.padEnd(22)} ${r.detail || (r.ok ? "정상" : "")}`);
    if (!r.ok && !r.soft) broken.push({ ...c, detail: r.detail });
  }

  if (!broken.length) { console.log(`\n  전부 정상\n`); return { ok: true, results }; }

  const critical = broken.filter((b) => b.critical);
  const L = [`${IS_CI ? "Actions" : hostname()} 에서 인증이 풀린 것이 있습니다.`, ""];
  for (const b of broken) {
    L.push(`### ${b.critical ? "🔴" : "🟡"} ${b.name}`);
    L.push(`- 증상: ${b.detail}`);
    L.push(`- 영향: ${b.why}`);
    L.push(`- 조치: ${b.fix}`);
    L.push("");
  }
  send(`인증 만료 — ${broken.map((b) => b.name).join(", ")}`, L.join("\n"), critical.length ? "error" : "warn");
  return { ok: false, results, broken };
}

// ── 생존신호 ────────────────────────────────────────────────────────────────
function beat() {
  mkdirSync(SIGNALS, { recursive: true });
  const prev = existsSync(BEAT) ? JSON.parse(readFileSync(BEAT, "utf8")) : { beats: [] };
  const now = new Date().toISOString();
  const entry = { at: now, host: hostname(), by: IS_CI ? "actions" : "local", note: arg("note", null) };
  const beats = [...(prev.beats || []).slice(-49), entry];
  writeFileSync(BEAT, JSON.stringify({ last: entry, lastLocal: IS_CI ? prev.lastLocal : entry, beats }, null, 2));
  console.log(`\n생존신호 기록 — ${entry.host} (${entry.by})\n`);
}

/**
 * 중앙에서 로컬이 살아 있는지 본다.
 * 로컬이 죽으면 로컬은 알릴 수 없다 — 그래서 중앙이 침묵을 감지해야 한다.
 */
function watch() {
  const hours = Number(arg("hours", 12));
  if (!existsSync(BEAT)) {
    console.log("\n생존신호 기록이 없습니다 — 아직 한 번도 안 돌았습니다.\n");
    return;
  }
  const b = JSON.parse(readFileSync(BEAT, "utf8"));
  const lastLocal = b.lastLocal;
  if (!lastLocal) { console.log("\n로컬 생존신호가 아직 없습니다.\n"); return; }

  const age = (Date.now() - new Date(lastLocal.at)) / 3600000;
  console.log(`\n▶ 로컬 생존신호 — ${lastLocal.host} · ${age.toFixed(1)}시간 전\n`);

  if (age <= hours) { console.log(`  정상 (기준 ${hours}시간)\n`); return; }

  send(`맥 로컬 침묵 ${Math.floor(age)}시간`,
    [`\`${lastLocal.host}\` 의 마지막 생존신호가 ${Math.floor(age)}시간 전입니다 (기준 ${hours}시간).`,
     "",
     "**집필·심사·링크수정이 그동안 멈춰 있습니다.** Actions 쪽 측정·발굴·점검은 계속 돌고 있으므로",
     "대기열만 쌓입니다. 맥을 켜면 밀린 것을 순서대로 처리합니다.",
     "",
     "확인할 것:",
     "- 맥이 켜져 있는가",
     "- `launchctl list | grep adbles` 로 스케줄이 살아 있는가",
     "- `claude` 로그인이 풀리지 않았는가 (`node runner/notify.mjs check`)",
     "- `~/.adbles-agents/notify.log` 에 마지막 오류가 있는가",
    ].join("\n"), "error");
}

function cmdSend() {
  send(arg("title") || "알림", arg("body") || "", arg("level", "warn"));
}

const table = { check, beat, watch, send: cmdSend };
(table[process.argv[2]] || (() => {
  console.error(`사용법:
  node notify.mjs check              # 인증 점검
  node notify.mjs beat [--note "…"]  # 생존신호
  node notify.mjs watch [--hours 12] # 침묵 감시 (중앙)
  node notify.mjs send --title "…" --body "…" [--level warn|error]`);
  process.exit(1);
}))();
