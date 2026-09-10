#!/usr/bin/env node
/**
 * ping — 기존 운영 사이트의 변경된 URL을 검색엔진에 즉시 알린다
 *
 * 새 글을 발행하거나 기존 글을 수정했을 때 실행한다.
 * 전체 사이트를 다시 등록하는 게 아니라, 변경된 URL만 골라서
 * 모든 엔진에 "이 URL 다시 크롤링해줘"를 보낸다.
 *
 * 변경 감지 방법 (다음 중 하나):
 *   1. --urls URL1 URL2 ...  직접 지정
 *   2. --since N             최근 N분 안에 수정된 파일 기준
 *   3. --diff                이전 sitemap과 현재 sitemap 비교 (신규 URL)
 *   4. --all                 sitemap 전체 (주의: 할당량 빠르게 소모)
 *
 * 엔진별 동작:
 *   Google   — Indexing API URL_UPDATED (200/일)
 *   Bing     — SubmitUrlBatch (500/일)
 *   IndexNow — api.indexnow.org (대용량, 즉시)
 *
 * 명령
 *   # 가장 빠른 색인: 새 글 URL을 직접 지정
 *   node scripts/ping.mjs --site 이사팁스 --urls https://isatips.adbles.com/posts/hello
 *
 *   # 최근 30분 내 변경된 파일 기반 자동 감지
 *   node scripts/ping.mjs --site 이사팁스 --since 30
 *
 *   # 이전 sitemap vs 현재 sitemap 비교 → 신규 URL만
 *   node scripts/ping.mjs --site 이사팁스 --diff
 *
 *   # 특정 엔진만
 *   node scripts/ping.mjs --site 이사팁스 --diff --only indexnow
 *   node scripts/ping.mjs --site 이사팁스 --diff --only google
 *
 *   # 미리보기
 *   node scripts/ping.mjs --site 이사팁스 --since 60 --dry-run
 */

import { createSign } from "node:crypto";
import { readFileSync, existsSync, writeFileSync, mkdirSync, readdirSync, statSync } from "node:fs";
import { join, dirname, extname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT       = join(dirname(fileURLToPath(import.meta.url)), "..");
const SITES_JSON = join(ROOT, "..", "rankcheck", "sites.json");

const argv = process.argv.slice(2);
const arg  = (n, d = null) => { const i = argv.indexOf(`--${n}`); return i === -1 ? d : (argv[i + 1] ?? true); };
const flag = (n) => argv.includes(`--${n}`);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

/* ------------------------------------------------------------------ 공통 */

function loadEnv() {
  const path = join(ROOT, ".env");
  if (!existsSync(path)) return {};
  const out = {};
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  return out;
}

function siteConfig(alias) {
  if (!existsSync(SITES_JSON)) { console.error("sites.json 없음"); process.exit(1); }
  const cfg = JSON.parse(readFileSync(SITES_JSON, "utf8"));
  for (const [key, s] of Object.entries(cfg.sites)) {
    if (key === alias || s.aliases?.includes(alias)) return { key, ...s };
  }
  console.error(`모르는 약칭: ${alias}`); process.exit(1);
}

/* ----------------------------------------------------------- Google 인증 */

const b64url = (v) =>
  Buffer.from(v).toString("base64").replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");

function serviceAccount() {
  const env  = { ...loadEnv(), ...process.env };
  const file = env.GOOGLE_SA_KEY_FILE;
  if (!file) { console.error("GOOGLE_SA_KEY_FILE 없음 — docs/SETUP.md 확인"); process.exit(1); }
  const path = file.replace(/^~/, process.env.HOME);
  if (!existsSync(path)) { console.error(`키 파일 없음: ${path}`); process.exit(1); }
  return JSON.parse(readFileSync(path, "utf8"));
}

async function accessToken(sa, scope) {
  const now   = Math.floor(Date.now() / 1000);
  const head  = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = b64url(JSON.stringify({
    iss: sa.client_email, scope,
    aud: "https://oauth2.googleapis.com/token",
    exp: now + 3600, iat: now,
  }));
  const signer = createSign("RSA-SHA256");
  signer.update(`${head}.${claim}`);
  const assertion = `${head}.${claim}.${b64url(signer.sign(sa.private_key))}`;
  const res  = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) { console.error(`Google 토큰 실패: ${body.error_description ?? ""}`); process.exit(1); }
  return body.access_token;
}

/* ---------------------------------------------------------- URL 변경 감지 */

/** sitemap.xml 에서 URL 목록 가져오기 */
async function fetchSitemapUrls(domain) {
  const url = `https://${domain}/sitemap.xml`;
  const res = await fetch(url, { headers: { "user-agent": "Mozilla/5.0 (compatible; autoindex-ping/1.0)" } });
  if (!res.ok) { console.warn(`sitemap 응답 없음 (${res.status})`); return []; }
  const xml  = await res.text();
  let   urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1].trim());
  if (urls.length && urls.every(u => u.includes("sitemap"))) {
    const all = [];
    for (const child of urls) {
      const r = await fetch(child); if (!r.ok) continue;
      const t = await r.text();
      all.push(...[...t.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1].trim()));
      await sleep(300);
    }
    urls = all;
  }
  return urls;
}

/** 이전 sitemap snapshot vs 현재 → 신규 URL 반환 */
function diffSitemap(site, currentUrls) {
  const snapshotDir  = join(ROOT, "data", site.key);
  const snapshotPath = join(snapshotDir, "sitemap-snapshot.json");

  const prevUrls = existsSync(snapshotPath)
    ? new Set(JSON.parse(readFileSync(snapshotPath, "utf8")).urls ?? [])
    : new Set();

  const newUrls = currentUrls.filter(u => !prevUrls.has(u));

  // 스냅샷 업데이트
  mkdirSync(snapshotDir, { recursive: true });
  writeFileSync(snapshotPath, JSON.stringify({
    updatedAt: new Date().toISOString(),
    total: currentUrls.length,
    urls: currentUrls,
  }, null, 2));

  return { newUrls, prevCount: prevUrls.size, currentCount: currentUrls.length };
}

/** 프로젝트 디렉터리에서 최근 N분 내 수정된 파일 기반 URL 반환 */
function recentlyModifiedUrls(site, sinceMinutes) {
  const dir    = site.dir?.replace(/^~/, process.env.HOME);
  if (!dir || !existsSync(dir)) return [];

  const cutoff = Date.now() - sinceMinutes * 60 * 1000;
  const base   = `https://${site.domain}`;
  const urls   = new Set();
  const exts   = [".html", ".htm", ".js", ".jsx", ".ts", ".tsx", ".json", ".md", ".mdx"];
  const skip   = ["node_modules", ".git", "dist", ".next", "out", ".cache"];

  function walk(d) {
    if (!existsSync(d)) return;
    for (const entry of readdirSync(d)) {
      if (skip.includes(entry)) continue;
      const full = join(d, entry);
      const stat = statSync(full);
      if (stat.isDirectory()) { walk(full); continue; }
      if (!exts.includes(extname(entry).toLowerCase())) continue;
      if (stat.mtimeMs < cutoff) continue;

      // 파일 경로 → URL 변환
      const pubDir = join(dir, "public");
      const rel    = full.startsWith(pubDir)
        ? full.slice(pubDir.length).replace(/\\/g, "/")
        : null;

      if (rel) {
        let path = rel.replace(/\.(html|htm)$/, "").replace(/(\/|^)index$/, "") || "/";
        // sitemap.xml, rss.xml 등 메타 파일 제외
        if (!path.includes("sitemap") && !path.includes("rss") && !path.includes("BingSiteAuth")) {
          urls.add(base + path);
        }
      }
    }
  }
  walk(dir);
  return [...urls];
}

/* --------------------------------------------------------- Google 색인 요청 */

async function googleIndexing(token, urls, dry) {
  if (!urls.length) { console.log("  (URL 없음 — skip)"); return; }
  console.log(`  Google Indexing API — ${urls.length}개 URL_UPDATED 요청`);
  if (dry) { urls.slice(0, 5).forEach(u => console.log(`    ${u}`)); console.log("    (dry-run)"); return; }

  let ok = 0, fail = 0;
  for (const [i, url] of urls.entries()) {
    const res = await fetch("https://indexing.googleapis.com/v3/urlNotifications:publish", {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ url, type: "URL_UPDATED" }),
    });
    if (res.ok) ok++;
    else {
      const body = await res.json().catch(() => ({}));
      fail++;
      if (res.status === 429) {
        console.warn(`\n  ✗ Google 할당량 초과 (${i}번째). 내일 다시 실행.`); break;
      }
      if (res.status === 403) {
        console.warn(`\n  ✗ Google 403 — Indexing API가 활성화됐는지 확인 (docs/SETUP.md)`); break;
      }
    }
    process.stderr.write(`\r    진행 ${i + 1}/${urls.length}  성공 ${ok}  실패 ${fail}`);
    await sleep(200);
  }
  process.stderr.write("\r" + " ".repeat(60) + "\r");
  console.log(`  ✓ Google — 성공 ${ok}, 실패 ${fail}`);
}

/* ------------------------------------------------------------- Bing 색인 요청 */

async function bingIndexing(key, siteUrl, urls, dry) {
  if (!urls.length) { console.log("  (URL 없음 — skip)"); return; }
  const BATCH   = 500;
  const targets = urls.slice(0, BATCH);
  console.log(`  Bing SubmitUrlBatch — ${targets.length}개`);
  if (dry) { targets.slice(0, 5).forEach(u => console.log(`    ${u}`)); console.log("    (dry-run)"); return; }

  const res = await fetch("https://ssl.bing.com/webmaster/api.svc/json/SubmitUrlBatch?apikey=" + key, {
    method: "POST",
    headers: { "content-type": "application/json; charset=utf-8" },
    body: JSON.stringify({ siteUrl, urlList: targets }),
  });
  if (res.ok) console.log(`  ✓ Bing — ${targets.length}개 제출됨`);
  else {
    const text = await res.text().catch(() => "");
    console.warn(`  ✗ Bing 실패 (${res.status}): ${text.slice(0, 100)}`);
  }
}

/* --------------------------------------------------------- IndexNow 색인 요청 */

async function indexNowPing(key, domain, urls, dry) {
  if (!urls.length) { console.log("  (URL 없음 — skip)"); return; }
  const BATCH = 1000;
  const batch = urls.slice(0, BATCH);
  console.log(`  IndexNow — ${batch.length}개 (Bing·Yandex·Seznam 동시)`);
  if (dry) { batch.slice(0, 5).forEach(u => console.log(`    ${u}`)); console.log("    (dry-run)"); return; }

  const keyFile = `https://${domain}/${key}.txt`;
  const res = await fetch("https://api.indexnow.org/indexnow", {
    method: "POST",
    headers: { "content-type": "application/json; charset=utf-8" },
    body: JSON.stringify({ host: domain, key, keyLocation: keyFile, urlList: batch }),
  });
  if (res.ok || res.status === 202) console.log(`  ✓ IndexNow — ${batch.length}개 전달 (HTTP ${res.status})`);
  else {
    const text = await res.text().catch(() => "");
    console.warn(`  ✗ IndexNow 실패 (${res.status}): ${text.slice(0, 200)}`);
    if (res.status === 422) {
      console.warn(`    ${domain}/${key}.txt 가 배포돼 있는지 확인`);
      console.warn("    처음이라면: node scripts/indexnow.mjs --site <약칭>");
    }
  }
}

/* ------------------------------------------------------------------ main */

async function main() {
  const alias = arg("site");
  if (!alias) {
    console.error("사용법: node scripts/ping.mjs --site <약칭> [--urls URL...] [--since N] [--diff] [--all] [--dry-run]");
    process.exit(1);
  }

  const site   = siteConfig(alias);
  const env    = { ...loadEnv(), ...process.env };
  const dry    = flag("dry-run");
  const only   = arg("only"); // google | bing | indexnow
  const doAll  = flag("all");
  const doDiff = flag("diff");
  const since  = arg("since"); // 분 단위

  console.log(`\n▶ ping — ${site.key} (${site.domain})`);
  if (dry) console.log("  ※ dry-run\n");

  /* ---------- 변경 URL 수집 ---------- */
  let targetUrls = [];

  // --urls: 직접 지정
  const urlsIdx = argv.indexOf("--urls");
  if (urlsIdx !== -1) {
    targetUrls = argv.slice(urlsIdx + 1).filter(u => u.startsWith("http"));
    console.log(`\n직접 지정 URL: ${targetUrls.length}개`);
  }
  // --since N: 최근 N분 수정 파일
  else if (since) {
    const mins = Number(since);
    targetUrls = recentlyModifiedUrls(site, mins);
    console.log(`\n최근 ${mins}분 내 변경된 파일 기반 URL: ${targetUrls.length}개`);
    if (targetUrls.length) targetUrls.slice(0, 10).forEach(u => console.log(`  ${u}`));
    if (targetUrls.length > 10) console.log(`  ... 외 ${targetUrls.length - 10}개`);
  }
  // --diff: 이전 sitemap과 비교
  else if (doDiff) {
    console.log("\nsitemap 스냅샷 비교 중...");
    const currentUrls = await fetchSitemapUrls(site.domain);
    const { newUrls, prevCount, currentCount } = diffSitemap(site, currentUrls);
    targetUrls = newUrls;
    console.log(`  이전: ${prevCount}개  현재: ${currentCount}개  신규: ${newUrls.length}개`);
    if (newUrls.length) newUrls.slice(0, 10).forEach(u => console.log(`  + ${u}`));
  }
  // --all: 전체 sitemap
  else if (doAll) {
    targetUrls = await fetchSitemapUrls(site.domain);
    console.log(`\n전체 sitemap URL: ${targetUrls.length}개 (주의: 할당량 소모 큼)`);
  }
  else {
    console.error("변경 URL 지정 방법을 선택한다:");
    console.error("  --urls URL1 URL2 ...  직접 지정 (가장 빠름)");
    console.error("  --since 30            최근 30분 수정 파일 자동 감지");
    console.error("  --diff                신규 URL 자동 감지 (sitemap 비교)");
    console.error("  --all                 전체 sitemap (할당량 주의)");
    process.exit(1);
  }

  if (!targetUrls.length) {
    console.log("\n변경된 URL이 없다. 이미 최신 상태다.");
    return;
  }

  console.log(`\n제출할 URL: ${targetUrls.length}개`);

  /* ---------- 각 엔진에 제출 ---------- */
  const siteUrl = `https://${site.domain}/`;

  // Google
  if (!only || only === "google") {
    console.log("\n── GOOGLE ──");
    if (!env.GOOGLE_SA_KEY_FILE) {
      console.log("  GOOGLE_SA_KEY_FILE 없음 — skip (docs/SETUP.md)");
    } else {
      const sa    = serviceAccount();
      const token = await accessToken(sa, "https://www.googleapis.com/auth/indexing");
      await googleIndexing(token, targetUrls, dry);
    }
  }

  // Bing
  if (!only || only === "bing") {
    console.log("\n── BING ──");
    if (!env.BING_API_KEY) {
      console.log("  BING_API_KEY 없음 — skip (docs/BING_SETUP.md)");
    } else {
      await bingIndexing(env.BING_API_KEY, siteUrl, targetUrls, dry);
    }
  }

  // IndexNow
  if (!only || only === "indexnow") {
    console.log("\n── INDEXNOW ──");
    if (!env.INDEXNOW_KEY) {
      console.log("  INDEXNOW_KEY 없음 — 먼저: node scripts/indexnow.mjs --site 약칭");
    } else {
      await indexNowPing(env.INDEXNOW_KEY, site.domain, targetUrls, dry);
    }
  }

  /* ---------- 결과 기록 ---------- */
  if (!dry) {
    const dir = join(ROOT, "data", site.key);
    mkdirSync(dir, { recursive: true });
    const stamp = new Date().toISOString().slice(0, 10);
    const logPath = join(dir, `ping-log.json`);
    const prev = existsSync(logPath) ? JSON.parse(readFileSync(logPath, "utf8")) : { pings: [] };
    prev.pings.push({ at: new Date().toISOString(), count: targetUrls.length, urls: targetUrls.slice(0, 50) });
    // 최근 100회만 보관
    if (prev.pings.length > 100) prev.pings = prev.pings.slice(-100);
    writeFileSync(logPath, JSON.stringify(prev, null, 2));
    console.log(`\n기록  ${logPath}`);
  }

  console.log("\n✓ 완료 — 반영 예상 시간:");
  console.log("  IndexNow (Bing·Yandex)  몇 시간 내");
  console.log("  Google                  수 시간 ~ 1일");
  console.log("  네이버                  1~2주 (API 없음)");
}

await main();
