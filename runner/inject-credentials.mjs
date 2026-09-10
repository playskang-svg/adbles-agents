#!/usr/bin/env node
/**
 * 시크릿을 각 에이전트가 기대하는 자리에 놓는다.
 *
 * 에이전트 스크립트는 원래 로컬 `.env`를 읽도록 만들어졌다. Actions에서는 그 파일이 없으니
 * 시크릿에서 만들어 준다. 스크립트를 고치지 않는 이유 — 로컬과 CI가 같은 코드로 돌아야
 * 로컬에서 재현할 수 있다.
 *
 * 없는 시크릿은 경고만 하고 넘어간다. 여기서 죽으면 관리 에이전트가
 * 무엇이 없는지 보고할 기회가 사라진다.
 */
import { writeFileSync, mkdirSync, existsSync, chmodSync } from "node:fs";
import { join } from "node:path";
import { ROOT, warn } from "./profile.mjs";

const AGENTS = join(ROOT, "agents");
const missing = [];

function envFile(agent, lines) {
  const dir = join(AGENTS, agent);
  if (!existsSync(dir)) return;
  const body = lines.filter(Boolean).join("\n") + "\n";
  writeFileSync(join(dir, ".env"), body, { mode: 0o600 });
  console.log(`  ${agent}/.env — ${lines.filter(Boolean).length}개 항목`);
}

function need(name) {
  const v = process.env[name];
  if (!v) { missing.push(name); return null; }
  return v;
}

// 구글 서비스 계정 — rankcheck(gsc)와 autoindex가 같은 계정을 쓴다. 파일 하나만 만든다.
let saPath = null;
const sa = need("GOOGLE_SA_KEY");
if (sa) {
  const dir = join(AGENTS, "autoindex", ".secrets");
  mkdirSync(dir, { recursive: true });
  saPath = join(dir, "gsc-sa.json");
  writeFileSync(saPath, sa, { mode: 0o600 });
  chmodSync(saPath, 0o600);
  try {
    const parsed = JSON.parse(sa);
    console.log(`  서비스 계정 ${parsed.client_email || "(client_email 없음)"}`);
  } catch {
    warn("GOOGLE_SA_KEY 가 JSON이 아니다. 서치콘솔 연동이 실패한다.");
  }
}

const adKey = need("NAVER_AD_API_KEY");
const adSecret = need("NAVER_AD_SECRET_KEY");
const adCustomer = need("NAVER_AD_CUSTOMER_ID");

envFile("goldkey", [
  adKey && `NAVER_AD_API_KEY=${adKey}`,
  adSecret && `NAVER_AD_SECRET_KEY=${adSecret}`,
  adCustomer && `NAVER_AD_CUSTOMER_ID=${adCustomer}`,
]);
envFile("shopkey", [
  adKey && `NAVER_AD_API_KEY=${adKey}`,
  adSecret && `NAVER_AD_SECRET_KEY=${adSecret}`,
  adCustomer && `NAVER_AD_CUSTOMER_ID=${adCustomer}`,
]);
envFile("rankcheck", [saPath && `GOOGLE_SA_KEY_FILE=${saPath}`]);
// INDEXNOW_KEY 는 넣지 않는다. 사이트마다 키가 달라 단일 키로 쏘면 403이 난다 —
// autoindex 는 data/indexnow-keys.json 에서 도메인별로 꺼내 쓴다.
envFile("autoindex", [saPath && `GOOGLE_SA_KEY_FILE=${saPath}`]);
envFile("linkmgr", [
  process.env.COUPANG_ACCESS_KEY && `COUPANG_ACCESS_KEY=${process.env.COUPANG_ACCESS_KEY}`,
  process.env.COUPANG_SECRET_KEY && `COUPANG_SECRET_KEY=${process.env.COUPANG_SECRET_KEY}`,
]);

if (missing.length) {
  warn(`시크릿 미등록: ${missing.join(", ")} — 해당 단계는 건너뜁니다. 관리 에이전트가 이슈에 남깁니다.`);
}
console.log(missing.length ? `\n  ${missing.length}개 누락, 나머지로 진행합니다.\n` : "\n  자격증명 전부 준비됨\n");
