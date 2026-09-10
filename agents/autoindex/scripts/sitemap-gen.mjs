#!/usr/bin/env node
/**
 * sitemap.xml 생성기
 *
 * 프로젝트 디렉터리를 스캔해서 sitemap.xml 을 public/ 에 생성한다.
 * 이미 있으면 건너뛴다 (--force 로 강제 재생성).
 *
 * 지원 구조:
 *   - 정적 HTML: public/*.html, public/**\/*.html
 *   - Next.js:   src/pages/**\/*.{js,jsx,ts,tsx}, app/**\/page.{js,jsx,ts,tsx}
 *   - Vite/일반: src/pages/**\/*.{js,jsx,ts,tsx}
 *   - 데이터 파일: public/data/**\/*.json → slug 기반 URL 생성
 *
 * 명령
 *   node scripts/sitemap-gen.mjs --site 이사팁스
 *   node scripts/sitemap-gen.mjs --site 이사팁스 --dry-run
 *   node scripts/sitemap-gen.mjs --site 이사팁스 --force
 */

import { readFileSync, existsSync, writeFileSync, readdirSync, statSync } from "node:fs";
import { join, dirname, relative, extname, basename } from "node:path";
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

function walk(dir, exts, excludeDirs = ["node_modules", ".git", "dist", ".next", "out"]) {
  const results = [];
  if (!existsSync(dir)) return results;
  for (const entry of readdirSync(dir)) {
    if (excludeDirs.includes(entry)) continue;
    const full = join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) results.push(...walk(full, exts, excludeDirs));
    else if (exts.includes(extname(entry).toLowerCase())) results.push(full);
  }
  return results;
}

/* ---------------------------------------------------------------- URL 수집 */

/**
 * 파일 경로 → URL path 변환
 * public/posts/hello.html → /posts/hello
 * src/pages/about.tsx     → /about
 * app/blog/page.tsx       → /blog
 */
function fileToPath(file, baseDir, stripIndex = true) {
  let rel = relative(baseDir, file).replace(/\\/g, "/");
  // 확장자 제거
  rel = rel.replace(/\.(html|htm|js|jsx|ts|tsx)$/, "");
  // Next.js App Router: page 파일은 디렉터리가 경로
  rel = rel.replace(/\/page$/, "");
  // index 파일은 루트
  if (stripIndex) rel = rel.replace(/(\/|^)index$/, "");
  if (!rel || rel === "index") return "/";
  return "/" + rel;
}

function detectProjectType(dir) {
  if (existsSync(join(dir, "next.config.js")) || existsSync(join(dir, "next.config.mjs"))) return "nextjs";
  if (existsSync(join(dir, "vite.config.js")) || existsSync(join(dir, "vite.config.ts")))  return "vite";
  if (existsSync(join(dir, "public"))) return "static";
  return "static";
}

function priority(path) {
  if (path === "/") return "1.0";
  if (path.split("/").filter(Boolean).length === 1) return "0.8";
  return "0.6";
}

function changefreq(path) {
  if (path === "/") return "daily";
  if (path.split("/").filter(Boolean).length === 1) return "weekly";
  return "monthly";
}

function collectUrls(dir, domain) {
  const type   = detectProjectType(dir);
  const urls   = new Set();
  const base   = `https://${domain}`;

  console.log(`  프로젝트 유형: ${type}`);

  // 정적 HTML
  const pubDir = join(dir, "public");
  if (existsSync(pubDir)) {
    const htmlFiles = walk(pubDir, [".html", ".htm"]);
    for (const f of htmlFiles) {
      const p = fileToPath(f, pubDir);
      if (!p.includes("sitemap") && !p.includes("404") && !p.includes("BingSiteAuth")) {
        urls.add(base + p);
      }
    }
    console.log(`  정적 HTML: ${htmlFiles.length}개 스캔`);

    // public/data/*.json → slug URL
    const dataDir = join(pubDir, "data");
    if (existsSync(dataDir)) {
      const jsonFiles = walk(dataDir, [".json"]);
      for (const f of jsonFiles) {
        try {
          const items = JSON.parse(readFileSync(f, "utf8"));
          const arr   = Array.isArray(items) ? items : (items.data ?? items.items ?? []);
          const dir2  = relative(dataDir, dirname(f)).replace(/\\/g, "/");
          for (const item of arr) {
            const slug = item.slug ?? item.id ?? item.key;
            if (slug) urls.add(`${base}/${dir2 ? dir2 + "/" : ""}${slug}`);
          }
        } catch {}
      }
      console.log(`  data JSON: ${jsonFiles.length}개 스캔`);
    }
  }

  // Next.js pages/ or app/
  if (type === "nextjs") {
    const pagesDir = join(dir, "src", "pages");
    const appDir   = join(dir, "app");
    const srcApp   = join(dir, "src", "app");

    for (const d of [pagesDir, appDir, srcApp]) {
      if (!existsSync(d)) continue;
      const files = walk(d, [".js", ".jsx", ".ts", ".tsx"]);
      for (const f of files) {
        const name = basename(f);
        if (name.startsWith("_") || name.startsWith("[")) continue; // dynamic routes
        const p = fileToPath(f, d);
        if (!p.includes("api/")) urls.add(base + p);
      }
    }
  }

  // Vite src/pages/
  if (type === "vite") {
    const vPageDir = join(dir, "src", "pages");
    if (existsSync(vPageDir)) {
      const files = walk(vPageDir, [".js", ".jsx", ".ts", ".tsx", ".vue", ".svelte"]);
      for (const f of files) {
        const p = fileToPath(f, vPageDir);
        urls.add(base + p);
      }
    }
  }

  return [...urls].sort();
}

/* ---------------------------------------------------------------- XML 생성 */

function buildSitemap(urls, domain) {
  const now = new Date().toISOString().slice(0, 10);
  const items = urls.map(url => {
    let path;
    try { path = new URL(url).pathname; } catch { path = "/"; }
    return `  <url>
    <loc>${url}</loc>
    <lastmod>${now}</lastmod>
    <changefreq>${changefreq(path)}</changefreq>
    <priority>${priority(path)}</priority>
  </url>`;
  }).join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${items}
</urlset>`;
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
    console.error(`프로젝트 디렉터리가 없다: ${dir}`);
    console.error("sites.json 의 dir 필드를 확인한다.");
    process.exit(1);
  }

  const pubDir = join(dir, "public");
  const dest   = join(pubDir, "sitemap.xml");

  if (existsSync(dest) && !force) {
    console.log(`  ✓ sitemap.xml 이미 존재함 — 건너뜀 (재생성: --force)`);
    return;
  }

  console.log(`  디렉터리 스캔: ${dir}`);
  const urls = collectUrls(dir, site.domain);
  console.log(`  수집된 URL: ${urls.length}개`);

  if (!urls.length) {
    console.warn("  ✗ URL을 하나도 찾지 못했다. 프로젝트 구조를 확인한다.");
    return;
  }

  const xml = buildSitemap(urls, site.domain);

  if (dry) {
    console.log("\n  (dry-run) 생성될 sitemap.xml 미리보기:");
    console.log(xml.slice(0, 800) + (xml.length > 800 ? "\n  ...(생략)..." : ""));
    return;
  }

  if (!existsSync(pubDir)) {
    console.error(`public/ 디렉터리가 없다: ${pubDir}`);
    return;
  }
  writeFileSync(dest, xml, "utf8");
  console.log(`  ✓ sitemap.xml 생성됨 → ${dest}`);
  console.log(`    URL ${urls.length}개 포함`);
}

await main();
