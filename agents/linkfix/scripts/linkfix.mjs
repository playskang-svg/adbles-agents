#!/usr/bin/env node
/**
 * linkfix — 사이트 구조·링크 무결성 점검
 *
 * 이 스크립트는 **재기만 한다.** 소스를 고치지 않는다.
 * 고치는 것은 워크플로의 Claude 단계가 findings.json을 읽어서 한다 —
 * 링크가 왜 깨졌는지는 소스 구조를 봐야 알 수 있고, 정규식 치환으로 고치면
 * 멀쩡한 링크까지 같이 망가진다.
 *
 *   node linkfix.mjs scan --site <key> [--max 300] [--no-external]
 *   node linkfix.mjs report --site <key>
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "data");

const die = (m) => { console.error(`\n✖ ${m}\n`); process.exit(1); };
const arg = (n, d = null) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; };
const flag = (n) => process.argv.includes(`--${n}`);

function loadProfile(key) {
  const p = join(ROOT, "fleet", "profiles", `${key}.json`);
  if (!existsSync(p)) die(`프로필이 없다: fleet/profiles/${key}.json\n등록된 것: ${readdirSync(join(ROOT, "fleet", "profiles")).map((f) => f.replace(".json", "")).join(", ")}`);
  return JSON.parse(readFileSync(p, "utf8"));
}

const UA = "Mozilla/5.0 (compatible; adbles-linkfix/1.0; +https://adbles.com/bot)";

// 제휴 추적 링크는 요청 한 번이 곧 '클릭'으로 집계된다(2026-12-10 세시간전 링크 201개 동시 클릭 사고).
// 자기 클릭은 약관 위반 위험이고 실적도 오염되므로 HEAD 포함 어떤 요청도 보내지 않는다.
const AFFILIATE_TRACKER = /^(3ha\.in|link\.coupang\.com|coupa\.ng|lpweb\.kr|click\.linkprice\.com|[a-z0-9-]*\.?tenping\.kr|myrealt\.rip|prf\.hn|[a-z0-9-]+\.onelink\.me|[a-z0-9-]+\.sjv\.io|[a-z0-9-]+\.pxf\.io|app\.ac|naver\.me|brandconnect\.naver\.com|cshop\.naver\.com)$/i;
const isAffiliateTracker = (u) => { try { return AFFILIATE_TRACKER.test(new URL(u).hostname); } catch { return false; } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// 상대 서버가 밀리기 시작하면 내가 원인이다. 전역 간격을 늘려 물러선다.
let transientHits = 0;
const paced = (base) => base + Math.min(transientHits, 20) * 150;

/** 리다이렉트를 손으로 따라간다 — 체인 길이를 재려면 자동 추적을 꺼야 한다. */
async function probe(url, { method = "GET", maxHops = 5, accept = "html" } = {}) {
  const chain = [];
  let cur = url;
  for (let hop = 0; hop <= maxHops; hop++) {
    let res;
    try {
      res = await fetch(cur, { method, redirect: "manual", headers: { "user-agent": UA }, signal: AbortSignal.timeout(15000) });
    } catch (e) {
      return { ok: false, status: 0, error: String(e.message || e), finalUrl: cur, chain };
    }
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      if (!loc) return { ok: false, status: res.status, error: "리다이렉트인데 Location이 없다", finalUrl: cur, chain };
      chain.push({ from: cur, to: new URL(loc, cur).href, status: res.status });
      cur = new URL(loc, cur).href;
      continue;
    }
    const ctype = res.headers.get("content-type") || "";
    // sitemap은 application/xml로 온다. html만 읽으면 사이트맵을 통째로 놓친다.
    const wanted = accept === "xml" ? /xml|text\/plain/i : /html/i;
    const html = method === "GET" && wanted.test(ctype) ? await res.text() : "";
    return { ok: res.ok, status: res.status, finalUrl: cur, chain, html, contentType: ctype };
  }
  return { ok: false, status: 0, error: `리다이렉트 ${maxHops}회 초과`, finalUrl: cur, chain };
}

/**
 * 링크가 정말 죽었는지 확인한다. HEAD 한 번으로 판정하면 오탐이 난다 —
 * HEAD를 405로 막는 서버, 봇을 403으로 막는 서버, 그냥 한 번 끊긴 연결이 전부 섞여 들어온다.
 */
const TRANSIENT = [0, 429, 500, 502, 503, 504];   // 지금 안 되는 것 — 다음 회차에 다시 본다
const BOT_BLOCK = [401, 403, 405];                 // 봇 차단 — 링크는 살아 있다

async function verify(url) {
  let r = await probe(url, { method: "HEAD" });
  if (TRANSIENT.includes(r.status) || BOT_BLOCK.includes(r.status)) r = await probe(url, { method: "GET" });
  // 5xx·타임아웃은 물러서서 다시 본다. 내 크롤러가 상대를 밀어붙인 결과일 때가 많다.
  for (const backoff of [1500, 5000]) {
    if (!TRANSIENT.includes(r.status)) break;
    transientHits++;
    await sleep(backoff);
    r = await probe(url, { method: "GET" });
  }
  // 죽은 링크는 4xx다. 5xx는 서버가 지금 못 버티는 것이지 그 주소가 없는 게 아니다.
  const dead = r.status >= 400 && r.status < 500 && !BOT_BLOCK.includes(r.status) && r.status !== 429;
  return { status: r.status, error: r.error || null, dead, transient: TRANSIENT.includes(r.status), chain: r.chain };
}

/** href 안의 HTML 엔티티를 푼다. `&amp;`를 그대로 두고 요청하면 멀쩡한 링크가 죽은 것으로 잡힌다. */
const decodeEntities = (s) => String(s)
  .replace(/&amp;/gi, "&").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">")
  .replace(/&quot;/gi, '"').replace(/&#0*39;|&apos;/gi, "'").replace(/&#0*38;/g, "&")
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)));

const stripTags = (s) => s.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();

function extractLinks(html, baseUrl) {
  const out = [];
  // nav/header/footer 안쪽을 먼저 표시해 둔다 — 메뉴가 깨진 건 본문 링크보다 심각하다.
  const navRanges = [];
  for (const m of html.matchAll(/<(nav|header|footer)\b[^>]*>([\s\S]*?)<\/\1>/gi)) {
    navRanges.push([m.index, m.index + m[0].length]);
  }
  // 시맨틱 태그를 안 쓰는 사이트가 많다. role·class로도 메뉴를 찾는다.
  for (const m of html.matchAll(/<(div|ul|section)\b[^>]*(role=["']navigation["']|class=["'][^"']*\b(nav|navbar|menu|gnb|lnb|header|footer|sitemap)\b[^"']*["'])[^>]*>([\s\S]{0,4000}?)<\/\1>/gi)) {
    navRanges.push([m.index, m.index + m[0].length]);
  }
  const inNav = (i) => navRanges.some(([a, b]) => i >= a && i < b);

  for (const m of html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    const attrs = m[1];
    const hrefM = attrs.match(/\bhref\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/i);
    const raw = hrefM ? decodeEntities(hrefM[2] ?? hrefM[3] ?? hrefM[4] ?? "") : null;
    const text = stripTags(m[2]).slice(0, 80);
    let abs = null;
    if (raw && !/^(javascript:|mailto:|tel:|data:|#)/i.test(raw)) {
      try { abs = new URL(raw, baseUrl).href; } catch { abs = null; }
    }
    out.push({ raw, text, abs, nav: inNav(m.index), rel: (attrs.match(/\brel\s*=\s*["']([^"']*)/i) || [])[1] || "" });
  }
  return out;
}

function extractStructure(html) {
  const one = (re) => { const m = html.match(re); return m ? stripTags(m[1]) : null; };
  return {
    title: one(/<title[^>]*>([\s\S]*?)<\/title>/i),
    h1: [...html.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)].map((m) => stripTags(m[1])),
    h2Count: [...html.matchAll(/<h2\b/gi)].length,
    canonical: (html.match(/<link[^>]+rel=["']canonical["'][^>]*href=["']([^"']+)/i) || [])[1] || null,
    description: (html.match(/<meta[^>]+name=["']description["'][^>]*content=["']([^"']*)/i) || [])[1] || null,
    robots: (html.match(/<meta[^>]+name=["']robots["'][^>]*content=["']([^"']*)/i) || [])[1] || null,
    ids: new Set([...html.matchAll(/\bid\s*=\s*["']([^"']+)["']/gi)].map((m) => m[1])),
  };
}

/** 링크는 살아 있는데 사람을 속이는 것들. 404보다 잡기 어렵고 신뢰를 더 깎는다. */
const FAKE_PATTERNS = [
  { test: (l) => l.raw === "#" || l.raw === "", kind: "empty-href", why: "빈 링크. 눌러도 아무 일이 없다" },
  { test: (l) => /^javascript:\s*(void\s*\(\s*0\s*\)|;)?\s*$/i.test(l.raw || ""), kind: "javascript-void", why: "동작 없는 자바스크립트 링크" },
  { test: (l) => /(example\.com|example\.org|yourdomain|localhost|127\.0\.0\.1|TODO|PLACEHOLDER|lorem)/i.test(l.abs || l.raw || ""), kind: "placeholder-url", why: "예시·플레이스홀더 주소가 그대로 남았다" },
  { test: (l) => /^\/\//.test(l.raw || "") === false && /^http:\/\//i.test(l.abs || ""), kind: "http-to-https", why: "http 링크. https로 올려야 한다" },
  { test: (l) => /([^:])\/\/+/.test((l.raw || "").replace(/^https?:\/\//, "")), kind: "double-slash", why: "경로에 슬래시가 겹쳤다" },
];

async function scan() {
  const key = arg("site") || die("--site <key> 가 필요하다");
  const prof = loadProfile(key);
  const base = `https://${prof.domain}`;
  const maxPages = Number(arg("max", prof.linkfix?.maxPages ?? 200));
  const checkExternal = !flag("no-external") && (prof.linkfix?.checkExternal ?? true);
  const delay = Number(arg("delay", 600));

  console.log(`\n▶ linkfix scan — ${prof.label} (${base})`);
  console.log(`  최대 ${maxPages}쪽 · 외부링크 ${checkExternal ? "검사" : "건너뜀"}\n`);

  // 1) sitemap을 먼저 읽는다. 고아 페이지 판정의 기준선이 된다.
  const sitemapUrls = new Set();
  for (const sm of ["/sitemap.xml", "/sitemap-index.xml", "/sitemap_index.xml"]) {
    const r = await probe(base + sm, { accept: "xml" });
    if (!r.ok || !r.html) continue;
    const locs = [...r.html.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map((m) => m[1].trim());
    if (/<sitemapindex/i.test(r.html)) {
      // 사이트맵 인덱스다. 안쪽 사이트맵을 한 겹 더 따라간다.
      for (const child of locs.slice(0, 20)) {
        const c = await probe(child, { accept: "xml" });
        if (c.ok && c.html) for (const m of c.html.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)) sitemapUrls.add(m[1].trim());
      }
    } else for (const l of locs) sitemapUrls.add(l);
    if (sitemapUrls.size) { console.log(`  sitemap ${sm} → ${sitemapUrls.size}건`); break; }
  }

  const findings = [];
  const add = (severity, kind, page, detail) => findings.push({ severity, kind, page, ...detail });
  if (sitemapUrls.size === 0) {
    add("high", "no-sitemap", base, { note: "sitemap.xml이 없다. 색인 제출과 고아 문서 판정의 기준선이 사라진다" });
    console.log("  sitemap 없음 — 홈에서만 링크를 따라간다");
  }

  const seen = new Map();      // url → status
  const queue = [base + "/", ...[...sitemapUrls].slice(0, maxPages)];
  const visited = new Set();
  const inboundCount = new Map();
  const externalToCheck = new Map();
  let pages = 0;

  while (queue.length && pages < maxPages) {
    const url = queue.shift();
    const norm = url.split("#")[0].replace(/\/+$/, "") || base;
    if (visited.has(norm)) continue;
    visited.add(norm);

    const r = await probe(url);
    seen.set(norm, r.status);
    pages++;
    process.stdout.write(`\r  크롤 ${pages}/${maxPages} — ${norm.slice(0, 70)}`.padEnd(90));
    await sleep(paced(delay));

    if (!r.ok) {
      add("high", "page-dead", norm, { status: r.status, error: r.error || null, note: "사이트맵이나 내부 링크가 가리키는데 열리지 않는다" });
      continue;
    }
    if (r.chain.length) {
      add(r.chain.length > 1 ? "medium" : "low", "redirect-chain", norm,
          { hops: r.chain.length, chain: r.chain, note: r.chain.length > 1 ? "리다이렉트가 두 번 이상이다. 크롤 예산을 먹는다" : "리다이렉트 1회" });
    }
    if (!r.html) continue;

    // 2) 구조 감사
    const st = extractStructure(r.html);
    if (!st.title) add("high", "no-title", norm, { note: "<title>이 없다. 검색결과에 제목이 안 나온다" });
    else if (st.title.length > 70) add("low", "title-too-long", norm, { title: st.title, length: st.title.length });
    if (st.h1.length === 0) add("medium", "no-h1", norm, { note: "h1이 없다. 문서 주제가 무엇인지 기계가 못 읽는다" });
    if (st.h1.length > 1) add("low", "multiple-h1", norm, { h1: st.h1 });
    if (!st.description) add("medium", "no-meta-description", norm, {});
    if (st.canonical) {
      try {
        const c = new URL(st.canonical, norm).href.replace(/\/+$/, "");
        if (c !== norm && !sitemapUrls.has(c)) add("medium", "canonical-mismatch", norm, { canonical: st.canonical, note: "canonical이 자기 자신도 사이트맵 URL도 아니다" });
      } catch { add("medium", "canonical-invalid", norm, { canonical: st.canonical }); }
    } else add("low", "no-canonical", norm, {});
    if (/noindex/i.test(st.robots || "")) add("high", "noindex", norm, { robots: st.robots, note: "색인 차단이 걸려 있다. 의도한 것인지 확인" });

    // 3) 링크 점검
    const links = extractLinks(r.html, norm);
    const navLinks = links.filter((l) => l.nav);
    if (norm === base) {
      const bodyText = stripTags((r.html.match(/<body\b[^>]*>([\s\S]*)<\/body>/i) || [, ""])[1]);
      if (bodyText.length < 300 && links.length < 3) {
        // 껍데기만 내려오고 링크는 자바스크립트가 그린다. 크롤러는 빈 페이지를 본다.
        add("critical", "client-rendered-shell", norm,
            { bodyChars: bodyText.length, links: links.length,
              note: "HTML에 본문도 링크도 없다. 검색엔진이 빈 페이지로 본다. 사전렌더링이 필요하다" });
      } else if (navLinks.length === 0) {
        add("medium", "no-semantic-nav", norm,
            { links: links.length,
              note: "nav/header/footer도 role=navigation도 없다. 링크는 있으나 메뉴 구조를 기계가 못 읽는다" });
      }
    }

    for (const l of links) {
      for (const p of FAKE_PATTERNS) {
        if (p.test(l)) add(l.nav ? "high" : "medium", p.kind, norm, { href: l.raw, text: l.text, nav: l.nav, note: p.why });
      }
      // 문서 안 앵커가 실제로 존재하는가
      if (l.raw?.startsWith("#") && l.raw.length > 1) {
        const id = decodeURIComponent(l.raw.slice(1));
        if (!st.ids.has(id)) add("medium", "dead-anchor", norm, { href: l.raw, text: l.text, nav: l.nav, note: "같은 문서에 그 id가 없다" });
      }
      if (!l.abs) continue;
      const u = new URL(l.abs);
      const internal = u.hostname === new URL(base).hostname;
      const target = l.abs.split("#")[0].replace(/\/+$/, "");
      if (internal) {
        inboundCount.set(target, (inboundCount.get(target) || 0) + 1);
        if (!visited.has(target) && !queue.includes(target) && pages + queue.length < maxPages * 2) queue.push(l.abs);
        if (seen.has(target) && seen.get(target) >= 400 && seen.get(target) < 500) {
          add(l.nav ? "critical" : "high", l.nav ? "dead-menu-link" : "dead-internal-link", norm,
              { href: l.raw, target, status: seen.get(target), text: l.text, nav: l.nav,
                note: l.nav ? "메뉴 항목이 열리지 않는다" : "본문 내부 링크가 깨졌다" });
        }
      } else if (checkExternal && !isAffiliateTracker(target)) {
        if (!externalToCheck.has(target)) externalToCheck.set(target, []);
        externalToCheck.get(target).push({ page: norm, text: l.text, nav: l.nav });
      }
    }
  }
  process.stdout.write("\r".padEnd(92) + "\r");
  console.log(`  크롤 완료 ${pages}쪽${transientHits ? ` (일시적 오류 ${transientHits}회 — 간격을 ${paced(delay)}ms로 늘렸습니다)` : ""}\n`);

  // 4) 큐에 남아 있던 내부 링크 중 아직 상태를 모르는 것을 마저 확인
  for (const [target] of inboundCount) {
    if (seen.has(target)) continue;
    const r = await verify(target);
    seen.set(target, r.status);
    if (r.dead) add("high", "dead-internal-link", target, { status: r.status, note: "내부 링크 대상이 404다" });
    else if (r.transient) add("low", "internal-unreachable", target, { status: r.status, error: r.error, note: `${r.status || "응답없음"} — 서버가 일시적으로 못 받는 상태다. 다음 회차에 다시 본다` });
    await sleep(paced(delay));
  }

  // 5) 외부 링크 — 죽었는지만 본다. 자동 수정 대상이 아니다.
  if (checkExternal && externalToCheck.size) {
    console.log(`  외부 링크 ${externalToCheck.size}건 확인 중…`);
    let i = 0;
    for (const [target, refs] of externalToCheck) {
      i++;
      process.stdout.write(`\r  외부 ${i}/${externalToCheck.size}`.padEnd(40));
      const r = await verify(target);
      if (r.dead) {
        add(refs.some((x) => x.nav) ? "high" : "medium", "dead-external-link", refs[0].page,
            { href: target, status: r.status, refs: refs.length, text: refs[0].text, note: "외부 링크가 죽었다. 대체 출처를 찾거나 링크를 걷어낸다" });
      } else if (r.transient) {
        add("low", "external-unreachable", refs[0].page, { href: target, status: r.status, error: r.error, note: `${r.status || "응답없음"} — 일시적일 수 있어 다음 회차에 다시 본다` });
      }
      await sleep(paced(delay));
    }
    process.stdout.write("\r".padEnd(42) + "\r");
  }

  // 6) 고아 문서 — 사이트맵에 있는데 아무도 링크하지 않는다
  for (const u of sitemapUrls) {
    const n = u.split("#")[0].replace(/\/+$/, "");
    if (n === base) continue;
    if (!inboundCount.has(n) && visited.has(n)) add("medium", "orphan-page", n, { note: "사이트맵에는 있으나 내부 링크가 하나도 없다. 크롤러가 도달하기 어렵다" });
  }

  const rank = { critical: 0, high: 1, medium: 2, low: 3 };

  // 같은 결함이 수백 쪽에 퍼져 있으면 그건 페이지 수백 개의 문제가 아니라
  // 공통 컴포넌트 하나의 문제다. 근본 원인 단위로 묶는다 —
  // 수리위키 실측에서 nav의 상대 앵커 하나가 1983건으로 부풀려 보고됐다.
  const detail = {};
  const rolled = [];
  const grouped = {};
  for (const f of findings) (grouped[f.kind] ||= []).push(f);

  for (const [kind, list] of Object.entries(grouped)) {
    const uniquePages = new Set(list.map((f) => f.page)).size;
    const siteWide = list.length >= 20 && uniquePages >= Math.max(5, pages * 0.25);
    if (!siteWide) { rolled.push(...list); continue; }
    detail[kind] = list;
    const hrefs = [...new Set(list.map((f) => f.href).filter(Boolean))].slice(0, 10);
    rolled.push({
      severity: list[0].severity, kind, scope: "site-wide",
      page: `${base} (전역)`,
      occurrences: list.length, pages: uniquePages,
      hrefs,
      // 같은 페이지·같은 링크가 예시로 세 번 나오면 읽는 사람이 규모를 오해한다. 서로 다른 것만 보인다.
      examples: [...new Map(list.map((f) => [`${f.page}|${f.href ?? ""}`,
        { page: f.page, href: f.href ?? null, text: f.text ?? null, nav: f.nav ?? false }])).values()].slice(0, 4),
      note: `${uniquePages}쪽 ${list.length}건에 같은 결함이 있다. 페이지마다 고칠 문제가 아니라 공통 컴포넌트·레이아웃 한 곳의 문제다.`,
    });
  }

  const findingsOut = rolled.sort((a, b) => rank[a.severity] - rank[b.severity]);
  const summary = findingsOut.reduce((acc, f) => ((acc[f.severity] = (acc[f.severity] || 0) + 1), acc), {});
  const occurrences = findingsOut.reduce((n, f) => n + (f.occurrences || 1), 0);

  const result = {
    site: key, label: prof.label, domain: prof.domain, repo: prof.repo,
    scannedAt: new Date().toISOString(),
    pagesCrawled: pages, sitemapUrls: sitemapUrls.size,
    externalChecked: checkExternal ? externalToCheck.size : 0,
    summary, occurrences, findings: findingsOut, detail,
    autoFixable: prof.linkfix?.autoFix ?? ["dead-anchor", "empty-href", "javascript-void", "placeholder-url", "http-to-https", "double-slash"],
    reportOnly: prof.linkfix?.reportOnly ?? ["dead-external-link", "external-unreachable", "orphan-page", "redirect-chain", "noindex"],
  };

  mkdirSync(join(OUT, key), { recursive: true });
  const stamp = new Date().toISOString().slice(0, 10);
  writeFileSync(join(OUT, key, `linkfix-${stamp}.json`), JSON.stringify(result, null, 2));
  writeFileSync(join(OUT, key, "latest.json"), JSON.stringify(result, null, 2));

  printSummary(result);
  // critical(메뉴가 안 열린다)이 있으면 종료코드로 알린다 — 워크플로가 즉시 이슈를 연다.
  process.exit(summary.critical ? 2 : 0);
}

function printSummary(r) {
  const s = r.summary;
  console.log(`\n━━ ${r.label} (${r.domain}) ━━`);
  console.log(`  ${r.pagesCrawled}쪽 크롤 · 사이트맵 ${r.sitemapUrls}건 · 외부링크 ${r.externalChecked}건`);
  console.log(`  치명 ${s.critical || 0} · 높음 ${s.high || 0} · 보통 ${s.medium || 0} · 낮음 ${s.low || 0}${r.occurrences && r.occurrences !== r.findings.length ? `  (실제 발생 ${r.occurrences}건을 원인별로 묶음)` : ""}\n`);
  const byKind = {};
  for (const f of r.findings) (byKind[f.kind] ||= []).push(f);
  for (const [kind, list] of Object.entries(byKind).sort((a, b) => (b[1][0].occurrences || b[1].length) - (a[1][0].occurrences || a[1].length))) {
    const f0 = list[0];
    if (f0.scope === "site-wide") {
      console.log(`  전역  ${kind}  — ${f0.pages}쪽 ${f0.occurrences}건 (공통 컴포넌트 하나의 문제)`);
      for (const e of f0.examples) console.log(`        ${e.page}${e.href ? `  →  ${e.href}` : ""}`);
    } else {
      console.log(`  ${String(list.length).padStart(4)}  ${kind}`);
      for (const f of list.slice(0, 3)) console.log(`        ${f.page}${f.href ? `  →  ${f.href}` : ""}`);
      if (list.length > 3) console.log(`        … 외 ${list.length - 3}건`);
    }
  }
  console.log();
}

function report() {
  const key = arg("site") || die("--site <key> 가 필요하다");
  const p = join(OUT, key, "latest.json");
  if (!existsSync(p)) die(`아직 스캔한 적이 없다. 먼저: node linkfix.mjs scan --site ${key}`);
  printSummary(JSON.parse(readFileSync(p, "utf8")));
}

const cmd = process.argv[2];
({ scan, report }[cmd] || (() => die(`사용법:\n  node linkfix.mjs scan   --site <key> [--max 300] [--no-external]\n  node linkfix.mjs report --site <key>`)))();
