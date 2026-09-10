#!/usr/bin/env node
/**
 * 구글 서치콘솔 API — "왜 색인이 안 되는가"를 구글에게 직접 묻는다.
 *
 * rankcheck의 `index` 명령은 SERP를 긁어서 "잡히나 안 잡히나"까지만 안다.
 * 이 스크립트는 URL 검사 API로 구글이 그 URL을 어떻게 처리했는지 사유를 받아온다.
 *
 *   Submitted and indexed              정상
 *   Crawled - currently not indexed    크롤링은 했고 색인을 거부했다 → 페이지 품질 문제
 *   Discovered - currently not indexed 크롤링조차 안 했다 → 크롤링 예산 문제
 *   Duplicate ...                      중복 판정 → 지역명만 바꾼 페이지가 여기 걸린다
 *
 * 이 셋 중 어느 것이 많은지에 따라 처방이 완전히 달라진다. 추측하지 말고 이걸로 확정한다.
 *
 * 준비 (한 번만) — docs/GSC_SETUP.md 참고
 *   1. Google Cloud 프로젝트에서 "Google Search Console API" 사용 설정
 *   2. 서비스 계정 생성 → JSON 키 발급
 *   3. 서치콘솔 속성 설정 > 사용자 및 권한 에 그 서비스 계정 이메일을 "전체" 권한으로 추가
 *   4. ~/dev/Agent/rankcheck/.env 에 경로를 적는다 (커밋하지 않는다)
 *        GOOGLE_SA_KEY_FILE=~/dev/Agent/autoindex/.secrets/gsc-sa.json
 *      autoindex와 같은 서비스 계정을 쓴다. 키를 복사해 두 곳에 두지 않는다.
 *
 * 명령
 *   node scripts/gsc.mjs sites                              # 연결 확인 + 접근 가능한 속성 목록
 *   node scripts/gsc.mjs inspect --site 이사팁스             # 색인 사유 진단 (기본 60개 층화 표본)
 *   node scripts/gsc.mjs inspect --site 이사팁스 --sample 200
 *   node scripts/gsc.mjs perf    --site 이사팁스             # 검색 성과 (일자별 + 상위 질의)
 *   node scripts/gsc.mjs perf    --site 이사팁스 --days 90
 *
 * 할당량 — URL 검사는 하루 2,000회, 분당 600회다. 넘기면 429가 온다.
 * 재시도로 밀어붙이지 않는다. 표본을 줄여서 다시 돈다.
 */

import { createSign } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SCOPE = "https://www.googleapis.com/auth/webmasters.readonly";

// 서치콘솔 API는 두 갈래다. 속성 목록과 검색 성과는 구버전 webmasters/v3 에만 있고,
// URL 검사만 v1 에 있다. v1 으로 통일하면 앞의 둘이 404로 조용히 죽는다.
const WMT = "https://www.googleapis.com/webmasters/v3";
const SC = "https://searchconsole.googleapis.com/v1";

const argv = process.argv.slice(2);
const cmd = argv[0];
const arg = (n, d = null) => { const i = argv.indexOf(`--${n}`); return i === -1 ? d : argv[i + 1]; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------------------------------------------------------------- 자격증명 */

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
  const env = { ...loadEnv(), ...process.env };
  const file = env.GOOGLE_SA_KEY_FILE;
  if (!file) {
    console.error("GOOGLE_SA_KEY_FILE 이 없다. rankcheck/.env 에 서비스 계정 JSON 경로를 적는다.");
    console.error("설정 절차는 docs/GSC_SETUP.md 를 본다.");
    process.exit(1);
  }
  const path = file.replace(/^~/, process.env.HOME);
  if (!existsSync(path)) {
    console.error(`서비스 계정 키 파일이 없다: ${path}`);
    process.exit(1);
  }
  const sa = JSON.parse(readFileSync(path, "utf8"));
  if (!sa.client_email || !sa.private_key) {
    console.error("서비스 계정 JSON 형식이 아니다 (client_email / private_key 없음).");
    process.exit(1);
  }
  return sa;
}

const b64url = (v) =>
  Buffer.from(v).toString("base64").replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");

/** 서비스 계정 JWT로 액세스 토큰을 받는다. 외부 패키지를 쓰지 않는다. */
async function accessToken(sa) {
  const now = Math.floor(Date.now() / 1000);
  const head = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = b64url(JSON.stringify({
    iss: sa.client_email,
    scope: SCOPE,
    aud: "https://oauth2.googleapis.com/token",
    exp: now + 3600,
    iat: now,
  }));
  const signer = createSign("RSA-SHA256");
  signer.update(`${head}.${claim}`);
  const assertion = `${head}.${claim}.${b64url(signer.sign(sa.private_key))}`;

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    console.error(`토큰 발급 실패 ${res.status} — ${body.error_description ?? body.error ?? "사유 불명"}`);
    if (res.status === 400) console.error("키 파일이 손상됐거나 서비스 계정이 삭제됐을 수 있다.");
    process.exit(1);
  }
  return body.access_token;
}

async function api(token, url, init = {}) {
  const res = await fetch(url, {
    ...init,
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json", ...init.headers },
  });
  const body = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, body };
}

/* ------------------------------------------------------------------ 사이트 */

function siteConfig(alias) {
  const cfg = JSON.parse(readFileSync(join(ROOT, "sites.json"), "utf8"));
  for (const [key, s] of Object.entries(cfg.sites)) {
    if (key === alias || s.aliases?.includes(alias)) return { key, ...s };
  }
  console.error(`모르는 약칭이다: ${alias}`);
  console.error(`아는 것: ${Object.values(cfg.sites).flatMap((s) => s.aliases).join(", ")}`);
  process.exit(1);
}

/** 서치콘솔 속성은 sc-domain: 형태와 https:// 형태 둘 다 있다. 실제 등록된 쪽을 고른다. */
async function resolveProperty(token, domain) {
  const { ok, status, body } = await api(token, `${WMT}/sites`);
  if (!ok) {
    console.error(`속성 목록을 못 받았다 (${status}).`);
    if (status === 403) console.error("서비스 계정이 서치콘솔 속성에 추가되지 않았다. 설정 3단계를 확인한다.");
    process.exit(1);
  }
  const entries = body.siteEntry ?? [];
  const root = domain.split(".").slice(-2).join(".");
  const candidates = [
    `sc-domain:${domain}`,
    `https://${domain}/`,
    `http://${domain}/`,
    `sc-domain:${root}`,
  ];
  for (const c of candidates) {
    const hit = entries.find((e) => e.siteUrl === c);
    if (hit) return hit.siteUrl;
  }
  console.error(`서치콘솔에서 ${domain} 속성을 못 찾았다.`);
  console.error(`접근 가능한 속성: ${entries.map((e) => e.siteUrl).join(", ") || "(없음)"}`);
  process.exit(1);
}

/* ---------------------------------------------------------------- 사이트맵 */

async function sitemapUrls(domain) {
  const res = await fetch(`https://${domain}/sitemap.xml`, {
    headers: { "user-agent": "Mozilla/5.0 (compatible; rankcheck/1.0)" },
  });
  if (!res.ok) {
    console.error(`사이트맵을 못 읽었다: https://${domain}/sitemap.xml (${res.status})`);
    process.exit(1);
  }
  const xml = await res.text();
  const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].trim());

  // 사이트맵 인덱스면 한 겹 더 들어간다
  if (urls.length && urls.every((u) => u.includes("sitemap"))) {
    const all = [];
    for (const child of urls) {
      const r = await fetch(child);
      if (!r.ok) continue;
      const t = await r.text();
      all.push(...[...t.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].trim()));
      await sleep(200);
    }
    return all;
  }
  return urls;
}

/**
 * URL을 유형별로 묶는다. 지역명만 바꾼 페이지 무리가 한 그룹으로 모여야
 * "어느 유형이 색인에서 탈락하는가"가 보인다.
 */
function groupOf(url) {
  let path;
  try { path = new URL(url).pathname; } catch { return "기타"; }
  const seg = path.split("/").filter(Boolean);
  if (!seg.length) return "홈";
  if (seg.length === 1) return `/${seg[0]}`;
  const head = seg[0];
  // 카테고리 허브는 쪼개지 않는다. 허브가 색인되는지는 그 자체로 중요한 신호다.
  if (head === "category") return "/category/*";
  const slug = seg.slice(1).join("/");
  // slug 첫 토큰이 대량 생성 무리를 가른다 (repair-*, incheon-*, regional-* 등).
  // 두 토큰까지 쓰면 incheon-bupyeong / incheon-michuhol 처럼 같은 유형이 흩어져
  // 그룹이 80개를 넘고 큰 무리가 과소 표집된다. 이사팁스 실측으로 확인했다.
  const tokens = slug.split("-").filter((t) => /^[a-z]+$/.test(t));
  const prefix = tokens.slice(0, 1).join("-");
  return prefix ? `/${head}/${prefix}-*` : `/${head}/*`;
}

/**
 * 그룹별로 뽑되 크기에 비례해서 뽑는다.
 *
 * 균등 배분하면 186개짜리 무리와 1개짜리 글이 같은 표본 수를 받아,
 * 정작 알고 싶은 대량 생성 페이지의 상태를 2~3건으로 판정하게 된다.
 * 그래서 모든 그룹에 최소치를 보장한 뒤 남는 몫을 크기 비례로 나눈다.
 */
function stratifiedSample(urls, total) {
  const groups = new Map();
  for (const u of urls) {
    const g = groupOf(u);
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push(u);
  }
  // 1~2개짜리 잔챙이는 한 덩어리로 묶는다. 이 덩어리가 손으로 쓴 글들이라 대조군이 된다.
  const merged = new Map();
  for (const [g, list] of groups) {
    const key = list.length >= 3 ? g : "기타(소수)";
    if (!merged.has(key)) merged.set(key, []);
    merged.get(key).push(...list);
  }

  const keys = [...merged.keys()];
  const MIN = 3;
  const quotas = new Map();
  let remaining = total;

  // 1단계 — 최소 보장
  for (const k of keys) {
    const n = Math.min(MIN, merged.get(k).length);
    quotas.set(k, n);
    remaining -= n;
  }
  // 2단계 — 남은 몫을 크기 비례로
  if (remaining > 0) {
    const pool = keys.map((k) => ({ k, left: merged.get(k).length - quotas.get(k) }))
                     .filter((x) => x.left > 0);
    const poolTotal = pool.reduce((a, b) => a + b.left, 0);
    let handed = 0;
    for (const { k, left } of pool) {
      const extra = Math.min(left, Math.floor((left / poolTotal) * remaining));
      quotas.set(k, quotas.get(k) + extra);
      handed += extra;
    }
    // 내림 때문에 남은 자투리는 큰 그룹부터 하나씩 채운다
    let slack = remaining - handed;
    for (const { k } of [...pool].sort((a, b) => b.left - a.left)) {
      if (slack <= 0) break;
      if (quotas.get(k) < merged.get(k).length) { quotas.set(k, quotas.get(k) + 1); slack--; }
    }
  }

  const picked = [];
  for (const k of keys) {
    const list = merged.get(k);
    const want = quotas.get(k);
    const step = Math.max(1, Math.floor(list.length / want));
    for (let i = 0, taken = 0; i < list.length && taken < want; i += step, taken++) {
      picked.push({ url: list[i], group: k });
    }
  }
  return { picked: picked.slice(0, total), groupSizes: merged };
}

/* ------------------------------------------------------------------ 명령들 */

async function cmdSites() {
  const token = await accessToken(serviceAccount());
  const { ok, status, body } = await api(token, `${WMT}/sites`);
  if (!ok) {
    console.error(`실패 ${status} — ${body.error?.message ?? ""}`);
    if (status === 403) console.error("\n서비스 계정을 서치콘솔 속성의 사용자로 추가했는지 확인한다.");
    process.exit(1);
  }
  const entries = body.siteEntry ?? [];
  if (!entries.length) {
    console.log("연결은 됐는데 접근 가능한 속성이 없다.");
    console.log("서치콘솔 > 설정 > 사용자 및 권한 에서 아래 이메일을 '전체' 권한으로 추가한다:");
    console.log(`  ${serviceAccount().client_email}`);
    return;
  }
  console.log("접근 가능한 서치콘솔 속성\n");
  for (const e of entries) console.log(`  ${e.permissionLevel.padEnd(18)} ${e.siteUrl}`);
}

async function cmdInspect() {
  const alias = arg("site");
  if (!alias) { console.error("--site <약칭>"); process.exit(1); }
  const sample = Number(arg("sample", "60"));
  const site = siteConfig(alias);

  const token = await accessToken(serviceAccount());
  const property = await resolveProperty(token, site.domain);
  console.log(`속성  ${property}`);

  const urls = await sitemapUrls(site.domain);
  console.log(`사이트맵  ${urls.length}개`);

  const { picked, groupSizes } = stratifiedSample(urls, sample);
  console.log(`표본  ${picked.length}개 (유형 ${groupSizes.size}종에서 고르게)\n`);

  const rows = [];
  let quota = false;
  for (const [i, item] of picked.entries()) {
    const { ok, status, body } = await api(
      token,
      `${SC}/urlInspection/index:inspect`,
      { method: "POST", body: JSON.stringify({ inspectionUrl: item.url, siteUrl: property, languageCode: "ko" }) },
    );
    if (status === 429) { quota = true; console.error("\n할당량(429)에 걸렸다. 여기까지만 집계한다."); break; }
    if (!ok) {
      rows.push({ ...item, state: `오류 ${status}`, verdict: "-", robots: "-" });
    } else {
      const r = body.inspectionResult?.indexStatusResult ?? {};
      rows.push({
        ...item,
        state: r.coverageState ?? "알 수 없음",
        verdict: r.verdict ?? "-",
        robots: r.robotsTxtState ?? "-",
      });
    }
    process.stderr.write(`\r  검사 ${i + 1}/${picked.length}`);
    await sleep(120); // 분당 600회 제한
  }
  process.stderr.write("\r" + " ".repeat(40) + "\r");

  // 사유별 집계
  const byState = new Map();
  for (const r of rows) byState.set(r.state, (byState.get(r.state) ?? 0) + 1);
  console.log("색인 사유별 집계\n");
  for (const [state, n] of [...byState].sort((a, b) => b[1] - a[1])) {
    const pct = ((n / rows.length) * 100).toFixed(0);
    console.log(`  ${String(n).padStart(4)}  ${pct.padStart(3)}%  ${state}`);
  }

  // 유형 × 사유 교차표 — 어느 유형이 탈락하는지가 여기서 드러난다
  console.log("\n유형별 (표본 기준)\n");
  const groups = [...new Set(rows.map((r) => r.group))];
  for (const g of groups) {
    const list = rows.filter((r) => r.group === g);
    const indexed = list.filter((r) => /indexed/i.test(r.state) && !/not indexed/i.test(r.state)).length;
    const total = groupSizes.get(g)?.length ?? 0;
    const states = [...new Set(list.map((r) => r.state))].slice(0, 2).join(" / ");
    console.log(`  ${g.padEnd(30)} 전체 ${String(total).padStart(4)}  표본 ${String(list.length).padStart(3)}  색인 ${indexed}  ${states}`);
  }

  const dir = join(ROOT, "data", site.key);
  mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().slice(0, 10);
  const out = join(dir, `${stamp}-gsc.json`);
  writeFileSync(out, JSON.stringify({
    checkedAt: new Date().toISOString(),
    property, sitemapTotal: urls.length, sampled: rows.length, quotaHit: quota, rows,
  }, null, 2));
  console.log(`\n기록  ${out}`);
  console.log(`
읽는 법
  Crawled - currently not indexed 가 많다  → 페이지 품질 판정이다. 글을 더 쓰지 말고 합치거나 줄인다.
  Discovered - currently not indexed 가 많다 → 크롤링 예산이다. 내부링크와 사이트맵 우선순위를 손본다.
  Duplicate 계열이 많다                    → 중복 판정이다. 지역명만 바꾼 페이지가 여기 걸린다.`);
}

async function cmdPerf() {
  const alias = arg("site");
  if (!alias) { console.error("--site <약칭>"); process.exit(1); }
  const days = Number(arg("days", "28"));
  const site = siteConfig(alias);
  const token = await accessToken(serviceAccount());
  const property = await resolveProperty(token, site.domain);

  const end = new Date();
  const start = new Date(end.getTime() - days * 86400000);
  const iso = (d) => d.toISOString().slice(0, 10);

  const query = (body) => api(
    token,
    `${WMT}/sites/${encodeURIComponent(property)}/searchAnalytics/query`,
    { method: "POST", body: JSON.stringify({ startDate: iso(start), endDate: iso(end), ...body }) },
  );

  console.log(`속성  ${property}`);
  console.log(`기간  ${iso(start)} ~ ${iso(end)}`);
  // 서치콘솔은 집계가 2~3일 밀린다. 오늘·어제가 0인 것은 유입이 없다는 뜻이 아니다.
  console.log(`주의  최근 2~3일은 아직 집계 전이다. 마지막 날짜까지만 실측으로 읽는다.\n`);

  const daily = await query({ dimensions: ["date"], rowLimit: 500 });
  if (!daily.ok) { console.error(`실패 ${daily.status} — ${daily.body.error?.message ?? ""}`); process.exit(1); }
  const drows = daily.body.rows ?? [];

  if (!drows.length) {
    console.log("이 기간 구글 검색 노출이 0건이다.");
    console.log("순위가 밀린 게 아니라 색인이 안 됐다는 뜻이다. inspect 로 사유를 본다.");
    return;
  }

  const sum = (k) => drows.reduce((a, r) => a + r[k], 0);
  console.log(`합계  클릭 ${sum("clicks")}  노출 ${sum("impressions")}  (데이터가 잡힌 날 ${drows.length}/${days}일)\n`);

  console.log("일자별\n");
  console.log("  날짜         클릭   노출   CTR    평균순위");
  for (const r of drows) {
    console.log(`  ${r.keys[0]}  ${String(r.clicks).padStart(4)}  ${String(r.impressions).padStart(5)}  ${(r.ctr * 100).toFixed(1).padStart(5)}%  ${r.position.toFixed(1).padStart(7)}`);
  }

  // 앞뒤 절반을 갈라 비교한다. "늘었나"는 합계가 아니라 이 비교로 답한다.
  if (drows.length >= 4) {
    const half = Math.floor(drows.length / 2);
    const agg = (list) => list.reduce((a, r) => a + r.impressions, 0);
    const older = agg(drows.slice(0, half));
    const newer = agg(drows.slice(-half));
    const delta = older === 0 ? (newer > 0 ? "+∞" : "0") : `${(((newer - older) / older) * 100).toFixed(0)}%`;
    console.log(`\n추이  전반 ${half}일 노출 ${older} → 후반 ${half}일 노출 ${newer}  (${delta})`);
  }

  const q = await query({ dimensions: ["query"], rowLimit: 50 });
  const qrows = q.ok ? (q.body.rows ?? []) : [];
  if (qrows.length) {
    console.log("\n상위 질의\n");
    console.log("  노출   클릭   평균순위  질의");
    for (const r of qrows.slice(0, 30)) {
      console.log(`  ${String(r.impressions).padStart(5)}  ${String(r.clicks).padStart(4)}   ${r.position.toFixed(1).padStart(6)}  ${r.keys[0]}`);
    }
  } else {
    console.log("\n질의별로는 잡히는 게 없다. 노출이 익명화 임계 아래라는 뜻이다.");
  }
}

const commands = { sites: cmdSites, inspect: cmdInspect, perf: cmdPerf };
if (!commands[cmd]) {
  console.error("X");
  process.exit(1);
}
await commands[cmd]();
