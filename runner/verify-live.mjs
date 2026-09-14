#!/usr/bin/env node
/**
 * 배포 뒤 라이브가 실제로 멀쩡한지 확인한다.
 *
 * 빌드가 성공했다는 것과 사이트가 열린다는 것은 다른 얘기다. Workers Assets가
 * 워커를 가려 홈이 조용히 사라진 전례가 있다 — 배포는 성공했는데 사이트가 죽었다.
 * 그래서 배포 성공 여부가 아니라 **URL 응답**으로 판정한다.
 *
 *   node verify-live.mjs --site <key> [--wait 30]
 */
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { ROOT, WORKSPACE, site, arg } from "./profile.mjs";

const s = site();
const base = `https://${s.domain}`;
const wait = Number(arg("wait", 0));
const UA = "Mozilla/5.0 (compatible; adbles-verify/1.0)";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(url, tries = 12) {
  let last = null;
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { headers: { "user-agent": UA }, redirect: "follow", signal: AbortSignal.timeout(20000) });
      const text = r.headers.get("content-type")?.includes("html") ? await r.text() : "";
      last = { status: r.status, ok: r.ok, text };
      if (r.ok) return last;
    } catch (e) {
      last = { status: 0, ok: false, text: "", error: String(e.message || e) };
    }
    if (i < tries - 1) await sleep(10000);
  }
  return last;
}

if (wait) {
  console.log(`\n  배포 전파 대기 ${wait}초…`);
  await sleep(wait * 1000);
}

console.log(`\n▶ 라이브 검증 — ${s.label} (${base})\n`);
const problems = [];

// 1. 홈이 열리고 내용이 있는가
const home = await get(base + "/");
if (!home.ok) problems.push(`홈이 ${home.status || home.error}`);
else {
  const body = home.text.replace(/<script[\s\S]*?<\/script>/gi, "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  if (body.length < 200) problems.push(`홈이 200이지만 본문이 ${body.length}자뿐이다 — 빈 껍데기가 배포됐을 수 있다`);
  else console.log(`  ✓ 홈 200 · 본문 ${body.length}자`);
}

// 2. 이번에 추가·수정된 글이 실제로 열리는가.
// 여기가 핵심이다 — 새 글이 404면 색인 제출까지 나가서 크롤러가 404를 본다.
const pattern = s.profile.content?.urlPattern;
let slugs = [];
try {
  const diff = execFileSync("git", ["diff", "--name-only", "HEAD~1", "HEAD"], { encoding: "utf8", cwd: WORKSPACE, stdio: ["ignore", "pipe", "pipe"] });
  const added = execFileSync("git", ["diff", "-U0", "HEAD~1", "HEAD"], { encoding: "utf8", cwd: WORKSPACE, stdio: ["ignore", "pipe", "pipe"] });
  // 새로 들어온 slug를 diff에서 긁는다. 사이트마다 저장 형식이 달라 slug 키만 본다.
  slugs = [...new Set([...added.matchAll(/^\+.*\bslug\s*[:=]\s*["'`]([a-z0-9][a-z0-9-]{2,80})["'`]/gim)].map((m) => m[1]))];
  if (!slugs.length) {
    slugs = [...new Set([...diff.matchAll(/([a-z0-9][a-z0-9-]{4,80})\.(md|mdx|html)$/gim)].map((m) => m[1]))];
  }
} catch { /* 첫 커밋이면 HEAD~1이 없다 */ }

if (slugs.length && pattern) {
  for (const slug of slugs.slice(0, 5)) {
    const url = pattern.replace("{slug}", slug);
    const r = await get(url);
    if (!r.ok) problems.push(`새 글이 열리지 않는다 — ${url} → ${r.status || r.error}`);
    else console.log(`  ✓ ${url} 200`);
    await sleep(500);
  }
} else if (pattern) {
  console.log("  · 이번 변경에서 새 slug를 찾지 못했습니다 (구조 변경만일 수 있음)");
}

// 3. sitemap이 갱신되었는가 — 색인 제출의 기준선
const sm = await get(base + "/sitemap.xml");
if (!sm.ok) problems.push(`sitemap.xml 이 ${sm.status}`);
else console.log(`  ✓ sitemap.xml 200`);

// 4. IndexNow 키파일 — 없으면 뒤따르는 색인 제출이 전부 403으로 조용히 실패한다
const keysPath = join(ROOT, "agents", "autoindex", "data", "indexnow-keys.json");
if (existsSync(keysPath)) {
  const k = JSON.parse(readFileSync(keysPath, "utf8")).keys?.[s.domain];
  if (k?.key) {
    const r = await get(`${base}/${k.key}.txt`);
    if (!r.ok) problems.push(`IndexNow 키파일이 ${r.status} — 색인 제출이 전부 실패한다`);
    else console.log(`  ✓ IndexNow 키파일 200`);
  }
}

if (problems.length) {
  console.error(`\n✖ 라이브 검증 실패 — ${problems.length}건\n`);
  for (const p of problems) console.error(`   ${p}`);
  console.error("\n되돌리기 단계로 넘어갑니다.\n");
  process.exit(1);
}
console.log("\n✓ 라이브 정상\n");
