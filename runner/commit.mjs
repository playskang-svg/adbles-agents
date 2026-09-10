#!/usr/bin/env node
/**
 * 에이전트가 만든 변경을 커밋하고 밀어 올린다.
 *
 * 사람이 없는 자리라 커밋 메시지를 기계가 짓는다. 나중에 무엇이 왜 바뀌었는지
 * 되짚어야 하므로, 어떤 에이전트가 어떤 파일을 왜 건드렸는지 본문에 남긴다.
 *
 *   node commit.mjs --site <key> --stage publish|linkfix
 */
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { WORKSPACE, site, arg, stateDir, setOutput } from "./profile.mjs";

const s = site();
const stage = arg("stage", "publish");

const sh = (args, allowFail = false) => {
  try { return execFileSync("git", args, { encoding: "utf8", cwd: WORKSPACE, stdio: ["ignore", "pipe", "pipe"] }).trim(); }
  catch (e) { if (allowFail) return null; throw e; }
};

sh(["config", "user.name", "adbles-agents[bot]"]);
sh(["config", "user.email", "adbles-agents@users.noreply.github.com"]);

// 상태 디렉터리는 별도 커밋으로 나간다. 글 커밋에 섞이면 diff가 지저분해진다.
sh(["add", "-A", "--", ".", ":!.fleet"]);
const staged = sh(["diff", "--cached", "--name-only"]).split("\n").filter(Boolean);

if (!staged.length) {
  console.log(`\n변경 없음 — ${stage} 커밋을 건너뜁니다.\n`);
  setOutput("published", "false");
  process.exit(0);
}

console.log(`\n▶ ${stage} 커밋 — ${staged.length}개 파일`);
for (const f of staged.slice(0, 20)) console.log(`    ${f}`);
if (staged.length > 20) console.log(`    … 외 ${staged.length - 20}개`);

let subject, body = [];
if (stage === "publish") {
  const gate = join(process.env.RUNNER_TEMP || "/tmp", "gate.json");
  const g = existsSync(gate) ? JSON.parse(readFileSync(gate, "utf8")) : null;
  subject = `feat(content): ${s.label} 신규 글 발행`;
  if (g?.metrics) body.push(`분량 ${g.metrics.chars}자 · 내부링크 ${g.metrics.internal}개 · 외부출처 ${g.metrics.external}개`);
  body.push("품질 게이트 통과. postgen 자동 집필.");
} else if (stage === "linkfix") {
  const lf = join(stateDir("linkfix", s.key), "latest.json");
  const r = existsSync(lf) ? JSON.parse(readFileSync(lf, "utf8")) : null;
  subject = `fix(links): ${s.label} 링크·구조 결함 수정`;
  if (r) {
    const kinds = [...new Set(r.findings.filter((f) => r.autoFixable.includes(f.kind)).map((f) => f.kind))];
    body.push(`linkfix ${r.pagesCrawled}쪽 크롤 — 수정 유형: ${kinds.join(", ") || "없음"}`);
  }
} else {
  subject = `chore(agents): ${s.label} ${stage}`;
}

body.push("");
body.push(`실행: ${process.env.GITHUB_SERVER_URL || "https://github.com"}/${process.env.GITHUB_REPOSITORY || s.repo}/actions/runs/${process.env.GITHUB_RUN_ID || "local"}`);
body.push("");
body.push("Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>");

sh(["commit", "-m", subject, "-m", body.join("\n")]);

// 다른 워크플로가 먼저 밀었을 수 있다. 리베이스로 얹은 뒤 민다.
const branch = process.env.GITHUB_REF_NAME || "main";
sh(["pull", "--rebase", "--autostash", "origin", branch], true);

if (sh(["push"], true) === null) {
  console.error("\n✖ 푸시 실패. 커밋은 로컬에 남아 있고 다음 회차에 다시 시도합니다.\n");
  setOutput("published", "false");
  process.exit(1);
}

const sha = sh(["rev-parse", "HEAD"]);
console.log(`\n✓ 발행 커밋 ${sha.slice(0, 8)} — ${subject}\n`);
setOutput("published", "true");
setOutput("sha", sha);
