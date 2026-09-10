#!/usr/bin/env node
/**
 * IndexNow — Bing·Yandex·Seznam·Naver(부분 지원) 동시 색인 요청
 *
 * IndexNow 프로토콜: 키 파일을 사이트 루트에 배치하고
 * POST로 URL 목록을 제출하면 참여 엔진들이 동시에 크롤링한다.
 * Google은 아직 공식 참여 안 함 (Google용은 gsc-register.mjs 사용).
 *
 * 참여 엔진 (2026):
 *   Bing, Yandex, Seznam, Naver (제한적), DuckDuckGo (Bing 통해서)
 *
 * 처리 순서:
 *   1. IndexNow 키 생성 (없으면) → .env에 저장
 *   2. 키 검증 파일 <key>.txt 를 public/ 에 배치
 *   3. sitemap에서 URL 수집
 *   4. api.indexnow.org 로 일괄 제출
 *
 * 명령
 *   node scripts/indexnow.mjs --site 이사팁스
 *   node scripts/indexnow.mjs --site 이사팁스 --dry-run
 *   node scripts/indexnow.mjs --site 이사팁스 --limit 200
 */

import { randomBytes } from "node:crypto";
import { readFileSync, existsSync, writeFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT       = join(dirname(fileURLToPath(import.meta.url)), "..");
const SITES_JSON = join(ROOT, "..", "rankcheck", "sites.json");

const argv = process.argv.slice(2);
const arg  = (n, d = null) => { const i = argv.indexOf(`--${n}`); return i === -1 ? d : (argv[i + 1] ?? true); };
const flag = (n) => argv.includes(`--${n}`);

const INDEXNOW_HOST = "api.indexnow.org"; // 하나 제출하면 여러 엔진에 전달됨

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

function saveEnvKey(key) {
  const path = join(ROOT, ".env");
  const prev = existsSync(path) ? readFileSync(path, "utf8") : "";
  if (!prev.includes("INDEXNOW_KEY")) {
    writeFileSync(path, prev.trimEnd() + `\nINDEXNOW_KEY=${key}\n`);
  }
}

function siteConfig(alias) {
  const cfg = JSON.parse(readFileSync(SITES_JSON, "utf8"));
  for (const [key, s] of Object.entries(cfg.sites)) {
    if (key === alias || s.aliases?.includes(alias)) return { key, ...s };
  }
  console.error(`모르는 약칭: ${alias}`);
  process.exit(1);
}

/* ------------------------------------------------------- 키 관리 */

function getOrCreateKey() {
  const env = { ...loadEnv(), ...process.env };
  if (env.INDEXNOW_KEY) return env.INDEXNOW_KEY;
  const newKey = randomBytes(16).toString("hex"); // 32자 hex
  saveEnvKey(newKey);
  console.log(`  ✓ IndexNow 키 생성됨: ${newKey}`);
  console.log(`    autoindex/.env 에 저장했다. 한 번만 생성하면 된다.`);
  return newKey;
}

function placeKeyFile(key, siteDir, dry) {
  if (!siteDir) {
    console.warn("  ⚠ siteDir 없음 — 키 파일을 수동으로 배치해야 한다.");
    console.warn(`    public/${key}.txt 파일을 만들고 내용을 ${key} 로 채운다.`);
    return;
  }
  const dir     = siteDir.replace(/^~/, process.env.HOME);
  const pubDir  = existsSync(join(dir, "public")) ? join(dir, "public") : dir;
  const dest    = join(pubDir, `${key}.txt`);
  console.log(`  → 키 파일 배치: ${dest}`);
  if (existsSync(dest)) { console.log("    (이미 있음 — skip)"); return; }
  if (!dry) {
    writeFileSync(dest, key);
    console.log(`  ✓ ${key}.txt 생성됨`);
    console.log(`    배포 후 https://<domain>/${key}.txt 가 접근 가능해야 한다.`);
  } else {
    console.log("    (dry-run)");
  }
}

/* ------------------------------------------------------- sitemap URL */

async function fetchSitemapUrls(domain) {
  const url = `https://${domain}/sitemap.xml`;
  const res = await fetch(url, { headers: { "user-agent": "Mozilla/5.0 (compatible; autoindex/1.0)" } });
  if (!res.ok) { console.warn(`  sitemap 없음 (${res.status})`); return []; }
  const xml  = await res.text();
  let   urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1].trim());
  if (urls.length && urls.every(u => u.includes("sitemap"))) {
    const all = [];
    for (const child of urls) {
      const r = await fetch(child);
      if (!r.ok) continue;
      const t = await r.text();
      all.push(...[...t.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1].trim()));
      await new Promise(r => setTimeout(r, 300));
    }
    urls = all;
  }
  return urls;
}

/* ------------------------------------------------------- IndexNow 제출 */

async function submitIndexNow(key, domain, urls, limit, dry) {
  // IndexNow는 배치당 최대 10,000개지만 권장은 1,000개 이하
  const BATCH   = 1000;
  const targets = urls.slice(0, limit);
  const batches = [];
  for (let i = 0; i < targets.length; i += BATCH) batches.push(targets.slice(i, i + BATCH));

  console.log(`\n  IndexNow 제출 — ${targets.length}개 URL (배치 ${batches.length}개)`);
  console.log("  대상 엔진: Bing, Yandex, Seznam (api.indexnow.org 통해 동시 전달)");
  if (dry) { console.log("    (dry-run)"); return; }

  let success = 0;
  for (const [bi, batch] of batches.entries()) {
    const body = {
      host: domain,
      key,
      keyLocation: `https://${domain}/${key}.txt`,
      urlList: batch,
    };
    const res = await fetch(`https://${INDEXNOW_HOST}/indexnow`, {
      method: "POST",
      headers: { "content-type": "application/json; charset=utf-8" },
      body: JSON.stringify(body),
    });

    if (res.ok || res.status === 202) {
      success += batch.length;
      console.log(`  ✓ 배치 ${bi + 1}/${batches.length} — ${batch.length}개 제출 완료 (HTTP ${res.status})`);
    } else {
      const text = await res.text().catch(() => "");
      console.warn(`  ✗ 배치 ${bi + 1} 실패 (HTTP ${res.status}): ${text.slice(0, 200)}`);
      if (res.status === 422) {
        console.warn("    URL 형식 오류다. 키 파일이 아직 배포 안 됐을 수 있다.");
        console.warn(`    https://${domain}/${key}.txt 접근 가능한지 확인한다.`);
      }
    }
    if (bi < batches.length - 1) await new Promise(r => setTimeout(r, 1000));
  }

  console.log(`\n  ✓ IndexNow 완료 — 총 ${success}개 URL 전달`);
  console.log("  → Bing에 반영까지 보통 몇 시간~1일 걸린다.");
}

/* ------------------------------------------------------------------ main */

async function main() {
  const alias = arg("site");
  if (!alias) { console.error("--site <약칭>"); process.exit(1); }

  const site  = siteConfig(alias);
  const dry   = flag("dry-run");
  const limit = Number(arg("limit", "500"));

  const indexKey = getOrCreateKey();
  placeKeyFile(indexKey, site.dir, dry);

  const urls = await fetchSitemapUrls(site.domain);
  if (!urls.length) {
    console.log("  sitemap URL이 없다. sitemap-gen.mjs 를 먼저 실행한다.");
    return;
  }
  console.log(`  sitemap URL ${urls.length}개 수집됨`);

  await submitIndexNow(indexKey, site.domain, urls, limit, dry);
}

await main();
