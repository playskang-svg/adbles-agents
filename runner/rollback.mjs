#!/usr/bin/env node
/**
 * 발행 뒤 라이브가 깨졌을 때 되돌린다.
 *
 * 무인 운전에서 되돌릴 줄 모르는 것이 가장 위험하다. reset이 아니라 revert를 쓴다 —
 * 이미 푸시된 커밋을 지우면 다른 환경의 작업 트리가 어긋난다.
 *
 *   node rollback.mjs --site <key> --sha <커밋>
 */
import { execFileSync } from "node:child_process";
import { WORKSPACE, site, arg } from "./profile.mjs";

const s = site();
const sha = arg("sha");
if (!sha || sha === "") { console.log("되돌릴 커밋이 없습니다 — 발행 전에 실패했습니다."); process.exit(0); }

const run = (cmd, args, allowFail = true) => {
  try { return execFileSync(cmd, args, { encoding: "utf8", cwd: WORKSPACE, stdio: ["ignore", "pipe", "pipe"] }).trim(); }
  catch (e) { if (allowFail) { console.error(`  (실패) ${cmd} ${args.slice(0, 2).join(" ")}: ${String(e.message).slice(0, 200)}`); return null; } throw e; }
};

console.log(`\n▶ 롤백 — ${s.label} / ${sha.slice(0, 8)}\n`);

run("git", ["config", "user.name", "adbles-agents[bot]"]);
run("git", ["config", "user.email", "adbles-agents@users.noreply.github.com"]);
run("git", ["reset", "--hard", "HEAD"]);
run("git", ["pull", "--rebase", "--autostash", "origin", process.env.GITHUB_REF_NAME || "main"]);

const reverted = run("git", ["revert", "--no-edit", sha]);
if (reverted === null) {
  console.error("revert 실패 — 수동 개입이 필요합니다.");
} else {
  run("git", ["push"]);
  console.log("  되돌림 커밋을 푸시했습니다.");
}

// 배포까지 되돌려야 라이브가 복구된다. 배포를 에이전트가 하는 사이트만 해당한다.
if (s.profile.build?.deployedBy === "agent" && process.env.CLOUDFLARE_API_TOKEN) {
  console.log("  되돌린 소스로 재배포합니다…");
  const b = s.profile.build;
  for (const step of [b.install, b.build, b.deploy].filter(Boolean)) {
    const r = run("bash", ["-lc", step]);
    console.log(`    ${step} → ${r === null ? "실패" : "성공"}`);
  }
}

const repo = process.env.GITHUB_REPOSITORY || s.repo;
const runUrl = `${process.env.GITHUB_SERVER_URL || "https://github.com"}/${repo}/actions/runs/${process.env.GITHUB_RUN_ID || ""}`;
const body = `${s.label} 자동 발행 후 라이브 검증에 실패해 커밋 \`${sha}\` 를 되돌렸습니다.

실행 로그: ${runUrl}

**같은 일이 반복되면** 저장소 변수 \`AUTOPUBLISH_ENABLED\` 를 \`false\` 로 두어 자동 발행만 멈출 수 있습니다.
전체 자동화를 멈추려면 \`AGENTS_ENABLED\` 를 \`false\` 로 둡니다.`;

run("gh", ["issue", "create", "-R", repo,
  "--title", `🔴 자동 발행 롤백 — ${s.label} (${new Date().toISOString().slice(0, 10)})`,
  "--body", body]);

console.log("\n롤백 완료. 이슈로 남겼습니다.\n");
