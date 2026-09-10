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
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { ROOT, WORKSPACE, site, arg } from "./profile.mjs";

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
  // 방출 커밋은 글 추가와 재고 삭제를 함께 담는다. 되돌리면 재고 파일도 되살아난다 —
  // 그대로 두면 다음 회차에 같은 불량 글을 또 꺼내 무한히 되풀이한다. 막음 표시를 단다.
  const rf = join(process.env.RUNNER_TEMP || "/tmp", "released.json");
  const rel = existsSync(rf) ? JSON.parse(readFileSync(rf, "utf8")) : [];
  let marked = 0;
  for (const r of rel) {
    const mp = join(WORKSPACE, ".fleet", "inventory", (r.patch || "").replace(/\.patch$/, ".json"));
    if (!existsSync(mp)) continue;
    const m = JSON.parse(readFileSync(mp, "utf8"));
    m.blocked = "발행 후 라이브 검증 실패로 되돌림 — 원인 확인 전까지 다시 꺼내지 않는다";
    m.blockedAt = new Date().toISOString();
    writeFileSync(mp, JSON.stringify(m, null, 2));
    marked++;
  }
  if (marked) {
    run("git", ["add", ".fleet/inventory"]);
    run("git", ["commit", "-m", `chore(inventory): ${s.label} 되돌린 글 ${marked}건 막음 표시`]);
  }
  run("git", ["push"]);
  console.log(`  되돌림 커밋을 푸시했습니다${marked ? ` (재고 ${marked}건 막음 표시)` : ""}.`);
}

// 자체 배포 워크플로가 있는 사이트는 그걸 다시 불러 되돌린 소스로 재배포한다.
if (s.profile.build?.deployedBy === "workflow" && s.profile.build?.workflow) {
  const t = run("node", [join(ROOT, "runner", "trigger-deploy.mjs"), "--workflow", s.profile.build.workflow]);
  console.log(`  재배포(${s.profile.build.workflow}) → ${t === null ? "실패" : "완료"}`);
}

// 배포까지 되돌려야 라이브가 복구된다. wrangler 로 직접 배포하는 사이트.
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
