#!/usr/bin/env node
/**
 * 발행 대기열 — Actions와 맥 로컬 사이의 인계 지점.
 *
 * 요금제 인증은 맥 키체인의 OAuth라 클라우드 러너가 읽을 수 없다.
 * 그래서 LLM이 필요한 일(집필·심사·링크수정)만 맥으로 내리고,
 * Actions는 거기까지의 재료를 모아 저장소에 남긴다.
 *
 * 재료를 저장소에 두는 이유 — 맥이 꺼져 있어도 Actions는 계속 돌고,
 * 맥이 켜지면 밀린 것을 순서대로 집어간다. 둘이 서로를 기다리지 않는다.
 *
 *   node queue.mjs put   --site <key> --type publish --titles t.json --links l.json
 *   node queue.mjs put   --site <key> --type linkfix --fixes fixes.md --count 12
 *   node queue.mjs show  --site <key>
 *   node queue.mjs clear --site <key> --type publish
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { WORKSPACE, site, arg, die, setOutput } from "./profile.mjs";

const s = site();
const QDIR = join(WORKSPACE, ".fleet", "queue");
const fileFor = (type) => join(QDIR, type === "linkfix" ? "linkfix.json" : "publish.json");

function put() {
  const type = arg("type", "publish");
  mkdirSync(QDIR, { recursive: true });
  const readJson = (f) => (f && existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : null);

  let job;
  if (type === "publish") {
    const titles = readJson(arg("titles")) || [];
    if (!titles.length) {
      // 쓸 것이 없으면 대기열을 만들지 않는다. 빈 대기열은 맥을 헛돌게 한다.
      if (existsSync(fileFor(type))) rmSync(fileFor(type));
      console.log("\n집필 후보가 없어 대기열을 만들지 않습니다.\n");
      setOutput("queued", "0");
      return;
    }
    // 이미 쌓인 대기열에 덧붙인다. 덮어쓰면 맥이 아직 안 쓴 글감이 사라진다.
    const prev = existsSync(fileFor(type)) ? JSON.parse(readFileSync(fileFor(type), "utf8")) : null;
    const seen = new Set((prev?.titles || []).map((t) => t.keyword));
    const merged = [...(prev?.titles || []), ...titles.filter((t) => !seen.has(t.keyword))];
    const links = [...(prev?.links || []), ...(readJson(arg("links")) || [])];
    job = {
      site: s.key, label: s.label, domain: s.domain, repo: s.repo,
      type: "publish", createdAt: prev?.createdAt || new Date().toISOString(), updatedAt: new Date().toISOString(),
      createdBy: process.env.GITHUB_RUN_ID ? `actions/${process.env.GITHUB_RUN_ID}` : "local",
      titles: merged, links,
    };
    console.log(`\n▶ 발행 대기열 — ${s.label} · 글 ${titles.length}건`);
    for (const t of titles) console.log(`  ${t.title}`);
  } else if (type === "linkfix") {
    const fixesFile = arg("fixes") || die("--fixes <파일> 이 필요하다");
    const count = Number(arg("count", 0));
    if (!count || !existsSync(fixesFile)) {
      if (existsSync(fileFor(type))) rmSync(fileFor(type));
      console.log("\n고칠 것이 없어 대기열을 만들지 않습니다.\n");
      setOutput("queued", "0");
      return;
    }
    job = {
      site: s.key, label: s.label, domain: s.domain, repo: s.repo,
      type: "linkfix", createdAt: new Date().toISOString(),
      createdBy: process.env.GITHUB_RUN_ID ? `actions/${process.env.GITHUB_RUN_ID}` : "local",
      fixable: count, instructions: readFileSync(fixesFile, "utf8"),
    };
    console.log(`\n▶ 링크수정 대기열 — ${s.label} · ${count}건`);
  } else die(`모르는 종류: ${type}`);

  writeFileSync(fileFor(type), JSON.stringify(job, null, 2));
  console.log(`  → .fleet/queue/${type === "linkfix" ? "linkfix" : "publish"}.json\n`);
  setOutput("queued", "1");
}

function show() {
  if (!existsSync(QDIR)) { console.log("\n대기열 없음\n"); return; }
  const files = readdirSync(QDIR).filter((f) => f.endsWith(".json"));
  if (!files.length) { console.log("\n대기열 없음\n"); return; }
  console.log(`\n▶ ${s.label} 대기열\n`);
  for (const f of files) {
    const j = JSON.parse(readFileSync(join(QDIR, f), "utf8"));
    const age = Math.round((Date.now() - new Date(j.createdAt)) / 3600000);
    console.log(`  ${j.type.padEnd(8)} ${age}시간 전 · ${j.createdBy}`);
    if (j.type === "publish") for (const t of j.titles) console.log(`      ${t.title}`);
    else if (j.type === "linkfix") console.log(`      링크·구조 결함 ${j.fixable}건`);
    else if (j.type === "affiliate") console.log(`      제휴 없는 글 ${j.barePages?.length || 0}건 · 기존 제휴링크 ${j.existingLinks?.length || 0}건`);
    else if (j.type === "crosslink") console.log(`      연결할 짝 ${j.pairs}건 · 방식 ${(j.modes || []).join(", ")}`);
  }
  console.log();
}

function clear() {
  const type = arg("type");
  if (!existsSync(QDIR)) return;
  for (const f of readdirSync(QDIR)) {
    if (type && !f.startsWith(type === "linkfix" ? "linkfix" : "publish")) continue;
    rmSync(join(QDIR, f));
    console.log(`  대기열 비움 — ${f}`);
  }
}

const table = { put, show, clear };
(table[process.argv[2]] || (() => {
  console.error(`사용법:
  node queue.mjs put   --site <key> --type publish --titles t.json [--links l.json]
  node queue.mjs put   --site <key> --type linkfix --fixes fixes.md --count <n>
  node queue.mjs show  --site <key>
  node queue.mjs clear --site <key> [--type publish|linkfix]`);
  process.exit(1);
}))();
