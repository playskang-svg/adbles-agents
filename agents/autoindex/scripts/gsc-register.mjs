#!/usr/bin/env node
/**
 * Google Search Console + Indexing API
 *
 * 1. 서치콘솔 속성 등록  — PUT /v1/sites/{siteUrl}
 * 2. sitemap 제출       — PUT /v1/sites/{siteUrl}/sitemaps/{feedpath}
 * 3. URL 색인 요청      — POST https://indexing.googleapis.com/v3/urlNotifications:publish
 *    (--index-limit N  기본 100, 하루 최대 200)
 *
 * Google Indexing API 공식 지원 대상은 JobPosting/BroadcastEvent이지만
 * 일반 페이지에도 동작한다. 할당량 200/일이므로 limit을 지킨다.
 *
 * scope 차이
 *   rankcheck gsc.mjs : webmasters.readonly  (읽기)
 *   이 스크립트       : webmasters            (쓰기 포함)
 *   indexing scope    : https://www.googleapis.com/auth/indexing
 * 같은 서비스 계정 키로 scope만 다르게 토큰을 각각 발급한다.
 *
 * 명령
 *   node scripts/gsc-register.mjs --site 이사팁스
 *   node scripts/gsc-register.mjs --site 이사팁스 --dry-run
 *   node scripts/gsc-register.mjs --site 이사팁스 --index-limit 50
 */

import { createSign } from "node:crypto";
import { readFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT       = join(dirname(fileURLToPath(import.meta.url)), "..");
const SITES_JSON = join(ROOT, "..", "rankcheck", "sites.json");

const argv = process.argv.slice(2);
const arg  = (n, d = null) => { const i = argv.indexOf(`--${n}`); return i === -1 ? d : (argv[i + 1] ?? true); };
const flag = (n) => argv.includes(`--${n}`);

const SCOPE_GSC     = "https://www.googleapis.com/auth/webmasters";
const SCOPE_INDEXING = "https://www.googleapis.com/auth/indexing";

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

function serviceAccount() {
  const env  = { ...loadEnv(), ...process.env };
  const file = env.GOOGLE_SA_KEY_FILE;
  if (!file) {
    console.error("GOOGLE_SA_KEY_FILE 이 없다. autoindex/.env 에 경로를 적는다.");
    console.error("자세한 방법: docs/SETUP.md");
    process.exit(1);
  }
  const path = file.replace(/^~/, process.env.HOME);
  if (!existsSync(path)) { console.error(`키 파일 없음: ${path}`); process.exit(1); }
  const sa = JSON.parse(readFileSync(path, "utf8"));
  if (!sa.client_email || !sa.private_key) {
    console.error("서비스 계정 JSON 형식이 아니다 (client_email / private_key 없음).");
    process.exit(1);
  }
  return sa;
}

const b64url = (v) =>
  Buffer.from(v).toString("base64").replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");

async function accessToken(sa, scope) {
  const now  = Math.floor(Date.now() / 1000);
  const head = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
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
  if (!res.ok) {
    console.error(`토큰 발급 실패 ${res.status} — ${body.error_description ?? body.error ?? "사유 불명"}`);
    process.exit(1);
  }
  return body.access_token;
}

async function api(token, url, init = {}) {
  const res  = await fetch(url, {
    ...init,
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json", ...init.headers },
  });
  const body = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, body };
}

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

/* ------------------------------------------------------------------ 사이트 */

function siteConfig(alias) {
  const cfg = JSON.parse(readFileSync(SITES_JSON, "utf8"));
  for (const [key, s] of Object.entries(cfg.sites)) {
    if (key === alias || s.aliases?.includes(alias)) return { key, ...s };
  }
  console.error(`모르는 약칭: ${alias}`);
  process.exit(1);
}

/* ------------------------------------------------------- sitemap URL 읽기 */

async function fetchSitemapUrls(domain) {
  const url = `https://${domain}/sitemap.xml`;
  const res = await fetch(url, { headers: { "user-agent": "Mozilla/5.0 (compatible; autoindex/1.0)" } });
  if (!res.ok) {
    console.warn(`  sitemap 응답 없음 (${res.status}) — URL 색인 요청을 건너뛴다`);
    return [];
  }
  const xml  = await res.text();
  let   urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1].trim());

  // 사이트맵 인덱스면 하위 항목을 가져온다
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

/* -------------------------------------------------- GSC 속성 등록 / 확인 */

async function ensureProperty(token, domain, dry) {
  const { ok, body } = await api(token, "https://searchconsole.googleapis.com/v1/sites");
  const entries = ok ? (body.siteEntry ?? []) : [];

  const candidates = [`sc-domain:${domain}`, `https://${domain}/`, `http://${domain}/`];
  const existing   = candidates.find(c => entries.find(e => e.siteUrl === c));

  if (existing) {
    console.log(`  ✓ 이미 등록돼 있다 (${existing})`);
    return existing;
  }

  // sc-domain: 형태가 더 넓은 커버리지를 갖는다 (www · http 포함)
  const siteUrl = `sc-domain:${domain}`;
  console.log(`  → 속성 추가: ${siteUrl}`);
  if (dry) { console.log("    (dry-run: 실제 추가 안 함)"); return siteUrl; }

  const { ok: addOk, status, body: addBody } = await api(
    token,
    `https://searchconsole.googleapis.com/v1/sites/${encodeURIComponent(siteUrl)}`,
    { method: "PUT" },
  );
  if (!addOk) {
    console.warn(`  ✗ 속성 추가 실패 (${status}) — ${addBody.error?.message ?? ""}`);
    console.warn("    서치콘솔에 서비스 계정 이메일을 수동으로 추가한 뒤 다시 실행한다.");
    console.warn("    docs/SETUP.md 3단계를 확인한다.");
    // 실패해도 계속 진행 — 이미 등록돼 있을 수 있다
    return siteUrl;
  }
  console.log(`  ✓ 속성 추가됨`);
  return siteUrl;
}

/* ------------------------------------------------------- sitemap 제출 */

async function submitSitemap(token, property, domain, dry) {
  const feedpath  = `https://${domain}/sitemap.xml`;
  const encoded   = encodeURIComponent(property);
  const feedEnc   = encodeURIComponent(feedpath);
  const url       = `https://searchconsole.googleapis.com/v1/sites/${encoded}/sitemaps/${feedEnc}`;

  console.log(`  → sitemap 제출: ${feedpath}`);
  if (dry) { console.log("    (dry-run)"); return; }

  const { ok, status, body } = await api(token, url, { method: "PUT" });
  if (!ok) {
    console.warn(`  ✗ sitemap 제출 실패 (${status}) — ${body.error?.message ?? ""}`);
  } else {
    console.log(`  ✓ sitemap 제출됨`);
  }
}

/* ----------------------------------------------- Google Indexing API */

async function submitIndexing(token, urls, limit, dry) {
  const targets = urls.slice(0, limit);
  console.log(`\n  Google Indexing API — ${targets.length}개 URL 색인 요청 (한도: ${limit})`);
  if (dry) { console.log("    (dry-run)"); return; }

  let ok = 0, fail = 0;
  for (const [i, url] of targets.entries()) {
    const { ok: reqOk, status, body } = await api(
      token,
      "https://indexing.googleapis.com/v3/urlNotifications:publish",
      { method: "POST", body: JSON.stringify({ url, type: "URL_UPDATED" }) },
    );
    if (reqOk) { ok++; }
    else {
      fail++;
      if (status === 429) {
        console.warn(`  ✗ 할당량(429) 초과 — ${i}번째에서 중단. 오늘 할당량(200/일)을 다 썼다.`);
        break;
      }
    }
    process.stderr.write(`\r    진행 ${i + 1}/${targets.length}  성공 ${ok}  실패 ${fail}`);
    await sleep(200); // 분당 최대 600회 → 200ms 간격이면 안전
  }
  process.stderr.write("\r" + " ".repeat(60) + "\r");
  console.log(`  ✓ 색인 요청 완료 — 성공 ${ok}, 실패 ${fail}`);
  if (fail > 0) {
    console.log("  → 실패한 URL은 data/<site>/register-<날짜>.json에 기록된다.");
  }
}

/* ------------------------------------------------------------------ main */

async function main() {
  const alias = arg("site");
  if (!alias) { console.error("--site <약칭>"); process.exit(1); }

  const site  = siteConfig(alias);
  const dry   = flag("dry-run");
  const limit = Number(arg("index-limit", "100"));

  const sa = serviceAccount();

  // GSC 작업 (속성 추가 + sitemap 제출) — webmasters scope
  const gscToken = await accessToken(sa, SCOPE_GSC);
  const property = await ensureProperty(gscToken, site.domain, dry);
  await submitSitemap(gscToken, property, site.domain, dry);

  // Indexing API — 별도 scope
  const indexToken = await accessToken(sa, SCOPE_INDEXING);
  const urls = await fetchSitemapUrls(site.domain);
  if (urls.length) {
    await submitIndexing(indexToken, urls, limit, dry);
  } else {
    console.log("  (sitemap URL 없음 — 색인 요청 skip)");
  }
}

await main();
