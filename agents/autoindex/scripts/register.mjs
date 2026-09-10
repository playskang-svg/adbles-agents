#!/usr/bin/env node
/**
 * autoindex 통합 파이프라인
 *
 * 새 사이트 배포 후 한 명령으로:
 *   1. sitemap.xml 없으면 생성
 *   2. rss.xml 없으면 생성
 *   3. Google: 속성 추가 + sitemap 제출 + Indexing API로 URL 색인 요청
 *   4. Bing: 사이트 추가 + sitemap 제출 + SubmitUrlBatch 색인 요청
 *   5. IndexNow: Bing·Yandex·Seznam 동시 색인 요청
 *   6. Naver: 브라우저 열기 + 단계별 가이드 출력
 *
 * 명령
 *   node scripts/register.mjs --site 이사팁스
 *   node scripts/register.mjs --site 이사팁스 --dry-run
 *   node scripts/register.mjs --site 이사팁스 --only sitemap
 *   node scripts/register.mjs --site 이사팁스 --only google
 *   node scripts/register.mjs --site 이사팁스 --only bing
 *   node scripts/register.mjs --site 이사팁스 --only indexnow
 *   node scripts/register.mjs --site 이사팁스 --only naver
 *   node scripts/register.mjs --site 이사팁스 --skip-naver
 *   node scripts/register.mjs --site 이사팁스 --index-urls  # 속성 등록 + 개별 URL 색인요청
 *   node scripts/register.mjs --site 이사팁스 --index-limit 50  # 색인 요청 URL 수 제한
 */

import { execSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SITES_JSON = join(ROOT, "..", "rankcheck", "sites.json");

const argv = process.argv.slice(2);
const arg  = (n, d = null) => { const i = argv.indexOf(`--${n}`); return i === -1 ? d : (argv[i + 1] ?? true); };
const flag = (n) => argv.includes(`--${n}`);

/* ------------------------------------------------------------------ 유틸 */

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
  if (!existsSync(SITES_JSON)) {
    console.error(`sites.json 없다: ${SITES_JSON}`);
    console.error("rankcheck agent의 sites.json을 먼저 확인한다.");
    process.exit(1);
  }
  const cfg = JSON.parse(readFileSync(SITES_JSON, "utf8"));
  for (const [key, s] of Object.entries(cfg.sites)) {
    if (key === alias || s.aliases?.includes(alias)) return { key, ...s };
  }
  const known = Object.entries(cfg.sites)
    .flatMap(([k, s]) => [k, ...(s.aliases ?? [])])
    .join(", ");
  console.error(`모르는 약칭: ${alias}`);
  console.error(`아는 것: ${known}`);
  process.exit(1);
}

function runScript(name, extraArgs = []) {
  const script = join(ROOT, "scripts", name);
  const base = argv.filter(a => !["--only", "--skip-naver"].includes(a));
  return new Promise((resolve, reject) => {
    const child = spawn("node", [script, ...base, ...extraArgs], { stdio: "inherit" });
    child.on("close", code => code === 0 ? resolve() : reject(new Error(`${name} 실패 (exit ${code})`)));
  });
}

function saveResult(site, results) {
  const dir = join(ROOT, "data", site.key);
  mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().slice(0, 10);
  const out = join(dir, `register-${stamp}.json`);
  const prev = existsSync(out) ? JSON.parse(readFileSync(out, "utf8")) : {};
  writeFileSync(out, JSON.stringify({ ...prev, ...results, updatedAt: new Date().toISOString() }, null, 2));
  console.log(`\n기록  ${out}`);
}

/* ------------------------------------------------------------------ 메인 */

async function main() {
  const alias = arg("site");
  if (!alias) {
    console.error("사용법: node scripts/register.mjs --site <약칭> [--dry-run] [--only <단계>] [--index-urls] [--index-limit <N>]");
    process.exit(1);
  }

  const site = siteConfig(alias);
  const env  = { ...loadEnv(), ...process.env };
  const dry  = flag("dry-run");
  const only = arg("only");                  // sitemap | google | bing | indexnow | naver
  const skipNaver = flag("skip-naver");
  const doIndex   = flag("index-urls");      // 개별 URL 색인 요청 여부
  const indexLimit = Number(arg("index-limit", "100"));

  console.log(`\n▶ autoindex — ${site.key} (${site.domain})`);
  if (dry) console.log("  ※ dry-run: API 호출 없이 미리보기만\n");

  const steps = only ? [only] : ["sitemap", "google", "bing", "indexnow", ...(skipNaver ? [] : ["naver"])];
  const results = {};

  for (const step of steps) {
    console.log(`\n── ${step.toUpperCase()} ──`);
    try {
      switch (step) {
        case "sitemap":
          await runScript("sitemap-gen.mjs");
          await runScript("rss-gen.mjs");
          results.sitemap = "done";
          break;

        case "google":
          await runScript("gsc-register.mjs", doIndex ? [`--index-limit`, String(indexLimit)] : []);
          results.google = "done";
          break;

        case "bing":
          await runScript("bing-register.mjs", doIndex ? [`--index-urls`, `--index-limit`, String(indexLimit)] : []);
          results.bing = "done";
          break;

        case "indexnow":
          await runScript("indexnow.mjs", [`--limit`, String(indexLimit)]);
          results.indexnow = "done";
          break;

        case "naver":
          await runScript("naver-guide.mjs");
          results.naver = "guide-shown";
          break;

        default:
          console.error(`모르는 단계: ${step}`);
      }
    } catch (e) {
      console.error(`  ✗ ${e.message}`);
      results[step] = `error: ${e.message}`;
    }
  }

  if (!dry) saveResult(site, results);

  console.log("\n완료 ✓\n");
  const done   = Object.entries(results).filter(([, v]) => v === "done" || v === "guide-shown");
  const failed = Object.entries(results).filter(([, v]) => v?.startsWith("error"));
  for (const [k] of done)   console.log(`  ✓ ${k}`);
  for (const [k, v] of failed) console.log(`  ✗ ${k}: ${v}`);
}

await main();
