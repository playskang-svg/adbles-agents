#!/usr/bin/env node
/**
 * Bing Webmaster Tools API
 *
 * 1. 사이트 추가        — AddSite
 * 2. 소유권 확인 파일   — GetVerificationData → public/BingSiteAuth.xml 생성
 * 3. 소유권 검증 트리거 — VerifySite
 * 4. sitemap 제출      — SubmitSitemap
 * 5. URL 색인 요청     — SubmitUrlBatch (500 URL/일)
 *
 * API 키 발급: https://www.bing.com/webmasters/api
 *   Bing Webmaster → 설정 → API 액세스 → API 키 생성
 *   .env 에 BING_API_KEY=<키> 로 저장
 *
 * 명령
 *   node scripts/bing-register.mjs --site 이사팁스
 *   node scripts/bing-register.mjs --site 이사팁스 --dry-run
 *   node scripts/bing-register.mjs --site 이사팁스 --index-urls --index-limit 100
 */

import { readFileSync, existsSync, writeFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT       = join(dirname(fileURLToPath(import.meta.url)), "..");
const SITES_JSON = join(ROOT, "..", "rankcheck", "sites.json");

const argv = process.argv.slice(2);
const arg  = (n, d = null) => { const i = argv.indexOf(`--${n}`); return i === -1 ? d : (argv[i + 1] ?? true); };
const flag = (n) => argv.includes(`--${n}`);

const BING_BASE = "https://ssl.bing.com/webmaster/api.svc/json";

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

function apiKey() {
  const env = { ...loadEnv(), ...process.env };
  if (!env.BING_API_KEY) {
    console.error("BING_API_KEY 없다. autoindex/.env 에 추가한다.");
    console.error("발급: https://www.bing.com/webmasters/api  →  설정 → API 액세스 → API 키 생성");
    console.error("자세한 절차: docs/BING_SETUP.md");
    process.exit(1);
  }
  return env.BING_API_KEY;
}

function siteConfig(alias) {
  const cfg = JSON.parse(readFileSync(SITES_JSON, "utf8"));
  for (const [key, s] of Object.entries(cfg.sites)) {
    if (key === alias || s.aliases?.includes(alias)) return { key, ...s };
  }
  console.error(`모르는 약칭: ${alias}`);
  process.exit(1);
}

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

async function bingApi(key, endpoint, body = null) {
  const url = `${BING_BASE}/${endpoint}?apikey=${key}`;
  const res  = await fetch(url, {
    method: body ? "POST" : "GET",
    headers: body ? { "content-type": "application/json; charset=utf-8" } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json;
  try { json = JSON.parse(text); } catch { json = { d: null, _raw: text }; }
  return { ok: res.ok, status: res.status, data: json?.d ?? json };
}

/* ------------------------------------------------------- sitemap URL 읽기 */

async function fetchSitemapUrls(domain) {
  const url = `https://${domain}/sitemap.xml`;
  const res = await fetch(url, { headers: { "user-agent": "Mozilla/5.0 (compatible; autoindex/1.0)" } });
  if (!res.ok) { console.warn(`  sitemap 응답 없음 (${res.status})`); return []; }
  const xml  = await res.text();
  let   urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1].trim());
  if (urls.length && urls.every(u => u.includes("sitemap"))) {
    const all = [];
    for (const child of urls) {
      const r = await fetch(child);
      if (!r.ok) continue;
      const t = await r.text();
      all.push(...[...t.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1].trim()));
      await sleep(300);
    }
    urls = all;
  }
  return urls;
}

/* ------------------------------------------------- 사이트 추가 + 소유권 확인 */

async function ensureSite(key, siteUrl, siteDir, dry) {
  // 이미 등록돼 있는지 확인
  const { ok, data } = await bingApi(key, "GetSites");
  if (ok && Array.isArray(data)) {
    const existing = data.find(s => s.Url === siteUrl || s.Url === siteUrl.replace(/\/$/, "") + "/");
    if (existing) { console.log(`  ✓ 이미 등록돼 있다 (${existing.Url})`); return true; }
  }

  console.log(`  → 사이트 추가: ${siteUrl}`);
  if (dry) { console.log("    (dry-run)"); return true; }

  const { ok: addOk, status, data: addData } = await bingApi(key, "AddSite", { siteUrl });
  if (!addOk) {
    console.warn(`  ✗ 사이트 추가 실패 (${status}): ${JSON.stringify(addData)}`);
    return false;
  }
  console.log(`  ✓ 사이트 추가됨`);

  // 소유권 확인 파일 생성
  await placeVerificationFile(key, siteUrl, siteDir, dry);
  return true;
}

async function placeVerificationFile(key, siteUrl, siteDir, dry) {
  const { ok, data } = await bingApi(key, "GetVerificationData", null);
  // GetVerificationData는 POST
  const res = await fetch(`${BING_BASE}/GetVerificationData?apikey=${key}`, {
    method: "POST",
    headers: { "content-type": "application/json; charset=utf-8" },
    body: JSON.stringify({ siteUrl }),
  });
  const json = await res.json().catch(() => ({}));
  const xmlContent = json?.d?.XmlAuthFile;

  if (xmlContent && siteDir) {
    const dir   = siteDir.replace(/^~/, process.env.HOME);
    const pubDir = existsSync(join(dir, "public")) ? join(dir, "public") : dir;
    const dest   = join(pubDir, "BingSiteAuth.xml");
    console.log(`  → 소유권 확인 파일: ${dest}`);
    if (!dry) {
      writeFileSync(dest, xmlContent);
      console.log(`  ✓ BingSiteAuth.xml 생성됨 — 배포 후 VerifySite를 실행한다`);
      console.log(`    node scripts/bing-register.mjs --site <약칭> --verify`);
    } else {
      console.log("    (dry-run)");
    }
  } else {
    console.log("  ℹ 소유권 확인 파일을 받지 못했다. Bing 대시보드에서 수동 확인한다.");
    console.log("    https://www.bing.com/webmasters → 사이트 선택 → 소유권 확인");
  }
}

async function verifySite(key, siteUrl, dry) {
  console.log(`  → 소유권 검증: ${siteUrl}`);
  if (dry) { console.log("    (dry-run)"); return; }
  const res = await fetch(`${BING_BASE}/VerifySite?apikey=${key}`, {
    method: "POST",
    headers: { "content-type": "application/json; charset=utf-8" },
    body: JSON.stringify({ siteUrl }),
  });
  const json = await res.json().catch(() => ({}));
  if (res.ok) console.log(`  ✓ 소유권 검증됨`);
  else        console.warn(`  ✗ 검증 실패: ${JSON.stringify(json?.d ?? json)}`);
}

/* ------------------------------------------------------- sitemap 제출 */

async function submitSitemap(key, siteUrl, domain, dry) {
  const feedUrl = `https://${domain}/sitemap.xml`;
  console.log(`  → sitemap 제출: ${feedUrl}`);
  if (dry) { console.log("    (dry-run)"); return; }

  const res = await fetch(`${BING_BASE}/SubmitSitemap?apikey=${key}`, {
    method: "POST",
    headers: { "content-type": "application/json; charset=utf-8" },
    body: JSON.stringify({ siteUrl, feedUrl }),
  });
  const json = await res.json().catch(() => ({}));
  if (res.ok) console.log("  ✓ sitemap 제출됨");
  else        console.warn(`  ✗ sitemap 제출 실패: ${JSON.stringify(json?.d ?? json)}`);
}

/* ----------------------------------------------- URL 색인 요청 (SubmitUrlBatch) */

async function submitUrlBatch(key, siteUrl, urls, limit, dry) {
  const BATCH = 500; // Bing 최대 배치
  const targets = urls.slice(0, Math.min(limit, BATCH));
  console.log(`\n  Bing SubmitUrlBatch — ${targets.length}개 URL 색인 요청 (한도: ${limit})`);
  if (dry) { console.log("    (dry-run)"); return; }

  const res = await fetch(`${BING_BASE}/SubmitUrlBatch?apikey=${key}`, {
    method: "POST",
    headers: { "content-type": "application/json; charset=utf-8" },
    body: JSON.stringify({ siteUrl, urlList: targets }),
  });
  const json = await res.json().catch(() => ({}));
  if (res.ok) console.log(`  ✓ ${targets.length}개 URL 제출됨`);
  else        console.warn(`  ✗ URL 배치 제출 실패: ${JSON.stringify(json?.d ?? json)}`);
}

/* ------------------------------------------------------------------ main */

async function main() {
  const alias = arg("site");
  if (!alias) { console.error("--site <약칭>"); process.exit(1); }

  const site  = siteConfig(alias);
  const dry   = flag("dry-run");
  const doVerify = flag("verify");
  const doIndex  = flag("index-urls");
  const limit    = Number(arg("index-limit", "100"));

  const key     = apiKey();
  const siteUrl = `https://${site.domain}/`;

  if (doVerify) {
    await verifySite(key, siteUrl, dry);
    return;
  }

  const registered = await ensureSite(key, siteUrl, site.dir, dry);
  if (!registered) return;

  await submitSitemap(key, siteUrl, site.domain, dry);

  if (doIndex) {
    const urls = await fetchSitemapUrls(site.domain);
    if (urls.length) await submitUrlBatch(key, siteUrl, urls, limit, dry);
    else console.log("  (sitemap URL 없음 — URL 색인 요청 skip)");
  }
}

await main();
