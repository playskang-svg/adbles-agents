#!/usr/bin/env node
/**
 * 어댑터 — 기존 에이전트 CLI를 파이프라인이 쓸 JSON으로 옮긴다.
 *
 * goldkey·titlegen·linkmgr·postgen 은 사람이 대화형으로 쓰라고 만들어졌다.
 * 출력이 사람용이고, 서브명령과 플래그도 그 용도에 맞춰져 있다.
 * 그 CLI를 무인 파이프라인에 맞춰 고치면 로컬에서 손으로 쓰던 방식이 깨진다.
 *
 * 그래서 에이전트는 그대로 두고, 여기서 호출·해석한다.
 * 판단 로직(어떤 키워드를 고를지, 제목을 어떻게 빚을지)은 전부 에이전트 쪽에 남는다.
 *
 *   node pipeline.mjs pick   --site <key> [--n 1] --out picks.json
 *   node pipeline.mjs titles --site <key> --from picks.json --out titles.json
 *   node pipeline.mjs links  --site <key> --from titles.json --out links.json
 */
import { readFileSync, writeFileSync, existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { ROOT, site, arg, die, warn } from "./profile.mjs";

const s = site();
const A = (n) => join(ROOT, "agents", n);

function run(script, args, { allowFail = false } = {}) {
  try {
    return execFileSync("node", [script, ...args], { encoding: "utf8", timeout: 600000, stdio: ["ignore", "pipe", "pipe"] });
  } catch (e) {
    const out = (e.stdout || "") + (e.stderr || "");
    if (allowFail) { warn(`${script.split("/").slice(-2).join("/")} 실패: ${out.trim().split("\n").slice(-2).join(" ").slice(0, 200)}`); return out; }
    console.error(out);
    die(`${script} 실행 실패`);
  }
}

/** goldkey 최신 결과에서 키워드 상세를 꺼낸다. plan.mjs 출력에는 검색량이 안 실린다. */
function goldRows() {
  const d = join(A("goldkey"), "data", s.key);
  if (!existsSync(d)) return new Map();
  const files = readdirSync(d).filter((f) => f.startsWith("golden-")).sort();
  if (!files.length) return new Map();
  const rows = JSON.parse(readFileSync(join(d, files.at(-1)), "utf8")).rows || [];
  return new Map(rows.map((r) => [r.keyword, r]));
}

/** 축별로 한 개씩 번갈아 가져간다. 한 축이 마르면 남은 축에서 계속 채운다. */
function roundRobin(rows, n) {
  const buckets = new Map();
  for (const r of rows) {
    if (!buckets.has(r.axis)) buckets.set(r.axis, []);
    buckets.get(r.axis).push(r);
  }
  const keys = [...buckets.keys()];
  const out = [];
  for (let round = 0; out.length < n && round < rows.length; round++) {
    let moved = false;
    for (const k of keys) {
      if (out.length >= n) break;
      const b = buckets.get(k);
      if (round < b.length) { out.push(b[round]); moved = true; }
    }
    if (!moved) break;
  }
  return out;
}

function cmdPick() {
  const n = Number(arg("n", 1));
  const out = arg("out") || die("--out 이 필요하다");

  // 선정 로직은 plan.mjs 것을 그대로 쓴다 — 중복 검사·유사도 판정이 거기 있다.
  // 여기서 다시 구현하면 두 곳이 서로 다르게 고르기 시작한다.
  // 넉넉히 받아서 카테고리를 돌려가며 고른다. 위에서 n개만 자르면 같은 축으로 몰린다.
  const pool = Math.max(n * 4, n + 12);
  const stdout = run(join(A("postgen"), "scripts", "plan.mjs"), ["pick", "--site", s.key, "--n", String(pool)]);
  const gold = goldRows();

  const all = [...stdout.matchAll(/^■\s+(.+?)\s+\[(.+?)\]\s*$/gm)].map((m) => {
    const keyword = m[1].trim();
    const g = gold.get(keyword) || {};
    return { keyword, grade: m[2].trim(), volume: g.volume ?? null, why: g.why ?? null,
             incumbent: g.incumbent ?? null, axis: g.from ?? "기타" };
  });

  // 주제축을 라운드로빈으로 돈다. 같은 날 같은 카테고리로 몰리면
  // 독자에게도 검색엔진에게도 한쪽만 파는 사이트로 보인다.
  const picks = s.profile.cadence?.categoryRotation === false ? all.slice(0, n) : roundRobin(all, n);

  console.log(`\n▶ 집필 후보 ${picks.length}건 — ${s.label} (후보군 ${all.length}건에서)`);
  for (const p of picks) console.log(`  ■ ${p.keyword}  [${p.grade}]${p.volume ? `  월 ${p.volume}회` : ""}  《${p.axis}》`);
  const axes = [...new Set(picks.map((p) => p.axis))];
  if (picks.length > 1) console.log(`  주제축 ${axes.length}종: ${axes.join(", ")}`);
  if (!picks.length) {
    console.log("\n  후보가 없습니다. goldkey 결과가 비었거나 전부 기존 글과 중복입니다.");
    console.log("  발행할 것이 없다는 뜻이므로 오류가 아닙니다.\n");
  }
  writeFileSync(out, JSON.stringify(picks, null, 2));
  console.log(`  → ${out}\n`);
}

function cmdTitles() {
  const from = arg("from") || die("--from 이 필요하다");
  const out = arg("out") || die("--out 이 필요하다");
  const picks = JSON.parse(readFileSync(from, "utf8"));
  if (!picks.length) { writeFileSync(out, "[]"); console.log("\n후보가 없어 제목 생성을 건너뜁니다.\n"); return; }

  const today = new Date().toISOString().slice(0, 10);
  const saved = join(A("titlegen"), "data", s.key, `titles-${today}.json`);

  // titlegen 은 --save 할 때마다 같은 날짜 파일을 통째로 덮어쓴다.
  // 루프가 끝난 뒤 한 번만 읽으면 마지막 키워드 것만 남는다 — 매번 읽어서 모은다.
  const byKw = new Map();
  for (const p of picks) {
    console.log(`\n▶ titlegen — ${p.keyword}`);
    run(join(A("titlegen"), "scripts", "titlegen.mjs"), ["generate", "--site", s.key, "--kw", p.keyword, "--save"], { allowFail: true });
    if (!existsSync(saved)) continue;
    for (const r of JSON.parse(readFileSync(saved, "utf8")).results || []) byKw.set(r.keyword, r);
  }
  if (!byKw.size) {
    warn(`titlegen 결과가 없다 (${saved}). 제목 없이 진행할 수 없다.`);
    writeFileSync(out, "[]");
    return;
  }

  // 후보 중 첫 번째를 쓴다. titlegen이 이미 CTR·SEO 순으로 정렬해 둔다 —
  // 무인 실행에서는 사람이 고를 수 없으니 그 순서를 신뢰한다.
  const titles = picks.map((p) => {
    const r = byKw.get(p.keyword);
    const c = r?.candidates?.[0];
    if (!c) { warn(`"${p.keyword}" 제목 생성 실패 — 건너뜁니다`); return null; }
    return { keyword: p.keyword, volume: p.volume ?? r.volume ?? null, grade: p.grade,
             title: c.title, hook: c.hook ?? null, intent: c.desc ?? null,
             alternatives: (r.candidates || []).slice(1, 4).map((x) => x.title) };
  }).filter(Boolean);

  console.log(`\n▶ 제목 ${titles.length}건 확정`);
  for (const t of titles) console.log(`  ${t.title}`);
  writeFileSync(out, JSON.stringify(titles, null, 2));
  console.log(`  → ${out}\n`);
}

function cmdLinks() {
  const from = arg("from") || die("--from 이 필요하다");
  const out = arg("out") || die("--out 이 필요하다");
  const titles = JSON.parse(readFileSync(from, "utf8"));
  if (!titles.length) { writeFileSync(out, "[]"); console.log("\n제목이 없어 링크 수집을 건너뜁니다.\n"); return; }

  const histFile = join(A("linkmgr"), "data", "collected-links.json");
  const startedAt = new Date().toISOString();

  const wantCoupang = s.profile.affiliate?.coupang;
  for (const t of titles) {
    console.log(`\n▶ linkmgr — ${t.keyword}`);
    const args = ["collect", "--site", s.key, "--kw", t.keyword, "--save"];
    if (wantCoupang) args.push("--coupang");
    run(join(A("linkmgr"), "scripts", "linkmgr.mjs"), args, { allowFail: true });
  }

  let collected = [];
  if (existsSync(histFile)) {
    const hist = JSON.parse(readFileSync(histFile, "utf8"));
    // linkmgr 는 { history: [...] } 에 최신순(unshift)으로 쌓는다. 예전엔 여기서 entries 를 읽어
    // 모든 사이트에서 링크가 항상 0건으로 넘어갔다 — 게이트의 내부링크·출처 요건에 막히는 원인.
    const list = Array.isArray(hist) ? hist : hist.history || [];
    const mine = list.filter((e) => (!e.site || e.site === s.key) && titles.some((t) => t.keyword === e.keyword));
    // 키워드마다 이번 실행에서 모은 것 하나. 이번 수집이 실패했으면 가장 최근 것으로 대신한다.
    collected = titles
      .map((t) => {
        const hits = mine.filter((e) => e.keyword === t.keyword);
        return hits.find((e) => (e.collected_at || "") >= startedAt) || hits[0];
      })
      .filter(Boolean);
  }

  const total = collected.reduce((a, e) => a + (e.internal?.length || 0) + (e.external?.length || 0) + (e.affiliate?.length || 0) + (e.coupang?.length || 0), 0);
  console.log(`\n▶ 링크 ${total}건 확보 (키워드 ${collected.length}건)`);
  for (const e of collected) {
    console.log(`  ${e.keyword}: 내부 ${e.internal?.length || 0} · 출처 ${e.external?.length || 0} · 제휴 ${e.affiliate?.length || 0} · 쿠팡 ${e.coupang?.length || 0}`);
  }
  if (!total) warn("링크를 하나도 못 모았다. 품질 게이트의 내부링크·외부출처 요건에 걸릴 수 있다.");
  writeFileSync(out, JSON.stringify(collected, null, 2));
  console.log(`  → ${out}\n`);
}

const table = { pick: cmdPick, titles: cmdTitles, links: cmdLinks };
(table[process.argv[2]] || (() => {
  console.error(`사용법:
  node pipeline.mjs pick   --site <key> [--n 1] --out picks.json
  node pipeline.mjs titles --site <key> --from picks.json --out titles.json
  node pipeline.mjs links  --site <key> --from titles.json --out links.json`);
  process.exit(1);
}))();
