#!/usr/bin/env node
/**
 * postgen — 황금키워드로 포스팅할 계획을 세우고 검증한다.
 *
 * 글은 이 스크립트가 쓰지 않는다. 사람(모델)이 쓴다.
 * 스크립트가 하는 일은 셋이다 — 대상 사이트 확정, 중복 검사, 발행 전후 점검.
 *
 *   node scripts/plan.mjs site   --site 이사팁스               # 대상 사이트 확인 (먼저 이걸 돌린다)
 *   node scripts/plan.mjs pick   --site 이사팁스 [--n 5]       # goldkey 결과에서 집필 후보 뽑기
 *   node scripts/plan.mjs dup    --site 이사팁스 --kw "키워드"  # 기존 글과 중복인지
 *   node scripts/plan.mjs verify --site 이사팁스 --slug <슬러그> # 발행 전 등록 누락 점검
 */

import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { homedir } from "node:os";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const RANKCHECK = join(ROOT, "..", "rankcheck");
const GOLDKEY = join(ROOT, "..", "goldkey");

const argv = process.argv.slice(2);
const cmd = argv[0];
const arg = (n, d = null) => { const i = argv.indexOf(`--${n}`); return i === -1 ? d : (argv[i + 1] ?? true); };
const die = (m) => { console.error(m); process.exit(1); };
const expand = (p) => p.replace(/^~/, homedir());

/**
 * 대상 사이트를 확정한다.
 * 사용자는 사이트를 도메인이 아니라 약칭으로 부른다. 약칭이 안 맞으면 추측하지 말고 멈춘다 —
 * 엉뚱한 저장소에 글을 발행하면 되돌리기가 비싸다.
 */
function resolveSite(key) {
  if (!key) die("--site 를 지정한다. 어느 사이트에 쓸지 확정하지 않고는 시작하지 않는다.");
  const rc = JSON.parse(readFileSync(join(RANKCHECK, "sites.json"), "utf8"));
  const norm = (s) => String(s).replace(/\s/g, "").toLowerCase();
  for (const [k, v] of Object.entries(rc.sites)) {
    if (k === key || norm(v.domain) === norm(key) || v.aliases?.some((a) => norm(a) === norm(key))) {
      // Codespace·Actions 에는 ~/dev/<폴더> 가 없다. 지금 체크아웃된 저장소가 그 사이트면
      // SITE_DIR 로 넘겨받는다 — 없으면 기존 글을 0건으로 보고 중복 검사가 통째로 빠진다.
      const dir = process.env.SITE_DIR && process.env.SITE_KEY === k ? process.env.SITE_DIR : expand(v.dir);
      return { key: k, ...v, dir, exists: existsSync(dir) };
    }
  }
  die(`모르는 사이트: "${key}"\n등록된 것: ${Object.entries(rc.sites).map(([k, v]) => `${k}(${v.aliases?.join("/")})`).join(", ")}\n\n추측하지 말고 사용자에게 어느 사이트인지 물어본다.`);
}

/** 사이트의 기존 글 제목·슬러그를 모은다. 중복 판정의 기준이다. */
/**
 * 사이트의 기존 글 제목·슬러그를 모은다.
 * 사이트마다 저장 형식이 다르다 — lib/*articles*.ts(이사팁스), src/content/posts(뉴트리핏),
 * content/*.mjs(가전), public/articles/*.html(천안) 등. 한 형식만 보면 나머지 사이트는
 * 기존 글이 0건으로 잡혀 중복 검사가 무력해진다.
 */
function existingArticles(dir) {
  const out = [...existingFromLib(dir)];
  const seen = new Set(out.map((a) => a.slug));
  for (const a of existingFromContentDirs(dir)) {
    if (a.slug && seen.has(a.slug)) continue;
    if (a.slug) seen.add(a.slug);
    out.push(a);
  }
  return out;
}

const CONTENT_DIRS = ["src/content", "content", "public/articles", "app/articles", "info/src/content", "src/data", "posts", "articles"];
const SKIP = new Set(["node_modules", "dist", "build", ".git", ".next", ".fleet", "_agents"]);

function existingFromContentDirs(dir) {
  const out = [];
  const idOnly = [];
  const walk = (d, depth) => {
    if (depth > 3 || !existsSync(d)) return;
    for (const e of readdirSync(d, { withFileTypes: true })) {
      if (e.name.startsWith(".") || SKIP.has(e.name)) continue;
      const full = join(d, e.name);
      if (e.isDirectory()) { walk(full, depth + 1); continue; }
      const m = e.name.match(/^(.+)\.(ts|tsx|mjs|js|json|md|mdx|html)$/);
      if (!m) continue;
      let src;
      try { src = readFileSync(full, "utf8"); } catch { continue; }
      const found = [...src.matchAll(/["']?slug["']?\s*:\s*["'`]([^"'`]+)["'`]/g)].map((x) => x[1]);
      const titles = [...src.matchAll(/["']?title["']?\s*:\s*["'`]([^"'`]{4,})["'`]/g)].map((x) => x[1]);
      // 품종 DB 처럼 글 단위가 slug 대신 id 인 사이트(펫피디아). slug 가 없을 때만 본다 —
      // id 는 흔한 키라 slug 가 있는 파일에서까지 세면 엉뚱한 것이 글로 잡힌다.
      const ids = found.length ? [] : [...src.matchAll(/^\s*id\s*:\s*["'`]([a-z0-9][a-z0-9-]{2,})["'`]/gim)].map((x) => x[1]);
      const names = [...src.matchAll(/^\s*name\s*:\s*["'`]([^"'`]{2,})["'`]/gm)].map((x) => x[1]);
      if (found.length) {
        found.forEach((slug, i) => out.push({ slug, title: titles[i], file: e.name }));
      } else if (ids.length) {
        ids.forEach((slug, i) => idOnly.push({ slug, title: names[i] ?? titles[i], file: e.name }));
      } else if (/\.(md|mdx|html)$/.test(e.name) || /posts?|articles?|guides?/.test(d)) {
        // 파일 하나가 글 하나인 사이트 — 파일명이 곧 슬러그다.
        const title = (src.match(/^title:\s*["']?(.+?)["']?\s*$/m) || src.match(/<title>([^<]+)<\/title>/i) || src.match(/^#\s+(.+)$/m) || titles)[1] ?? titles[0];
        out.push({ slug: m[1], title, file: e.name });
      }
    }
  };
  for (const sub of CONTENT_DIRS) walk(join(dir, sub), 0);
  // id 는 흔한 키다. 성분·상품 데이터의 id 까지 글로 세면 "마그네슘" 성분 때문에
  // "마그네슘 효능" 키워드가 중복으로 잘못 걸러진다. 글이 slug 로 하나도 안 잡히는
  // 사이트(품종 DB 형 — 펫피디아)에서만 id 를 글로 본다.
  return out.length ? out : idOnly;
}

function existingFromLib(dir) {
  const libDir = join(dir, "lib");
  if (!existsSync(libDir)) return [];
  const out = [];
  for (const f of readdirSync(libDir).filter((f) => /articles.*\.ts$/.test(f))) {
    const src = readFileSync(join(libDir, f), "utf8");
    for (const m of src.matchAll(/slug:\s*"([^"]+)"/g)) out.push({ slug: m[1], file: f });
    for (const m of src.matchAll(/title:\s*"([^"]+)"/g)) {
      const last = out.at(-1);
      if (last && !last.title) last.title = m[1];
    }
  }
  return out;
}

/** 글자 2-gram 자카드. 한국어는 형태소 분석 없이도 이 정도면 중복 신호가 잡힌다. */
function similarity(a, b) {
  const g = (s) => { const t = s.replace(/\s/g, ""); return new Set([...Array(Math.max(0, t.length - 1))].map((_, i) => t.slice(i, i + 2))); };
  const A = g(a), B = g(b);
  if (!A.size || !B.size) return 0;
  let hit = 0; for (const x of A) if (B.has(x)) hit++;
  return hit / (A.size + B.size - hit);
}

function cmdSite() {
  const s = resolveSite(arg("site"));
  const arts = existingArticles(s.dir);
  console.log(`대상 사이트 확정\n`);
  console.log(`  약칭      ${s.aliases?.join(", ")}`);
  console.log(`  도메인    https://${s.domain}`);
  console.log(`  폴더      ${s.dir}${s.exists ? "" : "   ⚠ 폴더 없음"}`);
  console.log(`  기존 글   ${arts.length}건`);
  const claude = join(s.dir, "CLAUDE.md");
  console.log(`  프로젝트 지침  ${existsSync(claude) ? claude + " — 반드시 먼저 읽는다" : "없음"}`);
  const docs = join(s.dir, "docs");
  if (existsSync(docs)) {
    const master = readdirSync(docs).filter((f) => /MASTER|OPERATING/i.test(f));
    if (master.length) console.log(`  상위 기준      docs/${master[0]} — 이게 최상위다`);
  }
}

function cmdPick() {
  const s = resolveSite(arg("site"));
  const n = Number(arg("n", 5));
  const d = join(GOLDKEY, "data", s.key);
  if (!existsSync(d)) die(`goldkey 결과가 없다. 먼저 goldkey를 돌린다:\n  node ~/dev/skill/goldkey/scripts/goldkey.mjs find --site ${arg("site")}`);
  const files = readdirSync(d).filter((f) => f.startsWith("golden-")).sort();
  if (!files.length) die("goldkey 결과가 없다. 먼저 goldkey find를 돌린다.");
  const rows = JSON.parse(readFileSync(join(d, files.at(-1)), "utf8")).rows;

  const arts = existingArticles(s.dir);
  const picks = rows
    .filter((r) => r.grade === "1위가능" || r.grade === "상위가능")
    .map((r) => {
      const near = arts.map((a) => ({ ...a, sim: similarity(r.keyword, a.title ?? a.slug) })).sort((x, y) => y.sim - x.sim)[0];
      return { ...r, near };
    })
    .filter((r) => (r.near?.sim ?? 0) < 0.45)   // 기존 글과 너무 비슷하면 새 글 대신 강화 대상
    .slice(0, n);

  console.log(`${s.domain} — 집필 후보 ${picks.length}건 (${files.at(-1)})\n`);
  for (const p of picks) {
    console.log(`■ ${p.keyword}   [${p.grade}]`);
    console.log(`   ${p.why}`);
    if (p.near) console.log(`   가장 가까운 기존 글: ${p.near.slug} (유사도 ${(p.near.sim * 100).toFixed(0)}%)`);
    console.log(`   👉 추천 제목 생성: node ~/dev/Agent/titlegen/scripts/titlegen.mjs generate --site ${arg("site")} --kw "${p.keyword}"`);
    console.log(`   👉 추천 링크 수집: node ~/dev/Agent/linkmgr/scripts/linkmgr.mjs collect --site ${arg("site")} --kw "${p.keyword}"`);
    console.log();
  }
  const strengthen = rows
    .filter((r) => r.grade === "이미노출")
    .slice(0, 5);
  if (strengthen.length) {
    console.log(`강화 대상 (새 글 말고 기존 글을 고친다):`);
    strengthen.forEach((r) => console.log(`   ${r.keyword} — ${r.why}`));
  }
}

function cmdDup() {
  const s = resolveSite(arg("site"));
  const kw = arg("kw");
  if (!kw || kw === true) die('--kw "키워드" 를 준다.');
  const arts = existingArticles(s.dir);
  const ranked = arts.map((a) => ({ ...a, sim: similarity(kw, a.title ?? a.slug) })).sort((x, y) => y.sim - x.sim).slice(0, 8);
  console.log(`"${kw}" 와 가까운 기존 글\n`);
  ranked.forEach((a) => console.log(`  ${(a.sim * 100).toFixed(0).padStart(3)}%  ${a.slug}\n        ${a.title ?? ""}`));
  const top = ranked[0]?.sim ?? 0;
  console.log(`\n판정: ${top >= 0.45 ? "중복 위험 — 새 글 대신 기존 글을 강화한다 (마스터 지침 §4·§5)" : "신규 작성 검토 가능 — 단 §5 사전검사 6단계와 §20 다섯 질문을 통과해야 한다"}`);
}

function cmdVerify() {
  const s = resolveSite(arg("site"));
  const slug = arg("slug");
  if (!slug || slug === true) die("--slug <슬러그> 를 준다.");
  const checks = [];
  const arts = existingArticles(s.dir);
  checks.push(["글 등록 (lib/*articles*.ts)", arts.some((a) => a.slug === slug)]);

  const links = join(s.dir, "lib", "internal-links.ts");
  checks.push(["내부링크 등록 (internal-links.ts)", existsSync(links) && readFileSync(links, "utf8").includes(slug)]);

  const audit = join(s.dir, "scripts", "seo-audit.mjs");
  checks.push(["SEO 감사 등록 (seo-audit.mjs)", existsSync(audit) && readFileSync(audit, "utf8").includes(slug)]);

  console.log(`${slug} 발행 전 점검\n`);
  checks.forEach(([n, ok]) => console.log(`  ${ok ? "○" : "✗"}  ${n}`));
  const bad = checks.filter(([, ok]) => !ok);
  console.log(bad.length ? `\n${bad.length}건 누락. 채우고 다시 돌린다.` : `\n전부 통과. 배포는 ship 스킬로 넘긴다.`);
}

const commands = { site: cmdSite, pick: cmdPick, dup: cmdDup, verify: cmdVerify };
if (!commands[cmd]) {
  die(`사용법:
  node scripts/plan.mjs site   --site <약칭>              # 대상 확정 — 항상 먼저
  node scripts/plan.mjs pick   --site <약칭> [--n 5]
  node scripts/plan.mjs dup    --site <약칭> --kw "키워드"
  node scripts/plan.mjs verify --site <약칭> --slug <슬러그>`);
}
commands[cmd]();
