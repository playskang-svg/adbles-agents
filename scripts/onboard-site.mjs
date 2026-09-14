#!/usr/bin/env node
/**
 * 함대에 등록한 신규 저장소를 한 번에 온보딩한다.
 *
 *   node scripts/onboard-site.mjs --site <fleet-key> [--dry-run]
 *
 * 저장소 클론 → 워크플로/Codespace 렌더링 → Actions 시크릿 등록 →
 * Codespaces 시크릿 접근 연결 → 워크플로 푸시 → 안전 점검 실행 순서다.
 * 시크릿 값은 환경변수에서만 읽고 명령 인자나 로그로 내보내지 않는다.
 */
import { readFileSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";
import { spawnSync } from "node:child_process";
import { ROOT, fleet, arg, flag, die } from "../runner/profile.mjs";

const key = arg("site") || die("--site <fleet-key> 가 필요하다");
const dry = flag("dry-run");
const site = fleet().sites.find((s) => s.key === key) || die(`함대에 없는 사이트: ${key}`);
const dir = site.localDir.replace(/^~/, homedir());

// Codespace의 저장소 한정 GITHUB_TOKEN보다 gh 로그인 토큰을 우선한다.
const env = { ...process.env };
delete env.GITHUB_TOKEN;
delete env.GH_TOKEN;

function run(cmd, args, { input, cwd = ROOT, allowFail = false } = {}) {
  if (dry) { console.log(`  · ${cmd} ${args.join(" ")}`); return ""; }
  const r = spawnSync(cmd, args, { cwd, env, input, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] });
  if (r.status !== 0 && !allowFail) die(`${cmd} 실패: ${(r.stderr || r.stdout || "").trim().split("\n").at(-1)}`);
  return r.status === 0 ? (r.stdout || "").trim() : null;
}

console.log(`\n▶ 신규 저장소 온보딩 — ${site.label} (${site.repo})${dry ? " · 미리보기" : ""}\n`);

if (!existsSync(join(dir, ".git"))) {
  mkdirSync(join(dir, ".."), { recursive: true });
  run("gh", ["repo", "clone", site.repo, dir]);
  console.log("  ✓ 저장소 클론");
} else console.log("  · 로컬 저장소 있음");

run("node", [join(ROOT, "scripts", "deploy-fleet.mjs"), "sync", "--site", key]);
run("node", [join(ROOT, "scripts", "render-codespace.mjs"), "--site", key]);
console.log("  ✓ 워크플로·Codespaces 설정 렌더링");

const required = [
  "AGENTS_DEPLOY_KEY",
  ...(site.pipeline.seo ? ["NAVER_AD_API_KEY", "NAVER_AD_SECRET_KEY", "NAVER_AD_CUSTOMER_ID"] : []),
  ...(site.pipeline.publish ? ["CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID"] : []),
  ...((site.pipeline.seo || site.pipeline.publish) ? ["GOOGLE_SA_KEY"] : []),
];
const codespaceWanted = [
  ...(site.pipeline.publish ? ["ANTHROPIC_API_KEY"] : []),
  ...required,
];

const listed = dry ? [] : (run("gh", ["secret", "list", "-R", site.repo]) || "")
  .split("\n").filter(Boolean).map((line) => line.split(/\s+/)[0]);
const have = new Set(listed);
const missingSource = [];
for (const name of required) {
  if (have.has(name)) continue;
  const value = process.env[name];
  if (!value) { missingSource.push(name); continue; }
  run("gh", ["secret", "set", name, "-R", site.repo], { input: value });
  console.log(`  ✓ Actions 시크릿 ${name}`);
}

if (!dry) {
  const repoId = run("gh", ["api", `repos/${site.repo}`, "--jq", ".id"]);
  const userSecrets = new Set(JSON.parse(run("gh", ["api", "user/codespaces/secrets?per_page=100"]) || "{}").secrets?.map((s) => s.name) || []);
  for (const name of codespaceWanted) {
    if (userSecrets.has(name)) {
      run("gh", ["api", "--method", "PUT", `user/codespaces/secrets/${name}/repositories/${repoId}`]);
      console.log(`  ✓ Codespaces 접근 ${name}`);
    } else if (process.env[name]) {
      run("gh", ["secret", "set", name, "--app", "codespaces", "--repos", site.repo], { input: process.env[name] });
      console.log(`  ✓ Codespaces 시크릿 ${name}`);
    } else if (!missingSource.includes(name)) missingSource.push(name);
  }
}

run("node", [join(ROOT, "scripts", "deploy-fleet.mjs"), "push", "--site", key]);
console.log("  ✓ 설정 커밋·푸시");

if (missingSource.length) {
  console.error(`\n✖ 원본 시크릿이 없어 온보딩 미완료: ${[...new Set(missingSource)].join(", ")}\n`);
  process.exitCode = 2;
} else if (site.pipeline.publish) {
  run("gh", ["workflow", "run", "agents-release.yml", "-R", site.repo, "-f", "dry_run=true", "-f", "count=1"]);
  console.log("  ✓ 자동발행 안전 점검 시작");
}

console.log("\n온보딩 작업 종료\n");
