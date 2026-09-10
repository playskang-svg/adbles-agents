#!/usr/bin/env node
/**
 * 네이버 검색광고 API — 실제 월간 검색수와 경쟁정도를 가져온다.
 *
 * 자동완성은 "검색이 있다"까지만 알려준다. 이 API는 숫자를 준다.
 * 키가 있으면 goldkey의 추정이 실측으로 바뀐다.
 *
 * 발급 — searchad.naver.com → 도구 → API 사용 관리 → 네이버 검색광고 API
 *        광고를 집행하지 않아도 계정만 있으면 무료로 발급된다.
 *
 * 자격증명은 ~/dev/skill/goldkey/.env 에 둔다. 커밋하지 않는다.
 *   NAVER_AD_API_KEY=...        (액세스라이선스)
 *   NAVER_AD_SECRET_KEY=...     (비밀키)
 *   NAVER_AD_CUSTOMER_ID=...    (고객 ID, 숫자)
 *
 *   node scripts/searchad.mjs volume --kw "천안 원룸이사" "포장이사 견적"
 *   node scripts/searchad.mjs enrich --site 이사팁스      # goldkey 결과에 검색량을 붙인다
 */

import { creds, keywordTool, sleep } from "./searchad-lib.mjs";
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

const argv = process.argv.slice(2);
const cmd = argv[0];
const arg = (n, d = null) => { const i = argv.indexOf(`--${n}`); return i === -1 ? d : argv[i + 1]; };

async function cmdVolume() {
  const c = creds();
  const i = argv.indexOf("--kw");
  const kws = i === -1 ? [] : argv.slice(i + 1).filter((a) => !a.startsWith("--"));
  if (!kws.length) { console.error('--kw "키워드1" "키워드2" ...'); process.exit(1); }

  const out = [];
  for (let n = 0; n < kws.length; n += 5) {
    out.push(...await keywordTool(kws.slice(n, n + 5), c));
    await sleep(400);
  }
  out.sort((a, b) => b.total - a.total);
  console.log("월간 검색수 (PC + 모바일)\n");
  for (const r of out) {
    console.log(`  ${String(r.total).padStart(7)}  ${r.keyword.padEnd(24)} 경쟁 ${r.comp ?? "?"}  광고 ${r.adDepth ?? "?"}`);
  }
  console.log(`\n연관 키워드까지 함께 돌아온다. 검색량이 큰데 경쟁이 '낮음'인 줄이 황금키워드 후보다.`);
}

/** goldkey가 뽑아둔 후보에 실제 검색량을 붙인다. */
async function cmdEnrich() {
  const c = creds();
  const site = arg("site");
  if (!site) { console.error("--site <약칭>"); process.exit(1); }
  const rc = JSON.parse(readFileSync(join(ROOT, "..", "rankcheck", "sites.json"), "utf8"));
  const key = Object.keys(rc.sites).find((k) => k === site || rc.sites[k].aliases?.some((a) => a.replace(/\s/g, "") === site.replace(/\s/g, "")));
  if (!key) { console.error(`모르는 사이트: ${site}`); process.exit(1); }

  const dir = join(ROOT, "data", key);
  const files = readdirSync(dir).filter((f) => f.startsWith("golden-")).sort();
  if (!files.length) { console.error("goldkey 결과가 없다. 먼저 goldkey find 를 돌린다."); process.exit(1); }
  const file = join(dir, files.at(-1));
  const payload = JSON.parse(readFileSync(file, "utf8"));

  const kws = payload.rows.map((r) => r.keyword);
  const vol = new Map();
  for (let n = 0; n < kws.length; n += 5) {
    try {
      for (const r of await keywordTool(kws.slice(n, n + 5), c)) vol.set(r.keyword.replace(/\s/g, ""), r);
    } catch (e) { console.error(`  ! ${e.message} — ${n}번째 묶음 건너뜀`); }
    await sleep(400);
  }

  for (const row of payload.rows) {
    const v = vol.get(row.keyword.replace(/\s/g, ""));
    if (v) Object.assign(row, { volume: v.total, volumePc: v.pc, volumeMobile: v.mobile, adComp: v.comp, adDepth: v.adDepth });
  }
  writeFileSync(file, JSON.stringify(payload, null, 2));

  const withVol = payload.rows.filter((r) => r.volume != null);
  withVol.sort((a, b) => b.volume - a.volume);
  console.log(`검색량 부착 ${withVol.length}/${payload.rows.length}건 → ${file}\n`);
  console.log("검색량 순 (1위가능·상위가능만)\n");
  for (const r of withVol.filter((r) => r.grade === "1위가능" || r.grade === "상위가능").slice(0, 30)) {
    console.log(`  ${String(r.volume).padStart(7)}회  ${r.grade.padEnd(6)}  ${r.keyword}   (광고경쟁 ${r.adComp ?? "?"})`);
  }
}

const commands = { volume: cmdVolume, enrich: cmdEnrich };
if (!commands[cmd]) {
  console.error(`사용법:
  node scripts/searchad.mjs volume --kw "키워드1" "키워드2"
  node scripts/searchad.mjs enrich --site <약칭>`);
  process.exit(1);
}
await commands[cmd]();
