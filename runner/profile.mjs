/**
 * 함대·프로필 로더. 모든 runner 스크립트가 여기를 통해 사이트를 해석한다.
 * 사이트 키를 추측으로 해석하지 않는다 — 엉뚱한 저장소에 글을 쓰면 되돌리기가 비싸다.
 */
import { readFileSync, existsSync, readdirSync, appendFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
export const WORKSPACE = process.env.GITHUB_WORKSPACE || process.cwd();

// 중앙 킬스위치: 이 파일이 있으면 함대 전체 자동 발행(재고 방출)이 멈춘다.
// 사이트 워크플로는 매번 중앙 저장소를 새로 체크아웃하므로 main 에 이 파일이 있으면 즉시 모든 사이트에 적용된다.
// 재개하려면 파일을 지운다.
export const STOP_FILE = join(ROOT, "fleet", "AUTOPOSTING_STOPPED");
export const autopostingStopped = () => existsSync(STOP_FILE);

export const die = (m) => { console.error(`\n✖ ${m}\n`); process.exit(1); };
export const warn = (m) => console.log(`::warning::${m}`);
export const arg = (n, d = null) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; };
export const flag = (n) => process.argv.includes(`--${n}`);

export function fleet() {
  return JSON.parse(readFileSync(join(ROOT, "fleet", "fleet.json"), "utf8"));
}

export function globalRules() {
  const p = join(ROOT, "fleet", "rules", "common-rules.json");
  return existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : {};
}

export function site(key) {
  key = key || arg("site") || process.env.SITE_KEY || die("--site <key> 또는 SITE_KEY 환경변수가 필요하다");
  const f = fleet().sites.find((s) => s.key === key);
  if (!f) {
    const known = fleet().sites.map((s) => s.key).join(", ");
    die(`함대에 없는 사이트: "${key}"\n등록된 것: ${known}\n\n추측하지 않는다. fleet/fleet.json 에 먼저 등록한다.`);
  }
  const pp = join(ROOT, "fleet", "profiles", `${key}.json`);
  if (!existsSync(pp)) {
    die(`프로필이 없다: fleet/profiles/${key}.json\n있는 것: ${readdirSync(join(ROOT, "fleet", "profiles")).map((f) => f.replace(".json", "")).join(", ")}`);
  }
  const siteProfile = JSON.parse(readFileSync(pp, "utf8"));
  const common = globalRules();
  // 글로벌 공통 룰 위에 사이트 특화 프로필이 오버라이드되도록 병합
  const mergedProfile = { ...common, ...siteProfile, rules: { ...(common.safetyGuardrails || {}), ...(siteProfile.rules || {}) } };
  return { ...f, profile: mergedProfile, rawProfile: siteProfile, globalRules: common };
}

/**
 * 에이전트 산출물이 어디에 쌓이는가.
 * 로컬에서는 중앙 저장소 안, Actions에서는 사이트 저장소의 .fleet/state 안이다.
 * 사이트 저장소에 두는 이유 — 9개 저장소가 중앙 한 곳에 동시에 푸시하면 충돌만 난다.
 */
export function stateDir(agent, key) {
  const base = process.env.AGENT_STATE_DIR;
  return base ? join(base, agent, key) : join(ROOT, "agents", agent, "data", key);
}

export const setOutput = (k, v) => {
  console.log(`  → ${k}=${v}`);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `${k}=${v}\n`);
};
