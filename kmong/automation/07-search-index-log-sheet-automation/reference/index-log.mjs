#!/usr/bin/env node
/**
 * 검색 색인 기록 — 구글 서치콘솔·네이버 검색광고 API 결과를 구글시트에 매일 쌓는다.
 *
 * 판매자 저장소의 rankcheck(gsc.mjs)·goldkey(searchad-lib.mjs)·autoindex(indexnow.mjs)에서
 * 쓰는 호출 방식을 구매자 납품용으로 한 파일에 모은 예시다. 외부 패키지를 쓰지 않는다(Node 22 내장 fetch·crypto만).
 *
 * 하는 일 (매일 03:00 KST, GitHub Actions)
 *   1. 사이트별 검색 성과 1일치(노출·클릭·CTR·평균 순위)를 서치콘솔에서 받는다.
 *      서치콘솔은 집계가 2~3일 밀리므로 '오늘-3일' 하루를 기록한다.
 *   2. 사이트맵을 읽어 새로 생긴 URL을 먼저, 그다음 가장 오래 확인 안 한 URL 순으로
 *      하루 inspectPerDay개씩 URL 검사 API로 색인 상태를 묻는다.
 *   3. 결과를 시트의 사이트별 탭에 한 줄 추가한다. 미색인 URL은 '미색인' 탭에 상태가 바뀔 때만 적는다.
 *   4. 월요일이면 '주간요약' 탭에 전주 대비 증감을 적는다.
 *   5. 매월 1일이면 '검색량' 탭에 키워드 월간 검색량을 적는다(네이버 키가 있을 때만).
 *   6. 오늘 처음 발견한 미색인 URL이 있으면 data/alert.md를 만든다. 워크플로가 이것을 이슈로 올린다.
 *
 * 하지 않는 일
 *   검색결과 화면을 긁지 않는다(스크래핑 없음). 구글 Indexing API를 쓰지 않는다.
 *   서치콘솔에 쓰기 요청은 sitemaps.submit 하나뿐이며 submitSitemap:true 인 사이트만 해당한다.
 *
 * 환경변수 (GitHub 저장소 Settings > Secrets and variables > Actions 에 구매자가 넣는다)
 *   GOOGLE_SA_JSON        서비스 계정 JSON 파일 내용 전체 (필수)
 *   SHEET_ID              기록할 구글시트 ID. 시트를 서비스 계정 이메일에 '편집자'로 공유해 둔다 (필수)
 *   NAVER_AD_API_KEY      네이버 검색광고 API (선택, 검색량 기록용)
 *   NAVER_AD_SECRET_KEY
 *   NAVER_AD_CUSTOMER_ID
 *   INDEXNOW_KEY          IndexNow 키 (선택, indexnow:true 인 사이트만)
 *
 * 명령
 *   node index-log.mjs              # 평소 실행. 요일·날짜를 보고 주간·월간 작업을 알아서 붙인다
 *   node index-log.mjs --weekly     # 주간요약을 지금 강제로
 *   node index-log.mjs --volume     # 검색량 기록을 지금 강제로
 *   node index-log.mjs --dry-run    # 시트에 쓰지 않고 화면에만 출력
 *
 * 패키지별 켜고 끄기 (sites.json 최상위)
 *   "weekly": false   주간요약 탭을 만들지 않는다 (STANDARD)
 *   "alert": false    새 미색인 알림 파일을 만들지 않는다 (STANDARD)
 *
 * 첫 실행
 *   상태 파일이 없는 사이트는 첫날 사이트맵의 URL 전부를 '기준선'으로 적는다.
 *   기준선 URL은 알림·주간 '새 미색인'·IndexNow 대상에서 빠진다. 다음 날부터 사이트맵에 새로 생긴 URL만 '새 URL'이다.
 */

import { createSign, createHmac } from "node:crypto";
import { readFileSync, writeFileSync, existsSync, mkdirSync, rmSync } from "node:fs";

const argv = process.argv.slice(2);
const flag = (n) => argv.includes(`--${n}`);
const DRY = flag("dry-run");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const CONFIG = JSON.parse(readFileSync("sites.json", "utf8"));
const SITES = CONFIG.sites;
const WEEKLY_ON = CONFIG.weekly !== false;
const ALERT_ON = CONFIG.alert !== false;
const STATE_FILE = "data/state.json";
const ALERT_FILE = "data/alert.md";

// 서치콘솔 API는 두 갈래다. 속성 목록·검색 성과·사이트맵은 webmasters/v3, URL 검사만 v1.
const WMT = "https://www.googleapis.com/webmasters/v3";
const SC = "https://searchconsole.googleapis.com/v1";
const SHEETS = "https://sheets.googleapis.com/v4/spreadsheets";

/* ------------------------------------------------------------ 날짜 (KST 기준) */

const kstNow = new Date(Date.now() + 9 * 3600_000);
const iso = (d) => d.toISOString().slice(0, 10);
const daysAgo = (n, from = kstNow) => new Date(from.getTime() - n * 86400_000);
const TODAY = iso(kstNow);
const DATA_DATE = iso(daysAgo(3)); // 서치콘솔 집계 지연 3일
const IS_MONDAY = kstNow.getUTCDay() === 1;
const IS_FIRST = kstNow.getUTCDate() === 1;

/* ---------------------------------------------------------------- 상태 파일 */
// URL별 마지막 색인 상태를 저장소에 커밋해 둔다. 다음 날 '새 URL'과 '상태 변화'를 가려내는 기준이다.

function loadState() {
  if (!existsSync(STATE_FILE)) return { sites: {} };
  return JSON.parse(readFileSync(STATE_FILE, "utf8"));
}
function saveState(state) {
  mkdirSync("data", { recursive: true });
  writeFileSync(STATE_FILE, JSON.stringify(state, null, 1));
}

/* -------------------------------------------------------- 구글 액세스 토큰 */

const b64url = (v) =>
  Buffer.from(v).toString("base64").replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");

async function googleToken() {
  if (!process.env.GOOGLE_SA_JSON) throw new Error("GOOGLE_SA_JSON 시크릿이 없습니다.");
  const sa = JSON.parse(process.env.GOOGLE_SA_JSON);
  // 사이트맵 제출을 켠 사이트가 있을 때만 서치콘솔 쓰기 권한을 요청한다. 없으면 읽기 전용.
  const needWrite = SITES.some((s) => s.submitSitemap);
  const scope = [
    needWrite ? "https://www.googleapis.com/auth/webmasters" : "https://www.googleapis.com/auth/webmasters.readonly",
    "https://www.googleapis.com/auth/spreadsheets",
  ].join(" ");
  const now = Math.floor(Date.now() / 1000);
  const head = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = b64url(JSON.stringify({
    iss: sa.client_email, scope, aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600,
  }));
  const signer = createSign("RSA-SHA256");
  signer.update(`${head}.${claim}`);
  const assertion = `${head}.${claim}.${b64url(signer.sign(sa.private_key))}`;
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`토큰 발급 실패 ${res.status} ${body.error ?? ""}`);
  return body.access_token;
}

let TOKEN = "";
async function gapi(url, init = {}) {
  const res = await fetch(url, {
    ...init,
    headers: { authorization: `Bearer ${TOKEN}`, "content-type": "application/json", ...init.headers },
  });
  const body = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, body };
}

/* --------------------------------------------------------------- 서치콘솔 */

async function searchTotals(property, start, end, dimensions = [], rowLimit = 1) {
  const { ok, status, body } = await gapi(
    `${WMT}/sites/${encodeURIComponent(property)}/searchAnalytics/query`,
    { method: "POST", body: JSON.stringify({ startDate: start, endDate: end, dimensions, rowLimit }) },
  );
  if (!ok) throw new Error(`검색 성과 조회 실패 ${status} (${property})`);
  return body.rows ?? [];
}

async function inspectUrl(property, url) {
  const { ok, status, body } = await gapi(`${SC}/urlInspection/index:inspect`, {
    method: "POST",
    body: JSON.stringify({ inspectionUrl: url, siteUrl: property, languageCode: "ko" }),
  });
  if (status === 429) return { quota: true };
  if (!ok) return { error: status };
  const r = body.inspectionResult?.indexStatusResult ?? {};
  return { state: r.coverageState ?? "알 수 없음", verdict: r.verdict ?? "-", lastCrawl: r.lastCrawlTime ?? "" };
}

async function sitemapUrls(sitemap) {
  const read = async (u) => {
    const res = await fetch(u, { headers: { "user-agent": "index-log/1.0" } });
    if (!res.ok) throw new Error(`사이트맵을 못 읽었습니다 ${u} (${res.status})`);
    const xml = await res.text();
    const locs = [...xml.matchAll(/<loc>\s*(?:<!\[CDATA\[)?([^<\]]+?)(?:\]\]>)?\s*<\/loc>/g)].map((m) => m[1].trim().replaceAll("&amp;", "&"));
    return { isIndex: /<sitemapindex[\s>]/i.test(xml), locs };
  };
  const top = await read(sitemap);
  if (!top.isIndex) return [...new Set(top.locs)];
  // 사이트맵 인덱스면 한 겹 더 들어간다
  const all = [];
  for (const child of top.locs) { all.push(...(await read(child)).locs); await sleep(200); }
  return [...new Set(all)];
}

/* -------------------------------------------------------------- 구글시트 */

const HEADERS = {
  site: ["기록일", "집계일", "노출", "클릭", "CTR(%)", "평균순위", "사이트맵 URL", "상태 확인된 URL", "색인됨", "미색인", "오늘 검사", "오늘 새 URL"],
  미색인: ["기록일", "사이트", "URL", "상태", "마지막 크롤링", "처음 발견"],
  주간요약: ["기준주(끝)", "사이트", "노출", "전주 노출", "증감(%)", "클릭", "전주 클릭", "평균순위", "전주 평균순위", "지난 7일 새 미색인", "노출 줄어든 질의 3개"],
  검색량: ["월", "사이트", "키워드", "PC", "모바일", "합계", "경쟁도"],
};

async function ensureTabs(names) {
  const { body } = await gapi(`${SHEETS}/${process.env.SHEET_ID}?fields=sheets.properties.title`);
  const have = new Set((body.sheets ?? []).map((s) => s.properties.title));
  const missing = names.filter((n) => !have.has(n));
  if (!missing.length) return;
  await gapi(`${SHEETS}/${process.env.SHEET_ID}:batchUpdate`, {
    method: "POST",
    body: JSON.stringify({ requests: missing.map((title) => ({ addSheet: { properties: { title } } })) }),
  });
  // 새로 만든 탭에는 머리글 한 줄을 넣는다
  for (const t of missing) await append(t, [HEADERS[t] ?? HEADERS.site]);
}

async function append(tab, rows) {
  if (!rows.length) return;
  if (DRY) { console.log(`[dry-run] ${tab}`, rows); return; }
  const range = encodeURIComponent(`'${tab}'!A1`);
  const { ok, status, body } = await gapi(
    `${SHEETS}/${process.env.SHEET_ID}/values/${range}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
    { method: "POST", body: JSON.stringify({ values: rows }) },
  );
  if (!ok) throw new Error(`시트 기록 실패 ${status} ${body.error?.message ?? ""} — 시트를 서비스 계정에 편집자로 공유했는지 확인`);
}

/* ------------------------------------------------------- 사이트 1개 일일 기록 */

async function dailySite(site, state, alerts) {
  const seeding = !state.sites[site.key];
  const st = (state.sites[site.key] ??= { urls: {} });

  // 1) 검색 성과 1일치
  const [t] = await searchTotals(site.property, DATA_DATE, DATA_DATE);
  const perf = t ?? { impressions: 0, clicks: 0, ctr: 0, position: 0 };

  // 2) 사이트맵 → 검사 순서 정하기
  const urls = await sitemapUrls(site.sitemap);
  const fresh = urls.filter((u) => !st.urls[u]);
  for (const u of fresh) st.urls[u] = { firstSeen: TODAY, checked: "", state: "", verdict: "", ...(seeding && { seed: true }) };
  // 첫날은 기존 URL 전부가 fresh로 잡히므로 '새 URL'로 세지 않는다
  const newUrls = seeding ? [] : fresh;
  if (seeding) console.log(`  ${site.key}: 첫 실행, URL ${urls.length}개를 기준선으로 저장`);
  const queue = [
    ...fresh,
    ...urls.filter((u) => !fresh.includes(u)).sort((a, b) => (st.urls[a].checked || "").localeCompare(st.urls[b].checked || "")),
  ].slice(0, site.inspectPerDay ?? 40);

  // 3) URL 검사. 하루 2,000회·분당 600회 한도라 120ms 간격, 429면 그 자리에서 멈춘다(재시도로 밀어붙이지 않는다)
  const changedRows = [];
  let inspected = 0, errors = 0;
  for (const u of queue) {
    const r = await inspectUrl(site.property, u);
    if (r.quota) { console.error(`  ${site.key}: 할당량 429, 여기까지만 기록`); break; }
    // 403·500 같은 오류는 색인 상태가 아니다. 상태를 덮어쓰지 않고 다음 날 다시 묻는다
    if (r.error) { errors++; console.error(`  ${site.key}: URL 검사 오류 ${r.error} ${u}`); await sleep(120); continue; }
    const prev = st.urls[u];
    const changed = prev.state !== r.state; // 'Discovered'→'Crawled'처럼 같은 미색인 안에서 바뀐 것도 적는다
    Object.assign(prev, { checked: TODAY, state: r.state, verdict: r.verdict });
    inspected++;
    if (r.verdict !== "PASS" && changed) {
      changedRows.push([TODAY, site.key, u, r.state, r.lastCrawl, prev.firstSeen]);
      if (!prev.seed && prev.firstSeen >= iso(daysAgo(14))) alerts.push(`- ${site.key} ${u} — ${r.state}`);
    }
    await sleep(120);
  }
  if (errors && !inspected) throw new Error(`URL 검사 ${errors}건 모두 실패 — 서치콘솔 '전체' 권한 확인 (${site.property})`);

  // 사이트맵에서 빠진 URL은 상태 파일에서도 지운다
  const live = new Set(urls);
  for (const u of Object.keys(st.urls)) if (!live.has(u)) delete st.urls[u];

  const known = Object.values(st.urls).filter((x) => x.verdict);
  const indexed = known.filter((x) => x.verdict === "PASS").length;

  await append(site.key, [[
    TODAY, DATA_DATE, perf.impressions, perf.clicks, +(perf.ctr * 100).toFixed(2), +perf.position.toFixed(1),
    urls.length, known.length, indexed, known.length - indexed, inspected, newUrls.length,
  ]]);
  await append("미색인", changedRows);

  // PREMIUM: 새 URL을 IndexNow로 알리고 사이트맵을 서치콘솔에 다시 제출한다
  if (site.indexnow && process.env.INDEXNOW_KEY && newUrls.length && !DRY) {
    const host = new URL(site.sitemap).host;
    const res = await fetch("https://api.indexnow.org/indexnow", {
      method: "POST",
      headers: { "content-type": "application/json; charset=utf-8" },
      body: JSON.stringify({
        host, key: process.env.INDEXNOW_KEY,
        keyLocation: `https://${host}/${process.env.INDEXNOW_KEY}.txt`, urlList: newUrls.slice(0, 10000),
      }),
    });
    // 403은 키 파일이 사이트 루트에 없다는 뜻이다. 성공으로 적지 않는다.
    console.log(`  ${site.key}: IndexNow ${newUrls.length}건 → ${res.status}${res.status === 403 ? " (키 파일 확인)" : ""}`);
  }
  if (site.submitSitemap && newUrls.length && !DRY) {
    const r = await gapi(
      `${WMT}/sites/${encodeURIComponent(site.property)}/sitemaps/${encodeURIComponent(site.sitemap)}`,
      { method: "PUT" },
    );
    console.log(`  ${site.key}: 사이트맵 제출 → ${r.status}`);
  }

  console.log(`  ${site.key}: 노출 ${perf.impressions} 클릭 ${perf.clicks} · 색인 ${indexed}/${known.length} · 검사 ${inspected} · 새 URL ${newUrls.length}`);
}

/* ---------------------------------------------------------------- 주간요약 */

async function weekly(state) {
  const end = DATA_DATE;
  const start = iso(daysAgo(6, new Date(end)));
  const pEnd = iso(daysAgo(7, new Date(end)));
  const pStart = iso(daysAgo(13, new Date(end)));
  const rows = [];
  for (const site of SITES) {
    const [cur = { impressions: 0, clicks: 0, position: 0 }] = await searchTotals(site.property, start, end);
    const [prev = { impressions: 0, clicks: 0, position: 0 }] = await searchTotals(site.property, pStart, pEnd);
    const pct = prev.impressions ? +(((cur.impressions - prev.impressions) / prev.impressions) * 100).toFixed(1) : "";

    // 질의별로 전주와 비교해 노출이 가장 많이 줄어든 3개
    const q1 = await searchTotals(site.property, start, end, ["query"], 500);
    const q0 = await searchTotals(site.property, pStart, pEnd, ["query"], 500);
    const now = new Map(q1.map((r) => [r.keys[0], r.impressions]));
    const drops = q0
      .map((r) => ({ q: r.keys[0], d: (now.get(r.keys[0]) ?? 0) - r.impressions }))
      .filter((x) => x.d < 0).sort((a, b) => a.d - b.d).slice(0, 3)
      .map((x) => `${x.q}(${x.d})`).join(", ");

    const week = iso(daysAgo(7));
    const newNotIndexed = Object.values(state.sites[site.key]?.urls ?? {})
      .filter((x) => !x.seed && x.firstSeen >= week && x.verdict && x.verdict !== "PASS").length;

    rows.push([end, site.key, cur.impressions, prev.impressions, pct, cur.clicks, prev.clicks,
      +cur.position.toFixed(1), +prev.position.toFixed(1), newNotIndexed, drops]);
  }
  await append("주간요약", rows);
  console.log(`주간요약 ${rows.length}행 (${start} ~ ${end})`);
}

/* -------------------------------------------------- 월간 검색량 (네이버, 선택) */

async function volume() {
  const c = {
    apiKey: process.env.NAVER_AD_API_KEY, secret: process.env.NAVER_AD_SECRET_KEY, customer: process.env.NAVER_AD_CUSTOMER_ID,
  };
  if (!c.apiKey || !c.secret || !c.customer) { console.log("네이버 검색광고 키가 없어 검색량 기록을 건너뜁니다."); return; }
  const num = (v) => (typeof v === "number" ? v : Number(String(v).replace(/[^0-9]/g, "")) || 0); // "< 10" 같은 값 처리
  const month = TODAY.slice(0, 7);
  const rows = [];
  for (const site of SITES) {
    const file = `keywords/${site.key}.txt`;
    if (!existsSync(file)) continue;
    const kws = readFileSync(file, "utf8").split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#")).slice(0, 100);
    // 키워드도구는 힌트를 한 번에 5개까지 받는다
    for (let i = 0; i < kws.length; i += 5) {
      const batch = kws.slice(i, i + 5);
      const path = "/keywordstool";
      const ts = Date.now().toString();
      const sig = createHmac("sha256", c.secret).update(`${ts}.GET.${path}`).digest("base64");
      const qs = new URLSearchParams({ hintKeywords: batch.map((k) => k.replace(/\s/g, "")).join(","), showDetail: "1" });
      const res = await fetch(`https://api.searchad.naver.com${path}?${qs}`, {
        headers: { "X-Timestamp": ts, "X-API-KEY": c.apiKey, "X-Customer": String(c.customer), "X-Signature": sig },
      });
      if (!res.ok) { console.error(`  검색량 조회 실패 ${res.status}. 남은 키워드는 다음 달로 넘깁니다.`); break; }
      const list = (await res.json()).keywordList ?? [];
      // 연관 키워드가 함께 오므로 요청한 키워드(공백 제거 기준)만 남긴다
      for (const k of batch) {
        const hit = list.find((x) => x.relKeyword === k.replace(/\s/g, ""));
        const pc = num(hit?.monthlyPcQcCnt), mo = num(hit?.monthlyMobileQcCnt);
        rows.push([month, site.key, k, pc, mo, pc + mo, hit?.compIdx ?? "결과 없음"]);
      }
      await sleep(1000);
    }
  }
  await append("검색량", rows);
  console.log(`검색량 ${rows.length}행 (${month})`);
}

/* ------------------------------------------------------------------- 실행 */

async function main() {
  if (!process.env.SHEET_ID) throw new Error("SHEET_ID 시크릿이 없습니다.");
  TOKEN = await googleToken();
  const doWeekly = (WEEKLY_ON && IS_MONDAY) || flag("weekly");
  const doVolume = IS_FIRST || flag("volume");

  const tabs = [...SITES.map((s) => s.key), "미색인"];
  if (doWeekly) tabs.push("주간요약");
  if (doVolume) tabs.push("검색량");
  if (!DRY) await ensureTabs(tabs);

  const state = loadState();
  const alerts = [];
  let failed = 0;
  console.log(`기록일 ${TODAY} · 성과 집계일 ${DATA_DATE}`);
  for (const site of SITES) {
    // 한 사이트가 실패해도 나머지는 기록한다. 실패는 마지막에 종료 코드로 알린다.
    try { await dailySite(site, state, alerts); }
    catch (e) { failed++; console.error(`  ${site.key}: ${e.message}`); }
  }
  saveState(state);

  // 주간·월간 작업이 실패해도 그날 알림은 남긴다
  if (doWeekly) { try { await weekly(state); } catch (e) { failed++; console.error(`  주간요약: ${e.message}`); } }
  if (doVolume) { try { await volume(); } catch (e) { failed++; console.error(`  검색량: ${e.message}`); } }

  rmSync(ALERT_FILE, { force: true });
  if (ALERT_ON && alerts.length && !DRY) {
    writeFileSync(ALERT_FILE, `${TODAY} 새로 발견한 미색인 URL ${alerts.length}건\n\n${alerts.join("\n")}\n`);
    console.log(`미색인 알림 ${alerts.length}건 → ${ALERT_FILE}`);
  }
  if (failed) process.exit(1);
}

main().catch((e) => { console.error(e.message); process.exit(1); });
