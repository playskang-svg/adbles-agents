#!/usr/bin/env node
/**
 * linkfix 결과를 두 갈래로 나눈다 — 고칠 것과 보고만 할 것.
 *
 * 전부 고치게 두면 안 된다. 죽은 외부 링크를 "고치라"고 하면 그럴듯한 대체 URL을
 * 지어내고, 고아 문서를 "고치라"고 하면 아무 데나 링크를 박는다.
 * 기계적으로 판정 가능한 유형만 수정 대상으로 넘긴다.
 *
 *   node linkfix-triage.mjs --site <key> --out fixes.md
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { site, arg, stateDir, setOutput } from "./profile.mjs";

const s = site();
const out = arg("out", join(process.env.RUNNER_TEMP || "/tmp", "fixes.md"));
const latest = join(stateDir("linkfix", s.key), "latest.json");

if (!existsSync(latest)) {
  console.log("linkfix 결과가 없습니다 — 스캔이 실패했을 수 있습니다.");
  setOutput("fixable", "0");
  setOutput("reportonly", "0");
  process.exit(0);
}

const r = JSON.parse(readFileSync(latest, "utf8"));
const fixable = r.findings.filter((f) => r.autoFixable.includes(f.kind));
const reportOnly = r.findings.filter((f) => !r.autoFixable.includes(f.kind));

console.log(`\n▶ linkfix 분류 — ${s.label}`);
console.log(`  수정 대상 ${fixable.length}건 · 보고만 ${reportOnly.length}건\n`);

const byKind = {};
for (const f of fixable) (byKind[f.kind] ||= []).push(f);
for (const [k, v] of Object.entries(byKind)) {
  const f0 = v[0];
  console.log(f0.scope === "site-wide"
    ? `  수정  전역  ${k}  (${f0.pages}쪽 ${f0.occurrences}건 — 공통 컴포넌트)`
    : `  수정  ${String(v.length).padStart(3)}  ${k}`);
}
const roKind = {};
for (const f of reportOnly) (roKind[f.kind] ||= []).push(f);
for (const [k, v] of Object.entries(roKind)) console.log(`  보고  ${String(v.length).padStart(3)}  ${k}`);
console.log();

setOutput("fixable", String(fixable.length));
setOutput("reportonly", String(reportOnly.length));

if (!fixable.length) { writeFileSync(out, ""); process.exit(0); }

const HOWTO = {
  "dead-anchor": "`#앵커` 링크가 가리키는 id가 그 문서에 없다. 하위 페이지 메뉴가 `#services` 처럼 상대 앵커를 쓰면 홈에만 있는 섹션을 가리켜 아무 데도 못 간다 — 이 경우 `/#services` 로 고친다. 같은 문서 안 앵커라면 해당 제목에 id를 단다.",
  "empty-href": "`href=\"#\"` 또는 빈 href다. 실제 목적지를 찾아 넣는다. 목적지가 없으면 `<a>` 를 걷어내고 텍스트만 남긴다.",
  "javascript-void": "동작 없는 자바스크립트 링크다. 실제 목적지를 넣거나 `<button>` 으로 바꾼다.",
  "placeholder-url": "example.com 같은 예시 주소가 남았다. 실제 주소를 모르면 링크를 걷어낸다. **주소를 지어내지 않는다.**",
  "http-to-https": "http:// 를 https:// 로 바꾼다. 해당 호스트가 https를 지원하는지 확인 후.",
  "double-slash": "경로에 슬래시가 겹쳤다. 하나로 줄인다.",
  "dead-internal-link": "내부 링크 대상이 404다. 같은 사이트에서 대체할 실제 경로를 찾아 연결한다. 없으면 링크를 걷어낸다.",
  "dead-menu-link": "**메뉴 항목이 열리지 않는다.** 가장 급하다. 메뉴 정의 파일에서 그 항목의 경로를 실제 라우트에 맞춘다.",
  "no-title": "`<title>` 이 없다. 문서 주제에 맞는 제목을 넣는다.",
  "no-h1": "h1이 없다. 본문 최상단 제목을 h1으로 올린다.",
  "no-meta-description": "meta description 이 없다. 본문 요약 120자 내외로 넣는다.",
  "multiple-h1": "h1이 둘 이상이다. 하나만 남기고 나머지는 h2로 내린다.",
  "no-canonical": "canonical 이 없다. 자기 자신을 가리키는 canonical 을 넣는다.",
  "canonical-mismatch": "canonical 이 엉뚱한 주소를 가리킨다. 자기 자신이나 정본 URL로 맞춘다.",
};

const L = [];
L.push(`# 링크·구조 결함 수정 — ${s.label}`);
L.push("");
L.push("너는 GitHub Actions 안에서 무인으로 돌고 있다. 사람에게 물어볼 수 없다.");
L.push("");
L.push("## 규칙 — 이걸 어기면 사이트가 더 망가진다");
L.push("");
L.push("1. **아래 목록에 있는 결함만 고친다.** 다른 게 눈에 띄어도 손대지 않는다.");
L.push("2. **URL을 지어내지 않는다.** 대체 주소를 모르면 링크를 걷어내고 텍스트만 남긴다.");
L.push("3. 소스에서 고친다. 빌드 산출물(`dist/`, `build/`)은 건드리지 않는다 — 다음 빌드에 덮어써진다.");
L.push("4. 결함이 있는 URL 문자열을 `Grep` 으로 찾아 그 정의부를 고친다. 라우팅·메뉴 정의 파일이 대개 원인이다.");
L.push("5. 커밋하지 않는다. 배포하지 않는다.");
L.push("");
L.push(`## 이 저장소`);
L.push("");
for (const d of s.profile.content?.docs || ["README.md"]) L.push(`- 먼저 읽을 문서: \`${d}\``);
L.push(`- 사이트: https://${s.domain}`);
L.push("");
L.push(`## 고칠 것 (${fixable.length}건)`);
L.push("");

for (const [kind, list] of Object.entries(byKind).sort((a, b) => (b[1][0].occurrences || b[1].length) - (a[1][0].occurrences || a[1].length))) {
  const f0 = list[0];

  if (f0.scope === "site-wide") {
    // 페이지마다 고치라고 하면 300쪽을 하나씩 편집하려 든다. 공통 원인을 먼저 지목한다.
    L.push(`### ${kind} — 전역 (${f0.pages}쪽 ${f0.occurrences}건)`);
    L.push("");
    L.push(`> **페이지를 하나씩 고치지 마라.** 같은 결함이 ${f0.pages}쪽에 퍼져 있다는 것은`);
    L.push(`> 레이아웃·헤더·푸터·공통 컴포넌트 **한 곳**이 원인이라는 뜻이다.`);
    L.push(`> 그 한 곳을 찾아 고치면 ${f0.occurrences}건이 한 번에 사라진다.`);
    L.push("");
    if (HOWTO[kind]) L.push(`${HOWTO[kind]}`);
    L.push("");
    if (f0.hrefs?.length) {
      L.push(`문제가 되는 값 (\`Grep\` 으로 이걸 찾으면 공통 컴포넌트가 나온다):`);
      for (const h of f0.hrefs) L.push(`- \`${h}\``);
      L.push("");
    }
    L.push("나타나는 곳 예시:");
    for (const e of f0.examples) L.push(`- ${e.page}${e.href ? ` → \`${e.href}\`` : ""}${e.nav ? "  **[메뉴]**" : ""}`);
    L.push("");
    continue;
  }

  L.push(`### ${kind} — ${list.length}건`);
  L.push("");
  if (HOWTO[kind]) L.push(`> ${HOWTO[kind]}`);
  L.push("");
  for (const f of list.slice(0, 40)) {
    const where = f.page;
    const what = f.href ? `\`${f.href}\`` : f.target ? `\`${f.target}\`` : "";
    L.push(`- ${where}${what ? ` → ${what}` : ""}${f.text ? `  (링크 텍스트: "${f.text}")` : ""}${f.nav ? "  **[메뉴]**" : ""}`);
  }
  if (list.length > 40) L.push(`- … 외 ${list.length - 40}건 (같은 유형이니 같은 방식으로 처리한다)`);
  L.push("");
}

if (reportOnly.length) {
  L.push("---");
  L.push("");
  L.push(`## 고치지 말 것 (${reportOnly.length}건 — 참고용)`);
  L.push("");
  L.push("아래는 판단이 필요해 사람에게 남긴다. **건드리지 않는다.**");
  L.push("");
  for (const [k, v] of Object.entries(roKind)) L.push(`- ${k}: ${v.length}건`);
  L.push("");
}

L.push("---");
L.push("");
L.push("작업이 끝나면 `git diff --stat` 으로 무엇을 바꿨는지 출력하고 끝낸다.");

writeFileSync(out, L.join("\n"));
console.log(`  수정 지시문 작성 — ${out}\n`);
