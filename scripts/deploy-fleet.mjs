#!/usr/bin/env node
/**
 * 함대 배치 — 템플릿을 사이트별 워크플로로 렌더링해서 각 저장소에 심는다.
 *
 * 워크플로 파일을 손으로 12번 복사하지 않는다. 템플릿을 고치고 `sync` 를 돌리면
 * 전 저장소가 같은 버전으로 맞춰진다.
 *
 *   node deploy-fleet.mjs render --site <key> [--out <dir>]   # 파일만 생성 (미리보기)
 *   node deploy-fleet.mjs sync   [--site <key>] [--dry-run]   # 로컬 저장소에 반영
 *   node deploy-fleet.mjs push   [--site <key>] [--dry-run]   # 각 저장소에 커밋·푸시
 *   node deploy-fleet.mjs pull-agents [--dry-run]             # ~/dev/Agent 원본 동기화
 *   node deploy-fleet.mjs status                              # 어느 저장소에 무엇이 깔렸는지
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";
import { execFileSync } from "node:child_process";
import { ROOT, fleet, arg, flag, die } from "../runner/profile.mjs";

const TEMPLATES = join(ROOT, "templates", "workflows");
const RETIRED = ["agents-publish.yml"];
const AGENTS_REPO = process.env.AGENTS_REPO || "playskang-svg/adbles-agents";
const expand = (p) => p.replace(/^~/, homedir());

const gh = (args) => {
  try { return execFileSync("gh", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim(); }
  catch { return null; }
};

/** 프로필의 빌드 명령을 워크플로에 넣을 수 있는 한 줄로 바꾼다. 비어 있으면 no-op. */
const cmd = (v, fallback = 'echo "이 사이트는 이 단계를 쓰지 않습니다"') => (v && v.trim() ? v.trim() : fallback);

/**
 * 하루 perDay 번에 나눠 방출할 크론. 사람이 많이 보는 시간대에 고르게 둔다(KST 08·12·19시 부근).
 * 사이트마다 몇 분씩 어긋나게 해 12개가 같은 분에 몰리지 않게 한다.
 */
function releaseCrons(f, p) {
  const perDay = p.cadence?.perDay ?? 1;
  const slotsKst = { 1: [9], 2: [9, 19], 3: [8, 12, 19], 4: [8, 11, 15, 20] }[Math.min(perDay, 4)] || [9];
  const idx = fleet().sites.findIndex((s) => s.key === f.key);
  const minute = (idx * 7) % 60;
  return slotsKst.map((h) => `    - cron: "${minute} ${(h + 24 - 9) % 24} * * *"  # ${h}:${String(minute).padStart(2, "0")} KST`).join("\n");
}

function render(key) {
  const f = fleet().sites.find((s) => s.key === key) || die(`함대에 없는 사이트: ${key}`);
  const p = JSON.parse(readFileSync(join(ROOT, "fleet", "profiles", `${key}.json`), "utf8"));
  const b = p.build || {};

  const vars = {
    SITE_KEY: key,
    LABEL: f.label,
    AGENTS_REPO,
    DAILY_CRON: f.cron?.daily || "0 18 * * *",
    PUBLISH_CRON: f.cron?.publish || "0 21 * * 1",
    LINKFIX_CRON: f.cron?.linkfix || "0 22 * * *",
    POSTS_PER_RUN: String(p.cadence?.postsPerRun ?? 1),
    MAX_PAGES: String(p.linkfix?.maxPages ?? 200),
    INSTALL_CMD: cmd(b.install, "npm ci"),
    TYPECHECK_CMD: cmd(b.typecheck, 'echo "타입검사 없음 — 건너뜁니다"'),
    BUILD_CMD: cmd(b.build, 'echo "빌드 없음 — 건너뜁니다"'),
    DEPLOY_CMD: cmd(b.deploy, 'echo "배포는 다른 워크플로가 합니다"'),
    DEPLOYED_BY: b.deployedBy || "workflow",
    DEPLOY_WORKFLOW: b.workflow || "deploy.yml",
    PER_DAY: String(p.cadence?.perDay ?? 1),
    RELEASE_CRONS: releaseCrons(f, p),
  };

  const wanted = [
    f.pipeline.seo && "agents-daily.yml",
    f.pipeline.publish && "agents-release.yml",
    f.pipeline.linkfix && "agents-linkfix.yml",
  ].filter(Boolean);

  const files = {};
  for (const w of wanted) {
    let t = readFileSync(join(TEMPLATES, w), "utf8");
    for (const [k, v] of Object.entries(vars)) t = t.replaceAll(`{{${k}}}`, v);
    const left = t.match(/\{\{[A-Z_]+\}\}/g);
    if (left) die(`${key}/${w}: 치환되지 않은 자리표시자 ${[...new Set(left)].join(", ")}`);
    files[w] = t;
  }
  return { f, p, files };
}

function cmdRender() {
  const key = arg("site") || die("--site <key> 가 필요하다");
  const { files } = render(key);
  const out = arg("out");
  for (const [name, body] of Object.entries(files)) {
    if (out) { mkdirSync(out, { recursive: true }); writeFileSync(join(out, name), body); console.log(`  ${join(out, name)}`); }
    else console.log(`\n────── ${name} ──────\n${body}`);
  }
}

function cmdSync() {
  const only = arg("site");
  const dry = flag("dry-run");
  const sites = fleet().sites.filter((s) => !only || s.key === only);
  console.log(`\n▶ 함대 배치${dry ? " (미리보기)" : ""} — ${sites.length}개 사이트\n`);

  for (const s of sites) {
    const dir = expand(s.localDir);
    if (!existsSync(dir)) { console.log(`  ⚠ ${s.label}: 로컬 폴더 없음 (${s.localDir}) — 건너뜀`); continue; }
    if (!existsSync(join(dir, ".git"))) { console.log(`  ⚠ ${s.label}: git 저장소 아님 — 먼저 초기화 필요`); continue; }

    // 남의 미커밋 변경 위에 덮어쓰지 않는다.
    const dirty = execFileSync("git", ["--no-optional-locks", "status", "--porcelain", ".github/workflows"],
      { cwd: dir, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
    if (dirty) console.log(`  ⚠ ${s.label}: .github/workflows 에 미커밋 변경이 있다 —\n${dirty.split("\n").map((l) => "      " + l).join("\n")}`);

    const { files } = render(s.key);
    const wf = join(dir, ".github", "workflows");
    if (!dry) mkdirSync(wf, { recursive: true });
    const changed = [];
    for (const [name, body] of Object.entries(files)) {
      const target = join(wf, name);
      const before = existsSync(target) ? readFileSync(target, "utf8") : null;
      if (before === body) continue;
      changed.push(`${name}${before ? " (갱신)" : " (신규)"}`);
      if (!dry) writeFileSync(target, body);
    }
    // 폐기된 워크플로를 지운다. API 키 기반 발행(agents-publish)은 재고 방출(agents-release)로 바뀌었다.
    for (const old of RETIRED) {
      const t = join(wf, old);
      if (existsSync(t) && readFileSync(t, "utf8").includes("중앙 저장소 템플릿에서 생성")) {
        changed.push(`${old} (폐기)`);
        if (!dry) execFileSync("git", ["rm", "-q", "--", `.github/workflows/${old}`], { cwd: dir });
      }
    }
    // .fleet/state 를 커밋 대상으로 둔다 — 에이전트 산출물이 여기 쌓인다.
    const keep = join(dir, ".fleet", "state", ".gitkeep");
    if (!dry && !existsSync(keep)) { mkdirSync(join(dir, ".fleet", "state"), { recursive: true }); writeFileSync(keep, ""); }

    console.log(`  ${changed.length ? "✎" : "·"} ${s.label.padEnd(16)} ${changed.length ? changed.join(", ") : "변경 없음"}`);
  }
  console.log(dry ? "\n미리보기였습니다. --dry-run 을 빼면 실제로 씁니다.\n" : "\n배치 완료. 각 저장소에서 커밋·푸시하면 크론이 시작됩니다.\n");
}

function cmdStatus() {
  console.log(`\n▶ 함대 배치 현황\n`);
  console.log("| 사이트 | 저장소 | 로컬 | 워크플로 | 시크릿 | 킬스위치 |");
  console.log("|---|---|---|---|---|---|");
  for (const s of fleet().sites) {
    const dir = expand(s.localDir);
    const wf = join(dir, ".github", "workflows");
    const ours = existsSync(wf) ? readdirSync(wf).filter((f) => f.startsWith("agents-")) : [];
    const want = [s.pipeline.seo && "daily", s.pipeline.publish && "release", s.pipeline.linkfix && "linkfix"].filter(Boolean).length;
    const secrets = (gh(["secret", "list", "-R", s.repo]) || "").split("\n").filter(Boolean).length;
    const vars = gh(["variable", "list", "-R", s.repo]) || "";
    const off = /AGENTS_ENABLED\s+false/.test(vars) ? "🛑 꺼짐" : "가동";
    console.log(`| ${s.label} | \`${s.repo}\` | ${existsSync(dir) ? "○" : "✖"} | ${ours.length}/${want} | ${secrets} | ${off} |`);
  }
  console.log();
}

/**
 * 배치한 워크플로를 각 저장소에 올린다.
 *
 * 우리 파일만 스테이징한다 — `git add -A` 를 돌리면 상대가 진행 중인 작업이
 * 같이 올라간다. 크론은 기본 브랜치에 있어야 돌기 때문에 main으로 나간다.
 */
function cmdPush() {
  const only = arg("site");
  const dry = flag("dry-run");
  const sites = fleet().sites.filter((s) => !only || s.key === only);
  console.log(`\n▶ 워크플로 푸시${dry ? " (미리보기)" : ""} — ${sites.length}개 저장소\n`);

  const git = (dir, args, allowFail = true) => {
    try { return execFileSync("git", ["--no-optional-locks", ...args], { cwd: dir, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim(); }
    catch (e) { if (allowFail) return null; throw e; }
  };

  let pushed = 0, skipped = 0, failed = 0;
  for (const s of sites) {
    const dir = expand(s.localDir);
    const tag = s.label.padEnd(14);
    if (!existsSync(join(dir, ".git"))) { console.log(`  · ${tag} git 저장소 아님 — 건너뜀`); skipped++; continue; }

    const ours = [".github/workflows/agents-daily.yml", ".github/workflows/agents-release.yml",
                  ".github/workflows/agents-linkfix.yml", ".fleet/state/.gitkeep",
                  ".github/agents/fleet.agent.md", ".github/agents/fleet-reviewer.agent.md",
                  ".devcontainer/devcontainer.json", ".devcontainer/setup-fleet.sh"]
      .filter((f) => existsSync(join(dir, f)));
    // 폐기된 워크플로 삭제도 우리 변경이다
    const retired = RETIRED.map((f) => `.github/workflows/${f}`)
      .filter((f) => (git(dir, ["status", "--porcelain", "--", f]) || "").startsWith("D"));
    ours.push(...retired);

    // 우리 파일 중 실제로 변경된 것만 본다.
    const status = ours.length ? (git(dir, ["status", "--porcelain", "--", ...ours]) || "") : "";
    if (!status) { console.log(`  · ${tag} 변경 없음`); skipped++; continue; }

    // 남의 미커밋 변경이 있으면 알리되, 우리 파일만 스테이징하므로 함께 올라가지 않는다.
    const otherDirty = (git(dir, ["status", "--porcelain"]) || "").split("\n")
      .filter((l) => l && !ours.some((f) => l.includes(f)));
    if (otherDirty.length) console.log(`  ⚠ ${tag} 다른 미커밋 변경 ${otherDirty.length}건 — 그대로 둡니다`);

    if (dry) { console.log(`  ✎ ${tag} ${status.split("\n").length}개 파일 (미리보기)`); continue; }

    // 규칙: 작업 시작할 때 pull 먼저. 단, 이력이 갈라져 있으면 절대 리베이스하지 않는다 —
    // 공통 조상이 없는 저장소에서 pull --rebase 를 돌리면 전 파일이 충돌하고,
    // abort 하면 스테이징한 것까지 날아간다. 실제로 한 번 겪었다.
    git(dir, ["fetch", "origin"]);
    const branch = git(dir, ["rev-parse", "--abbrev-ref", "HEAD"]) || "main";
    const upstream = `origin/${branch}`;
    if (git(dir, ["rev-parse", "--verify", "--quiet", upstream])) {
      if (!git(dir, ["merge-base", branch, upstream])) {
        console.log(`  ✖ ${tag} 로컬과 ${upstream} 의 이력이 갈라져 있다 (공통 조상 없음) — 건너뜁니다`);
        console.log(`      어느 쪽이 정본인지 정한 뒤 수동으로 정리해야 합니다.`);
        failed++; continue;
      }
      const [ahead, behind] = (git(dir, ["rev-list", "--left-right", "--count", `${branch}...${upstream}`]) || "0\t0").split(/\s+/);
      if (Number(behind) > 0) git(dir, ["pull", "--rebase", "--autostash", "origin", branch]);
    }
    git(dir, ["add", "-A", "--", ...ours]);
    if (!git(dir, ["diff", "--cached", "--name-only"])) { console.log(`  · ${tag} 스테이징된 변경 없음`); skipped++; continue; }

    const msg = `ci(agents): 함대 자동화 워크플로 배치

${s.label} 저장소에 SEO·발행·링크점검 에이전트를 파견한다.
워크플로 원본은 playskang-svg/adbles-agents/templates/workflows 에 있다 —
이 파일을 직접 고치면 다음 sync 에 덮어써진다.

멈추려면: gh variable set AGENTS_ENABLED -R ${s.repo} -b false

Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>`;

    if (git(dir, ["-c", "user.name=sgk", "-c", "user.email=playskang@gmail.com", "commit", "-m", msg]) === null) {
      console.log(`  ✖ ${tag} 커밋 실패`); failed++; continue;
    }
    if (git(dir, ["push"]) === null) { console.log(`  ✖ ${tag} 푸시 실패`); failed++; continue; }
    console.log(`  ✓ ${tag} ${s.repo}`);
    pushed++;
  }
  console.log(`\n푸시 ${pushed} · 건너뜀 ${skipped} · 실패 ${failed}\n`);
}

/**
 * ~/dev/Agent 의 기존 에이전트 원본을 이 저장소로 다시 끌어온다.
 *
 * 원본이 두 곳으로 갈라지는 것을 막는 장치다.
 *   기존 6종(goldkey·rankcheck·autoindex·linkmgr·postgen·titlegen) → 원본은 ~/dev/Agent
 *   신규 2종(linkfix·sitemgr)                                    → 원본은 이 저장소
 * 신규 2종은 ~/dev/Agent 에 심볼릭 링크로 걸어 로컬 스킬 탐색이 되게 한다.
 */
function cmdPullAgents() {
  const VENDORED = ["goldkey", "rankcheck", "autoindex", "linkmgr", "postgen", "titlegen"];
  const OWNED = ["linkfix", "sitemgr"];
  const SRC = join(homedir(), "dev", "Agent");
  const dry = flag("dry-run");
  console.log(`\n▶ 에이전트 원본 동기화${dry ? " (미리보기)" : ""}\n`);

  for (const a of VENDORED) {
    const from = join(SRC, a);
    if (!existsSync(from)) { console.log(`  ⚠ ${a.padEnd(11)} ~/dev/Agent 에 없음 — 건너뜀`); continue; }
    if (!dry) {
      execFileSync("rsync", ["-a", "--delete",
        "--exclude=.env", "--exclude=.env.*", "--exclude=.secrets", "--exclude=node_modules",
        "--exclude=.DS_Store", "--exclude=*.bak",
        "--exclude=data/**/candidates-*.json", "--exclude=data/**/expanded-*raw*.json",
        `${from}/`, join(ROOT, "agents", a) + "/"], { stdio: "inherit" });
    }
    console.log(`  ← ${a.padEnd(11)} ~/dev/Agent/${a} 에서 가져옴`);
  }

  for (const a of OWNED) {
    const link = join(SRC, a);
    const target = join(ROOT, "agents", a);
    const already = existsSync(link);
    if (!dry && !already) {
      execFileSync("ln", ["-sfn", target, link]);
    }
    console.log(`  → ${a.padEnd(11)} ~/dev/Agent/${a} ${already ? "이미 연결됨" : "링크 생성"} (원본은 이 저장소)`);
  }
  console.log(`\n기존 6종은 ~/dev/Agent 가 원본이다. 거기서 고치고 이 명령으로 끌어온다.`);
  console.log(`신규 2종은 이 저장소가 원본이다. 여기서 고치면 링크를 통해 로컬에도 반영된다.\n`);
}

const table = { render: cmdRender, sync: cmdSync, status: cmdStatus, push: cmdPush, "pull-agents": cmdPullAgents };
(table[process.argv[2]] || (() => {
  console.error(`사용법:
  node deploy-fleet.mjs render --site <key> [--out <dir>]
  node deploy-fleet.mjs sync   [--site <key>] [--dry-run]
  node deploy-fleet.mjs status`);
  process.exit(1);
}))();
