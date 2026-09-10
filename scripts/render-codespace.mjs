#!/usr/bin/env node
/**
 * Codespace 용 Copilot 에이전트를 사이트 저장소에 찍어낸다.
 *
 * 템플릿은 하나, 사이트별 차이(화자·금지 항목·제휴 상한·발행량)는 프로필에서 채운다.
 * 그래서 nutrifit 에서 도는 fleet 과 일본여행에서 도는 fleet 이 다르게 행동한다.
 *
 *   node render-codespace.mjs --site nutrifit [--dry-run]
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync, chmodSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";
import { ROOT, fleet, arg, flag, die } from "../runner/profile.mjs";

const key = arg("site") || die("--site <key> 가 필요하다");
const f = fleet().sites.find((s) => s.key === key) || die(`함대에 없는 사이트: ${key}`);
const p = JSON.parse(readFileSync(join(ROOT, "fleet", "profiles", `${key}.json`), "utf8"));
const dir = f.localDir.replace(/^~/, homedir());
if (!existsSync(join(dir, ".git"))) die(`로컬 저장소가 없다: ${dir}`);

const AGENTS_REPO = process.env.AGENTS_REPO || "playskang-svg/adbles-agents";

// 이 사이트만의 성격. 프로필을 그대로 옮기지 않고 운영관이 바로 쓸 수 있게 추린다.
const B = [];
B.push(`- 사이트 키: \`${key}\` · 도메인 \`${f.domain}\` · 저장소 \`${f.repo}\``);
if (p.persona?.voice) B.push(`- 화자: ${p.persona.voice}`);
if (p.persona?.reader) B.push(`- 독자: ${p.persona.reader}`);
if (p.content?.store) B.push(`- 글 저장 위치: \`${p.content.store}\` (${p.content.format || "형식은 기존 글을 따른다"})`);
if (p.content?.docs?.length) B.push(`- 먼저 읽을 문서: ${p.content.docs.map((d) => `\`${d}\``).join(", ")}`);
if (p.build?.note) B.push(`- 빌드 주의: ${p.build.note}`);
if (p.cadence?.perDay) B.push(`- 하루 발행량 **${p.cadence.perDay}편** · 재고 목표 ${p.cadence.perDay * (p.cadence.bufferDays || 7)}편 · 경보선 ${p.cadence.perDay * (p.cadence.reserveAlarmDays || 2)}편`);
if (p.affiliate?.maxPerPost != null) B.push(`- 제휴링크 한 글에 **최대 ${p.affiliate.maxPerPost}개**, 링크당 본문 ${p.affiliate.minCharsPerLink || 700}자 이상`);
if (p.quality?.minChars) B.push(`- 최소 분량 ${p.quality.minChars}자 · 내부링크 ${p.quality.internalLinksMin}개 · 외부출처 ${p.quality.externalSourcesMin}개`);
if (p.quality?.requireDisclaimer) B.push(`- 면책 문구 필수: "${p.quality.requireDisclaimer}"`);
if (p.quality?.forbid?.length) B.push(`- 금지: ${p.quality.forbid.join(" · ")}`);
if (p.quality?.safetyGate) B.push(`- ⚠ ${p.quality.safetyGate}`);
if (p.crossSite?.partners?.length) B.push(`- 연결할 우리 사이트: ${p.crossSite.partners.map((x) => x.label).join(", ")}`);

const vars = {
  SITE_KEY: key, LABEL: f.label, DOMAIN: f.domain, REPO: f.repo, AGENTS_REPO,
  SITE_BLOCK: B.join("\n"),
};
const render = (t) => {
  let s = t;
  for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{{${k}}}`, v);
  const left = s.match(/\{\{[A-Z_]+\}\}/g);
  if (left) die(`치환되지 않은 자리표시자: ${[...new Set(left)].join(", ")}`);
  return s;
};

const T = join(ROOT, "templates", "codespaces");
const files = [
  ["fleet.agent.md", ".github/agents/fleet.agent.md"],
  ["fleet-reviewer.agent.md", ".github/agents/fleet-reviewer.agent.md"],
  ["devcontainer.json", ".devcontainer/devcontainer.json"],
  ["setup-fleet.sh", ".devcontainer/setup-fleet.sh"],
];

console.log(`\n▶ Codespace 에이전트 — ${f.label} (${dir})\n`);
for (const [src, dst] of files) {
  const body = render(readFileSync(join(T, src), "utf8"));
  if (src.endsWith(".agent.md")) {
    const bodyOnly = body.replace(/^---[\s\S]*?---\n/, "");
    if (bodyOnly.length > 30000) die(`${src} 본문이 ${bodyOnly.length}자 — Copilot 한도 30,000자를 넘는다`);
    console.log(`  ${dst.padEnd(40)} ${bodyOnly.length.toLocaleString()}자`);
  } else console.log(`  ${dst}`);
  const target = join(dir, dst);
  const before = existsSync(target) ? readFileSync(target, "utf8") : null;
  if (before !== null && !before.includes("adbles-agents")) {
    die(`${dst} 가 이미 있고 우리가 만든 파일이 아니다 — 덮어쓰지 않는다`);
  }
  if (flag("dry-run")) continue;
  mkdirSync(join(target, ".."), { recursive: true });
  writeFileSync(target, body);
  if (dst.endsWith(".sh")) chmodSync(target, 0o755);
}
console.log(flag("dry-run") ? "\n미리보기였습니다.\n" : "\n완료\n");
