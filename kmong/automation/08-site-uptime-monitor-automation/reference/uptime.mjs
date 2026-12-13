#!/usr/bin/env node
/**
 * 홈페이지 다운 감시 — 구매자 저장소 루트에 uptime.mjs 로 넣는다. 외부 패키지 없음(Node 22).
 *
 * 판매자 함대에서 쓰는 세 스크립트를 한 파일로 줄여 옮긴 것이다.
 *   - 라이브 점검(홈·robots·sitemap·IndexNow 키파일)  ← sitemgr / verify-live
 *   - 깨진 링크 판정(HEAD 한 번으로 정하지 않는다)      ← linkfix
 *   - 이슈 한 장을 매일 갱신, 변화가 있을 때만 알림      ← sitemgr
 *
 *   node uptime.mjs              평소 실행 (예약 실행이 부른다)
 *   node uptime.mjs --dry-run    점검과 이슈 본문(out/report.md)만 만들고 상태 파일·알림·IndexNow 제출·월 리포트를 건너뜀
 *   node uptime.mjs --monthly    월 리포트를 지금 만든다 (평소엔 매월 1일에 자동)
 *
 * 만드는 파일
 *   data/state.json    사이트별 마지막 문제 목록, 제출한 URL, 링크 점검 위치, 일별 요약 62일치 (워크플로가 커밋)
 *   out/report.md      '사이트 점검 상태' 이슈 본문 (매일 통째로 갱신)
 *   out/monthly.md     월 리포트 (매월 1일 또는 --monthly)
 *
 * 환경변수 (전부 선택)
 *   TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID   있으면 변화가 생긴 날만 텔레그램으로 보낸다
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";

const argv = process.argv.slice(2);
const DRY = argv.includes("--dry-run");
const FORCE_MONTHLY = argv.includes("--monthly");

const config = JSON.parse(readFileSync("sites.json", "utf8"));
const STATE_PATH = "data/state.json";
const state = existsSync(STATE_PATH)
  ? JSON.parse(readFileSync(STATE_PATH, "utf8"))
  : { sites: {}, history: [] };

const UA = "Mozilla/5.0 (compatible; uptime-check/1.0)";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// 날짜는 한국 시간으로 적는다. 러너 시계는 UTC다.
const kst = () => new Date(Date.now() + 9 * 3600 * 1000).toISOString();
const today = kst().slice(0, 10);

// ── 요청 ────────────────────────────────────────────────────────────────────
async function probe(url, { method = "GET", read = false } = {}) {
  const t0 = Date.now();
  try {
    const r = await fetch(url, {
      method,
      redirect: "follow",
      headers: { "user-agent": UA, accept: "text/html,application/xml;q=0.9,*/*;q=0.8" },
      signal: AbortSignal.timeout(20000),
    });
    const text = read && method === "GET" ? await r.text() : "";
    if (!read) r.body?.cancel().catch(() => {});
    return { status: r.status, ok: r.ok, text, ms: Date.now() - t0, finalUrl: r.url };
  } catch (e) {
    return { status: 0, ok: false, text: "", ms: Date.now() - t0, error: String(e.cause?.code || e.name || e.message) };
  }
}

/** 사이트 자체 응답은 한 번 끊겼다고 다운으로 보지 않는다. 10초·30초 쉬고 두 번 더 본다. */
async function getWithRetry(url) {
  let r = await probe(url, { read: true });
  for (const wait of [10000, 30000]) {
    if (r.ok) break;
    await sleep(wait);
    r = await probe(url, { read: true });
  }
  return r;
}

const stripTags = (html) =>
  html.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();

// ── 깨진 링크 판정 (linkfix 규칙) ────────────────────────────────────────────
// HEAD를 405로 막는 서버, 봇을 403으로 막는 서버, 한 번 끊긴 연결이 섞여 들어온다.
// 그래서 세 갈래로 나눈다. '깨짐'만 알림 대상이고 '확인 실패'는 표에만 적는다.
const TRANSIENT = [0, 429, 500, 502, 503, 504]; // 지금 안 되는 것 — 다음 회차에 다시 본다
const BOT_BLOCK = [401, 403, 405];              // 봇 차단 — 링크는 살아 있을 수 있다

const linkCache = new Map();
async function verifyLink(url) {
  if (linkCache.has(url)) return linkCache.get(url);
  // HEAD가 실패하면 어떤 코드든 GET으로 한 번 더 본다. HEAD에만 404·405를 주는 서버가 있다.
  let r = await probe(url, { method: "HEAD" });
  if (!r.ok) r = await probe(url);
  for (const backoff of [1500, 5000]) {
    if (!TRANSIENT.includes(r.status)) break;
    await sleep(backoff);
    r = await probe(url);
  }
  let verdict = "정상";
  if (r.status >= 400 && r.status < 500 && !BOT_BLOCK.includes(r.status) && r.status !== 429) verdict = "깨짐";
  else if (!r.ok) verdict = "확인 실패";
  const out = { url, status: r.status, error: r.error || null, verdict };
  linkCache.set(url, out);
  return out;
}

function extractLinks(html, pageUrl) {
  const out = new Set();
  for (const m of html.matchAll(/<a\b[^>]*\bhref\s*=\s*("([^"]*)"|'([^']*)')/gi)) {
    const raw = (m[2] ?? m[3] ?? "").replace(/&amp;/g, "&").trim();
    if (!raw || /^(#|mailto:|tel:|javascript:|sms:|data:)/i.test(raw)) continue;
    try {
      const u = new URL(raw, pageUrl);
      if (!/^https?:$/.test(u.protocol)) continue;
      u.hash = "";
      out.add(u.toString());
    } catch { /* 잘못된 주소는 건너뛴다 */ }
  }
  return [...out];
}

/** 'User-agent: *' 묶음 안에 'Disallow: /' 가 있는지. 다른 봇 전용 묶음의 차단은 보지 않는다. */
function blocksAll(txt) {
  let agents = [];
  let inRules = false;
  for (const raw of txt.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, "").trim();
    const m = line.match(/^([a-z-]+)\s*:\s*(.*)$/i);
    if (!m) continue;
    const [, k, v] = [m[0], m[1].toLowerCase(), m[2].trim()];
    if (k === "user-agent") {
      if (inRules) { agents = []; inRules = false; }
      agents.push(v);
    } else if (k === "disallow" || k === "allow") {
      inRules = true;
      if (k === "disallow" && v === "/" && agents.includes("*")) return true;
    }
  }
  return false;
}

// ── sitemap ────────────────────────────────────────────────────────────────
/** sitemap(또는 sitemap index)에서 URL과 lastmod를 모은다. 하위 사이트맵은 5개까지만 연다. */
async function readSitemap(url) {
  const r = await probe(url, { read: true });
  if (!r.ok) return { ok: false, status: r.status || r.error, urls: [] };
  const locs = (xml) => [...xml.matchAll(/<(url|sitemap)>([\s\S]*?)<\/\1>/gi)].map((m) => ({
    kind: m[1].toLowerCase(),
    loc: (m[2].match(/<loc>\s*([^<\s]+)\s*<\/loc>/i) || [])[1],
    lastmod: (m[2].match(/<lastmod>\s*([^<\s]+)\s*<\/lastmod>/i) || [])[1] || "",
  })).filter((x) => x.loc);
  let items = locs(r.text);
  const children = items.filter((x) => x.kind === "sitemap").slice(0, 5);
  if (children.length) {
    items = items.filter((x) => x.kind === "url");
    for (const c of children) {
      const cr = await probe(c.loc.replace(/&amp;/g, "&"), { read: true });
      if (cr.ok) items.push(...locs(cr.text).filter((x) => x.kind === "url"));
    }
  }
  const urls = items.map((x) => ({ loc: x.loc.replace(/&amp;/g, "&"), lastmod: x.lastmod }));
  return { ok: true, status: r.status, urls };
}

// ── IndexNow 제출 (색인 요청은 IndexNow와 사이트맵만. 구글 Indexing API는 쓰지 않는다) ──
async function submitIndexNow(site, urls) {
  if (!urls.length) return null;
  const host = new URL(site.url).host;
  const body = { host, key: site.indexnowKey, keyLocation: `${site.url.replace(/\/$/, "")}/${site.indexnowKey}.txt`, urlList: urls.slice(0, 100) };
  try {
    const r = await fetch("https://api.indexnow.org/indexnow", {
      method: "POST",
      headers: { "content-type": "application/json; charset=utf-8" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20000),
    });
    // 200·202만 접수로 본다. 403은 키파일 문제라 성공으로 적지 않는다.
    return { status: r.status, ok: r.status === 200 || r.status === 202, count: body.urlList.length };
  } catch (e) {
    return { status: 0, ok: false, count: 0, error: String(e.message) };
  }
}

// ── 사이트 1개 점검 ─────────────────────────────────────────────────────────
async function checkSite(site) {
  const base = site.url.replace(/\/$/, "");
  const problems = []; // { id, text } — id가 같으면 같은 문제로 본다(변화 판정 기준)
  const notes = [];
  const res = { key: site.key, label: site.label || site.key, url: base };

  // 1. 홈: 200이어도 본문이 비면 문제다. 배포는 성공했는데 홈이 빈 껍데기로 바뀌는 일이 실제로 있다.
  const home = await getWithRetry(base + "/");
  res.home = { status: home.status || home.error, ms: home.ms };
  const minChars = site.minBodyChars ?? 200;
  if (!home.ok) problems.push({ id: "home-down", text: `홈이 열리지 않음 (${home.status || home.error})` });
  else {
    const chars = stripTags(home.text).length;
    res.home.chars = chars;
    if (chars < minChars) problems.push({ id: "home-empty", text: `홈 본문이 ${chars}자뿐 (기준 ${minChars}자)` });
    if (site.mustContain && !home.text.includes(site.mustContain)) {
      problems.push({ id: "home-text", text: `홈에 '${site.mustContain}' 문구가 없음` });
    }
  }

  // 2. robots.txt — 없으면 경고. 'Disallow: /' 한 줄이 들어가 있으면 문제로 올린다.
  const robots = await probe(base + "/robots.txt", { read: true });
  res.robots = robots.status || robots.error;
  let sitemapUrl = site.sitemap || base + "/sitemap.xml";
  if (!robots.ok) notes.push(`robots.txt 응답 ${robots.status || robots.error}`);
  else {
    const declared = robots.text.match(/^\s*sitemap:\s*(\S+)/im);
    if (declared && !site.sitemap) sitemapUrl = declared[1];
    if (blocksAll(robots.text)) {
      problems.push({ id: "robots-block", text: "robots.txt가 전체 차단(Disallow: /)으로 바뀜" });
    }
  }

  const prev = state.sites[site.key] || {};
  const prevTexts = prev.texts || {};
  const carried = (id) => `${(prevTexts[id] || id.replace(/^link:/, "깨진 링크 ")).replace(/ \(이전 회차 확인\)$/, "")} (이전 회차 확인)`;

  // 3. sitemap — 색인 제출의 기준선. 최근 글(lastmod 순) 몇 개가 실제로 열리는지도 본다.
  const sm = site.checks?.sitemap === false ? null : await readSitemap(sitemapUrl);
  if (sm) {
    res.sitemap = { status: sm.status, urls: sm.urls.length };
    if (!sm.ok) problems.push({ id: "sitemap", text: `sitemap 응답 ${sm.status} (${sitemapUrl})` });
    else if (!sm.urls.length) problems.push({ id: "sitemap-empty", text: "sitemap에 URL이 0개" });
    const recent = [...sm.urls].sort((a, b) => (b.lastmod || "").localeCompare(a.lastmod || "")).slice(0, site.recentCount ?? 3);
    // 어제 열리지 않던 최근 글이 새 글에 밀려 상위 3개에서 빠져도 다시 본다. 안 보면 고치지도 않았는데 [복구됨]이 나간다.
    const inMap = new Set(sm.urls.map((u) => u.loc));
    for (const id of prev.problems || []) {
      const loc = id.startsWith("recent:") ? id.slice(7) : null;
      if (loc && inMap.has(loc) && !recent.some((u) => u.loc === loc)) recent.push({ loc });
    }
    res.recent = [];
    for (const u of recent) {
      const r = await probe(u.loc);
      res.recent.push({ url: u.loc, status: r.status || r.error });
      if (!r.ok) problems.push({ id: `recent:${u.loc}`, text: `최근 글이 열리지 않음 ${u.loc} (${r.status || r.error})` });
    }
  }

  // 4. IndexNow 키파일 — 없으면 뒤따르는 제출이 전부 403으로 조용히 실패한다.
  if (site.indexnowKey) {
    const k = await probe(`${base}/${site.indexnowKey}.txt`, { read: true });
    res.indexnowKey = k.status || k.error;
    if (!k.ok || !k.text.includes(site.indexnowKey)) problems.push({ id: "indexnow-key", text: `IndexNow 키파일 응답 ${k.status || k.error}` });
  }

  // 5. 깨진 링크 — 홈과 sitemap 최근 페이지에서 링크를 모아 하루 상한 안에서만 확인한다.
  if (site.checks?.links && home.ok) {
    const pages = [base + "/", ...(sm?.urls || []).sort((a, b) => (b.lastmod || "").localeCompare(a.lastmod || "")).slice(0, site.linkPages ?? 20).map((u) => u.loc)];
    const linkSet = new Map(); // 링크 → 처음 발견한 페이지
    for (const p of pages) {
      const html = p === base + "/" ? home.text : (await probe(p, { read: true })).text;
      for (const l of extractLinks(html || "", p)) if (!linkSet.has(l) && !(site.ignore || []).some((x) => l.includes(x))) linkSet.set(l, p);
      await sleep(300);
    }
    // 하루 상한을 넘는 링크는 다음 회차에 이어서 본다. 매일 앞쪽 300개만 보면 뒤쪽은 영영 안 본다.
    const budget = site.linkBudget ?? 300;
    const all = [...linkSet.entries()];
    const start = all.length > budget ? (prev.linkCursor || 0) % all.length : 0;
    const targets = all.length > budget ? [...all.slice(start), ...all.slice(0, start)].slice(0, budget) : all;
    res.linkCursor = all.length > budget ? (start + budget) % all.length : 0;
    const results = [];
    // 동시에 4개씩. 상대 서버를 밀어붙이면 그것 때문에 5xx가 나온다.
    for (let i = 0; i < targets.length; i += 4) {
      const chunk = await Promise.all(targets.slice(i, i + 4).map(async ([l, from]) => ({ ...(await verifyLink(l)), from })));
      results.push(...chunk);
      await sleep(250);
    }
    const broken = results.filter((x) => x.verdict === "깨짐");
    const unverified = results.filter((x) => x.verdict === "확인 실패");
    res.links = { pages: pages.length, checked: results.length, skipped: Math.max(0, linkSet.size - targets.length), broken, unverified };
    for (const b of broken) problems.push({ id: `link:${b.url}`, text: `깨진 링크 ${b.url} (${b.status}) — ${b.from}` });
    // 어제 깨졌던 링크가 페이지에 아직 있는데 오늘 순번에서 빠졌으면 그대로 둔다(확인 전 [복구됨] 방지).
    const checkedNow = new Set(results.map((x) => x.url));
    for (const id of prev.problems || []) {
      const l = id.startsWith("link:") ? id.slice(5) : null;
      if (l && linkSet.has(l) && !checkedNow.has(l)) problems.push({ id, text: carried(id) });
    }
  } else if (site.checks?.links) {
    // 홈이 안 열려 링크 점검을 못 한 날은 어제 깨진 링크를 그대로 둔다.
    for (const id of prev.problems || []) if (id.startsWith("link:")) problems.push({ id, text: carried(id) });
  }

  // 6. 새 URL을 IndexNow로 알린다. 첫 실행은 기준만 잡고 제출하지 않는다(기존 글 전부를 한 번에 보내지 않기 위해).
  //    하루 100개를 넘는 새 URL과 접수되지 않은 제출은 '제출함'에 넣지 않아 다음 회차에 다시 보낸다.
  if (site.indexnowKey && site.submitIndexNow && sm?.ok) {
    const current = sm.urls.map((u) => u.loc);
    const known = new Set(prev.known || []);
    if (!known.size) res.known = current;
    else {
      const fresh = current.filter((u) => !known.has(u));
      const sent = new Set();
      if (fresh.length && !DRY) {
        res.indexnow = await submitIndexNow(site, fresh);
        if (res.indexnow?.ok) fresh.slice(0, res.indexnow.count).forEach((u) => sent.add(u));
        else if (res.indexnow) notes.push(`IndexNow 제출 응답 ${res.indexnow.status} — 접수되지 않아 다음 회차에 다시 보냄`);
      }
      if (fresh.length > 100) notes.push(`새 URL ${fresh.length}개 중 100개만 제출, 나머지는 다음 회차`);
      res.known = current.filter((u) => known.has(u) || sent.has(u)); // sitemap에서 빠진 주소는 기록에서도 지운다
    }
  }

  res.problems = problems;
  res.notes = notes;
  return res;
}

// ── 실행 ───────────────────────────────────────────────────────────────────
const results = [];
for (const site of config.sites) {
  console.log(`▶ ${site.label || site.key} ${site.url}`);
  try {
    results.push(await checkSite(site));
  } catch (e) {
    // 한 사이트에서 스크립트가 터져도 나머지는 점검한다.
    results.push({ key: site.key, label: site.label || site.key, url: site.url, problems: [{ id: "script", text: `점검 스크립트 오류: ${e.message}` }], notes: [] });
  }
}

// 변화 판정: 어제 없던 문제는 '새로 생김', 어제 있던 문제가 없어지면 '복구됨'.
const changes = [];
for (const r of results) {
  const before = new Set(state.sites[r.key]?.problems || []);
  const now = new Set(r.problems.map((p) => p.id));
  for (const p of r.problems) if (!before.has(p.id)) changes.push(`[새로 생김] ${r.label}: ${p.text}`);
  const texts = state.sites[r.key]?.texts || {};
  for (const id of before) if (!now.has(id)) changes.push(`[복구됨] ${r.label}: ${(texts[id] || id.replace(/^(recent|link):/, "")).replace(/ \(이전 회차 확인\)$/, "")}`);
}

// 이슈 본문
const icon = (r) => (r.problems.some((p) => /^home-/.test(p.id)) ? "정지" : r.problems.length ? "주의" : "정상");
const L = [];
L.push(`마지막 점검 ${kst().slice(0, 16).replace("T", " ")} KST · 사이트 ${results.length}개\n`);
L.push("| 상태 | 사이트 | 홈 | 응답(ms) | robots | sitemap URL 수 | 깨진 링크 | 확인 실패 |");
L.push("|---|---|---|---|---|---|---|---|");
for (const r of results) {
  L.push(`| ${icon(r)} | ${r.label} | ${r.home?.status ?? "-"} | ${r.home?.ms ?? "-"} | ${r.robots ?? "-"} | ${r.sitemap?.urls ?? "-"} | ${r.links ? r.links.broken.length : "-"} | ${r.links ? r.links.unverified.length : "-"} |`);
}
L.push("");
for (const r of results) {
  if (!r.problems.length && !r.notes.length && !r.links?.unverified?.length) continue;
  L.push(`### ${r.label}`);
  for (const p of r.problems) L.push(`- ${p.text}`);
  for (const n of r.notes) L.push(`- (참고) ${n}`);
  if (r.links?.unverified?.length) {
    L.push(`- 확인 실패 ${r.links.unverified.length}건 — 상대 서버가 봇을 막았거나(401·403·405) 일시 장애(429·5xx·시간 초과)입니다. 깨진 것으로 단정하지 않습니다.`);
    for (const u of r.links.unverified.slice(0, 10)) L.push(`  - ${u.url} (${u.status || u.error})`);
  }
  if (r.links?.skipped) L.push(`- 링크 하루 상한으로 ${r.links.skipped}개는 다음 회차에 봅니다.`);
  L.push("");
}
L.push(changes.length ? `### 오늘 바뀐 것\n${changes.map((c) => `- ${c}`).join("\n")}\n` : "오늘 바뀐 것 없음.\n");
L.push("---\n<sub>uptime — 매일 자동 갱신됩니다. 직접 고친 내용은 다음 회차에 덮어써집니다.</sub>");
mkdirSync("out", { recursive: true });
writeFileSync("out/report.md", L.join("\n"));
console.log("\n" + L.join("\n"));

// 상태 저장 + 일별 요약(월 리포트 재료). 62일치만 남긴다.
state.history = (state.history || []).filter((h) => h.date !== today);
state.history.push({
  date: today,
  sites: Object.fromEntries(results.map((r) => [r.key, {
    home: r.home?.status ?? null, homeOk: !r.problems.some((p) => /^home-/.test(p.id)),
    ms: r.home?.ms ?? null, problems: r.problems.length,
    broken: r.links?.broken.length ?? null, unverified: r.links?.unverified.length ?? null,
  }])),
});
state.history = state.history.slice(-62);
for (const r of results) {
  state.sites[r.key] = {
    problems: r.problems.map((p) => p.id),
    texts: Object.fromEntries(r.problems.map((p) => [p.id, p.text])), // 복구 알림에 원래 문구를 쓰기 위해
    known: r.known || state.sites[r.key]?.known || [], linkCursor: r.linkCursor ?? 0, lastRun: kst().slice(0, 19) + "+09:00" };
}

// 월 리포트: 매월 1일(KST) 또는 --monthly. 지난달 기록으로 만든다.
if (config.monthlyReport && !DRY && (today.endsWith("-01") || FORCE_MONTHLY)) {
  const d = new Date(today + "T00:00:00Z");
  if (!FORCE_MONTHLY) d.setUTCMonth(d.getUTCMonth() - 1);
  const ym = d.toISOString().slice(0, 7);
  const days = state.history.filter((h) => h.date.startsWith(ym));
  const M = [`# 월간 점검 리포트 ${ym}\n`, `기록된 날 ${days.length}일\n`, "| 사이트 | 홈 정상 일수 | 홈 이상 일수 | 평균 응답(ms) | 문제 있던 날 | 깨진 링크 최대 | 확인 실패 평균 |", "|---|---|---|---|---|---|---|"];
  for (const s of config.sites) {
    const rows = days.map((h) => h.sites[s.key]).filter(Boolean);
    // 홈 정상 = 응답 200이고 본문·지정 문구까지 통과한 날. 예전 기록(homeOk 없음)은 응답 코드로 센다.
    const okDays = rows.filter((x) => (typeof x.homeOk === "boolean" ? x.homeOk : typeof x.home === "number" && x.home >= 200 && x.home < 400)).length;
    const ms = rows.map((x) => x.ms).filter((x) => typeof x === "number");
    const avg = (a) => (a.length ? Math.round(a.reduce((p, c) => p + c, 0) / a.length) : "-");
    const unv = rows.map((x) => x.unverified).filter((x) => typeof x === "number");
    const br = rows.map((x) => x.broken).filter((x) => typeof x === "number");
    M.push(`| ${s.label || s.key} | ${okDays} | ${rows.length - okDays} | ${avg(ms)} | ${rows.filter((x) => x.problems > 0).length} | ${br.length ? Math.max(...br) : "-"} | ${avg(unv)} |`);
  }
  M.push("\n하루 1회 점검 기준입니다. 점검 사이 시간에 잠깐 내려갔다 올라온 장애는 잡히지 않을 수 있습니다.");
  writeFileSync("out/monthly.md", M.join("\n"));
  console.log("\n월 리포트 작성: out/monthly.md");
}

if (DRY) {
  console.log("\n--dry-run: 상태 파일·알림을 남기지 않습니다.");
  process.exit(0);
}
mkdirSync("data", { recursive: true });
writeFileSync(STATE_PATH, JSON.stringify(state, null, 2));

// 텔레그램: 변화가 있는 날만 보낸다. 매일 '정상' 알림을 보내면 아무도 안 읽게 된다.
const { TELEGRAM_BOT_TOKEN: tgToken, TELEGRAM_CHAT_ID: tgChat } = process.env;
if (changes.length && tgToken && tgChat) {
  const text = `사이트 점검 ${today}\n${changes.slice(0, 30).join("\n")}${changes.length > 30 ? `\n외 ${changes.length - 30}건 — 저장소 이슈를 보세요` : ""}`;
  const r = await fetch(`https://api.telegram.org/bot${tgToken}/sendMessage`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: tgChat, text: text.slice(0, 4000), disable_web_page_preview: true }),
  }).catch((e) => ({ ok: false, status: String(e.message) }));
  console.log(r.ok ? "텔레그램 알림 보냄" : `텔레그램 알림 실패 ${r.status}`);
}
