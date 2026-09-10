#!/usr/bin/env node
/**
 * RSS 피드 생성기 (rss.xml / feed.xml)
 *
 * sitemap.xml 을 읽어서 RSS 2.0 피드를 public/rss.xml 로 생성한다.
 * 글 메타데이터(title, date, description)를 HTML에서 읽어오거나
 * public/data/*.json 에서 추출한다.
 *
 * 이미 있으면 건너뛴다 (--force 로 재생성).
 *
 * 명령
 *   node scripts/rss-gen.mjs --site 이사팁스
 *   node scripts/rss-gen.mjs --site 이사팁스 --dry-run
 *   node scripts/rss-gen.mjs --site 이사팁스 --force
 */

import { readFileSync, existsSync, writeFileSync, readdirSync, statSync } from "node:fs";
import { join, dirname, extname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT       = join(dirname(fileURLToPath(import.meta.url)), "..");
const SITES_JSON = join(ROOT, "..", "rankcheck", "sites.json");

const argv = process.argv.slice(2);
const arg  = (n, d = null) => { const i = argv.indexOf(`--${n}`); return i === -1 ? d : (argv[i + 1] ?? true); };
const flag = (n) => argv.includes(`--${n}`);

/* ------------------------------------------------------------------ 공통 */

function siteConfig(alias) {
  const cfg = JSON.parse(readFileSync(SITES_JSON, "utf8"));
  for (const [key, s] of Object.entries(cfg.sites)) {
    if (key === alias || s.aliases?.includes(alias)) return { key, ...s };
  }
  console.error(`모르는 약칭: ${alias}`);
  process.exit(1);
}

function escapeXml(s = "") {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/* ------------------------------------------------------ 메타데이터 추출 */

/** HTML 파일에서 <title>, description, og:description 읽기 */
function extractHtmlMeta(filePath) {
  try {
    const html = readFileSync(filePath, "utf8");
    const title = (html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1] ?? "").trim();
    const desc  = (
      html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)/i)?.[1] ??
      html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']description["']/i)?.[1] ??
      html.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)/i)?.[1] ??
      ""
    ).trim();
    const date  = (
      html.match(/<meta[^>]+property=["']article:published_time["'][^>]+content=["']([^"']+)/i)?.[1] ??
      html.match(/<time[^>]+datetime=["']([^"']+)/i)?.[1] ??
      ""
    ).trim();
    return { title, desc, date };
  } catch {
    return { title: "", desc: "", date: "" };
  }
}

/** JSON 데이터에서 items 배열 → 각 아이템 메타 추출 */
function extractJsonItems(dataDir, domain) {
  const items = [];
  if (!existsSync(dataDir)) return items;

  function walk(dir) {
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      const stat = statSync(full);
      if (stat.isDirectory()) { walk(full); continue; }
      if (extname(entry).toLowerCase() !== ".json") continue;
      try {
        const raw  = JSON.parse(readFileSync(full, "utf8"));
        const arr  = Array.isArray(raw) ? raw : (raw.data ?? raw.items ?? raw.posts ?? []);
        const base = `https://${domain}`;
        for (const item of arr) {
          const slug  = item.slug ?? item.id ?? item.key;
          if (!slug) continue;
          const url   = `${base}/${slug}`;
          const title = item.title ?? item.name ?? slug;
          const desc  = item.description ?? item.excerpt ?? item.summary ?? "";
          const date  = item.date ?? item.publishedAt ?? item.createdAt ?? "";
          items.push({ url, title, desc, date });
        }
      } catch {}
    }
  }
  walk(dataDir);
  return items;
}

/* ------------------------------------------------------ sitemap → items */

async function buildRssItems(sitemapXml, pubDir, domain) {
  const urls = [...sitemapXml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1].trim());
  const base = `https://${domain}`;

  // JSON 데이터 먼저 (slug 기반)
  const jsonItems = extractJsonItems(join(pubDir, "data"), domain);
  const byUrl     = new Map(jsonItems.map(i => [i.url, i]));

  const items = [];
  for (const url of urls.slice(0, 200)) { // RSS는 200개면 충분
    if (byUrl.has(url)) { items.push(byUrl.get(url)); continue; }

    // HTML 파일에서 읽기
    let path;
    try { path = new URL(url).pathname; } catch { continue; }

    const candidates = [
      join(pubDir, path, "index.html"),
      join(pubDir, path.replace(/\/$/, "") + ".html"),
      join(pubDir, path.replace(/^\//, "") + ".html"),
    ];
    const htmlFile = candidates.find(c => existsSync(c));
    if (htmlFile) {
      const meta = extractHtmlMeta(htmlFile);
      items.push({ url, title: meta.title || path, desc: meta.desc, date: meta.date });
    } else {
      items.push({ url, title: path, desc: "", date: "" });
    }
  }

  // 날짜순 정렬 (없는 건 맨 뒤)
  return items.sort((a, b) => {
    if (!a.date && !b.date) return 0;
    if (!a.date) return 1;
    if (!b.date) return -1;
    return new Date(b.date) - new Date(a.date);
  });
}

/* --------------------------------------------------------------- RSS XML */

function buildRss(items, domain, siteTitle) {
  const now = new Date().toUTCString();
  const entries = items.map(item => {
    const pubDate = item.date ? new Date(item.date).toUTCString() : now;
    return `    <item>
      <title>${escapeXml(item.title)}</title>
      <link>${escapeXml(item.url)}</link>
      <description>${escapeXml(item.desc || item.title)}</description>
      <pubDate>${pubDate}</pubDate>
      <guid isPermaLink="true">${escapeXml(item.url)}</guid>
    </item>`;
  }).join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${escapeXml(siteTitle || domain)}</title>
    <link>https://${domain}/</link>
    <description>${escapeXml(siteTitle || domain)} 최신 글</description>
    <language>ko</language>
    <lastBuildDate>${now}</lastBuildDate>
    <atom:link href="https://${domain}/rss.xml" rel="self" type="application/rss+xml"/>
${entries}
  </channel>
</rss>`;
}

/* ------------------------------------------------------------------ main */

async function main() {
  const alias = arg("site");
  if (!alias) { console.error("--site <약칭>"); process.exit(1); }

  const site  = siteConfig(alias);
  const dry   = flag("dry-run");
  const force = flag("force");

  const dir    = site.dir?.replace(/^~/, process.env.HOME);
  if (!dir || !existsSync(dir)) {
    console.error(`프로젝트 디렉터리 없음: ${dir}`);
    process.exit(1);
  }

  const pubDir = join(dir, "public");
  const dest   = join(pubDir, "rss.xml");

  if (existsSync(dest) && !force) {
    console.log("  ✓ rss.xml 이미 존재함 — 건너뜀 (재생성: --force)");
    return;
  }

  const sitemapPath = join(pubDir, "sitemap.xml");
  if (!existsSync(sitemapPath)) {
    console.warn("  ⚠ sitemap.xml 없음 — sitemap-gen.mjs 를 먼저 실행한다.");
    return;
  }

  const sitemapXml = readFileSync(sitemapPath, "utf8");
  console.log("  sitemap.xml 에서 URL 수집 중...");

  const items = await buildRssItems(sitemapXml, pubDir, site.domain);
  console.log(`  RSS 항목: ${items.length}개`);

  // 사이트 제목은 index.html에서 읽기
  let siteTitle = site.domain;
  const indexHtml = join(pubDir, "index.html");
  if (existsSync(indexHtml)) {
    const meta = extractHtmlMeta(indexHtml);
    if (meta.title) siteTitle = meta.title;
  }

  const rss = buildRss(items, site.domain, siteTitle);

  if (dry) {
    console.log("\n  (dry-run) 생성될 rss.xml 미리보기:");
    console.log(rss.slice(0, 800) + (rss.length > 800 ? "\n  ...(생략)..." : ""));
    return;
  }

  writeFileSync(dest, rss, "utf8");
  console.log(`  ✓ rss.xml 생성됨 → ${dest}`);
  console.log(`    항목 ${items.length}개 포함`);
  console.log("  → index.html <head>에 아래를 추가하면 RSS 자동 검색 가능:");
  console.log(`    <link rel="alternate" type="application/rss+xml" title="RSS" href="https://${site.domain}/rss.xml">`);
}

await main();
