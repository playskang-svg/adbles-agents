#!/usr/bin/env node
/**
 * 에이전트가 만든 변경을 커밋하고 밀어 올린다.
 *
 * 사람이 없는 자리라 커밋 메시지를 기계가 짓는다. 나중에 무엇이 왜 바뀌었는지
 * 되짚어야 하므로, 어떤 에이전트가 어떤 파일을 왜 건드렸는지 본문에 남긴다.
 *
 *   node commit.mjs --site <key> --stage publish|linkfix
 */
import { readFileSync, existsSync, readdirSync } from "node:fs";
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

// 에이전트 산출물(.fleet/state)만 뺀다 — 그건 state.mjs 가 따로 커밋한다.
// 재고(.fleet/inventory)와 대기열(.fleet/queue)은 여기서 같이 나가야 한다.
sh(["add", "-A", "--", ".", ":!.fleet/state"]);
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
} else if (stage === "inventory") {
  const inv = join(WORKSPACE, ".fleet", "inventory");
  const n = existsSync(inv) ? readdirSync(inv).filter((f) => f.endsWith(".json")).length : 0;
  subject = `chore(inventory): ${s.label} 발행 재고 적재`;
  body.push(`미리 써둔 글을 재고에 넣었다. 현재 재고 ${n}건.`);
  body.push("발행은 agents-release 워크플로가 하루치씩 꺼내서 한다.");
} else if (stage === "affiliate") {
  subject = `chore(affiliate): ${s.label} 제휴링크 갱신`;
  body.push("품절·단종 상품 교체, 제휴링크 없던 글에 매핑 추가.");
  body.push("가격·재고 단정 표현은 조건 표현으로 바꾼다 — 다음 주에 거짓이 되는 문장을 남기지 않는다.");
} else if (stage === "crosslink") {
  subject = `feat(links): ${s.label} 우리 사이트 간 연결`;
  body.push("crosslink 계획에 따라 본문 인라인·하단 임베딩·연관 사이트 섹션으로 연결했다.");
} else if (stage === "crosslink-queue") {
  // Actions가 만드는 것은 대기열뿐이다 — 본문은 아직 안 건드렸다.
  // "연결했다"라고 쓰면 거짓이라 stage:"crosslink" 와 문구를 분리한다.
  const q = join(WORKSPACE, ".fleet", "queue", "crosslink.json");
  const j = existsSync(q) ? JSON.parse(readFileSync(q, "utf8")) : null;
  subject = `chore(queue): ${s.label} 사이트 간 연결 대기열 적재`;
  body.push(`중앙의 연결 계획을 대기열로 옮겼다${j ? ` — 짝 ${j.pairs}건, 방식 ${j.modes.join(", ")}` : ""}.`);
  body.push("실제 반영은 Codespace·맥이 대기열을 읽어서 한다. 이 커밋은 본문을 고치지 않는다.");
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
// 누가 썼는지 정직하게 남긴다 — Codespace 의 Copilot 이 쓴 커밋에 Claude 서명을 달지 않는다.
const EXECUTOR = process.env.FLEET_EXECUTOR || (process.env.GITHUB_ACTIONS ? "github-actions" : "claude-local");
body.push(`실행자: ${EXECUTOR}`);
if (EXECUTOR === "claude-local") body.push("Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>");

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
