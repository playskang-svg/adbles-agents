#!/usr/bin/env node
/**
 * sync-registry.mjs — 로컬 제휴링크 원본을 중앙 저장소 registry/ 로 내보낸다.
 *
 *   node scripts/sync-registry.mjs          # A-factory → registry/ 갱신 (맥 로컬 전용)
 *   node scripts/sync-registry.mjs --check  # registry/ 에 비밀값이 섞였는지만 검사 (CI 가능)
 *
 * 원본은 ~/dev/A-factory/affiliate-links.json 이다. 거기엔 쿠팡·스레드 API 키가 평문으로
 * 들어 있어서 그대로 올리면 12개 사이트 CI 러너에 키가 복제된다. 그래서
 *   1) 키가 든 블록은 허용목록에 있는 필드만 남기고(환경변수 "이름"·규칙·가이드),
 *   2) 쓰기 직전에 원본의 실제 키 값이 결과물에 한 글자라도 남았는지 대조하고,
 *   3) 키 모양 문자열이 보이면 쓰지 않고 멈춘다.
 * 키는 CI에서 GitHub 시크릿(COUPANG_ACCESS_KEY 등)으로만 들어간다.
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, statSync } from "node:fs";
import { join, dirname, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { homedir } from "node:os";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const REGISTRY = join(ROOT, "registry");
const SOURCE_DIR = process.env.AFFILIATE_SOURCE_DIR || join(homedir(), "dev", "A-factory");

/** 사람이 읽는 문서·사이트별 실측 목록. 원본 파일명 그대로 옮긴다(동기화 추적이 쉽다). */
const COPY = [
  ["affiliate-link.md", "affiliate-link.md"],
  ["cheonan-links-result.txt", "sites/cheonan-links-result.txt"],
  ["cheonan-link-worklist.md", "sites/cheonan-link-worklist.md"],
  ["japan-noluga-links-result.txt", "sites/japan-noluga-links-result.txt"],
  ["japan-noluga-link-worklist.md", "sites/japan-noluga-link-worklist.md"],
];

/**
 * 키가 든 블록에서 통과시킬 필드. 여기 없는 필드는 전부 버린다.
 * 새 필드가 원본에 생겨도 기본값이 "버림"이라, 실수로 키가 새지 않는다.
 */
const CREDENTIAL_BLOCKS = {
  coupang: ["api", "env", "rules", "guide", "status"],
  threads: ["api", "env", "rules", "guide", "status", "permissions"],
};

/** 키처럼 생긴 문자열. 원본 대조를 빠져나간 경우의 2차 방어선이다. */
const SECRET_SHAPES = [
  /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i, // UUID형 access key
  /\b[0-9a-f]{40}\b/i,                                                    // 40자 hex secret
  /\bEAA[A-Za-z0-9]{40,}\b/,                                              // Meta 액세스 토큰
  /\bTHAA[A-Za-z0-9]{40,}\b/,                                             // Threads 액세스 토큰
  /\bsk-ant-[A-Za-z0-9_-]{20,}\b/,                                        // Anthropic
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
];

function listFiles(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? listFiles(p) : [p];
  });
}

function scanShapes(text) {
  return SECRET_SHAPES.filter((re) => re.test(text)).map((re) => re.source.slice(0, 24));
}

/* ---------- --check: registry 만 본다. A-factory 없이도 돈다 ---------- */
if (process.argv.includes("--check")) {
  const bad = [];
  for (const f of listFiles(REGISTRY)) {
    const hits = scanShapes(readFileSync(f, "utf8"));
    if (hits.length) bad.push(`${relative(ROOT, f)} ← ${hits.join(", ")}`);
  }
  if (bad.length) {
    console.error("✗ registry/ 에 키 모양 문자열이 있습니다. 커밋하지 마세요:\n  " + bad.join("\n  "));
    process.exit(1);
  }
  console.log(`✓ registry/ 비밀값 검사 통과 (${listFiles(REGISTRY).length}개 파일)`);
  process.exit(0);
}

/* ---------- 동기화 ---------- */
const srcJson = join(SOURCE_DIR, "affiliate-links.json");
if (!existsSync(srcJson)) {
  console.error(`원본이 없습니다: ${srcJson}\n이 스크립트는 A-factory 가 있는 맥에서만 돈다. CI에서는 --check 만 쓴다.`);
  process.exit(1);
}

const source = JSON.parse(readFileSync(srcJson, "utf8"));

// 원본의 실제 키 값 — 결과물 대조용. 짧은 값(환경변수 이름 등)은 오탐이 나서 뺀다.
const realSecrets = Object.keys(CREDENTIAL_BLOCKS)
  .flatMap((blk) => Object.entries(source[blk] ?? {}))
  .filter(([k, v]) => typeof v === "string" && v.length >= 16 && !["note", "guide", "api", "status"].includes(k))
  .map(([, v]) => v);

const sanitized = { ...source };
for (const [blk, allow] of Object.entries(CREDENTIAL_BLOCKS)) {
  if (!source[blk]) continue;
  sanitized[blk] = Object.fromEntries(Object.entries(source[blk]).filter(([k]) => allow.includes(k)));
  sanitized[blk].credentials = "GitHub 시크릿 / 맥 로컬 A-factory 에만 있다. 이 파일에는 없다.";
}
sanitized.note =
  "중앙 저장소 사본. 원본은 맥의 ~/dev/A-factory/affiliate-links.json 이며 " +
  "scripts/sync-registry.mjs 로만 갱신한다. 여기서 직접 고치면 다음 동기화에 덮어써진다.";
sanitized.link_count = (source.links ?? []).length;

// 링크가 그대로면 synced_at 도 그대로 둔다. 매번 시각만 바뀌면 내용 없는 커밋이 쌓인다.
const regJson = join(REGISTRY, "affiliate-links.json");
const previous = existsSync(regJson) ? JSON.parse(readFileSync(regJson, "utf8")) : null;
const { synced_at: prevSynced, ...prevBody } = previous ?? {};
const unchanged = previous && JSON.stringify(prevBody) === JSON.stringify(sanitized);
sanitized.synced_at = unchanged ? prevSynced : new Date().toISOString();

const outputs = [[join(REGISTRY, "affiliate-links.json"), JSON.stringify(sanitized, null, 2) + "\n"]];
for (const [from, to] of COPY) {
  const p = join(SOURCE_DIR, from);
  if (existsSync(p)) outputs.push([join(REGISTRY, to), readFileSync(p, "utf8")]);
  else console.warn(`  (없어서 건너뜀) ${from}`);
}

// 쓰기 전에 전부 검사한다 — 하나라도 걸리면 아무것도 안 쓴다
const problems = [];
for (const [path, text] of outputs) {
  if (realSecrets.some((s) => text.includes(s))) problems.push(`${relative(ROOT, path)} ← 원본 키 값이 그대로 남아 있음`);
  const shapes = scanShapes(text);
  if (shapes.length) problems.push(`${relative(ROOT, path)} ← 키 모양 문자열 (${shapes.join(", ")})`);
}
if (problems.length) {
  console.error("✗ 비밀값이 섞여 있어 동기화를 중단했습니다:\n  " + problems.join("\n  "));
  process.exit(1);
}

for (const [path, text] of outputs) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
  console.log(`  ✓ ${relative(ROOT, path)}`);
}
console.log(`\n동기화 완료 — 링크 ${sanitized.link_count}건, 대조한 원본 키 ${realSecrets.length}개 모두 제외됨`);
