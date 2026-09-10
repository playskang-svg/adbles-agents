#!/usr/bin/env node
/**
 * rankcheck — 검색엔진 상단노출 키워드 확인
 *
 *   node scripts/rank.mjs check  --site isatips            # 키워드별 1페이지 노출 검사
 *   node scripts/rank.mjs check  --site isatips --kw "천안원룸이사예약"
 *   node scripts/rank.mjs index  --site isatips            # 색인 현황 (사이트맵 대비)
 *   node scripts/rank.mjs history --site isatips           # 지난 검사와 비교
 *
 * 옵션
 *   --variants   띄어쓰기/붙여쓰기 두 형태를 모두 조회 (네이버는 둘을 다르게 취급한다)
 *   --limit N    앞에서 N개만
 *   --json       결과 JSON을 stdout으로
 *
 * 네이버는 Anthropic 크롤러를 차단한다. WebFetch·인앱 브라우저로는 안 되고
 * 이 스크립트처럼 맥에서 직접 요청해야 응답이 온다.
 */

import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const CFG = JSON.parse(readFileSync(join(ROOT, "sites.json"), "utf8"));
const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const HEADERS = { "User-Agent": UA, "Accept-Language": "ko-KR,ko;q=0.9" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ── 인자 파싱 ────────────────────────────────────────────────
const argv = process.argv.slice(2);
const cmd = argv[0];
const arg = (name, def = null) => {
  const i = argv.indexOf(`--${name}`);
  return i === -1 ? def : (argv[i + 1] ?? true);
};
const flag = (name) => argv.includes(`--${name}`);

function resolveSite(key) {
  if (!key) die("--site 를 지정한다. 예: --site isatips");
  const sites = CFG.sites;
  if (sites[key]) return { key, ...sites[key] };
  // 약칭으로도 찾는다 — 사용자는 "이사팁스"라고 부른다
  for (const [k, v] of Object.entries(sites)) {
    if (v.aliases?.some((a) => a === key || a.replace(/\s/g, "") === key.replace(/\s/g, ""))) {
      return { key: k, ...v };
    }
  }
  die(`모르는 사이트: ${key}\n등록된 것: ${Object.keys(sites).join(", ")}`);
}

function die(msg) {
  console.error(msg);
  process.exit(1);
}

// ── 네이버 SERP 한 건 조회 ───────────────────────────────────
async function checkNaver(keyword, domain) {
  const url = `https://search.naver.com/search.naver?query=${encodeURIComponent(keyword)}`;
  let html;
  try {
    const res = await fetch(url, { headers: HEADERS });
    if (!res.ok) return { keyword, error: `HTTP ${res.status}` };
    html = await res.text();
  } catch (e) {
    return { keyword, error: e.message };
  }

  if (!html.includes(domain)) return { keyword, hit: false };

  // href 앵커를 기준으로 항목을 잡는다.
  // 도메인 문자열 위치만 보면 옆 결과의 제목·순위를 집어온다. 실제로 남의 사이트 제목이 섞여 나왔다.
  const esc = domain.replace(/\./g, "\\.");
  const anchors = [...html.matchAll(new RegExp(`"href":"(https://${esc}/[a-zA-Z0-9/_-]+)"`, "g"))];

  const items = new Map();
  for (const a of anchors) {
    const at = a.index;
    if (items.has(a[1])) continue;

    const after = html.slice(at, at + 4000);
    const title = [...after.matchAll(/"title":"([^"]{10,150})"/g)]
      .map((m) => m[1].replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim())
      .filter((t) => !/^[a-z0-9.-]+\.(com|kr|net)$/i.test(t))[0] ?? null;

    const from = Math.max(0, at - 1500);
    const around = html.slice(from, at + 1500);
    const ranks = [...around.matchAll(/"r":(\d+)/g)]
      .map((m) => ({ r: Number(m[1]), dist: Math.abs(from + m.index - at) }))
      .sort((x, y) => x.dist - y.dist);

    items.set(a[1], { url: a[1], title, rank: ranks[0]?.r ?? null, block: detectBlock(html.slice(from, at + 1500)) });
  }

  if (!items.size) {
    // 도메인은 있는데 결과 링크가 아니다 — 지식인 답변 본문 등에 텍스트로 적힌 경우
    return { keyword, hit: true, rank: null, block: "본문언급(링크아님)", title: null, urls: [] };
  }

  const list = [...items.values()].sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99));
  const top = list[0];
  return { keyword, hit: true, rank: top.rank, block: top.block, title: top.title, urls: list.map((i) => i.url), items: list };
}

/**
 * 어느 블록에서 잡혔는지 구분한다.
 *
 * 중요 — 지식인 답변에 우리 링크를 달기 시작하면 그 답변 때문에도 도메인이 SERP에 뜬다.
 * 그건 우리 페이지가 올라간 게 아니라 남의 페이지에 우리 링크가 있는 것이므로 구분해야 한다.
 */
function detectBlock(win) {
  if (/webItem|fds-web-normal-doc-root/.test(win)) return "웹사이트";
  if (/kin\.naver\.com|sp_nkin/.test(win)) return "지식iN(우리글 아님)";
  if (/blog\.naver\.com|sp_nreview|sp_blog/.test(win)) return "블로그";
  if (/cafe\.naver\.com/.test(win)) return "카페";
  if (/sp_nnews|news\.naver/.test(win)) return "뉴스";
  return "기타";
}

// ── 키워드 목록 ──────────────────────────────────────────────
function loadKeywords(siteKey) {
  const single = arg("kw");
  if (single && single !== true) return [String(single)];
  const path = join(ROOT, "keywords", `${siteKey}.txt`);
  if (!existsSync(path)) die(`키워드 파일이 없다: ${path}`);
  return readFileSync(path, "utf8")
    .split("\n")
    .map((l) => l.replace(/#.*$/, "").trim())
    .filter(Boolean);
}

/** 네이버는 "천안 원룸이사"와 "천안원룸이사"를 다르게 취급한다. 실제로 결과가 갈렸다. */
function withVariants(keywords) {
  const out = [];
  for (const k of keywords) {
    out.push(k);
    const squeezed = k.replace(/\s+/g, "");
    if (squeezed !== k) out.push(squeezed);
  }
  return [...new Set(out)];
}

// ── 저장 / 비교 ──────────────────────────────────────────────
function dataDir(siteKey) {
  const d = join(ROOT, "data", siteKey);
  mkdirSync(d, { recursive: true });
  return d;
}

function save(siteKey, payload) {
  const d = dataDir(siteKey);
  const stamp = new Date().toISOString().slice(0, 10);
  const file = join(d, `${stamp}.json`);
  writeFileSync(file, JSON.stringify(payload, null, 2));
  return file;
}

function previousRun(siteKey, excludeFile) {
  const d = dataDir(siteKey);
  const files = readdirSync(d).filter((f) => f.endsWith(".json") && join(d, f) !== excludeFile).sort();
  if (!files.length) return null;
  return { file: files.at(-1), data: JSON.parse(readFileSync(join(d, files.at(-1)), "utf8")) };
}

// ── 명령: check ──────────────────────────────────────────────
async function cmdCheck() {
  const site = resolveSite(arg("site"));
  let keywords = loadKeywords(site.key);
  if (flag("variants")) keywords = withVariants(keywords);
  const limit = Number(arg("limit", 0));
  if (limit) keywords = keywords.slice(0, limit);

  console.error(`${site.domain} — 키워드 ${keywords.length}건 조회 (간격 ${CFG.delayMs}ms, 예상 ${Math.ceil(keywords.length * CFG.delayMs / 1000)}초)\n`);

  const results = [];
  for (const k of keywords) {
    const r = await checkNaver(k, site.domain);
    results.push(r);
    if (r.error) console.log(`!  ${k}  — ${r.error}`);
    else if (!r.hit) console.log(`·  ${k}`);
    else console.log(`○  ${k}  [${r.block}${r.rank != null ? " " + r.rank + "위" : ""}]  ${r.title ?? ""}`.trim());
    await sleep(CFG.delayMs);
  }

  const hits = results.filter((r) => r.hit);
  const ours = hits.filter((r) => r.block === "웹사이트");
  const payload = { site: site.key, domain: site.domain, checkedAt: new Date().toISOString(), engine: "naver", results };
  const file = save(site.key, payload);

  console.log(`\n=== 요약 ===`);
  console.log(`조회 ${results.length}건 / 1페이지 노출 ${hits.length}건 (우리 페이지 ${ours.length}건)`);
  if (ours.length) {
    console.log(`\n상단노출:`);
    for (const r of ours.sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99))) {
      console.log(`  ${r.rank != null ? r.rank + "위" : "위치미상"}  ${r.keyword}  → ${r.title ?? r.urls?.[0] ?? ""}`);
    }
  }

  const prev = previousRun(site.key, file);
  if (prev) diff(prev, payload);
  console.log(`\n기록: ${file}`);
  if (flag("json")) console.log(JSON.stringify(payload, null, 2));
}

function diff(prev, cur) {
  const before = new Map(prev.data.results.map((r) => [r.keyword, r]));
  const gained = [], lost = [], moved = [];
  for (const r of cur.results) {
    const b = before.get(r.keyword);
    if (!b) continue;
    if (r.hit && !b.hit) gained.push(r);
    else if (!r.hit && b.hit) lost.push(r);
    else if (r.hit && b.hit && r.rank != null && b.rank != null && r.rank !== b.rank) moved.push({ ...r, from: b.rank });
  }
  if (!gained.length && !lost.length && !moved.length) return;
  console.log(`\n=== ${prev.file} 대비 변화 ===`);
  for (const r of gained) console.log(`  + 신규노출  ${r.keyword}  ${r.rank ?? ""}`);
  for (const r of lost)   console.log(`  - 사라짐    ${r.keyword}`);
  for (const r of moved)  console.log(`  ${r.rank < r.from ? "↑" : "↓"} ${r.from}위 → ${r.rank}위  ${r.keyword}`);
}

// ── 명령: index ──────────────────────────────────────────────
async function cmdIndex() {
  const site = resolveSite(arg("site"));
  const d = site.domain;

  const sitemap = await fetch(`https://${d}/sitemap.xml`, { headers: HEADERS })
    .then((r) => (r.ok ? r.text() : ""))
    .catch(() => "");
  const total = (sitemap.match(/<loc>/g) || []).length;

  const naver = await fetch(`https://search.naver.com/search.naver?query=${encodeURIComponent("site:" + d)}`, { headers: HEADERS })
    .then((r) => r.text()).catch(() => "");
  const naverUrls = [...new Set([...naver.matchAll(new RegExp(`https://${d.replace(/\./g, "\\.")}/?[a-zA-Z0-9/_-]*`, "g"))].map((m) => m[0]))];

  await sleep(CFG.delayMs);
  const bing = await fetch(`https://www.bing.com/search?q=${encodeURIComponent("site:" + d)}&count=50`, { headers: HEADERS })
    .then((r) => r.text()).catch(() => "");
  // 빙은 질의문 자체가 HTML에 여러 번 박히므로 결과 링크(href)만 센다
  const bingUrls = [...new Set([...bing.matchAll(new RegExp(`href="https://${d.replace(/\./g, "\\.")}(/[a-zA-Z0-9/_-]*)?"`, "g"))].map((m) => m[0]))];

  console.log(`${d} 색인 현황\n`);
  console.log(`  사이트맵 URL      ${total}개`);
  console.log(`  네이버 site: 노출 ${naverUrls.length}개`);
  console.log(`  빙 site: 노출     ${bingUrls.length}개`);
  console.log(`  구글              CLI로 확인 불가 (JS 렌더만 응답) — 서치콘솔에서 확인한다`);
  if (total && naverUrls.length) {
    console.log(`\n  네이버 색인률 약 ${((naverUrls.length / total) * 100).toFixed(1)}%`);
  }
  if (naverUrls.length) {
    console.log(`\n네이버에 잡힌 URL:`);
    naverUrls.sort().forEach((u) => console.log(`  ${u}`));
  }
  console.log(`\n주의 — site: 조회는 참고 지표다. 정확한 색인 수는 서치어드바이저·서치콘솔에 있다.`);
}

// ── 명령: history ────────────────────────────────────────────
function cmdHistory() {
  const site = resolveSite(arg("site"));
  const d = dataDir(site.key);
  const files = readdirSync(d).filter((f) => f.endsWith(".json")).sort();
  if (!files.length) return console.log("기록 없음. 먼저 check를 돌린다.");
  console.log(`${site.domain} 검사 이력\n`);
  for (const f of files) {
    const p = JSON.parse(readFileSync(join(d, f), "utf8"));
    const hits = p.results.filter((r) => r.hit);
    const ours = hits.filter((r) => r.block === "웹사이트");
    console.log(`  ${f.replace(".json", "")}  조회 ${p.results.length}  노출 ${hits.length}  우리페이지 ${ours.length}`);
  }
  const last = JSON.parse(readFileSync(join(d, files.at(-1)), "utf8"));
  const ours = last.results.filter((r) => r.hit && r.block === "웹사이트");
  if (ours.length) {
    console.log(`\n최근 상단노출:`);
    ours.sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99)).forEach((r) => console.log(`  ${r.rank ?? "?"}위  ${r.keyword}  → ${r.title ?? ""}`));
  }
}

// ── 실행 ─────────────────────────────────────────────────────
const commands = { check: cmdCheck, index: cmdIndex, history: cmdHistory };
if (!commands[cmd]) {
  die(`사용법:
  node scripts/rank.mjs check   --site <약칭> [--variants] [--limit N] [--kw "키워드"]
  node scripts/rank.mjs index   --site <약칭>
  node scripts/rank.mjs history --site <약칭>

등록된 사이트: ${Object.keys(CFG.sites).join(", ")}`);
}
await commands[cmd]();
