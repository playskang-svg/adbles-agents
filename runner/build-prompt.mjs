#!/usr/bin/env node
/**
 * 사이트 프로필로 집필 지시문을 조립한다.
 *
 * 여기가 "에이전트를 각 사이트에 맞게 특성화"의 실체다. postgen 스킬 자체는 하나지만,
 * 이 스크립트가 프로필의 페르소나·금지어·출처 요건·저장 형식을 끼워 넣기 때문에
 * 뉴트리핏에서 도는 postgen과 일본여행에서 도는 postgen이 다르게 행동한다.
 *
 *   node build-prompt.mjs --site <key> --stage postgen --titles t.json --links l.json --out p.md
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { ROOT, WORKSPACE, site, arg } from "./profile.mjs";

const s = site();
const p = s.profile;
const out = arg("out", join(process.env.RUNNER_TEMP || "/tmp", "prompt.md"));

const readJson = (f) => (f && existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : null);
const titles = readJson(arg("titles"));
const links = readJson(arg("links"));

const skill = (name) => {
  const f = join(ROOT, "agents", name, "SKILL.md");
  return existsSync(f) ? readFileSync(f, "utf8") : "";
};

const L = [];

L.push(`# 집필 작업 — ${p.label}`);
L.push("");
L.push("너는 지금 GitHub Actions 안에서 무인으로 돌고 있다. 사람에게 물어볼 수 없다.");
L.push("판단이 필요하면 **더 보수적인 쪽**을 고른다. 확신이 없는 사실은 쓰지 않는다.");
L.push("");

L.push("## 0. 먼저 읽을 것 — 건너뛰지 않는다");
L.push("");
L.push("아래 문서를 읽기 전에는 파일을 하나도 건드리지 않는다. 사이트마다 글 저장 형식이 다르고,");
L.push("형식을 틀리면 빌드가 깨지거나 글이 사이트에 안 나타난다.");
L.push("");
for (const d of p.content?.docs || []) L.push(`- \`${d}\` (이 저장소 루트)`);
L.push(`- 글 저장 위치: \`${p.content?.store || "저장소 문서를 보고 판단"}\` (형식: ${p.content?.format || "미상"})`);
if (p.content?.note) L.push(`- 주의: ${p.content.note}`);
if (p.content?.conflictWarning) L.push(`- ⚠ ${p.content.conflictWarning}`);
L.push("");

L.push("## 1. 이 사이트의 목소리");
L.push("");
L.push(`- **화자**: ${p.persona?.voice}`);
L.push(`- **독자**: ${p.persona?.reader}`);
L.push(`- **태도**: ${p.persona?.stance}`);
L.push(`- **후킹 지점**: ${p.persona?.hook}`);
L.push("");
L.push("이 목소리는 사이트마다 다르다. 다른 사이트에서 쓰던 톤을 가져오지 않는다.");
L.push("");

L.push("## 2. 쓸 것");
L.push("");
if (titles?.length) {
  L.push(`아래 ${titles.length}건을 쓴다. 제목은 titlegen이 이미 SEO·CTR을 맞춰 뽑았다 — 임의로 바꾸지 않는다.`);
  L.push("");
  for (const t of titles) {
    L.push(`### ${t.title || t}`);
    if (t.keyword) L.push(`- 타깃 키워드: \`${t.keyword}\`${t.volume ? ` (월 검색량 ${t.volume})` : ""}`);
    if (t.slug) L.push(`- slug: \`${t.slug}\``);
    if (t.intent) L.push(`- 검색 의도: ${t.intent}`);
    L.push("");
  }
} else {
  L.push("titlegen 결과가 비어 있다. **아무것도 쓰지 말고 그대로 종료한다.**");
  L.push("추측으로 주제를 만들어내면 사이트 주제에서 벗어난 글이 발행된다.");
  L.push("");
}

if (links) {
  L.push("## 3. 붙일 링크 — linkmgr가 확보한 것만 쓴다");
  L.push("");
  L.push("**링크를 지어내지 않는다.** 아래 목록에 없는 URL은 쓰지 않는다.");
  L.push("존재하지 않는 주소를 쓰면 linkfix가 다음 날 잡아내고 되돌리는 비용이 든다.");
  L.push("");
  L.push("```json");
  L.push(JSON.stringify(links, null, 2).slice(0, 8000));
  L.push("```");
  L.push("");
}

L.push(`## ${links ? 4 : 3}. 지켜야 할 선`);
L.push("");
L.push(`- 최소 분량 **${p.quality?.minChars}자** (공백 제외, 마크업 제외)`);
L.push(`- 내부링크 최소 **${p.quality?.internalLinksMin}개** — 같은 사이트의 기존 글로 연결한다. 실제로 존재하는 글만.`);
L.push(`- 외부 출처 최소 **${p.quality?.externalSourcesMin}개**`);
if (p.quality?.requireSources?.length) L.push(`  - 우선 출처: ${p.quality.requireSources.join(", ")}`);
if (p.affiliate?.maxPerPost != null) {
  L.push(`- **제휴링크는 최대 ${p.affiliate.maxPerPost}개.** 넘으면 발행이 자동 반려된다.`);
  if (p.affiliate.minCharsPerLink) L.push(`  - 링크 하나당 본문 ${p.affiliate.minCharsPerLink}자 이상이어야 한다. 짧은 글에 여러 개 넣지 않는다.`);
  L.push(`  - 독자가 그 상품을 실제로 필요로 하는 문단에만 넣는다. 링크를 채우려고 문단을 만들지 않는다.`);
}
if (p.affiliate?.disclosure) L.push(`- 제휴 링크를 넣었다면 반드시 고지: "${p.affiliate.disclosure}"`);
if (p.quality?.requireDisclaimer) L.push(`- 면책 문구 필수: "${p.quality.requireDisclaimer}"`);
L.push("");
L.push("**절대 하지 않는 것**");
for (const f of p.quality?.forbid || []) L.push(`- ${f}`);
for (const b of p.persona?.banned || []) L.push(`- ${b}`);
if (p.quality?.safetyGate) { L.push(""); L.push(`> ${p.quality.safetyGate}`); }
if (p.quality?.imageRule) L.push(`- ${p.quality.imageRule}`);
L.push("");
L.push("위 항목은 발행 직후 별도 심사관이 다시 검사한다. 걸리면 글 전체가 폐기된다.");
L.push("자리표시자(TODO, lorem ipsum, [본문], 여기에 내용)를 남긴 채 끝내면 자동으로 반려된다.");
L.push("");

L.push(`## ${links ? 5 : 4}. 작업 순서`);
L.push("");
L.push("1. 위 문서들을 읽고 이 저장소의 글 저장 형식을 파악한다");
L.push("2. 기존 글 목록을 확인해 **중복 주제가 아닌지** 본다. 중복이면 그 건은 건너뛴다");
L.push("3. 기존 글 하나를 열어 형식(프론트매터·필드·타입)을 그대로 따른다");
L.push("4. 본문을 쓴다");
L.push("5. `git diff` 로 내가 바꾼 것만 들어갔는지 확인한다");
L.push("");
L.push("커밋하지 않는다. 배포하지 않는다. 그건 워크플로가 한다.");
if (p.quality?.crossSiteDedup?.length) {
  L.push("");
  L.push(`⚠ ${p.quality.crossSiteDedup.join(", ")} 사이트와 주제가 겹치면 안 된다. 같은 운영자의 다른 사이트라 유사문서 판정을 받는다.`);
}
L.push("");

const sk = skill("postgen");
if (sk) {
  L.push("---");
  L.push("");
  L.push("## 참고 — postgen 스킬 원문");
  L.push("");
  L.push(sk.slice(0, 6000));
}

writeFileSync(out, L.join("\n"));
console.log(`\n지시문 작성 — ${out} (${L.join("\n").length}자)`);
console.log(`  사이트 ${s.label} · 글 ${titles?.length || 0}건 · 링크 ${links ? "확보됨" : "없음"}\n`);
