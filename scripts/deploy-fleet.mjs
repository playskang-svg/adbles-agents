#!/usr/bin/env node
/**
 * 함대 배치 — 템플릿을 사이트별 워크플로로 렌더링해서 각 저장소에 심는다.
 *
 * 워크플로 파일을 손으로 12번 복사하지 않는다. 템플릿을 고치고 `sync` 를 돌리면
 * 전 저장소가 같은 버전으로 맞춰진다.
 *
 *   node deploy-fleet.mjs render --site <key> [--out <dir>]   # 파일만 생성 (미리보기)
 *   node deploy-fleet.mjs sync   [--site <key>] [--dry-run]   # 로컬 저장소에 반영
 *   node deploy-fleet.mjs status                              # 어느 저장소에 무엇이 깔렸는지
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";
import { execFileSync } from "node:child_process";
import { ROOT, fleet, arg, flag, die } from "../runner/profile.mjs";

const TEMPLATES = join(ROOT, "templates", "workflows");
const AGENTS_REPO = process.env.AGENTS_REPO || "playskang-svg/adbles-agents";
const expand = (p) => p.replace(/^~/, homedir());

const gh = (args) => {
  try { return execFileSync("gh", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim(); }
  catch { return null; }
};

/** 프로필의 빌드 명령을 워크플로에 넣을 수 있는 한 줄로 바꾼다. 비어 있으면 no-op. */
const cmd = (v, fallback = 'echo "이 사이트는 이 단계를 쓰지 않습니다"') => (v && v.trim() ? v.trim() : fallback);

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
  };

  const wanted = [
    f.pipeline.seo && "agents-daily.yml",
    f.pipeline.publish && "agents-publish.yml",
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
    const want = [s.pipeline.seo && "daily", s.pipeline.publish && "publish", s.pipeline.linkfix && "linkfix"].filter(Boolean).length;
    const secrets = (gh(["secret", "list", "-R", s.repo]) || "").split("\n").filter(Boolean).length;
    const vars = gh(["variable", "list", "-R", s.repo]) || "";
    const off = /AGENTS_ENABLED\s+false/.test(vars) ? "🛑 꺼짐" : "가동";
    console.log(`| ${s.label} | \`${s.repo}\` | ${existsSync(dir) ? "○" : "✖"} | ${ours.length}/${want} | ${secrets} | ${off} |`);
  }
  console.log();
}

const table = { render: cmdRender, sync: cmdSync, status: cmdStatus };
(table[process.argv[2]] || (() => {
  console.error(`사용법:
  node deploy-fleet.mjs render --site <key> [--out <dir>]
  node deploy-fleet.mjs sync   [--site <key>] [--dry-run]
  node deploy-fleet.mjs status`);
  process.exit(1);
}))();
