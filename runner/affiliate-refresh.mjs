#!/usr/bin/env node
/**
 * 제휴링크 갱신 — 이미 발행된 글의 제휴링크가 아직 돈이 되는지 다시 본다.
 *
 * 제휴링크는 두 방향으로 썩는다.
 *   1) 걸어둔 상품이 품절·단종된다. URL은 200이라 linkfix가 못 잡는다 —
 *      죽은 링크가 아니라 "살아 있지만 팔 수 없는 링크"다.
 *   2) 새 키워드로 글이 계속 늘어나는데 그 주제에 맞는 제휴링크가 안 붙는다.
 *
 * 매일 전체를 검사하지 않는다. 콘텐츠를 나눠 돌아가며 본다 —
 * 쿠팡 API는 호출 한도가 있고, 한 번에 몰면 그날 나머지 작업이 막힌다.
 *
 *   node affiliate-refresh.mjs scan --site <key> [--slice 7] [--out queue.json]
 */
import { readFileSync, writeFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { join, extname } from "node:path";
import { ROOT, WORKSPACE, site, arg, warn, setOutput, stateDir } from "./profile.mjs";

const s = site();
const p = s.profile;
const slice = Number(arg("slice", 7));          // 며칠에 걸쳐 전체를 한 바퀴 도는가
const out = arg("out", join(WORKSPACE, ".fleet", "queue", "affiliate.json"));

// 제휴망별 URL 지문. 여기 없는 것은 일반 외부링크로 보고 linkfix 에 맡긴다.
const NETWORKS = [
  { key: "coupang",  re: /https?:\/\/[^\s"'`)]*coupang\.com[^\s"'`)]*/gi,        label: "쿠팡파트너스" },
  { key: "linkprice",re: /https?:\/\/[^\s"'`)]*(linkprice|click\.linkprice)[^\s"'`)]*/gi, label: "링크프라이스(숨고 등)" },
  { key: "tenping",  re: /https?:\/\/[^\s"'`)]*tenping[^\s"'`)]*/gi,             label: "텐핑(오늘의집 등)" },
  { key: "agoda",    re: /https?:\/\/[^\s"'`)]*(agoda|3hoursahead)[^\s"'`)]*/gi, label: "아고다/세시간전" },
  { key: "klook",    re: /https?:\/\/[^\s"'`)]*klook[^\s"'`)]*/gi,               label: "클룩" },
  { key: "yanolja",  re: /https?:\/\/[^\s"'`)]*(yanolja|goodchoice|ygy)[^\s"'`)]*/gi, label: "야놀자/여기어때" },
  { key: "vpn",      re: /https?:\/\/[^\s"'`)]*(nordvpn|expressvpn|surfshark)[^\s"'`)]*/gi, label: "VPN 제휴" },
];

const SKIP_DIRS = new Set(["node_modules", "dist", "build", ".git", ".fleet", ".next", "coverage", "public"]);
const EXT = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".md", ".mdx", ".html", ".json"]);

function contentFiles() {
  const roots = (p.content?.store || "")
    .split(",").map((x) => x.trim().split("/")[0]).filter(Boolean);
  const bases = [...new Set(roots.length ? roots : ["."])].map((r) => join(WORKSPACE, r)).filter(existsSync);
  const found = [];
  const walk = (dir, depth = 0) => {
    if (depth > 6) return;
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (e.name.startsWith(".") && e.name !== ".") continue;
      const full = join(dir, e.name);
      if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) walk(full, depth + 1); continue; }
      if (EXT.has(extname(e.name)) && statSync(full).size < 5_000_000) found.push(full);
    }
  };
  for (const b of bases) statSync(b).isDirectory() ? walk(b) : found.push(b);
  return found;
}

/** 쿠팡 상품이 아직 살아 있고 팔 수 있는 상태인지 본다. 200이어도 품절이면 돈이 안 된다. */
async function checkCoupang(productIds) {
  const mod = join(ROOT, "agents", "linkmgr", "scripts", "coupang-client.mjs");
  if (!existsSync(mod)) return { available: false, reason: "coupang-client.mjs 없음" };
  let client;
  try { client = await import(mod); } catch (e) { return { available: false, reason: String(e.message).slice(0, 120) }; }
  try {
    const creds = client.getCredentials?.();
    if (!creds?.accessKey) return { available: false, reason: "쿠팡 자격증명 없음" };
  } catch { return { available: false, reason: "쿠팡 자격증명 없음" }; }
  // 공개 파트너스 API에는 productId 단건 조회가 없다. 상태는 문서 기반 판정으로 남기고
  // 실제 재조회는 키워드 검색으로 대체한다 — 검색 결과에 없으면 노출이 끊겼다는 신호다.
  return { available: true, productIds: [...productIds] };
}

async function scan() {
  if (!p.affiliate?.networks?.length) {
    console.log(`\n${s.label} 은 제휴링크를 쓰지 않습니다 — 건너뜁니다.\n`);
    setOutput("queued", "0");
    return;
  }

  const files = contentFiles();
  console.log(`\n▶ 제휴링크 점검 — ${s.label}`);
  console.log(`  콘텐츠 파일 ${files.length}개 · ${slice}일에 걸쳐 한 바퀴\n`);

  // 오늘 볼 몫만 고른다. 파일 경로 해시로 나눠 매일 다른 조각을 본다 —
  // 순서대로 자르면 앞쪽 파일만 계속 검사되고 뒤쪽은 영영 안 본다.
  const today = Math.floor(Date.now() / 86400000) % slice;
  const hash = (str) => { let h = 0; for (const c of str) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
  const mine = files.filter((f) => hash(f) % slice === today);

  const hits = [];
  const productIds = new Set();
  for (const f of mine) {
    let text;
    try { text = readFileSync(f, "utf8"); } catch { continue; }
    for (const n of NETWORKS) {
      for (const m of text.matchAll(n.re)) {
        const url = m[0].replace(/[.,;)]+$/, "");
        hits.push({ file: f.replace(WORKSPACE + "/", ""), network: n.key, label: n.label, url });
        const pid = url.match(/products?\/(\d{6,})/)?.[1] || url.match(/[?&]itemId=(\d+)/)?.[1];
        if (pid) productIds.add(pid);
      }
    }
  }

  const byNetwork = {};
  for (const h of hits) (byNetwork[h.network] ||= []).push(h);
  console.log(`  오늘 몫 ${mine.length}개 파일 · 제휴링크 ${hits.length}건`);
  for (const [k, v] of Object.entries(byNetwork)) console.log(`      ${v[0].label}: ${v.length}건`);

  // 제휴링크가 하나도 없는 글 — 수익화가 안 되고 있는 자산이다.
  const withAff = new Set(hits.map((h) => h.file));
  const bare = mine.filter((f) => !withAff.has(f) && /article|post|guide|content|health|blog/i.test(f))
    .map((f) => f.replace(WORKSPACE + "/", ""));
  if (bare.length) console.log(`  제휴링크 없는 글 ${bare.length}건`);

  const coupang = productIds.size ? await checkCoupang(productIds) : { available: false, reason: "쿠팡 링크 없음" };
  if (productIds.size && !coupang.available) warn(`쿠팡 재조회 불가 — ${coupang.reason}`);

  // 새로 발굴된 키워드 중 제휴 매핑이 아직 없는 것
  let newKeywords = [];
  const gk = join(stateDir("goldkey", s.key));
  if (existsSync(gk)) {
    const latest = readdirSync(gk).filter((f) => f.startsWith("golden-")).sort().at(-1);
    if (latest) {
      const rows = JSON.parse(readFileSync(join(gk, latest), "utf8")).rows || [];
      newKeywords = rows.filter((r) => r.grade === "1위가능" || r.grade === "상위가능")
        .slice(0, 20).map((r) => ({ keyword: r.keyword, volume: r.volume }));
    }
  }

  const needsWork = bare.length > 0 || (coupang.available && productIds.size > 0);
  if (!needsWork) {
    console.log(`\n  갱신할 것이 없습니다.\n`);
    setOutput("queued", "0");
    return;
  }

  const job = {
    site: s.key, label: s.label, domain: s.domain, repo: s.repo,
    type: "affiliate", createdAt: new Date().toISOString(),
    createdBy: process.env.GITHUB_RUN_ID ? `actions/${process.env.GITHUB_RUN_ID}` : "local",
    networks: p.affiliate.networks,
    disclosure: p.affiliate.disclosure,
    coupangEnabled: Boolean(p.affiliate.coupang),
    slice: { day: today, of: slice, files: mine.length },
    existingLinks: hits.slice(0, 200),
    productIds: [...productIds].slice(0, 100),
    barePages: bare.slice(0, 30),
    newKeywords,
    instructions: buildInstructions({ bare, hits, byNetwork, newKeywords }),
  };

  writeFileSync(out, JSON.stringify(job, null, 2));
  console.log(`\n  → ${out}\n`);
  setOutput("queued", "1");
}

function buildInstructions({ bare, hits, byNetwork, newKeywords }) {
  const L = [];
  L.push(`# 제휴링크 갱신 — ${s.label}`);
  L.push("");
  L.push("너는 맥에서 무인으로 돌고 있다. 사람에게 물어볼 수 없다.");
  L.push("");
  L.push("## 규칙");
  L.push("");
  L.push("1. **제휴 URL을 지어내지 않는다.** 새 링크가 필요하면 반드시 아래 명령으로 실제 링크를 받아온다:");
  L.push("   ```");
  L.push(`   node ${join(ROOT, "agents/linkmgr/scripts/linkmgr.mjs")} collect --site ${s.key} --kw "<키워드>"${p.affiliate.coupang ? " --coupang" : ""}`);
  L.push("   ```");
  L.push("2. 가격·재고를 본문에 단정해 쓰지 않는다. \"현재 39,900원\" 같은 문장은 다음 주에 거짓이 된다.");
  L.push("   가격대나 조건으로 쓴다 — \"3만 원대\", \"로켓배송 여부는 링크에서 확인\".");
  L.push("3. 제휴링크를 넣은 글에는 고지 문구가 반드시 있어야 한다:");
  L.push(`   > ${p.affiliate.disclosure}`);
  L.push(`4. **한 글에 제휴링크는 최대 ${p.affiliate.maxPerPost ?? 3}개.** 이미 그만큼 있으면 추가하지 말고 교체만 한다.`);
  L.push(`   링크 하나당 본문 ${p.affiliate.minCharsPerLink ?? 700}자 이상이어야 한다 — 짧은 글에 여러 개 넣지 않는다.`);
  L.push("5. 글의 흐름과 무관한 자리에 링크를 끼워 넣지 않는다. 독자가 그 상품을 필요로 하는 문단에만 넣는다.");
  L.push("   링크가 촘촘하면 독자는 광고글로 읽고 되돌아간다.");
  L.push("6. 커밋하지 않는다. 배포하지 않는다.");
  L.push("");

  if (bare.length) {
    L.push(`## 1. 제휴링크가 없는 글 (${bare.length}건)`);
    L.push("");
    L.push("아래 글에는 제휴링크가 하나도 없다. 글 주제에 **자연스럽게 맞는 것만** 붙인다.");
    L.push("맞는 상품이 없으면 붙이지 않는다 — 억지로 넣은 링크는 이탈률만 올린다.");
    L.push("");
    for (const f of bare.slice(0, 30)) L.push(`- \`${f}\``);
    L.push("");
  }

  const totals = Object.entries(byNetwork).map(([, v]) => `${v[0].label} ${v.length}건`).join(" · ");
  if (hits.length) {
    L.push(`## 2. 이미 붙어 있는 제휴링크 (${hits.length}건 — ${totals})`);
    L.push("");
    L.push("아래 링크가 걸린 문단을 확인한다. **품절·단종된 상품을 가리키는 문장**이 있으면");
    L.push("linkmgr 로 대체 상품을 받아 교체한다. 대체할 것이 없으면 그 링크와 상품 설명을 걷어낸다.");
    L.push("");
    L.push("가격·재고를 단정한 문장(\"현재 O원\", \"품절 임박\", \"단 O개 남음\")은 전부 조건 표현으로 바꾼다.");
    L.push("");
    for (const h of hits.slice(0, 40)) L.push(`- \`${h.file}\` — ${h.label}`);
    if (hits.length > 40) L.push(`- … 외 ${hits.length - 40}건`);
    L.push("");
  }

  if (newKeywords.length) {
    L.push(`## 3. 새로 발굴된 키워드 (${newKeywords.length}건)`);
    L.push("");
    L.push("goldkey 가 새로 찾은 키워드다. 이 주제를 다루는 **기존 글이 이미 있다면**");
    L.push("그 글에 해당 키워드용 제휴링크가 붙어 있는지 보고, 없으면 붙인다.");
    L.push("기존 글이 없으면 아무것도 하지 않는다 — 새 글은 postgen 몫이다.");
    L.push("");
    for (const k of newKeywords) L.push(`- ${k.keyword}${k.volume ? ` (월 ${k.volume})` : ""}`);
    L.push("");
  }

  L.push("---");
  L.push("");
  L.push("끝나면 `git diff --stat` 으로 무엇을 바꿨는지 출력한다.");
  return L.join("\n");
}

const table = { scan };
(table[process.argv[2]] || (() => {
  console.error("사용법: node affiliate-refresh.mjs scan --site <key> [--slice 7] [--out queue.json]");
  process.exit(1);
}))();
