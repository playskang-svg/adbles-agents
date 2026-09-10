#!/usr/bin/env node
/**
 * 사이트 자체 배포 워크플로를 호출하고 끝날 때까지 기다린다.
 *
 * Actions 봇(GITHUB_TOKEN)이 푸시한 커밋은 다른 워크플로를 트리거하지 않는다 —
 * GitHub 이 무한 루프를 막으려고 그렇게 해 두었다. 그래서 방출 커밋을 푸시해도
 * 이사팁스·VPN·뉴트리핏의 기존 배포 워크플로는 조용히 안 돈다. 여기서 직접 부른다.
 * (workflow_dispatch 는 예외로 허용된다.)
 *
 * 기다리는 이유 — 배포가 끝나기 전에 라이브를 검증하면 옛 버전을 보고 "새 글 404"로 오판한다.
 *
 *   node trigger-deploy.mjs --workflow deploy.yml --sha <커밋> [--timeout 1200]
 */
import { execFileSync } from "node:child_process";
import { arg, die } from "./profile.mjs";

const wf = arg("workflow") || die("--workflow 가 필요하다");
const sha = arg("sha");
const timeout = Number(arg("timeout", 1200)) * 1000;
const repo = process.env.GITHUB_REPOSITORY || die("GITHUB_REPOSITORY 가 없다 — Actions 안에서만 돈다");
const ref = process.env.GITHUB_REF_NAME || "main";

const gh = (args) => execFileSync("gh", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const since = new Date(Date.now() - 5000).toISOString();
console.log(`\n▶ 배포 호출 — ${wf} (${ref}${sha ? ` · ${sha.slice(0, 8)}` : ""})`);
gh(["workflow", "run", wf, "-R", repo, "--ref", ref]);

// 방금 부른 실행을 찾는다. 호출 직후엔 목록에 안 뜰 수 있어 잠시 기다린다.
let run = null;
for (let i = 0; i < 20 && !run; i++) {
  await sleep(6000);
  const list = JSON.parse(gh(["run", "list", "-R", repo, "--workflow", wf, "--event", "workflow_dispatch",
    "--limit", "5", "--json", "databaseId,createdAt,headSha,status,conclusion,url"]) || "[]");
  run = list.find((r) => r.createdAt >= since && (!sha || r.headSha === sha)) || list.find((r) => r.createdAt >= since);
}
if (!run) die(`${wf} 실행을 찾지 못했다 — 호출은 됐지만 목록에 안 잡힌다. 수동 확인이 필요하다`);
console.log(`  실행 ${run.databaseId} — ${run.url}`);

const start = Date.now();
while (Date.now() - start < timeout) {
  const r = JSON.parse(gh(["run", "view", String(run.databaseId), "-R", repo, "--json", "status,conclusion"]));
  if (r.status === "completed") {
    if (r.conclusion === "success") { console.log(`  ✓ 배포 완료 (${Math.round((Date.now() - start) / 1000)}초)\n`); process.exit(0); }
    die(`배포 워크플로가 ${r.conclusion} 로 끝났다 — ${run.url}`);
  }
  process.stdout.write(`\r  진행 중 ${Math.round((Date.now() - start) / 1000)}초`);
  await sleep(15000);
}
die(`배포가 ${timeout / 60000}분 안에 끝나지 않았다 — ${run.url}`);
