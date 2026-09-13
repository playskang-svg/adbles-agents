#!/usr/bin/env node
/**
 * auto_pub_vercel — adbles.com Vercel 자동 배포 및 라이브 검증 스크립트
 *
 * 1. 최신 저장소(psaksg-debug/teogisa) 소스 동기화
 * 2. Vercel 프로덕션 빌드 및 배포 실행 (vercel deploy --prod --yes)
 * 3. adbles.com 라이브 확인 (홈, 최신 포스트 7편, 6편, 5편, sitemap)
 * 4. 최종 배포 주소 및 상태 반환
 */

import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";

const DOMAIN = "adbles.com";
const BASE_URL = `https://${DOMAIN}`;
const UPSTREAM_REPO = "https://github.com/psaksg-debug/teogisa.git";
const WORK_DIR = join(homedir(), ".gemini/antigravity/brain/659c1c92-924f-451f-a05d-2ba24be1910d/scratch/teogisa");

const ORG_ID = "team_EEaHa7nJq0hm29jtOEDAioQ4";
const PROJECT_ID = "prj_OhVI0VIk1qM1nWOByHx9fLoKlIJM";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function ensureRepository() {
  console.log("▶ 최신 코드베이스 동기화 중…");
  if (!existsSync(WORK_DIR)) {
    mkdirSync(join(WORK_DIR, ".."), { recursive: true });
    execFileSync("git", ["clone", "--depth", "1", UPSTREAM_REPO, WORK_DIR], { stdio: "inherit" });
  } else {
    execFileSync("git", ["-C", WORK_DIR, "fetch", "origin", "main"], { stdio: "inherit" });
    execFileSync("git", ["-C", WORK_DIR, "reset", "--hard", "origin/main"], { stdio: "inherit" });
  }

  // Ensure .vercel/project.json is set up
  const vercelDir = join(WORK_DIR, ".vercel");
  mkdirSync(vercelDir, { recursive: true });
  writeFileSync(
    join(vercelDir, "project.json"),
    JSON.stringify({ orgId: ORG_ID, projectId: PROJECT_ID }, null, 2)
  );
  console.log("  ✓ 최신 소스 동기화 완료");
}

function deployVercel() {
  console.log(`\n▶ Vercel 프로덕션 배포 시작 — ${DOMAIN}`);
  const env = {
    ...process.env,
    VERCEL_ORG_ID: ORG_ID,
    VERCEL_PROJECT_ID: PROJECT_ID,
  };

  const start = Date.now();
  const res = spawnSync("vercel", ["deploy", "--prod", "--yes"], {
    cwd: WORK_DIR,
    env,
    encoding: "utf8",
    stdio: "inherit",
  });

  if (res.status !== 0) {
    throw new Error(`Vercel 배포 실패 (exit code: ${res.status})`);
  }

  const elapsed = Math.round((Date.now() - start) / 1000);
  console.log(`\n  ✓ Vercel 프로덕션 배포 완료 (${elapsed}초)`);
}

async function verifyLive() {
  console.log(`\n▶ 라이브 사이트 검증 중 — ${BASE_URL}\n`);
  const checks = [
    { name: "홈페이지", url: `${BASE_URL}/` },
    { name: "최신 포스트(7편)", url: `${BASE_URL}/posts/vibe-coding-bootcamp-7` },
    { name: "포스트(6편)", url: `${BASE_URL}/posts/vibe-coding-bootcamp-6` },
    { name: "포스트(5편)", url: `${BASE_URL}/posts/vibe-coding-bootcamp-5` },
    { name: "사이트맵", url: `${BASE_URL}/sitemap.xml` },
  ];

  const results = [];
  for (const check of checks) {
    try {
      const res = await fetch(check.url, {
        headers: { "user-agent": "auto_pub_vercel/1.0" },
        redirect: "follow",
        signal: AbortSignal.timeout(15000),
      });
      const ok = res.status === 200;
      results.push({ name: check.name, url: check.url, status: res.status, ok });
      console.log(`  ${ok ? "✓" : "✖"} ${check.name}: HTTP ${res.status} (${check.url})`);
    } catch (e) {
      results.push({ name: check.name, url: check.url, status: 0, ok: false, error: e.message });
      console.log(`  ✖ ${check.name}: 요청 실패 (${e.message})`);
    }
  }

  return results;
}

async function main() {
  try {
    ensureRepository();
    deployVercel();
    console.log("  배포 전파 대기 중 (5초)…");
    await sleep(5000);

    const liveResults = await verifyLive();
    const allOk = liveResults.every((r) => r.ok);

    console.log("\n==================================================");
    console.log(`🎉 배포 및 라이브 검증 완료: ${allOk ? "모두 정상 (200 OK)" : "일부 확인 필요"}`);
    console.log(`🌐 라이브 서비스 홈: ${BASE_URL}`);
    console.log(`📄 7편 바로가기: ${BASE_URL}/posts/vibe-coding-bootcamp-7`);
    console.log("==================================================\n");

    if (!allOk) {
      process.exitCode = 1;
    }
  } catch (err) {
    console.error("\n[auto_pub_vercel 에러]:", err.message || err);
    process.exit(1);
  }
}

main();
