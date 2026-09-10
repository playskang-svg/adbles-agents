#!/usr/bin/env node
/**
 * 타사이트 연결 — 같은 운영자의 이웃 사이트에서 실제로 존재하는 글을 찾아온다.
 *
 * 이사 얘기에는 집수리가, 집수리 얘기에는 가전이, 이사 뒤에는 인터넷 개통이 붙는다.
 * 독자 동선은 이미 이어져 있는데 사이트끼리 남남이면 그 트래픽을 서로 흘려보낸다.
 *
 * 주소를 지어내지 않는다. 파트너 사이트맵을 받아와 **실재하는 URL 중에서만** 고른다 —
 * 없는 주소를 걸면 다음 날 linkfix가 잡아내고 되돌리는 비용이 든다.
 *
 * 연결 방식은 하나가 아니다. 세 가지를 상황에 맞게 섞는다.
 *   1) 본문 인라인   — 문맥 안 키워드에 링크. 가장 자연스럽고 SEO 효과가 크다.
 *   2) 글 하단 임베딩 — "이어서 볼 것" 카드. 글을 다 읽은 독자를 넘긴다.
 *   3) 연관 사이트 섹션 — 사이트 구조에 한 번 심는 블록. 전 페이지에서 도달한다.
 *
 *   node crosslink.mjs graph                       # (중앙) 함대 전체 연결 그래프
 *   node crosslink.mjs plan  --site <key>          # (중앙) 사이트별 연결 계획 → signals/
 *   node crosslink.mjs queue --site <key>          # (사이트) 신호를 읽어 대기열 생성
 *   node crosslink.mjs find  --site <key> --kw "…" # 키워드 하나에 대한 후보
 *   node crosslink.mjs warm  --site <key>          # 사이트맵 캐시 갱신
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { ROOT, fleet, site, arg, flag, warn } from "../../../runner/profile.mjs";

const CACHE = join(ROOT, "agents", "crosslink", "data", "sitemap-cache");
const SIGNALS = join(ROOT, "signals", "crosslink");
const UA = "Mozilla/5.0 (compatible; adbles-crosslink/1.0)";
const MAX_AGE_H = 24;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchSitemap(domain) {
  mkdirSync(CACHE, { recursive: true });
  const f = join(CACHE, `${domain}.json`);
  if (existsSync(f) && (Date.now() - statSync(f).mtimeMs) / 3600000 < MAX_AGE_H) {
    return JSON.parse(readFileSync(f, "utf8"));
  }
  const urls = new Set();
  for (const path of ["/sitemap.xml", "/sitemap-index.xml", "/sitemap_index.xml"]) {
    try {
      const r = await fetch(`https://${domain}${path}`, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(20000) });
      if (!r.ok) continue;
      const xml = await r.text();
      const locs = [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map((m) => m[1].trim());
      if (/<sitemapindex/i.test(xml)) {
        for (const child of locs.slice(0, 20)) {
          try {
            const c = await fetch(child, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(20000) });
            if (!c.ok) continue;
            for (const m of (await c.text()).matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)) urls.add(m[1].trim());
          } catch { /* 자식 사이트맵 하나가 죽어도 나머지는 쓴다 */ }
          await sleep(200);
        }
      } else for (const l of locs) urls.add(l);
      if (urls.size) break;
    } catch { /* 다음 경로를 시도한다 */ }
  }
  const out = { domain, fetchedAt: new Date().toISOString(), urls: [...urls] };
  writeFileSync(f, JSON.stringify(out, null, 2));
  return out;
}

/**
 * 두 글이 같은 주제를 다루는가 — 단어 단위로 잰다.
 *
 * 예전에는 slug 를 두 글자씩 잘라 비교했다. 영문 slug 에서 "wa", "as" 같은 조각이
 * 아무 데나 겹쳐, "세탁기 이전설치 비용" 글에 "정자동 누수탐지"와 "대구 달성군" 페이지가
 * 짝으로 붙었다. 모든 글에 엉뚱한 타사이트 링크가 붙으면 스팸으로 읽힌다.
 */
const STOPWORDS = new Set([
  "the","and","for","with","how","what","best","guide","guides","tips","cost","costs","price","prices","vs","top",
  "review","reviews","compare","comparison","list","info","post","posts","article","articles","page","index",
  "health","category","tag","tags","c","kr","com","www","new","2025","2026",
  // 어디에나 붙는 영어 단어 — 이것만 겹쳐서는 같은 주제가 아니다
  "first","day","days","one","two","three","five","seven","ten","methods","method","plan","plans","essentials",
  "essential","easy","way","ways","things","complete","ultimate","basic","basics","checklist","faq","home","your",
]);
const REGION = /\b(seoul|gyeonggi|incheon|busan|daegu|daejeon|gwangju|ulsan|sejong|gangwon|chungbuk|chungnam|jeonbuk|jeonnam|gyeongbuk|gyeongnam|jeju|regions?)\b|-(gu|si|gun|dong|eup|myeon)\b|\/[a-z-]+-(gu|dong)(\/|$)/;
const UTILITY = /\/(about|privacy|terms|contact|editorial-policy|disclaimer|sitemap|search|tag|tags|category|page|author|feed|rss)(\/|$|\.)/;

function tokens(str) {
  let x;
  try { x = decodeURIComponent(str).toLowerCase(); } catch { x = String(str).toLowerCase(); }
  const out = new Set();
  for (const w of x.split(/[^a-z0-9가-힣]+/)) {
    if (!w || STOPWORDS.has(w) || /^\d+$/.test(w)) continue;
    if (/[가-힣]/.test(w)) {
      // 한글은 붙여쓰기가 많아 2글자 조각으로 본다. 대신 3글자 이상 단어에서만 뽑는다.
      if (w.length >= 3) for (let i = 0; i < w.length - 1; i++) out.add(w.slice(i, i + 2));
      else out.add(w);
    } else if (w.length >= 3) out.add(w);
  }
  return out;
}

function pathOf(url) { try { return new URL(url).pathname.toLowerCase(); } catch { return ""; } }

// 경로에서 "무엇에 관한 글인가"를 담은 조각만 뽑는다. 지명·목록 경로는 뺀다.
// /leak-detection-emergency/gyeonggi/seongnam/jeongja-dong → leak, detection, emergency
const CONTAINERS = /^(guide|guides|posts?|articles?|health|c|info|blog|content|regions?|ko|kr|en)$/;
function topicTokens(path) {
  const segs = path.split("/").filter(Boolean).filter((seg) => !CONTAINERS.test(seg) && !REGION.test("/" + seg) && !REGION.test(seg));
  return segs.length ? tokens(segs[0]) : new Set();
}

/**
 * 짝 점수. 공통 주제어가 **두 개 이상** 있어야 짝이 된다.
 * 지역 pSEO 페이지(서울 서초구 반포동 …)는 원글도 지역 글일 때만 짝으로 본다.
 */
function score(targetUrl, sourceText, partnerWhen) {
  const path = pathOf(targetUrl);
  if (!path || path === "/" || UTILITY.test(path)) return 0;
  const srcRegional = REGION.test(String(sourceText).toLowerCase());
  if (REGION.test(path) && !srcRegional) return 0;

  const A = tokens(sourceText), B = tokens(path);
  const shared = [...A].filter((t) => B.has(t));
  // 지명만 겹치면 같은 동네일 뿐 같은 주제가 아니다. 주제 조각이 하나는 겹쳐야 한다.
  const T = topicTokens(path);
  if (T.size && ![...A].some((t) => T.has(t))) return 0;
  const strong = shared.filter((t) => t.length >= 4 || /[가-힣]/.test(t));
  if (shared.length < 2 && !(shared.length === 1 && strong.length === 1 && strong[0].length >= 6)) return 0;

  let sc = shared.length * 3 + strong.length * 2;
  // 파트너 연결 조건(when)에 나온 말이 대상 경로에 있으면 동선이 맞는다
  const hints = tokens(partnerWhen || "");
  sc += [...hints].filter((h) => B.has(h)).length;
  return sc;
}

async function find() {
  const s = site();
  const partners = s.profile.crossSite?.partners || [];
  const out = arg("out");
  if (!partners.length) {
    console.log(`\n${s.label} 은 연결할 이웃 사이트가 없습니다.\n`);
    if (out) writeFileSync(out, "[]");
    return;
  }

  // --kw 를 여러 번 줄 수 있다
  const kws = process.argv.reduce((acc, v, i) => (v === "--kw" ? [...acc, process.argv[i + 1]] : acc), []);
  const fromFile = arg("from");
  if (!kws.length && fromFile && existsSync(fromFile)) {
    for (const t of JSON.parse(readFileSync(fromFile, "utf8"))) if (t.keyword) kws.push(t.keyword);
  }
  if (!kws.length) { console.log("\n키워드가 없습니다 (--kw 또는 --from).\n"); if (out) writeFileSync(out, "[]"); return; }

  console.log(`\n▶ 타사이트 연결 — ${s.label}`);
  console.log(`  이웃 ${partners.length}곳 · 키워드 ${kws.length}건 · 한 글에 최대 ${s.profile.crossSite.maxPerPost}개\n`);

  const maps = {};
  for (const p of partners) {
    const m = await fetchSitemap(p.domain);
    maps[p.key] = m;
    console.log(`  ${p.label.padEnd(14)} ${m.urls.length}건${m.urls.length ? "" : "  ⚠ 사이트맵을 못 읽었습니다"}`);
    if (!m.urls.length) warn(`${p.domain} 사이트맵이 비어 있습니다 — 이 사이트로는 연결하지 않습니다`);
  }

  const results = [];
  for (const kw of kws) {
    const candidates = [];
    for (const p of partners) {
      for (const u of maps[p.key].urls) {
        const sc = score(u, kw, p.when);
        if (sc >= 8) candidates.push({ partner: p.key, label: p.label, when: p.when, url: u, score: sc });
      }
    }
    // 같은 사이트에서 여러 개가 올라오면 제일 맞는 하나만 — 한쪽으로 몰아주지 않는다.
    const best = new Map();
    for (const c of candidates.sort((a, b) => b.score - a.score)) if (!best.has(c.partner)) best.set(c.partner, c);
    const picked = [...best.values()].slice(0, s.profile.crossSite.maxPerPost);
    results.push({ keyword: kw, links: picked });
    console.log(`\n  ${kw}`);
    if (!picked.length) console.log(`      맞는 글이 없습니다 — 이 키워드는 연결하지 않습니다`);
    for (const c of picked) console.log(`      ${c.label} → ${c.url}`);
  }

  const total = results.reduce((a, r) => a + r.links.length, 0);
  console.log(`\n  연결 후보 ${total}건\n`);
  if (out) { writeFileSync(out, JSON.stringify(results, null, 2)); console.log(`  → ${out}\n`); }
}

async function warm() {
  const s = site();
  for (const p of s.profile.crossSite?.partners || []) {
    const m = await fetchSitemap(p.domain);
    console.log(`  ${p.label.padEnd(14)} ${m.urls.length}건`);
  }
}

/**
 * 함대 전체의 사이트맵을 모아 어디에서 어디로 연결할 수 있는지 본다.
 * 중앙에서만 돈다 — 한 사이트 저장소 안에서는 이웃의 전모를 알 수 없다.
 */
async function graph() {
  const sites = fleet().sites;
  console.log(`\n▶ 함대 연결 그래프 — ${sites.length}개 사이트\n`);
  const maps = {};
  for (const f of sites) {
    const m = await fetchSitemap(f.domain);
    maps[f.key] = m;
    console.log(`  ${f.label.padEnd(16)} ${String(m.urls.length).padStart(5)}건`);
  }
  console.log();
  console.log("| 출발 | 도착 | 걸 수 있는 글 |");
  console.log("|---|---|---:|");
  let edges = 0;
  for (const f of sites) {
    let prof;
    try { prof = JSON.parse(readFileSync(join(ROOT, "fleet", "profiles", `${f.key}.json`), "utf8")); } catch { continue; }
    for (const p of prof.crossSite?.partners || []) {
      const n = maps[p.key]?.urls.length || 0;
      console.log(`| ${f.label} | ${p.label} | ${n} |`);
      if (n) edges++;
    }
  }
  console.log(`\n  연결 가능한 방향 ${edges}개\n`);
  mkdirSync(SIGNALS, { recursive: true });
  writeFileSync(join(SIGNALS, "_graph.json"), JSON.stringify({
    at: new Date().toISOString(),
    sitemaps: Object.fromEntries(Object.entries(maps).map(([k, v]) => [k, v.urls.length])),
  }, null, 2));
}

/**
 * 사이트별 연결 계획을 세워 중앙 신호로 남긴다.
 * 각 사이트 저장소의 워크플로가 이 신호를 읽어 대기열을 만든다 —
 * 중앙이 다른 저장소에 직접 쓰지 않는다. 쓰기 권한을 12곳에 뿌리지 않기 위해서다.
 */
async function plan() {
  const s = site();
  const partners = s.profile.crossSite?.partners || [];
  if (!partners.length) { console.log(`\n${s.label} 은 연결할 이웃이 없습니다.\n`); return; }

  console.log(`\n▶ 연결 계획 — ${s.label}\n`);
  const mine = await fetchSitemap(s.domain);
  const maps = {};
  for (const p of partners) maps[p.key] = await fetchSitemap(p.domain);

  // 내 글 하나하나에 대해 이웃에서 가장 잘 맞는 글을 찾는다.
  // slug 를 키워드처럼 써서 매칭한다 — 사람이 읽는 제목이 없어도 경로에 주제가 담긴다.
  const pairs = [];
  const myPages = mine.urls.filter((u) => {
    const path = new URL(u).pathname;
    return path !== "/" && !UTILITY.test(path.toLowerCase());
  });

  for (const u of myPages) {
    const slug = decodeURIComponent(new URL(u).pathname.split("/").filter(Boolean).at(-1) || "");
    if (slug.length < 4) continue;
    const best = new Map();
    for (const p of partners) {
      for (const t of maps[p.key]?.urls || []) {
        const sc = score(t, slug, p.when);
        if (sc < 8) continue;
        if (!best.has(p.key) || best.get(p.key).score < sc) best.set(p.key, { partner: p.key, label: p.label, when: p.when, url: t, score: sc });
      }
    }
    const picked = [...best.values()].sort((a, b) => b.score - a.score).slice(0, s.profile.crossSite.maxPerPost);
    if (picked.length) pairs.push({ from: u, slug, to: picked });
  }

  // 어느 이웃과도 안 맞는 글이 많으면 인라인 연결로는 부족하다 —
  // 그때는 사이트 구조에 "연관 사이트" 블록을 두는 쪽이 낫다.
  const coverage = myPages.length ? pairs.length / myPages.length : 0;
  const modes = [];
  if (coverage >= 0.15) modes.push("inline");
  if (pairs.length >= 5) modes.push("embed");
  if (coverage < 0.5) modes.push("section");

  const signal = {
    site: s.key, label: s.label, domain: s.domain, repo: s.repo,
    at: new Date().toISOString(),
    myPages: myPages.length,
    matched: pairs.length,
    coverage: Number(coverage.toFixed(3)),
    modes,
    maxPerPost: s.profile.crossSite.maxPerPost,
    partners: partners.map((p) => ({ ...p, pages: maps[p.key]?.urls.length || 0 })),
    pairs: pairs.slice(0, 120),
  };
  mkdirSync(SIGNALS, { recursive: true });
  writeFileSync(join(SIGNALS, `${s.key}.json`), JSON.stringify(signal, null, 2));

  console.log(`  내 글 ${myPages.length}건 중 ${pairs.length}건에 붙일 이웃 글을 찾았습니다 (${(coverage * 100).toFixed(0)}%)`);
  console.log(`  연결 방식: ${modes.join(", ") || "없음"}`);
  for (const p of pairs.slice(0, 5)) {
    console.log(`\n  ${p.from}`);
    for (const t of p.to) console.log(`      → ${t.label}: ${t.url}`);
  }
  console.log(`\n  → signals/crosslink/${s.key}.json\n`);
}

/** 중앙 신호를 읽어 이 저장소의 대기열로 만든다. 실제 편집은 맥이 한다. */
function queue() {
  const s = site();
  const sig = join(SIGNALS, `${s.key}.json`);
  if (!existsSync(sig)) { console.log(`\n연결 신호가 아직 없습니다 — 중앙에서 plan 이 먼저 돌아야 합니다.\n`); return; }
  const g = JSON.parse(readFileSync(sig, "utf8"));
  // 짝이 하나도 없어도 연관 사이트 섹션은 필요하다 — 제목만으로 짝이 안 나오는 사이트일수록 그렇다.
  if (!g.pairs.length && !g.modes.includes("section")) { console.log(`\n연결할 짝이 없습니다.\n`); return; }

  const qdir = join(process.env.GITHUB_WORKSPACE || process.cwd(), ".fleet", "queue");
  mkdirSync(qdir, { recursive: true });

  const L = [];
  L.push(`# 사이트 간 연결 — ${s.label}`);
  L.push("");
  L.push("같은 운영자의 이웃 사이트로 독자를 넘긴다. 이사 얘기에는 집수리가, 집수리에는 가전이,");
  L.push("이사 뒤에는 인터넷 개통이 이어진다. 동선은 이미 이어져 있는데 사이트끼리 남남이면 그 트래픽을 흘려보낸다.");
  L.push("");
  L.push("## 규칙");
  L.push("");
  L.push(`1. **아래 목록에 있는 URL만 건다.** 전부 실재를 확인한 주소다. 새 주소를 지어내지 않는다.`);
  L.push(`2. 한 글에 타사이트 링크는 **최대 ${g.maxPerPost}개**. 내부링크·제휴링크와 별도로 센다.`);
  L.push(`3. 문맥이 맞을 때만 건다. "관련 글" 이라며 아무 데나 붙이면 스팸으로 읽힌다.`);
  L.push(`4. \`rel="noopener"\` 를 붙인다. \`nofollow\` 는 붙이지 않는다 — 우리 사이트끼리다.`);
  L.push(`5. 커밋하지 않는다. 배포하지 않는다.`);
  L.push("");
  L.push("## 연결 방식 — 상황에 맞게 섞는다");
  L.push("");
  if (g.modes.includes("inline")) {
    L.push("### ① 본문 인라인 (우선)");
    L.push("문맥 안 키워드에 링크를 건다. 가장 자연스럽고 SEO 효과가 크다.");
    L.push("예: `이사 전에 **수전 교체**를 끝내두면` 이라는 문장에서 '수전 교체'에 수리위키 해당 글을 건다.");
    L.push("");
  }
  if (g.modes.includes("embed")) {
    L.push("### ② 글 하단 임베딩");
    L.push("본문이 끝난 자리에 '이어서 볼 것' 블록을 둔다. 글을 다 읽은 독자를 넘긴다.");
    L.push("이 사이트의 기존 관련글 블록이 있으면 그 마크업을 그대로 따른다. 없으면 새로 만들지 말고 인라인만 한다.");
    L.push("");
  }
  if (g.modes.includes("section")) {
    L.push("### ③ 연관 사이트 섹션");
    L.push(`내 글 중 ${((1 - g.coverage) * 100).toFixed(0)}% 는 짝이 될 이웃 글이 없다. 인라인만으로는 도달률이 낮다.`);
    L.push("푸터나 사이드바에 '함께 보면 좋은 곳' 블록을 **한 번만** 만들어 이웃 사이트 대문을 건다.");
    L.push("이미 그런 블록이 있으면 새로 만들지 말고 항목만 채운다.");
    L.push("");
    for (const p of g.partners) L.push(`- ${p.label} — https://${p.domain}  (${p.when})`);
    L.push("");
  }
  if (g.pairs.length) { L.push("## 연결할 짝"); L.push(""); }
  for (const p of g.pairs.slice(0, 60)) {
    L.push(`### ${p.from}`);
    for (const t of p.to) L.push(`- ${t.label} → ${t.url}`);
    L.push(`  - 걸 자리: ${t0(p)}`);
    L.push("");
  }
  if (g.pairs.length > 60) L.push(`… 외 ${g.pairs.length - 60}건 (다음 회차에 이어서)`);
  L.push("");
  L.push("끝나면 `git diff --stat` 으로 무엇을 바꿨는지 출력한다.");

  function t0(p) { return p.to[0]?.when || "문맥이 맞는 문단"; }

  const job = {
    site: s.key, label: s.label, domain: s.domain, repo: s.repo,
    type: "crosslink", createdAt: new Date().toISOString(),
    createdBy: process.env.GITHUB_RUN_ID ? `actions/${process.env.GITHUB_RUN_ID}` : "local",
    modes: g.modes, maxPerPost: g.maxPerPost, pairs: g.pairs.length,
    instructions: L.join("\n"),
  };
  writeFileSync(join(qdir, "crosslink.json"), JSON.stringify(job, null, 2));
  console.log(`\n▶ 연결 대기열 — ${s.label} · 짝 ${g.pairs.length}건 · 방식 ${g.modes.join(", ")}`);
  console.log(`  → .fleet/queue/crosslink.json\n`);
}


/**
 * 관계를 조사한다 — 어느 사이트와 어느 사이트가 실제로 이어지는지.
 *
 * 프로필에 손으로 적어둔 파트너 목록은 씨앗일 뿐이다. 손으로 적으면 빠뜨린다 —
 * 일본여행과 VPN이 이어진다는 것(해외에서 한국 서비스 이용, 현지 공용 와이파이)은
 * 두 사이트를 따로 보면 안 보이고, 실제 글의 주제가 겹치는 걸 봐야 드러난다.
 *
 * 그래서 12개 사이트의 실제 URL 경로에서 주제어를 뽑아 겹침을 잰다.
 */
async function discover() {
  const sites = fleet().sites;
  console.log(`\n▶ 사이트 간 관계 조사 — ${sites.length}개\n`);

  const STOP = new Set(["www", "com", "kr", "net", "index", "page", "post", "posts", "article", "articles",
    "guide", "guides", "blog", "category", "tag", "tags", "about", "privacy", "terms", "contact", "search", "health", "info", "c"]);

  // URL 경로에서 주제어를 뽑는다. 한글 slug 는 2글자 단위로, 영문은 하이픈 단위로.
  const termsOf = (urls) => {
    const bag = new Map();
    for (const u of urls) {
      let path;
      try { path = decodeURIComponent(new URL(u).pathname.toLowerCase()); } catch { continue; }
      for (const seg of path.split("/").filter(Boolean)) {
        for (const w of seg.split(/[-_.]+/)) {
          if (!w || STOP.has(w) || /^\d+$/.test(w)) continue;
          if (/[가-힣]/.test(w)) {
            for (let i = 0; i < w.length - 1; i++) {
              const g = w.slice(i, i + 2);
              bag.set(g, (bag.get(g) || 0) + 1);
            }
          } else if (w.length >= 3) bag.set(w, (bag.get(w) || 0) + 1);
        }
      }
    }
    return bag;
  };

  const profOf = (k) => {
    try { return JSON.parse(readFileSync(join(ROOT, "fleet", "profiles", `${k}.json`), "utf8")); } catch { return null; }
  };

  const data = {};
  for (const f of sites) {
    const m = await fetchSitemap(f.domain);
    const prof = profOf(f.key);
    // 사이트맵이 얇으면 프로필의 주제축·씨앗으로 보충한다 — 새 사이트는 글이 적다.
    const seeds = [
      ...(prof?.topics?.axes || []),
      ...(prof?.affiliate?.networks || []),
      prof?.persona?.hook || "",
    ].join(" ");
    const bag = termsOf(m.urls);
    for (const w of (seeds.match(/[가-힣]{2,}|[a-zA-Z]{3,}/g) || [])) {
      if (/[가-힣]/.test(w)) for (let i = 0; i < w.length - 1; i++) {
        const g = w.slice(i, i + 2);
        bag.set(g, (bag.get(g) || 0) + 2);
      } else bag.set(w.toLowerCase(), (bag.get(w.toLowerCase()) || 0) + 2);
    }
    data[f.key] = { site: f, prof, pages: m.urls.length, bag };
    console.log(`  ${f.label.padEnd(16)} ${String(m.urls.length).padStart(5)}쪽 · 주제어 ${bag.size}종`);
  }

  // 자카드 유사도로 겹침을 잰다. 상위 주제어만 본다 — 꼬리까지 세면 전부 비슷해 보인다.
  const top = (bag, n = 300) => new Set([...bag.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([w]) => w));
  const tops = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, top(v.bag)]));

  const edges = [];
  const keys = Object.keys(data);
  for (let i = 0; i < keys.length; i++) {
    for (let j = i + 1; j < keys.length; j++) {
      const a = keys[i], b = keys[j];
      const A = tops[a], B = tops[b];
      if (!A.size || !B.size) continue;
      const shared = [...A].filter((w) => B.has(w));
      const jac = shared.length / (A.size + B.size - shared.length);
      if (shared.length < 8) continue;
      const declared = (data[a].prof?.crossSite?.partners || []).some((p) => p.key === b);
      edges.push({
        a, b, aLabel: data[a].site.label, bLabel: data[b].site.label,
        shared: shared.length, similarity: Number(jac.toFixed(4)),
        evidence: shared.filter((w) => w.length > 1).slice(0, 12),
        declared,
      });
    }
  }
  edges.sort((x, y) => y.similarity - x.similarity);

  console.log(`\n  겹치는 짝 ${edges.length}개\n`);
  console.log("| 사이트 A | 사이트 B | 공통 주제어 | 유사도 | 프로필 등록 |");
  console.log("|---|---|---:|---:|---|");
  for (const e of edges.slice(0, 25)) {
    console.log(`| ${e.aLabel} | ${e.bLabel} | ${e.shared} | ${(e.similarity * 100).toFixed(1)}% | ${e.declared ? "○" : "**빠짐**"} |`);
  }

  const missing = edges.filter((e) => !e.declared && e.shared >= 12);
  if (missing.length) {
    console.log(`\n  프로필에 없는 연결 ${missing.length}개 — 이걸 추가하면 트래픽이 오갑니다\n`);
    for (const e of missing.slice(0, 12)) {
      console.log(`  ${e.aLabel} ↔ ${e.bLabel}  (공통 ${e.shared}개: ${e.evidence.slice(0, 6).join(", ")})`);
    }
  }

  mkdirSync(SIGNALS, { recursive: true });
  writeFileSync(join(SIGNALS, "_discovered.json"), JSON.stringify({
    at: new Date().toISOString(),
    pages: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v.pages])),
    edges, missing: missing.map((e) => ({ a: e.a, b: e.b, shared: e.shared, evidence: e.evidence })),
  }, null, 2));
  console.log(`\n  → signals/crosslink/_discovered.json\n`);
  if (missing.length) console.log(`::warning::프로필에 없는 사이트 연결 ${missing.length}개를 찾았습니다`);
}

const table = { find, warm, graph, plan, queue, discover };
(table[process.argv[2]] || (() => {
  console.error(`사용법:
  node crosslink.mjs discover                    # (중앙) 어느 사이트끼리 이어지는지 조사
  node crosslink.mjs graph                       # (중앙) 함대 연결 그래프
  node crosslink.mjs plan  --site <key>          # (중앙) 연결 계획 → signals/
  node crosslink.mjs queue --site <key>          # (사이트) 신호 → 대기열
  node crosslink.mjs find  --site <key> --kw "…"
  node crosslink.mjs warm  --site <key>`);
  process.exit(1);
}))();
