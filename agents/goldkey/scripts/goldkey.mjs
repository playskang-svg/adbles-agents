#!/usr/bin/env node
/**
 * goldkey — 황금키워드 발굴
 *
 * 1위를 노려볼 만한 키워드를 넓게 긁어와 경쟁도를 재고 리스팅한다.
 * 경쟁도 측정은 rankcheck와 같은 방식(네이버 SERP 직접 조회)을 쓴다.
 *
 *   node scripts/goldkey.mjs expand --site 이사팁스 --depth 2
 *   node scripts/goldkey.mjs score  --site 이사팁스 --top 40
 *   node scripts/goldkey.mjs find   --site 이사팁스 --depth 2 --top 40   # 확장+채점 한 번에
 *   node scripts/goldkey.mjs list   --site 이사팁스                      # 마지막 결과 다시 보기
 *
 * 한계 — 네이버 검색광고 API 키가 없어 정확한 월 검색량은 못 잰다.
 * 대신 자동완성 등장 여부를 수요 신호로 쓴다. 자동완성은 실제 검색이 일정량 있어야 뜬다.
 */

import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const RANKCHECK = join(ROOT, "..", "rankcheck");
const TOPICS = JSON.parse(readFileSync(join(ROOT, "topics.json"), "utf8"));
import { credsOrNull, keywordTool } from "./searchad-lib.mjs";
const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const HEADERS = { "User-Agent": UA, "Accept-Language": "ko-KR,ko;q=0.9" };

const AC_DELAY = 700;    // 자동완성은 가볍다
const SERP_DELAY = 1800; // SERP는 rankcheck와 같은 간격을 지킨다
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** 검색 의도를 붙여 롱테일로 벌린다. 롱테일일수록 1위 가능성이 올라간다. */
const SUFFIXES = ["비용", "가격", "얼마", "추천", "방법", "순서", "후기", "예약", "견적", "업체", "준비물", "시간", "당일", "주의사항", "체크리스트"];

const argv = process.argv.slice(2);
const cmd = argv[0];
const arg = (n, d = null) => { const i = argv.indexOf(`--${n}`); return i === -1 ? d : (argv[i + 1] ?? true); };
const flag = (n) => argv.includes(`--${n}`);
const die = (m) => { console.error(m); process.exit(1); };

function resolveSite(key) {
  if (!key) die("--site 를 지정한다. 예: --site 이사팁스");
  const sites = TOPICS.sites;
  if (sites[key]) return { key, ...sites[key] };
  for (const [k, v] of Object.entries(sites)) {
    if (v.label?.includes(key) || v.domain === key) return { key: k, ...v };
  }
  // rankcheck의 약칭표를 같이 본다 — 두 에이전트가 같은 이름을 쓴다
  try {
    const rc = JSON.parse(readFileSync(join(RANKCHECK, "sites.json"), "utf8"));
    for (const [k, v] of Object.entries(rc.sites)) {
      if (v.aliases?.some((a) => a.replace(/\s/g, "") === String(key).replace(/\s/g, "")) && sites[k]) {
        return { key: k, ...sites[k] };
      }
    }
  } catch {}
  die(`모르는 사이트: ${key}\ntopics.json에 등록된 것: ${Object.keys(sites).join(", ")}`);
}

// ── 수요 신호: 네이버 자동완성 ───────────────────────────────
async function autocomplete(q) {
  const url = `https://ac.search.naver.com/nx/ac?q=${encodeURIComponent(q)}&st=100&r_format=json&r_enc=UTF-8&r_unicode=0&t_koreng=1&run=2&rev=4&q_enc=UTF-8&ans=2`;
  try {
    const res = await fetch(url, { headers: HEADERS });
    if (!res.ok) return [];
    const j = await res.json();
    return (j.items?.[0] ?? []).map((it) => it[0]).filter(Boolean);
  } catch { return []; }
}

// ── 주제 경계 ────────────────────────────────────────────────
function inScope(kw, site) {
  const flat = kw.replace(/\s/g, "");
  const has = (list) => (list ?? []).some((x) => flat.includes(x.replace(/\s/g, "")));

  if (has(site.exclude)) return false;
  if (has(TOPICS.brands) || has(TOPICS.companies)) return false;

  // 우리가 커버하지 않는 지역은 버린다. 검색량이 커도 우리 글이 답이 될 수 없다.
  const ours = site.regions ?? [];
  if ((TOPICS.otherRegions ?? []).some((r) => flat.includes(r) && !ours.includes(r))) return false;

  // 강한 주제어는 단독으로 통과한다.
  if (has(site.include)) return true;

  // 약한 주제어는 맥락이 함께 있어야 통과한다. 이사 맥락이거나 공사·수리 맥락이거나.
  // 단독으로 두면 쇼핑몰 질의가 쏟아진다 — 2026-09-07에 83건 중 72건이 그랬다.
  // "도배지"(상품)는 막고 "도배 시공"(서비스)은 살리는 게 serviceContext 의 역할이다.
  if (has(site.weakInclude)) return has(TOPICS.movingContext) || has(TOPICS.serviceContext);

  return false;
}

// ── 확장 ─────────────────────────────────────────────────────

/** 씨앗: 주제어 + (지역 × 주제어) */
function seedsFor(site) {
  const seeds = new Set(site.include);
  for (const r of site.regions ?? []) {
    for (const t of site.include.slice(0, 20)) seeds.add(`${r} ${t}`);
  }
  // 약한 주제어는 맥락을 붙여서 물어본다. "커튼"이 아니라 "이사 커튼"을 물어야
  // 쇼핑 연관어 대신 이사 연관어가 돌아온다.
  for (const w of site.weakInclude ?? []) {
    for (const c of (TOPICS.movingContext ?? []).slice(0, 4)) seeds.add(`${c} ${w}`);
    for (const c of (TOPICS.serviceContext ?? []).slice(0, 3)) seeds.add(`${w} ${c}`);
  }
  return [...seeds];
}

/**
 * 검색광고 키워드도구로 확장한다. 이게 기본 경로다.
 *
 * 힌트 5개를 넣으면 연관 키워드를 **월간 검색수·경쟁정도와 함께** 무더기로 준다.
 * 자동완성은 "검색이 있다"까지만 알려주는데 이건 숫자를 준다. 비교가 안 된다.
 */
async function expandViaSearchAd(site, c) {
  const seeds = seedsFor(site);
  const found = new Map();
  let n = 0;

  for (let i = 0; i < seeds.length; i += 5) {
    const batch = seeds.slice(i, i + 5);
    try {
      for (const r of await keywordTool(batch, c)) {
        if (!inScope(r.keyword, site)) continue;
        const prev = found.get(r.keyword);
        if (!prev || r.total > prev.volume) {
          found.set(r.keyword, { keyword: r.keyword, from: batch[0], volume: r.total, volumePc: r.pc, volumeMobile: r.mobile, adComp: r.comp, adDepth: r.adDepth });
        }
      }
    } catch (e) {
      console.error(`  ! ${e.message} — ${batch[0]} 묶음 건너뜀`);
      if (/자격증명/.test(e.message)) break;
    }
    n += batch.length;
    if (n % 25 < 5) console.error(`  …씨앗 ${n}/${seeds.length}, 후보 ${found.size}건`);
    await sleep(400);
  }
  return [...found.values()];
}

/** 검색광고 키가 없을 때의 대체 경로. 검색량은 못 얻는다. */
async function expandViaAutocomplete(site, depth) {
  const found = new Map();
  const queue = seedsFor(site).map((s) => ({ q: s, d: 0 }));
  const asked = new Set();
  let n = 0;

  while (queue.length) {
    const { q, d } = queue.shift();
    if (asked.has(q) || d > depth) continue;
    asked.add(q);

    for (const k of await autocomplete(q)) {
      if (!inScope(k, site)) continue;
      if (!found.has(k)) found.set(k, { keyword: k, from: q, depth: d + 1 });
      if (d + 1 <= depth) queue.push({ q: k, d: d + 1 });
    }
    if (d === 0) for (const sfx of SUFFIXES) queue.push({ q: `${q} ${sfx}`, d: d + 1 });

    if (++n % 25 === 0) console.error(`  …자동완성 ${n}회, 후보 ${found.size}건`);
    await sleep(AC_DELAY);
  }
  return [...found.values()];
}

async function expand(site, depth) {
  const c = credsOrNull();
  if (c) {
    console.error("  확장 엔진: 검색광고 키워드도구 (검색량 실측)");
    const rows = await expandViaSearchAd(site, c);
    if (rows.length) return rows.sort((a, b) => b.volume - a.volume);
    console.error("  결과 없음 — 자동완성으로 물러선다");
  } else {
    console.error("  확장 엔진: 자동완성 (검색광고 키 없음 — 검색량은 못 잰다)");
  }
  return expandViaAutocomplete(site, depth);
}

// ── 경쟁도: SERP 한 건 ───────────────────────────────────────
async function competition(keyword, site) {
  const url = `https://search.naver.com/search.naver?query=${encodeURIComponent(keyword)}`;
  let html;
  try {
    const res = await fetch(url, { headers: HEADERS });
    if (!res.ok) return { error: `HTTP ${res.status}` };
    html = await res.text();
  } catch (e) { return { error: e.message }; }

  const hasWebBlock = /webItem|fds-web-normal-doc-root/.test(html);

  // 웹사이트 블록에 뜬 외부 도메인
  const domains = new Map();
  for (const m of html.matchAll(/"href":"https?:\/\/([a-z0-9.-]+)\/[^"]*"/g)) {
    const d = m[1];
    if (/naver\.com|pstatic\.net|nid\.|search\./.test(d)) continue;
    const around = html.slice(Math.max(0, m.index - 1200), m.index + 1200);
    const rs = [...around.matchAll(/"r":(\d+)/g)].map((x) => Number(x[1])).filter((r) => r > 0);
    if (!rs.length) continue;
    const r = Math.min(...rs);
    if (!domains.has(d) || domains.get(d) > r) domains.set(d, r);
  }

  const top = [...domains.entries()].sort((a, b) => a[1] - b[1]).slice(0, 10);
  const big = TOPICS.bigPlatforms ?? [];
  const bigCount = top.filter(([d]) => big.some((b) => d.endsWith(b))).length;

  // 질의어를 통째로 겨냥한 제목이 몇 개인가 — 0이면 아무도 안 노린 자리다
  const flat = keyword.replace(/\s/g, "");
  const titles = [...html.matchAll(/"title":"([^"]{5,150})"/g)]
    .map((m) => m[1].replace(/<[^>]+>/g, "").replace(/\s/g, ""));
  const targeted = titles.filter((t) => t.includes(flat)).length;

  const ourRank = domains.get(site.domain) ?? null;

  return { hasWebBlock, top, bigCount, targeted, ourRank, domainCount: domains.size };
}

/**
 * 1위 가능성 판정.
 *
 * 근거 — 2026-09-07 실측. `천안원룸이사예약`에서 웹사이트 블록 7위에 pSEO 경쟁사(ifih.eaglelion.kr),
 * 8위에 우리 글이 붙었다. 대형 플랫폼이 독식하지 않고 웹사이트 블록이 살아 있으면 우리도 들어간다.
 * 반대로 블로그·카페만 뜨는 질의는 우리 형태로 진입이 안 된다.
 */
function verdict(c, cand = {}) {
  if (c.error) return { grade: "?", why: c.error };
  // 광고 경쟁 '높음' + 광고 10칸은 상업 키워드다. 대형 업체가 돈으로 잡고 있어 자연검색도 빡세다.
  if (cand.adComp === "높음" && (cand.adDepth ?? 0) >= 10 && (cand.volume ?? 0) > 3000) {
    return { grade: "경쟁높음", why: `광고 경쟁 높음·검색량 ${cand.volume} — 대형 업체 각축장` };
  }
  if (!c.hasWebBlock) return { grade: "진입불가", why: "웹사이트 블록 없음(블로그·카페 위주)" };
  if (c.ourRank && c.ourRank <= 10) return { grade: "이미노출", why: `현재 ${c.ourRank}위 — 강화 대상` };

  const inc = incumbent(c.top);
  const tag = inc ? `1위 ${inc.name}(${inc.first})` : "";

  // 상품을 사려는 질의는 정보 글로 1위를 해도 전환되지 않는다. 검색량이 커도 버린다.
  if (inc?.verdict === "의도불일치") return { grade: "의도불일치", why: `${tag} — ${inc.why}`, incumbent: inc.name };

  if (c.bigCount >= 3) return { grade: "경쟁높음", why: `대형 플랫폼 ${c.bigCount}곳 상위`, incumbent: inc?.name };

  // 점유자가 약하면 겨냥한 글이 조금 있어도 비집을 수 있다.
  if (inc?.verdict === "약함" && c.targeted <= 3) {
    return { grade: "1위가능", why: `${tag} — ${inc.why}`, incumbent: inc.name };
  }
  if (c.targeted === 0 && c.bigCount <= 1) return { grade: "1위가능", why: `질의어를 정면으로 겨냥한 글이 없다${tag ? " · " + tag : ""}`, incumbent: inc?.name };
  if (c.targeted <= 2 && c.bigCount <= 2) return { grade: "상위가능", why: `겨냥한 글 ${c.targeted}건${tag ? " · " + tag : ""}`, incumbent: inc?.name };
  return { grade: "경쟁있음", why: `겨냥한 글 ${c.targeted}건${tag ? " · " + tag : ""}`, incumbent: inc?.name };
}

/**
 * 1페이지 1위를 누가 잡고 있는가.
 *
 * 검색량·광고경쟁만으로는 진입 난이도를 못 잰다. 실측(2026-09-07 이사팁스)에서
 * 비어 있던 자리는 전부 관공서·위키가 1위인 곳이었다 — 절차나 정의만 있고
 * 비용·준비물·소요시간을 정리해준 글이 없는 자리다.
 */
function incumbent(top) {
  const first = (top ?? []).find(([, r]) => r <= 2)?.[0] ?? (top ?? [])[0]?.[0];
  if (!first) return null;
  for (const [name, def] of Object.entries(TOPICS.incumbents ?? {})) {
    if (def.match.some((m) => first.includes(m))) return { name, first, ...def };
  }
  return { name: "전문사이트", first, verdict: "보통", why: "그 주제를 전문으로 다루는 사이트다." };
}

const GRADE_ORDER = { "1위가능": 0, "상위가능": 1, "이미노출": 2, "경쟁있음": 3, "의도불일치": 4, "경쟁높음": 5, "진입불가": 6, "?": 7 };

// ── 기록 ─────────────────────────────────────────────────────
const dataDir = (k) => { const d = join(ROOT, "data", k); mkdirSync(d, { recursive: true }); return d; };
const stamp = () => new Date().toISOString().slice(0, 10);

/** rankcheck가 이미 확인한 노출 현황을 가져다 쓴다. 두 에이전트가 같은 데이터를 본다. */
function knownExposure(siteKey) {
  const d = join(RANKCHECK, "data", siteKey);
  if (!existsSync(d)) return new Map();
  const files = readdirSync(d).filter((f) => f.endsWith(".json")).sort();
  if (!files.length) return new Map();
  const p = JSON.parse(readFileSync(join(d, files.at(-1)), "utf8"));
  return new Map(p.results.filter((r) => r.hit).map((r) => [r.keyword, r.rank]));
}

// ── 명령 ─────────────────────────────────────────────────────
async function cmdExpand() {
  const site = resolveSite(arg("site"));
  const depth = Number(arg("depth", 2));
  console.error(`${site.label} — 자동완성 확장 (깊이 ${depth})\n`);
  const cands = await expand(site, depth);
  const file = join(dataDir(site.key), `candidates-${stamp()}.json`);
  writeFileSync(file, JSON.stringify({ site: site.key, expandedAt: new Date().toISOString(), candidates: cands }, null, 2));
  console.log(`\n후보 ${cands.length}건 → ${file}`);
  cands.slice(0, 30).forEach((c) => console.log(`  ${c.keyword}   ← ${c.from}`));
  if (cands.length > 30) console.log(`  … 외 ${cands.length - 30}건`);
}

function loadCandidates(siteKey) {
  const d = dataDir(siteKey);
  const files = readdirSync(d).filter((f) => f.startsWith("candidates-")).sort();
  if (!files.length) die("후보가 없다. 먼저 expand를 돌린다.");
  return JSON.parse(readFileSync(join(d, files.at(-1)), "utf8")).candidates;
}

async function cmdScore(preloaded) {
  const site = resolveSite(arg("site"));
  const top = Number(arg("top", 40));
  let cands = preloaded ?? loadCandidates(site.key);

  const known = knownExposure(site.key);
  // 짧은 것보다 롱테일이 1위 확률이 높다. 이미 노출된 건 뒤로 미룬다.
  // 롱테일이 기본이다.
  // 실측 — 이사 축 300건 중 236건이 "경쟁있음"이었고, 머리 키워드(월 3000회 이상)는
  // 예외 없이 대형 업체 각축장이었다. 비어 있는 자리는 전부 꼬리에 있었다.
  const head = flag("head");                             // 머리까지 보려면 명시적으로 켠다
  const minVol = Number(arg("min-volume", 30));
  const maxVol = Number(arg("max-volume", head ? 0 : 1500));
  const lowCompOnly = flag("only-low-comp");
  const hasVolume = cands.some((c) => c.volume != null);
  cands = cands.filter((c) => !known.has(c.keyword));
  if (hasVolume) {
    // 검색량이 없는 키워드는 1위를 해도 유입이 없다
    cands = cands.filter((c) => (c.volume ?? 0) >= minVol);
    if (maxVol) cands = cands.filter((c) => c.volume <= maxVol);
    if (lowCompOnly) cands = cands.filter((c) => c.adComp === "낮음" || c.adComp === "중간");
    cands.sort((a, b) => b.volume - a.volume);
  } else {
    cands = cands.sort((a, b) => b.keyword.length - a.keyword.length);
  }
  cands = cands.slice(0, top);

  console.error(`\n${site.label} — 경쟁도 조사 ${cands.length}건 (예상 ${Math.ceil(cands.length * SERP_DELAY / 1000 / 60)}분)\n`);

  const rows = [];
  for (const c of cands) {
    const comp = await competition(c.keyword, site);
    const v = verdict(comp, c);
    rows.push({ ...c, ...comp, ...v });
    console.log(`${v.grade.padEnd(6)}  ${c.keyword}${c.volume != null ? ` (월 ${c.volume})` : ""}   ${v.why}`);
    await sleep(SERP_DELAY);
  }

  rows.sort((a, b) => (GRADE_ORDER[a.grade] - GRADE_ORDER[b.grade]) || b.keyword.length - a.keyword.length);
  const file = join(dataDir(site.key), `golden-${stamp()}.json`);
  writeFileSync(file, JSON.stringify({ site: site.key, scoredAt: new Date().toISOString(), rows }, null, 2));

  report(rows, site);
  console.log(`\n기록: ${file}`);
}

function report(rows, site) {
  const g = (name) => rows.filter((r) => r.grade === name);
  console.log(`\n${"=".repeat(60)}\n${site.label} 황금키워드\n${"=".repeat(60)}`);
  for (const name of ["1위가능", "상위가능", "이미노출"]) {
    const list = g(name);
    if (!list.length) continue;
    console.log(`\n■ ${name} (${list.length}건)`);
    list.forEach((r) => {
      const rivals = (r.top ?? []).slice(0, 3).map(([d, rk]) => `${d}(${rk})`).join(" ");
      console.log(`   ${r.keyword}${r.volume != null ? `   월 ${r.volume}회` : ""}`);
      console.log(`      ${r.why}`);
      if (rivals) console.log(`      상위: ${rivals}`);
    });
  }
  const skip = [...g("경쟁높음"), ...g("진입불가")];
  if (skip.length) console.log(`\n■ 제외 (${skip.length}건): ${skip.slice(0, 12).map((r) => r.keyword).join(", ")}${skip.length > 12 ? " …" : ""}`);
}

async function cmdFind() {
  const site = resolveSite(arg("site"));
  const depth = Number(arg("depth", 2));
  console.error(`${site.label} — 확장부터 채점까지\n`);
  const cands = await expand(site, depth);
  const file = join(dataDir(site.key), `candidates-${stamp()}.json`);
  writeFileSync(file, JSON.stringify({ site: site.key, expandedAt: new Date().toISOString(), candidates: cands }, null, 2));
  console.error(`후보 ${cands.length}건 확보\n`);
  await cmdScore(cands);
}

function cmdList() {
  const site = resolveSite(arg("site"));
  const d = dataDir(site.key);
  const files = readdirSync(d).filter((f) => f.startsWith("golden-")).sort();
  if (!files.length) die("결과가 없다. find 또는 score를 돌린다.");
  const p = JSON.parse(readFileSync(join(d, files.at(-1)), "utf8"));
  console.log(`(${files.at(-1)})`);
  report(p.rows, site);
}

/**
 * 저장된 결과를 다시 판정한다. SERP를 새로 받지 않는다.
 * 판정 규칙을 손볼 때마다 9분을 다시 쓸 이유가 없다.
 */
function cmdReverdict() {
  const site = resolveSite(arg("site"));
  const d = dataDir(site.key);
  const files = readdirSync(d).filter((f) => f.startsWith("golden-")).sort();
  if (!files.length) die("결과가 없다.");
  const file = join(d, arg("file") ?? files.at(-1));
  const payload = JSON.parse(readFileSync(file, "utf8"));

  const before = {};
  for (const r of payload.rows) before[r.grade] = (before[r.grade] ?? 0) + 1;

  for (const r of payload.rows) {
    if (r.error) continue;
    Object.assign(r, verdict(r, r));
  }
  payload.rows.sort((a, b) => (GRADE_ORDER[a.grade] - GRADE_ORDER[b.grade]) || (b.volume ?? 0) - (a.volume ?? 0));
  writeFileSync(file, JSON.stringify(payload, null, 2));

  const after = {};
  for (const r of payload.rows) after[r.grade] = (after[r.grade] ?? 0) + 1;
  console.log(`재판정: ${file}\n`);
  for (const g of Object.keys(GRADE_ORDER)) {
    if (!before[g] && !after[g]) continue;
    const b = before[g] ?? 0, a = after[g] ?? 0;
    console.log(`  ${g.padEnd(7)} ${String(b).padStart(4)} → ${String(a).padStart(4)}${a !== b ? `  (${a > b ? "+" : ""}${a - b})` : ""}`);
  }
}

const commands = { expand: cmdExpand, reverdict: cmdReverdict, score: () => cmdScore(null), find: cmdFind, list: cmdList };
if (!commands[cmd]) {
  die(`사용법:
  node scripts/goldkey.mjs expand --site <약칭> [--depth 2]
  node scripts/goldkey.mjs score  --site <약칭> [--top 40]
  node scripts/goldkey.mjs find   --site <약칭> [--depth 2] [--top 40]
  node scripts/goldkey.mjs list   --site <약칭>

등록된 사이트: ${Object.keys(TOPICS.sites).join(", ")}`);
}
await commands[cmd]();
