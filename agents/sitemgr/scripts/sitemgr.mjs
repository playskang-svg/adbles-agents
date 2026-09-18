#!/usr/bin/env node
/**
 * sitemgr — 관리 에이전트. 각 저장소에 파견되어 그 사이트의 파이프라인이
 * 실제로 살아 있는지 확인하고 GitHub 이슈 한 장으로 보고한다.
 *
 * 이 에이전트는 고치지 않는다. **재고, 막힌 곳을 지목한다.**
 * 자동화는 조용히 죽는 게 가장 위험하다 — 크론은 도는데 결과가 안 나오는 상태를 잡는 것이 본업이다.
 *
 *   node sitemgr.mjs check --site <key>            # 점검만 (사람이 읽는 출력)
 *   node sitemgr.mjs report --site <key> --issue   # 점검 + GitHub 이슈 갱신
 *   node sitemgr.mjs fleet [--issue]               # 함대 전체 롤업
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync, statSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..", "..", "..");
const AGENTS = join(ROOT, "agents");

const die = (m) => { console.error(`\n✖ ${m}\n`); process.exit(1); };
const arg = (n, d = null) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; };
const flag = (n) => process.argv.includes(`--${n}`);
const fleet = () => JSON.parse(readFileSync(join(ROOT, "fleet", "fleet.json"), "utf8"));
const profile = (k) => JSON.parse(readFileSync(join(ROOT, "fleet", "profiles", `${k}.json`), "utf8"));

function gh(args, { json = false, allowFail = true } = {}) {
  try {
    const out = execFileSync("gh", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    return json ? JSON.parse(out || "null") : out.trim();
  } catch (e) {
    if (allowFail) return null;
    throw e;
  }
}

const UA = "Mozilla/5.0 (compatible; adbles-sitemgr/1.0)";
async function head(url) {
  try {
    const r = await fetch(url, { redirect: "follow", headers: { "user-agent": UA }, signal: AbortSignal.timeout(12000) });
    return { status: r.status, ok: r.ok };
  } catch (e) { return { status: 0, ok: false, error: String(e.message || e) }; }
}

const daysAgo = (d) => Math.floor((Date.now() - new Date(d).getTime()) / 86400000);

/** 에이전트가 마지막으로 결과를 뱉은 게 언제인가. 크론이 도는데 산출물이 안 늘면 그게 고장이다. */
function freshness(agent, key) {
  const dir = join(AGENTS, agent, "data", key);
  if (!existsSync(dir)) return { agent, state: "없음", days: null, note: "산출물 디렉터리가 없다" };
  const files = readdirSync(dir).filter((f) => f.endsWith(".json"));
  if (!files.length) return { agent, state: "없음", days: null, note: "결과 파일이 없다" };
  const newest = files.map((f) => statSync(join(dir, f)).mtimeMs).sort((a, b) => b - a)[0];
  const d = Math.floor((Date.now() - newest) / 86400000);
  return { agent, state: d <= 2 ? "정상" : d <= 7 ? "지연" : "정지", days: d, note: `마지막 산출물 ${d}일 전` };
}

const REQUIRED_SECRETS = {
  seo: ["NAVER_AD_API_KEY", "NAVER_AD_SECRET_KEY", "NAVER_AD_CUSTOMER_ID"],
  deploy: ["CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID"],
  index: ["GOOGLE_SA_KEY"],
  agents: ["AGENTS_DEPLOY_KEY"],
};

async function check(key) {
  const f = fleet().sites.find((s) => s.key === key) || die(`함대에 없는 사이트: ${key}`);
  const p = profile(key);
  const base = `https://${f.domain}`;
  const blockers = [];
  const warnings = [];

  // 1. 라이브 상태 — 사이트가 살아 있지 않으면 나머지는 의미가 없다
  const live = { home: await head(base + "/"), robots: await head(base + "/robots.txt"), sitemap: await head(base + "/sitemap.xml") };
  if (!live.home.ok) blockers.push(`사이트가 열리지 않는다 — ${base} → ${live.home.status || live.home.error}`);
  if (!live.sitemap.ok) warnings.push(`sitemap.xml 없음 (${live.sitemap.status}) — 색인 제출 기준선이 없다`);
  if (!live.robots.ok) warnings.push(`robots.txt 없음 (${live.robots.status})`);

  // 2. IndexNow 키 파일이 실제로 배포됐는가 — 없으면 색인 제출이 403으로 조용히 실패한다
  let indexnow = null;
  const keysPath = join(AGENTS, "autoindex", "data", "indexnow-keys.json");
  if (existsSync(keysPath)) {
    const k = JSON.parse(readFileSync(keysPath, "utf8")).keys?.[f.domain];
    if (k?.key) {
      const r = await head(`${base}/${k.key}.txt`);
      indexnow = { key: k.key.slice(0, 8) + "…", status: r.status, ok: r.ok };
      if (!r.ok) blockers.push(`IndexNow 키 파일이 200이 아니다 (${r.status}) — 색인 제출이 전부 실패한다`);
    } else warnings.push("IndexNow 키가 등록부에 없다");
  }

  // 3. 워크플로 실행 이력 — 크론이 실제로 돌았는가
  const runs = gh(["run", "list", "-R", f.repo, "--limit", "30", "--json", "name,status,conclusion,createdAt,workflowName"], { json: true }) || [];
  // 폐기된 워크플로(예: agents-publish → agents-release로 대체)의 옛 실행 기록이 남아 있으면
  // 파일이 지워진 뒤에도 그 그룹의 "마지막 실행"이 영원히 그 실패 시점에 고정돼 막힌 곳으로
  // 잘못 보고된다. 현재 RETIRED 워크플로 이름은 제외한다.
  const RETIRED_WF = ["agents-publish"];
  const ours = runs.filter((r) => /agents-/.test(r.workflowName || "") && !RETIRED_WF.some((n) => (r.workflowName || "").toLowerCase().startsWith(n)));
  const byWf = {};
  for (const r of ours) (byWf[r.workflowName] ||= []).push(r);
  const wfState = Object.entries(byWf).map(([name, list]) => {
    const last = list[0];
    const fails = list.slice(0, 5).filter((r) => r.conclusion === "failure").length;
    if (last.conclusion === "failure") blockers.push(`${name} 마지막 실행 실패 (${daysAgo(last.createdAt)}일 전)`);
    if (fails >= 3) blockers.push(`${name} 최근 5회 중 ${fails}회 실패 — 크론이 헛돌고 있다`);
    return { name, last: last.conclusion || last.status, days: daysAgo(last.createdAt), recentFailures: fails };
  });
  const expected = [f.pipeline.seo && "agents-daily", f.pipeline.publish && "agents-release", f.pipeline.linkfix && "agents-linkfix"].filter(Boolean);
  for (const e of expected) {
    if (!Object.keys(byWf).some((n) => n.toLowerCase().includes(e.replace("agents-", "")))) {
      blockers.push(`${e} 워크플로가 아직 한 번도 안 돌았다 — 파일이 main에 있는지, 크론이 켜졌는지 확인`);
    }
  }

  // 4. 시크릿 준비도 — 없는 시크릿은 워크플로를 조용히 건너뛰게 만든다
  const secretList = gh(["secret", "list", "-R", f.repo]);
  const have = new Set((secretList || "").split("\n").map((l) => l.split(/\s+/)[0]).filter(Boolean));
  const need = [...REQUIRED_SECRETS.agents,
    ...(f.pipeline.seo ? REQUIRED_SECRETS.seo : []),
    ...(f.pipeline.publish ? REQUIRED_SECRETS.deploy : []),
    ...((f.pipeline.seo || f.pipeline.publish) ? REQUIRED_SECRETS.index : [])];
  const missing = secretList === null ? [] : [...new Set(need)].filter((s) => !have.has(s));
  if (secretList === null) warnings.push("현재 GitHub 토큰으로 시크릿 목록을 조회할 수 없어 등록 여부를 판정하지 않았다");
  else if (missing.length) blockers.push(`시크릿 미등록: ${missing.join(", ")} — 해당 단계가 통째로 건너뛰어진다`);

  // 5. 에이전트 산출물 신선도
  const fresh = f.pipeline.seo
    ? ["rankcheck", "goldkey", "linkfix"].map((a) => freshness(a, key))
    : [freshness("linkfix", key)];
  for (const x of fresh) if (x.state === "정지") warnings.push(`${x.agent} 산출물이 ${x.days}일째 갱신되지 않았다`);

  // 6. linkfix 최신 결과
  let link = null;
  const lf = join(AGENTS, "linkfix", "data", key, "latest.json");
  if (existsSync(lf)) {
    const r = JSON.parse(readFileSync(lf, "utf8"));
    link = { at: r.scannedAt, pages: r.pagesCrawled, summary: r.summary, top: r.findings.slice(0, 5) };
    if (r.summary.critical) blockers.push(`linkfix 치명 결함 ${r.summary.critical}건 — 메뉴가 열리지 않거나 페이지가 비어 있다`);
    if ((r.summary.high || 0) > 10) warnings.push(`linkfix 높음 등급 ${r.summary.high}건`);
  }

  // 7. 발행 캐던스 — 글이 실제로 늘고 있는가
  let cadence = null;
  if (f.pipeline.publish) {
    const since = new Date(Date.now() - 14 * 86400000).toISOString();
    const commits = gh(["api", `repos/${f.repo}/commits?since=${since}&per_page=100`], { json: true }) || [];
    const posts = commits.filter((c) => /post|article|글|publish|content/i.test(c.commit?.message || "")).length;
    const want = (p.cadence?.maxPerWeek ?? 1) * 2;
    cadence = { days: 14, publishedCommits: posts, target: want };
    if (posts === 0) blockers.push(`14일간 발행 커밋이 0건 — 발행 파이프라인이 멈춰 있다`);
    else if (posts < want / 2) warnings.push(`14일간 발행 ${posts}건 (목표 ${want}건) — 캐던스 미달`);
  }

  const health = blockers.length ? "정지" : warnings.length ? "주의" : "정상";
  return { key, label: f.label, domain: f.domain, repo: f.repo, checkedAt: new Date().toISOString(),
           health, blockers, warnings, live, indexnow, workflows: wfState, secrets: { missing, present: [...have] },
           freshness: fresh, linkfix: link, cadence };
}

const ICON = { 정상: "🟢", 주의: "🟡", 정지: "🔴" };

function markdown(r) {
  const L = [];
  L.push(`## ${ICON[r.health]} ${r.label} — ${r.health}`);
  L.push(`\`${r.domain}\` · 점검 ${new Date(r.checkedAt).toISOString().replace("T", " ").slice(0, 16)} UTC`);
  L.push("");
  if (r.blockers.length) {
    L.push("### 🔴 막힌 곳 — 이걸 풀기 전엔 자동화가 안 돈다");
    for (const b of r.blockers) L.push(`- ${b}`);
    L.push("");
  }
  if (r.warnings.length) {
    L.push("### 🟡 주의");
    for (const w of r.warnings) L.push(`- ${w}`);
    L.push("");
  }
  if (!r.blockers.length && !r.warnings.length) L.push("막힌 곳도 주의도 없습니다.\n");

  L.push("### 파이프라인");
  L.push("| 워크플로 | 마지막 | 경과 | 최근5회 실패 |");
  L.push("|---|---|---|---|");
  if (r.workflows.length) for (const w of r.workflows) L.push(`| ${w.name} | ${w.last} | ${w.days}일 전 | ${w.recentFailures} |`);
  else L.push("| — | 실행 이력 없음 | — | — |");
  L.push("");

  L.push("### 라이브");
  L.push(`- 홈 \`${r.live.home.status}\` · robots \`${r.live.robots.status}\` · sitemap \`${r.live.sitemap.status}\``);
  if (r.indexnow) L.push(`- IndexNow 키파일 \`${r.indexnow.status}\` (${r.indexnow.key})`);
  L.push("");

  L.push("### 에이전트 산출물");
  for (const f of r.freshness) L.push(`- ${f.agent}: ${f.state}${f.days != null ? ` (${f.days}일 전)` : ""}`);
  L.push("");

  if (r.linkfix) {
    const s = r.linkfix.summary;
    L.push("### 링크·구조 (linkfix)");
    L.push(`${r.linkfix.pages}쪽 · 치명 ${s.critical || 0} / 높음 ${s.high || 0} / 보통 ${s.medium || 0} / 낮음 ${s.low || 0}`);
    for (const f of r.linkfix.top) L.push(`- \`${f.severity}\` **${f.kind}** — ${f.page}${f.href ? ` → \`${f.href}\`` : ""}`);
    L.push("");
  }
  if (r.cadence) L.push(`### 발행 캐던스\n최근 ${r.cadence.days}일 발행 커밋 ${r.cadence.publishedCommits}건 / 목표 ${r.cadence.target}건\n`);
  if (r.secrets.missing.length) L.push(`### 미등록 시크릿\n${r.secrets.missing.map((s) => `\`${s}\``).join(" · ")}\n`);
  L.push("---");
  L.push("<sub>sitemgr — 관리 에이전트가 자동 갱신합니다. 직접 편집하면 다음 회차에 덮어써집니다.</sub>");
  return L.join("\n");
}

/** 이슈를 새로 쌓지 않고 한 장을 계속 갱신한다. 매일 새 이슈를 열면 아무도 안 읽는다. */
function findOpenIssue(repo, title) {
  const found = gh(["issue", "list", "-R", repo, "--state", "open", "--search", `in:title "${title}"`, "--json", "number,title"], { json: true }) || [];
  return found.find((i) => i.title === title) || null;
}

function upsertIssue(repo, title, body, labels = []) {
  const hit = findOpenIssue(repo, title);
  const tmp = join(process.env.RUNNER_TEMP || "/tmp", `sitemgr-${Date.now()}.md`);
  writeFileSync(tmp, body);
  if (hit) {
    gh(["issue", "edit", String(hit.number), "-R", repo, "--body-file", tmp]);
    console.log(`  이슈 #${hit.number} 갱신`);
    return hit.number;
  }
  const args = ["issue", "create", "-R", repo, "--title", title, "--body-file", tmp];
  for (const l of labels) args.push("--label", l);
  const url = gh(args);
  console.log(`  이슈 생성 ${url}`);
  return url;
}

/** 막힌 곳이 해소되면 열려 있던 정지 이슈를 닫는다. 닫지 않으면 매 회차 새 이슈만 쌓인다. */
function closeIssueIfOpen(repo, title, note) {
  const hit = findOpenIssue(repo, title);
  if (!hit) return;
  gh(["issue", "comment", String(hit.number), "-R", repo, "--body", note]);
  gh(["issue", "close", String(hit.number), "-R", repo]);
  console.log(`  이슈 #${hit.number} 자동 종료`);
}

async function cmdCheck() {
  const key = arg("site") || die("--site <key> 가 필요하다");
  const r = await check(key);
  mkdirSync(join(HERE, "..", "data", key), { recursive: true });
  writeFileSync(join(HERE, "..", "data", key, "latest.json"), JSON.stringify(r, null, 2));
  console.log("\n" + markdown(r) + "\n");
  return r;
}

// 날짜를 붙이지 않는다 — 날짜를 붙이면 막힌 채로 며칠 이어질 때마다 새 이슈가 쌓인다.
// 같은 제목을 계속 갱신하다가, 막힌 곳이 사라지면 닫는다.
const incidentTitle = (label) => `🔴 자동화 정지 — ${label}`;

async function cmdReport() {
  const r = await cmdCheck();
  if (!flag("issue")) return;
  upsertIssue(r.repo, `🤖 자동화 상태 — ${r.label}`, markdown(r), []);
  // 막힌 곳이 새로 생기면 별도 이슈로 한 번 더 알린다. 상태판만 갱신하면 알림이 안 간다.
  const t = incidentTitle(r.label);
  if (r.blockers.length) {
    const at = new Date().toISOString().replace("T", " ").slice(0, 16);
    upsertIssue(r.repo, t, `${r.label} 자동화가 멈췄습니다. (마지막 확인 ${at} UTC)\n\n${r.blockers.map((b) => `- ${b}`).join("\n")}\n\n전체 상태: 🤖 자동화 상태 이슈를 보세요.`);
  } else {
    const at = new Date().toISOString().replace("T", " ").slice(0, 16);
    closeIssueIfOpen(r.repo, t, `막힌 곳이 해소되어 자동으로 닫습니다. (확인 ${at} UTC)`);
  }
}

async function cmdFleet() {
  const sites = fleet().sites;
  const rows = [];
  for (const s of sites) {
    process.stdout.write(`\r  점검 중 ${s.label}`.padEnd(50));
    try { rows.push(await check(s.key)); }
    catch (e) { rows.push({ key: s.key, label: s.label, domain: s.domain, repo: s.repo, health: "정지", blockers: [`점검 실패: ${e.message}`], warnings: [], workflows: [], freshness: [], secrets: { missing: [] }, live: { home: {}, robots: {}, sitemap: {} } }); }
  }
  process.stdout.write("\r".padEnd(52) + "\r");

  const order = { 정지: 0, 주의: 1, 정상: 2 };
  rows.sort((a, b) => order[a.health] - order[b.health]);
  const L = [`# 함대 상태 — ${new Date().toISOString().slice(0, 10)}`, ""];
  L.push(`정상 ${rows.filter((r) => r.health === "정상").length} · 주의 ${rows.filter((r) => r.health === "주의").length} · 정지 ${rows.filter((r) => r.health === "정지").length} (전체 ${rows.length})`, "");
  L.push("| | 사이트 | 도메인 | 막힌 곳 | 주의 | 링크 치명 |");
  L.push("|---|---|---|---|---|---|");
  for (const r of rows) {
    L.push(`| ${ICON[r.health]} | [${r.label}](https://github.com/${r.repo}/issues) | \`${r.domain}\` | ${r.blockers.length} | ${r.warnings.length} | ${r.linkfix?.summary?.critical || 0} |`);
  }
  L.push("");
  for (const r of rows.filter((x) => x.blockers.length)) {
    L.push(`### 🔴 ${r.label}`);
    for (const b of r.blockers) L.push(`- ${b}`);
    L.push("");
  }
  L.push("---", "<sub>sitemgr fleet — 중앙 저장소가 매일 갱신합니다.</sub>");
  const md = L.join("\n");
  console.log("\n" + md + "\n");
  mkdirSync(join(HERE, "..", "data"), { recursive: true });
  writeFileSync(join(HERE, "..", "data", "fleet-latest.json"), JSON.stringify({ at: new Date().toISOString(), rows }, null, 2));
  writeFileSync(join(HERE, "..", "data", "fleet-latest.md"), md);
  if (flag("issue")) {
    const central = process.env.GITHUB_REPOSITORY || "playskang-svg/adbles-agents";
    upsertIssue(central, "🛰 함대 상태판", md);
  }
}

const cmd = process.argv[2];
const table = { check: cmdCheck, report: cmdReport, fleet: cmdFleet };
(table[cmd] || (() => die(`사용법:\n  node sitemgr.mjs check  --site <key>\n  node sitemgr.mjs report --site <key> [--issue]\n  node sitemgr.mjs fleet  [--issue]`)))();
