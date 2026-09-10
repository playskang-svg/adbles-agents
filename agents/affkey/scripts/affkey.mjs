#!/usr/bin/env node
/**
 * affkey — 제휴가 필요한 키워드를 감지한다.
 *
 * goldkey 는 "1위 할 수 있는 키워드"를 찾는다. affkey 는 그중 **돈이 되는데
 * 아직 제휴링크가 안 붙은 것**을 골라낸다. 둘은 보는 게 다르다 —
 * 검색량이 아무리 커도 정보형 키워드는 제휴 수익이 안 나고,
 * 검색량이 작아도 구매 직전 키워드는 전환이 붙는다.
 *
 * 로컬과 Actions 양쪽에서 돌고, 중앙 저장소의 신호 파일로 서로에게 알린다.
 * 신호를 git 파일로 두는 이유 — 맥이 꺼져 있어도 Actions 는 계속 감지하고,
 * 맥이 켜지면 그동안 쌓인 것을 그대로 집어간다. 둘이 서로를 기다리지 않는다.
 *
 *   node affkey.mjs scan   --site <key>          # 감지 → 신호 갱신
 *   node affkey.mjs report --site <key>          # 현재 신호 보기
 *   node affkey.mjs report --all                 # 함대 전체
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { stateDir } from "../../../runner/profile.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..", "..", "..");
// Actions에서 도는 signal 파일은 중앙 저장소가 아니라 사이트 저장소의 .fleet/state에 쌓인다 —
// 9곳이 중앙 한 곳에 동시에 푸시하면 충돌만 난다(다른 에이전트와 같은 이유, profile.mjs 참고).
// firstSeen/lastSeen 델타는 이 저장소가 실제로 왕복해야 의미가 있다.
const dataDir = (key) => stateDir("affkey", key);

const die = (m) => { console.error(`\n✖ ${m}\n`); process.exit(1); };
const arg = (n, d = null) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; };
const flag = (n) => process.argv.includes(`--${n}`);
const fleet = () => JSON.parse(readFileSync(join(ROOT, "fleet", "fleet.json"), "utf8"));
const profile = (k) => JSON.parse(readFileSync(join(ROOT, "fleet", "profiles", `${k}.json`), "utf8"));

/**
 * 구매의도 신호. 점수가 높을수록 지갑을 여는 자리에 가깝다.
 * 정보형("~란", "~뜻")은 제휴가 안 붙는다. 오히려 감점한다.
 */
const INTENT = [
  { re: /추천|베스트|best|순위|top\d/i,            w: 3, tag: "추천형" },
  { re: /가격|얼마|비용|시세|최저가|할인|특가/i,      w: 3, tag: "가격형" },
  { re: /비교|vs|차이|어떤게|뭐가좋/i,              w: 3, tag: "비교형" },
  { re: /구매|사는법|살까|어디서|직구/i,            w: 4, tag: "구매형" },
  { re: /후기|리뷰|실사용|내돈내산/i,               w: 2, tag: "후기형" },
  { re: /설치|교체|시공|수리|출장/i,                w: 2, tag: "시공형" },
  { re: /예약|숙소|호텔|항공권|패스/i,              w: 3, tag: "예약형" },
  { re: /효능|성분|함량|용량/i,                    w: 2, tag: "성분형" },
  { re: /사료|간식|용품/i,                         w: 2, tag: "용품형" },
  { re: /뜻|이란|의미|정의|역사|유래/i,             w: -4, tag: "정보형" },
  { re: /무료|공짜|다운로드|토렌트/i,               w: -3, tag: "비수익" },
];

function intentOf(keyword) {
  let score = 0; const tags = [];
  for (const s of INTENT) if (s.re.test(keyword)) { score += s.w; tags.push(s.tag); }
  return { score, tags };
}

/** 이 키워드에 어떤 제휴망을 붙일 수 있나. 프로필의 제휴망과 키워드 성격을 맞춘다. */
function networkFor(keyword, prof) {
  const nets = prof.affiliate?.networks || [];
  const has = (re) => nets.some((n) => re.test(n));
  if (/숙소|호텔|료칸|항공|패스|입장권|여행/.test(keyword) && has(/아고다|클룩|야놀자|세시간전/)) return "여행 예약";
  if (/견적|시공|설치|수리|출장|업체/.test(keyword) && has(/숨고|링크프라이스/)) return "숨고(견적)";
  if (/자재|공구|인테리어|가구/.test(keyword) && has(/오늘의집|텐핑/)) return "오늘의집";
  if (/vpn|보안|우회/i.test(keyword) && has(/NordVPN|ExpressVPN|Surfshark/i)) return "VPN 제휴";
  if (prof.affiliate?.coupang) return "쿠팡파트너스";
  return null;
}

const SKIP_DIRS = new Set(["node_modules", "dist", "build", ".git", ".fleet", ".next", "public", "coverage"]);

/** 사이트 소스에서 이미 다루는 키워드를 긁는다. 로컬에 폴더가 없으면 빈 값을 돌려준다. */
function existingText(dir) {
  if (!dir || !existsSync(dir)) return null;
  let text = "";
  const walk = (d, depth = 0) => {
    if (depth > 5 || text.length > 8_000_000) return;
    for (const e of readdirSync(d, { withFileTypes: true })) {
      if (e.name.startsWith(".")) continue;
      const full = join(d, e.name);
      if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) walk(full, depth + 1); continue; }
      if (!/\.(ts|tsx|js|jsx|mjs|md|mdx|html|json)$/.test(e.name)) continue;
      try { text += readFileSync(full, "utf8"); } catch { /* 읽을 수 없으면 건너뛴다 */ }
    }
  };
  walk(dir);
  return text;
}

function loadSignal(key) {
  const f = join(dataDir(key), "latest.json");
  if (!existsSync(f)) return { site: key, needs: [], history: [] };
  return JSON.parse(readFileSync(f, "utf8"));
}

function scan() {
  const key = arg("site") || die("--site <key> 가 필요하다");
  const f = fleet().sites.find((x) => x.key === key) || die(`함대에 없는 사이트: ${key}`);
  const prof = profile(key);

  if (!prof.affiliate?.networks?.length) {
    console.log(`\n${f.label} 은 제휴링크를 쓰지 않습니다 — 감지할 것이 없습니다.\n`);
    return;
  }

  const where = process.env.GITHUB_RUN_ID ? "actions" : "local";
  console.log(`\n▶ affkey 감지 — ${f.label} (${where})\n`);

  // goldkey 최신 결과가 감지의 원재료다.
  const gk = join(ROOT, "agents", "goldkey", "data", key);
  let rows = [];
  if (existsSync(gk)) {
    const latest = readdirSync(gk).filter((x) => x.startsWith("golden-")).sort().at(-1);
    if (latest) rows = JSON.parse(readFileSync(join(gk, latest), "utf8")).rows || [];
  }
  if (!rows.length) {
    console.log("  goldkey 결과가 없습니다 — 먼저 goldkey 를 돌려야 감지할 것이 생깁니다.\n");
  }

  // 사이트 소스는 로컬에만 있다. Actions 에서는 자기 저장소 안이라 있고,
  // 중앙 저장소에서 돌 때는 없다 — 그때는 "이미 다룸" 판정을 건너뛴다.
  const dir = process.env.SITE_DIR || (where === "actions" ? process.env.GITHUB_WORKSPACE : null)
            || f.localDir?.replace(/^~/, process.env.HOME || "");
  const text = existingText(dir);
  const canJudgeCoverage = Boolean(text);
  if (!canJudgeCoverage) console.log("  ⚠ 사이트 소스를 못 찾아 '이미 제휴 붙음' 판정을 건너뜁니다\n");

  const prev = loadSignal(key);
  const prevByKw = new Map((prev.needs || []).map((n) => [n.keyword, n]));
  const now = new Date().toISOString();

  const needs = [];
  for (const r of rows) {
    const { score, tags } = intentOf(r.keyword);
    if (score < 3) continue;                                  // 구매의도가 약하면 제휴가 안 붙는다
    const network = networkFor(r.keyword, prof);
    if (!network) continue;

    // 이미 그 키워드를 다루면서 제휴링크까지 붙어 있으면 감지 대상이 아니다.
    let covered = false;
    if (canJudgeCoverage) {
      const mentioned = text.includes(r.keyword);
      const hasAff = /coupang\.com|linkprice|tenping|agoda|3hoursahead|klook|yanolja|goodchoice|nordvpn|expressvpn|surfshark/i.test(text);
      covered = mentioned && hasAff;
    }
    if (covered) continue;

    const before = prevByKw.get(r.keyword);
    needs.push({
      keyword: r.keyword,
      volume: r.volume ?? null,
      grade: r.grade ?? null,
      axis: r.from ?? null,
      intentScore: score,
      intentTags: tags,
      network,
      mentioned: canJudgeCoverage ? text.includes(r.keyword) : null,
      action: canJudgeCoverage && text.includes(r.keyword) ? "기존 글에 제휴링크 추가" : "새 글 + 제휴링크",
      firstSeen: before?.firstSeen || now,
      lastSeen: now,
    });
  }

  // 수익 기대치 순 — 구매의도와 검색량을 같이 본다. 검색량만 보면 정보형이 위로 올라온다.
  needs.sort((a, b) => (b.intentScore * Math.log10((b.volume || 10) + 10)) - (a.intentScore * Math.log10((a.volume || 10) + 10)));

  const fresh = needs.filter((n) => n.firstSeen === now);
  const gone = (prev.needs || []).filter((p) => !needs.some((n) => n.keyword === p.keyword));

  const signal = {
    site: key, label: f.label, domain: f.domain, repo: f.repo,
    updatedAt: now, updatedBy: where,
    networks: prof.affiliate.networks,
    coverageJudged: canJudgeCoverage,
    counts: { open: needs.length, new: fresh.length, resolved: gone.length },
    needs: needs.slice(0, 100),
    history: [...(prev.history || []).slice(-29), { at: now, by: where, open: needs.length, new: fresh.length, resolved: gone.length }],
  };

  mkdirSync(dataDir(key), { recursive: true });
  writeFileSync(join(dataDir(key), "latest.json"), JSON.stringify(signal, null, 2));

  printSignal(signal, { showNew: true, newSet: new Set(fresh.map((x) => x.keyword)) });
  if (gone.length) console.log(`  해소됨 ${gone.length}건: ${gone.slice(0, 5).map((g) => g.keyword).join(", ")}${gone.length > 5 ? " …" : ""}\n`);
}

function printSignal(sig, { showNew = false, newSet = new Set() } = {}) {
  console.log(`━━ ${sig.label} — 제휴 필요 키워드 ${sig.counts.open}건${showNew && sig.counts.new ? ` (신규 ${sig.counts.new})` : ""} ━━`);
  const byNet = {};
  for (const n of sig.needs) (byNet[n.network] ||= []).push(n);
  for (const [net, list] of Object.entries(byNet).sort((a, b) => b[1].length - a[1].length)) {
    console.log(`\n  ${net} — ${list.length}건`);
    for (const n of list.slice(0, 6)) {
      const mark = newSet.has(n.keyword) ? "★" : " ";
      console.log(`   ${mark} ${n.keyword}${n.volume ? ` (월 ${n.volume})` : ""} · ${n.intentTags.join("/")} · ${n.action}`);
    }
    if (list.length > 6) console.log(`     … 외 ${list.length - 6}건`);
  }
  console.log();
}

function report() {
  if (flag("all")) {
    const rows = [];
    for (const s of fleet().sites) {
      const f = join(dataDir(s.key), "latest.json");
      if (!existsSync(f)) continue;
      rows.push(JSON.parse(readFileSync(f, "utf8")));
    }
    if (!rows.length) { console.log("\n감지된 신호가 없습니다.\n"); return; }
    console.log(`\n▶ 제휴 필요 키워드 — 함대 전체\n`);
    console.log("| 사이트 | 필요 | 신규 | 마지막 감지 | 감지 주체 |");
    console.log("|---|---:|---:|---|---|");
    for (const r of rows.sort((a, b) => b.counts.open - a.counts.open)) {
      const age = Math.round((Date.now() - new Date(r.updatedAt)) / 3600000);
      console.log(`| ${r.label} | ${r.counts.open} | ${r.counts.new} | ${age}시간 전 | ${r.updatedBy} |`);
    }
    console.log(`\n합계 ${rows.reduce((a, r) => a + r.counts.open, 0)}건\n`);
    return;
  }
  const key = arg("site") || die("--site <key> 또는 --all 이 필요하다");
  const f = join(dataDir(key), "latest.json");
  if (!existsSync(f)) die(`아직 감지한 적이 없다. 먼저: node affkey.mjs scan --site ${key}`);
  printSignal(JSON.parse(readFileSync(f, "utf8")));
}

const table = { scan, report };
(table[process.argv[2]] || (() => {
  console.error(`사용법:
  node affkey.mjs scan   --site <key>
  node affkey.mjs report --site <key>
  node affkey.mjs report --all`);
  process.exit(1);
}))();
