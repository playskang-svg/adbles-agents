#!/usr/bin/env node
/**
 * 단계를 시작하기 전에 전제 조건을 본다.
 *
 * 무인 운전에서 가장 나쁜 실패는 "반쯤 성공"이다. API 키가 없어 빈 글이 생겼는데
 * 그대로 커밋·배포·색인까지 나가면, 크롤러가 빈 페이지를 보고 사이트 평가를 깎는다.
 * 그럴 바엔 시작하지 않는 편이 낫다.
 *
 *   node preflight.mjs --site <key> --stage publish|linkfix|daily
 */
import { existsSync } from "node:fs";
import { join } from "node:path";
import { ROOT, site, arg, warn } from "./profile.mjs";

const s = site();
const stage = arg("stage", "publish");
const blockers = [];
const warnings = [];

const has = (n) => Boolean(process.env[n]);

if (stage === "publish") {
  if (!has("ANTHROPIC_API_KEY")) blockers.push("ANTHROPIC_API_KEY 없음 — 글을 쓸 수 없다");
  if (s.profile.build?.deployedBy === "agent") {
    if (!has("CLOUDFLARE_API_TOKEN")) blockers.push("CLOUDFLARE_API_TOKEN 없음 — 배포할 수 없다");
    if (!has("CLOUDFLARE_ACCOUNT_ID")) warnings.push("CLOUDFLARE_ACCOUNT_ID 없음 — wrangler가 계정을 못 찾을 수 있다");
  }
  // goldkey 결과가 없으면 쓸 키워드가 없다. 어제 daily 사이클이 실패했다는 뜻이다.
  const gk = join(ROOT, "agents", "goldkey", "data", s.key);
  if (!existsSync(gk)) blockers.push(`goldkey 결과가 없다 (${gk}) — daily 사이클이 먼저 돌아야 한다`);
}

if (stage === "linkfix" && !has("ANTHROPIC_API_KEY")) {
  warnings.push("ANTHROPIC_API_KEY 없음 — 점검만 하고 수정은 건너뛴다");
}

if (stage === "daily") {
  if (!has("NAVER_AD_API_KEY")) warnings.push("네이버 검색광고 API 키 없음 — goldkey가 검색량을 못 잰다");
}

console.log(`\n▶ 사전 점검 — ${s.label} / ${stage}`);
for (const w of warnings) { console.log(`  ⚠ ${w}`); warn(w); }
if (blockers.length) {
  console.error(`\n✖ 시작할 수 없습니다 — ${blockers.length}건\n`);
  for (const b of blockers) console.error(`   ${b}`);
  console.error("\n관리 에이전트가 이슈에 남깁니다. 시크릿을 등록한 뒤 다시 실행하세요.\n");
  process.exit(1);
}
console.log(`  ✓ 전제 조건 충족${warnings.length ? ` (경고 ${warnings.length}건)` : ""}\n`);
