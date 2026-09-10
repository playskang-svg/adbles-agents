#!/usr/bin/env node
/**
 * goldkey 결과를 등급별로 정리해 보여준다.
 *   node scripts/report.mjs --site 이사팁스 [--md]
 */
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const argv = process.argv.slice(2);
const arg = (n, d = null) => { const i = argv.indexOf(`--${n}`); return i === -1 ? d : argv[i + 1]; };
const md = argv.includes("--md");

const rc = JSON.parse(readFileSync(join(ROOT, "..", "rankcheck", "sites.json"), "utf8"));
const site = arg("site");
const norm = (s) => String(s).replace(/\s/g, "");
const key = Object.keys(rc.sites).find((k) => k === site || rc.sites[k].aliases?.some((a) => norm(a) === norm(site)));
if (!key) { console.error(`모르는 사이트: ${site}`); process.exit(1); }

const dir = join(ROOT, "data", key);
const files = readdirSync(dir).filter((f) => f.startsWith("golden-")).sort();
if (!files.length) { console.error("결과 없음"); process.exit(1); }
const p = JSON.parse(readFileSync(join(dir, files.at(-1)), "utf8"));

/**
 * 키워드를 덩어리로 묶는다.
 * 낱개로 보면 "손없는날8월 120회"지만, 월별을 묶으면 3,040회짜리 한 덩어리다.
 * 글도 그 단위로 쓴다 — 월별 글 12개가 아니라 월별 섹션이 있는 글 하나.
 */
function clusterOf(kw, site, T) {
  const flat = kw.replace(/\s/g, "");
  const terms = [...(site.include ?? []), ...(site.weakInclude ?? [])]
    .filter((t) => flat.includes(t.replace(/\s/g, "")))
    .sort((a, b) => b.length - a.length);
  return terms[0] ?? "기타";
}

const ORDER = ["1위가능", "상위가능", "이미노출", "경쟁있음", "의도불일치", "경쟁높음", "진입불가"];
const NOTE = {
  "1위가능": "질의어를 정면으로 겨냥한 글이 없다. 제목에 키워드를 그대로 넣고 쓰면 잡을 수 있다.",
  "상위가능": "겨냥한 글이 한둘 있다. 그보다 구체적으로 쓰면 밀어낼 수 있다.",
  "이미노출": "새 글이 아니라 기존 글을 강화한다.",
  "경쟁있음": "겨냥한 글이 여럿이다. 각도를 바꾸거나 더 좁은 롱테일로 간다.",
  "경쟁높음": "대형 플랫폼·광고가 잡고 있다. 버린다.",
  "진입불가": "웹사이트 블록이 없다(블로그·카페만). 우리 형태로는 못 들어간다.",
  "의도불일치": "상품을 사려는 질의다. 1위를 해도 우리 글을 원하는 게 아니다.",
};

const vol = (r) => r.volume ?? 0;
const total = p.rows.length;
console.log(md ? `# 황금키워드 — ${rc.sites[key].domain}\n` : `\n${rc.sites[key].domain} 황금키워드  (조사 ${total}건, ${files.at(-1)})\n`);

// 등급 분포
console.log(md ? "| 등급 | 건수 | 합계 검색량 |\n|---|---|---|" : "등급 분포");
for (const g of ORDER) {
  const list = p.rows.filter((r) => r.grade === g);
  if (!list.length) continue;
  const sum = list.reduce((a, r) => a + vol(r), 0);
  console.log(md ? `| ${g} | ${list.length} | ${sum.toLocaleString()} |` : `  ${g.padEnd(6)} ${String(list.length).padStart(4)}건   월 ${sum.toLocaleString()}회`);
}

// 클러스터 요약 — 잡을 수 있는 자리를 덩어리로 본다
const T = JSON.parse(readFileSync(join(ROOT, "topics.json"), "utf8"));
const siteCfg = T.sites[key] ?? {};
const winnable = p.rows.filter((r) => r.grade === "1위가능" || r.grade === "상위가능");
if (winnable.length) {
  const cl = new Map();
  for (const r of winnable) {
    const c = clusterOf(r.keyword, siteCfg, T);
    if (!cl.has(c)) cl.set(c, []);
    cl.get(c).push(r);
  }
  const rows = [...cl.entries()].map(([name, list]) => ({ name, n: list.length, sum: list.reduce((a, r) => a + vol(r), 0), list }))
    .filter((c) => c.n >= 2).sort((a, b) => b.sum - a.sum);
  if (rows.length) {
    console.log(md ? `\n## 클러스터 — 글은 이 단위로 쓴다\n\n| 덩어리 | 키워드 | 합계 검색량 | 대표 |\n|---|---|---|---|`
                   : `\n${"─".repeat(60)}\n클러스터 — 글은 이 단위로 쓴다\n${"─".repeat(60)}`);
    for (const c of rows.slice(0, 15)) {
      const top3 = c.list.sort((a, b) => vol(b) - vol(a)).slice(0, 3).map((r) => r.keyword).join(", ");
      console.log(md ? `| ${c.name} | ${c.n} | ${c.sum.toLocaleString()} | ${top3} |`
                     : `  ${c.name.padEnd(12)} ${String(c.n).padStart(3)}건  월 ${String(c.sum.toLocaleString()).padStart(7)}회   ${top3}`);
    }
  }
}

for (const g of ORDER) {
  const list = p.rows.filter((r) => r.grade === g).sort((a, b) => vol(b) - vol(a));
  if (!list.length) continue;
  if (g === "경쟁높음" || g === "진입불가" || g === "의도불일치") {
    console.log(md ? `\n## ${g} (${list.length}건) — 버린다\n\n${list.slice(0, 20).map((r) => r.keyword).join(", ")}${list.length > 20 ? " …" : ""}`
                   : `\n■ ${g} (${list.length}건) — ${NOTE[g]}\n   ${list.slice(0, 20).map((r) => r.keyword).join(", ")}${list.length > 20 ? " …" : ""}`);
    continue;
  }
  console.log(md ? `\n## ${g} (${list.length}건)\n\n> ${NOTE[g]}\n\n| 키워드 | 월 검색수 | 광고경쟁 | 상위 경쟁자 |\n|---|---|---|---|`
                 : `\n■ ${g} (${list.length}건) — ${NOTE[g]}\n`);
  for (const r of list) {
    const rivals = (r.top ?? []).slice(0, 3).map(([d, rk]) => `${d}(${rk})`).join(", ") || "—";
    if (md) console.log(`| ${r.keyword} | ${vol(r).toLocaleString()} | ${r.adComp ?? "?"} | ${rivals} |`);
    else console.log(`   ${String(vol(r)).padStart(6)}회  ${(r.adComp ?? "?").padEnd(3)}  ${r.keyword}\n              ${rivals}`);
  }
}
