#!/usr/bin/env node
/**
 * internal-linker.mjs — 내부링크(Internal Links) 스캔, 추천, 고립문서 진단 및 등록
 * 
 * 사이트의 모든 기존 글을 수집하여:
 * 1. 주어진 키워드/주제와 연관도가 높은 상위 3~5개 내부링크 후보 추천
 * 2. 독자의 자연스러운 흐름을 유도하는 맞춤형 앵커 텍스트(Anchor Text) 제안
 * 3. 다른 글로부터 유입 링크가 전혀 없는 고립된 글(Orphan pages) 우선 추천
 * 4. lib/internal-links.ts 등록 여부 점검 및 연동 지원
 */

import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { homedir } from "node:os";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SITES_FILE = join(ROOT, "..", "rankcheck", "sites.json");

const expand = (p) => p.replace(/^~/, homedir());

/**
 * 사이트 약칭을 실제 프로젝트 경로로 해석한다.
 */
export function resolveSite(key) {
  if (!key) throw new Error("--site 를 지정해야 합니다. (예: 이사팁스, 일본여행, 천안)");
  if (!existsSync(SITES_FILE)) throw new Error(`sites.json을 찾을 수 없습니다: ${SITES_FILE}`);

  const sc = JSON.parse(readFileSync(SITES_FILE, "utf8"));
  const norm = (s) => String(s).replace(/\s/g, "").toLowerCase();

  for (const [k, v] of Object.entries(sc.sites)) {
    if (k === key || norm(v.domain) === norm(key) || v.aliases?.some((a) => norm(a) === norm(key))) {
      const dir = expand(v.dir);
      return { key: k, ...v, dir, exists: existsSync(dir) };
    }
  }

  const registered = Object.entries(sc.sites).map(([k, v]) => `${k}(${v.aliases?.join("/")})`).join(", ");
  throw new Error(`등록되지 않은 사이트: "${key}"\n등록 목록: ${registered}`);
}

/**
 * 프로젝트 폴더에서 기존 글 목록(slug, title, file)을 추출한다.
 */
export function scanExistingArticles(dir) {
  const articles = [];

  // 1. lib/*articles*.ts 및 lib/travel-data.ts 탐색
  const libDir = join(dir, "lib");
  if (existsSync(libDir)) {
    const files = readdirSync(libDir);
    for (const f of files) {
      if (/articles.*\.ts$/.test(f) || f === "travel-data.ts" || f === "guide-types.ts") {
        const src = readFileSync(join(libDir, f), "utf8");
        // slug & title regex
        const slugRegex = /slug:\s*["']([^"']+)["']/g;
        const titleRegex = /title:\s*["']([^"']+)["']/g;
        const slugs = [...src.matchAll(slugRegex)].map(m => m[1]);
        const titles = [...src.matchAll(titleRegex)].map(m => m[1]);

        for (let i = 0; i < slugs.length; i++) {
          if (!articles.some(a => a.slug === slugs[i])) {
            articles.push({
              slug: slugs[i],
              title: titles[i] || slugs[i],
              file: `lib/${f}`,
              type: "ts"
            });
          }
        }
      }
    }
  }

  // 2. public/articles/*.html (정적 사이트) 탐색
  const publicArtsDir = join(dir, "public", "articles");
  if (existsSync(publicArtsDir)) {
    const files = readdirSync(publicArtsDir).filter(f => f.endsWith(".html"));
    for (const f of files) {
      const slug = f.replace(/\.html$/, "");
      const content = readFileSync(join(publicArtsDir, f), "utf8");
      const titleMatch = content.match(/<title>([^<]+)<\/title>/i) || content.match(/<h1>([^<]+)<\/h1>/i);
      const title = titleMatch ? titleMatch[1].trim() : slug;
      articles.push({
        slug,
        title,
        file: `public/articles/${f}`,
        type: "html"
      });
    }
  }

  return articles;
}

/**
 * 2-gram Jaccard 유사도 계산
 */
function similarity(a, b) {
  const g = (s) => {
    const t = String(s).replace(/\s/g, "").toLowerCase();
    return new Set([...Array(Math.max(0, t.length - 1))].map((_, i) => t.slice(i, i + 2)));
  };
  const A = g(a), B = g(b);
  if (!A.size || !B.size) return 0;
  let hit = 0;
  for (const x of A) if (B.has(x)) hit++;
  return hit / (A.size + B.size - hit);
}

/**
 * 단어 단위 토큰 겹침 점수 계산
 */
function tokenOverlap(target, source) {
  const tWords = target.toLowerCase().match(/[가-힣a-z0-9]+/g) || [];
  const sWords = source.toLowerCase().match(/[가-힣a-z0-9]+/g) || [];
  if (!tWords.length || !sWords.length) return 0;
  const sSet = new Set(sWords);
  let hits = 0;
  for (const w of tWords) {
    if (w.length >= 2 && sSet.has(w)) hits++;
  }
  return hits / Math.max(tWords.length, 1);
}

/**
 * lib/internal-links.ts 에서 인바운드 링크 맵을 추출한다.
 */
export function getInboundLinkCounts(dir) {
  const linksFile = join(dir, "lib", "internal-links.ts");
  const inCounts = {};
  if (!existsSync(linksFile)) return inCounts;

  try {
    const src = readFileSync(linksFile, "utf8");
    // e.g. "slug": ["link1", "link2"]
    const mapRegex = /["']([a-zA-Z0-9_-]+)["']\s*:\s*\[([^\]]*)\]/g;
    let match;
    while ((match = mapRegex.exec(src)) !== null) {
      const targets = match[2].match(/["']([a-zA-Z0-9_-]+)["']/g) || [];
      for (const t of targets) {
        const clean = t.replace(/["']/g, "");
        inCounts[clean] = (inCounts[clean] || 0) + 1;
      }
    }
  } catch (e) {
    // ignore
  }
  return inCounts;
}

/**
 * 검색 키워드/슬러그에 맞는 최적의 내부링크 3~5개를 추천한다.
 */
export function recommendInternalLinks(siteKey, keyword, currentSlug = null, limit = 4) {
  const s = resolveSite(siteKey);
  const articles = scanExistingArticles(s.dir);
  const inboundCounts = getInboundLinkCounts(s.dir);

  if (!articles.length) {
    return { site: s, keyword, recommendations: [], orphanArticles: [] };
  }

  // 유사도 및 관련도 점수 계산
  const scored = articles
    .filter((a) => !currentSlug || a.slug !== currentSlug)
    .map((a) => {
      const simTitle = similarity(keyword, a.title);
      const simSlug = similarity(keyword, a.slug);
      const overlap = tokenOverlap(keyword, a.title);
      const inbound = inboundCounts[a.slug] || 0;
      
      // 종합 관련도 점수 (제목 2-gram 40% + 단어 매칭 40% + 슬러그 20%)
      const score = (simTitle * 0.4) + (overlap * 0.4) + (simSlug * 0.2);
      
      // 자연스러운 추천 앵커 텍스트 생성
      let anchor = a.title;
      if (anchor.includes(",")) anchor = anchor.split(",")[0].trim();
      if (anchor.length > 28) anchor = anchor.slice(0, 26) + "...";

      return {
        slug: a.slug,
        title: a.title,
        score,
        inboundCount: inbound,
        suggestedAnchor: `👉 관련 글: [${anchor}] 바로가기`,
        reason: score > 0.2 ? "키워드 및 검색 의도 직접 연관" : (inbound === 0 ? "고립 문서 연결 강화" : "연계 주제 탐색")
      };
    })
    .sort((a, b) => b.score - a.score);

  // 상위 추천군
  const topRecommendations = scored.slice(0, limit);

  // 고립된 글(인바운드 0건) 중 연관성이 일부 있는 글 탐지
  const orphanArticles = scored
    .filter((a) => a.inboundCount === 0 && !topRecommendations.some((t) => t.slug === a.slug))
    .slice(0, 3);

  return {
    site: s,
    keyword,
    recommendations: topRecommendations,
    orphanArticles
  };
}

// 직접 CLI 실행 시
if (process.argv[1] && process.argv[1].endsWith("internal-linker.mjs")) {
  const argv = process.argv.slice(2);
  const arg = (n, d = null) => {
    const i = argv.indexOf(`--${n}`);
    return i === -1 ? d : (argv[i + 1] ?? true);
  };
  const site = arg("site");
  const kw = arg("kw");
  const slug = arg("slug");

  if (!site || !kw) {
    console.log(`사용법: node scripts/internal-linker.mjs --site <사이트약칭> --kw "<키워드>" [--slug <슬러그>]`);
    process.exit(1);
  }

  const res = recommendInternalLinks(site, kw, slug);
  console.log(`🔗 [${res.site.aliases?.[0] || res.site.key}] "${kw}" 에 적합한 내부링크 추천:\n`);
  for (const [idx, r] of res.recommendations.entries()) {
    console.log(`[${idx + 1}] 슬러그: /articles/${r.slug}`);
    console.log(`    제목: ${r.title}`);
    console.log(`    연관도: ${(r.score * 100).toFixed(1)}% | 기존 유입수: ${r.inboundCount}개`);
    console.log(`    추천 앵커: ${r.suggestedAnchor}`);
    console.log();
  }

  if (res.orphanArticles.length) {
    console.log(`💡 우선 연결 권장 (유입 링크가 없는 고립된 글):`);
    for (const o of res.orphanArticles) {
      console.log(`   - /articles/${o.slug} (${o.title})`);
    }
  }
}
