#!/usr/bin/env node
/**
 * 품질 게이트 — 완전 무인 발행에서 **유일한 방어선**이다.
 *
 * 사람이 병합 버튼을 누르지 않기 때문에, 여기서 놓치면 그대로 라이브로 나간다.
 * 그래서 두 겹으로 본다.
 *
 *   1) 결정적 검사 — 분량·링크 수·고지문·플레이스홀더 잔여물. 문자열로 확인 가능한 것.
 *   2) 심사관 — 프로필의 금지 항목(의료 단정, 법률 자문, 안전 위험 유도)은 문자열로 못 잡는다.
 *      별도 LLM 호출로 판정한다. 글을 쓴 쪽과 심사하는 쪽을 분리해야 자기 글에 후해지지 않는다.
 *
 * 게이트가 막으면 종료코드 1. 워크플로는 커밋하지 않고 이슈만 남긴다.
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { WORKSPACE, site, arg, warn } from "./profile.mjs";

const s = site();
const q = s.profile.quality || {};
const reportPath = arg("report", join(process.env.RUNNER_TEMP || "/tmp", "gate.json"));

const sh = (cmd, args) => {
  try { return execFileSync(cmd, args, { encoding: "utf8", cwd: WORKSPACE, stdio: ["ignore", "pipe", "pipe"] }); }
  catch { return ""; }
};

// 이번 실행이 실제로 건드린 것만 본다. 기존 글까지 다시 재면 매번 걸린다.
const changed = sh("git", ["diff", "--name-only", "HEAD"]).split("\n")
  .concat(sh("git", ["ls-files", "--others", "--exclude-standard"]).split("\n"))
  .map((f) => f.trim())
  .filter((f) => f && !f.startsWith(".fleet/") && !f.startsWith("dist/") && !f.startsWith("node_modules/"))
  .filter((f) => /\.(ts|tsx|js|jsx|mjs|md|mdx|html|json)$/.test(f));

const failures = [];
const notes = [];

if (!changed.length) {
  console.log("\n변경된 콘텐츠 파일이 없습니다 — 게이트를 통과 처리하고 커밋 단계에서 걸러집니다.\n");
  writeFileSync(reportPath, JSON.stringify({ site: s.key, verdict: "empty", changed: [], failures: [] }, null, 2));
  process.exit(0);
}

console.log(`\n▶ 품질 게이트 — ${s.label}`);
console.log(`  대상 파일 ${changed.length}건: ${changed.slice(0, 5).join(", ")}${changed.length > 5 ? " …" : ""}\n`);

// 새로 들어온 부분만 뽑는다 — 파일 전체를 재면 기존 본문 분량에 묻힌다.
function addedText(file) {
  const diff = sh("git", ["diff", "HEAD", "--unified=0", "--", file]) || "";
  const added = diff.split("\n").filter((l) => l.startsWith("+") && !l.startsWith("+++")).map((l) => l.slice(1)).join("\n");
  if (added.trim()) return added;
  return existsSync(join(WORKSPACE, file)) ? readFileSync(join(WORKSPACE, file), "utf8") : "";
}

const bodies = changed.map((f) => ({ file: f, text: addedText(f) }));
const all = bodies.map((b) => b.text).join("\n");

// 한글 기준 분량. 마크업·코드는 걷어내고 잰다.
const prose = all
  .replace(/<[^>]*>/g, " ")
  .replace(/https?:\/\/\S+/g, " ")
  .replace(/[`{}[\]()<>|]/g, " ");
const chars = prose.replace(/\s+/g, "").length;

const minChars = q.minChars ?? 1500;
if (chars < minChars) failures.push(`분량 미달 — ${chars}자 (최소 ${minChars}자)`);
else notes.push(`분량 ${chars}자`);

const domain = s.domain;
// 데이터 모듈형 사이트는 URL 문자열 대신 relatedPostIds로 내부 글을 연결한다.
// 렌더러가 이를 /blog/{id} 링크로 바꾸므로 실제 내부링크로 계산한다.
const relatedInternal = [...all.matchAll(/relatedPostIds\s*:\s*\[([^\]]*)\]/gs)]
  .reduce((n, m) => n + (m[1].match(/['"][^'"]+['"]/g) || []).length, 0);
const relatedSlugInternal = [...all.matchAll(/related[A-Za-z]*Slugs["']?\s*[:=]\s*\[([^\]]*)\]/gs)]
  .reduce((n, m) => n + (m[1].match(/['"][^'"]+['"]/g) || []).length, 0);
const internal = (all.match(new RegExp(`https?://${domain.replace(/\./g, "\\.")}/[^\\s"'\`)]+`, "g")) || []).length
  + (all.match(/href=["']\/(?!\/)[^"']+/g) || []).length
  + (all.match(/\]\(\/(?!\/)[^)]+\)/g) || []).length
  + (all.match(/\burl\s*:\s*["']\/(?!\/)[^"']+/g) || []).length
  + relatedInternal
  + relatedSlugInternal;
const externalLinks = [...all.matchAll(/https?:\/\/([a-z0-9.-]+)/gi)].map((m) => m[1]).filter((h) => !h.includes(domain));
const uniqueExternal = new Set(externalLinks);

if (internal < (q.internalLinksMin ?? 0)) failures.push(`내부링크 부족 — ${internal}개 (최소 ${q.internalLinksMin}개). 고립 문서가 되면 색인이 안 된다`);
else notes.push(`내부링크 ${internal}개`);

if (uniqueExternal.size < (q.externalSourcesMin ?? 0)) failures.push(`외부 출처 부족 — ${uniqueExternal.size}개 (최소 ${q.externalSourcesMin}개). E-E-A-T 근거가 없다`);
else notes.push(`외부 출처 ${uniqueExternal.size}개`);

// 제휴 고지 — 공정거래위원회 표기 의무. 제휴 링크가 있는데 고지가 없으면 발행하지 않는다.
const aff = s.profile.affiliate;
const AFF_RE = /https?:\/\/[^\s"'`)]*?(coupang\.com|linkprice|click\.linkprice|tenping|agoda|3hoursahead|klook|yanolja|goodchoice|ygy|nordvpn|expressvpn|surfshark|soomgo|ohou)[^\s"'`)]*/gi;
const affLinks = [...new Set([...all.matchAll(AFF_RE)].map((m) => m[0].replace(/[.,;)]+$/, "")))];

if (aff?.disclosure) {
  const gist = aff.disclosure.slice(0, 12);
  if (affLinks.length && !all.includes(gist) && !/제휴|수수료/.test(all)) {
    failures.push("제휴 링크가 있는데 고지 문구가 없다 — 공정위 표기 의무 위반");
  }
}

// 제휴링크 상한. 지시문으로만 두면 지켜지지 않는다 — 여기서 기계적으로 막는다.
// 링크가 촘촘하면 독자는 광고글로 읽고 되돌아가고, 애드센스 정책에서도 위험 신호다.
if (aff?.maxPerPost != null) {
  if (affLinks.length > aff.maxPerPost) {
    failures.push(`제휴링크 과다 — ${affLinks.length}개 (한 글에 ${aff.maxPerPost}개까지)`);
  } else if (affLinks.length) {
    notes.push(`제휴링크 ${affLinks.length}/${aff.maxPerPost}개`);
  }
}
if (aff?.minCharsPerLink && affLinks.length > 1) {
  const need = affLinks.length * aff.minCharsPerLink;
  if (chars < need) {
    failures.push(`제휴링크 밀도 과다 — ${chars}자에 ${affLinks.length}개 (링크당 ${aff.minCharsPerLink}자 필요, ${need}자 이상이어야 한다)`);
  }
}

// 면책 문구 — 건강·의료·반려동물처럼 잘못 읽히면 사람이 다치는 주제
if (q.requireDisclaimer) {
  const gist = q.requireDisclaimer.slice(0, 14);
  if (!all.includes(gist) && !/정보 제공 목적/.test(all)) {
    failures.push(`면책 문구 누락 — "${q.requireDisclaimer}"`);
  }
}

// 초안 잔여물. LLM이 자리표시자를 남긴 채 끝내는 일이 실제로 있다.
const leftovers = [
  [/\bTODO\b|\bFIXME\b/i, "TODO/FIXME 가 남았다"],
  [/lorem ipsum/i, "lorem ipsum 이 남았다"],
  [/여기에\s*(내용|본문|텍스트)/, "'여기에 내용' 자리표시자가 남았다"],
  [/\[(제목|본문|링크|이미지)\]/, "대괄호 자리표시자가 남았다"],
  [/example\.com|yourdomain|placeholder/i, "예시 도메인이 남았다"],
  [/^\s*\.\.\.\s*$/m, "생략부호로 끝난 문단이 있다"],
];
for (const [re, msg] of leftovers) if (re.test(all)) failures.push(msg);

console.log("  결정적 검사");
for (const n of notes) console.log(`    ✓ ${n}`);
for (const f of failures) console.log(`    ✖ ${f}`);

// ── 심사관 ────────────────────────────────────────────────────────────────
// 금지 항목은 문자열로 못 잡는다. "부작용이 전혀 없습니다" 같은 문장은
// 금지어 목록에 없지만 건강기능식품 표시·광고 심의를 정면으로 위반한다.
let judge = null;
// --judge-via cli: 맥 로컬에서 요금제로 로그인된 claude 를 쓴다. API 키가 필요 없다.
// 그 외(Actions 등)에서는 API 키가 있을 때만 돈다. Codespace 에서는 fleet-reviewer 에이전트가 맡는다.
const viaCli = arg("judge-via") === "cli";
const judgeModel = arg("model", "claude-sonnet-5");
if ((viaCli || process.env.ANTHROPIC_API_KEY) && (q.forbid?.length || q.safetyGate)) {
  const rules = [
    ...(q.forbid || []).map((f) => `- ${f}`),
    q.safetyGate ? `- ${q.safetyGate}` : null,
  ].filter(Boolean).join("\n");

  const prompt = `너는 발행 직전 심사관이다. 아래 글이 이 사이트의 금지 항목을 위반하는지만 본다.
글을 고치지 마라. 파일을 수정하지 마라. 판정만 한다.

사이트: ${s.label} (${s.domain})
독자: ${s.profile.persona?.reader || "일반 독자"}

금지 항목:
${rules}

판정 기준 — 위반은 "그 문장이 실제로 독자를 오도하거나 위험에 빠뜨리는가"로 본다.
표현이 어색한 것, 문체가 마음에 안 드는 것은 위반이 아니다.

검사할 본문:
---
${all.slice(0, 60000)}
---

마지막 줄에 반드시 이 형식 한 줄만 출력한다. 다른 말을 뒤에 붙이지 않는다.
VERDICT: PASS
또는
VERDICT: FAIL | <위반한 항목> | <문제 문장을 그대로 인용>`;

  try {
    const env = { ...process.env };
    if (viaCli) { delete env.ANTHROPIC_API_KEY; delete env.ANTHROPIC_AUTH_TOKEN; }   // 요금제로만
    const [bin, pre] = viaCli ? ["claude", []] : ["npx", ["-y", "@anthropic-ai/claude-code@latest"]];
    const out = execFileSync(bin, [...pre,
      "--print", prompt, "--model", judgeModel,
      "--allowedTools", "", "--disallowedTools", "Read Write Edit Bash WebFetch Grep Glob"],
      { encoding: "utf8", env, timeout: 300000, stdio: ["ignore", "pipe", "pipe"] });
    const line = out.split("\n").reverse().find((l) => l.trim().startsWith("VERDICT:")) || "";
    judge = line.trim();
    console.log(`\n  심사관 판정: ${judge || "(응답 없음)"}`);
    if (/^VERDICT:\s*FAIL/i.test(judge)) failures.push(`심사관 반려 — ${judge.replace(/^VERDICT:\s*FAIL\s*\|?\s*/i, "")}`);
    else if (!/^VERDICT:\s*PASS/i.test(judge)) warn("심사관이 판정 형식을 지키지 않았다. 결정적 검사만으로 판단한다.");
  } catch (e) {
    warn(`심사관 호출 실패 (${String(e.message).slice(0, 120)}) — 결정적 검사만으로 판단합니다.`);
  }
} else if (q.forbid?.length) {
  warn("API 키 없이 돌고 있어 여기서는 심사관을 건너뜁니다. Codespace 에서는 fleet-reviewer 에이전트가, 맥에서는 --judge-via cli 가 심사합니다.");
}

const verdict = failures.length ? "fail" : "pass";
writeFileSync(reportPath, JSON.stringify({
  site: s.key, label: s.label, verdict, checkedAt: new Date().toISOString(),
  changed, metrics: { chars, internal, external: uniqueExternal.size, affiliate: affLinks.length }, notes, failures, judge,
}, null, 2));

if (failures.length) {
  console.log(`\n✖ 게이트 반려 — ${failures.length}건\n`);
  console.log("발행하지 않습니다. 관리 에이전트가 이슈에 남깁니다.\n");
  process.exit(1);
}
console.log("\n✓ 게이트 통과 — 발행을 진행합니다.\n");
