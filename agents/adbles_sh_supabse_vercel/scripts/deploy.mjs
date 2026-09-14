#!/usr/bin/env node
import { execSync, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";

console.log("▶ [adbles_sh_supabse_vercel] 배포 파이프라인 시작...");

try {
  // 1. 현재 작업 디렉토리의 변경사항 커밋 및 푸시 (옵션)
  try {
    const status = execSync("git status --porcelain").toString().trim();
    if (status) {
      console.log("▶ 로컬 변경사항 감지. 커밋 및 푸시 진행 중...");
      execSync('git add . && git commit -m "chore: auto-commit for adbles_sh deploy"');
      console.log("  ✓ 커밋 완료");
    }
    console.log("▶ 원격 저장소 푸시 중...");
    // origin 또는 upstream 파악
    const remotes = execSync("git remote").toString().trim().split("\n");
    const targetRemote = remotes.includes("upstream") ? "upstream" : "origin";
    execSync(`GITHUB_TOKEN="" git push ${targetRemote} main`);
    console.log("  ✓ 푸시 완료");
  } catch (e) {
    console.log("  ⚠️ Git 푸시 중 문제 발생(무시하고 계속):", e.message);
  }

  // 2. Vercel 배포 트리거 (GitHub Actions 우선 시도)
  // 동일 구조 복제 시에도 동작하도록, 동적으로 remote url을 가져옵니다.
  let repoUrl = "";
  try {
    const targetRemote = execSync("git remote").toString().includes("upstream") ? "upstream" : "origin";
    repoUrl = execSync(`git config --get remote.${targetRemote}.url`).toString().trim();
  } catch (e) {
    console.log("  ⚠️ 리포지토리 URL을 찾을 수 없습니다.");
  }

  let workflowSuccess = false;
  if (repoUrl && repoUrl.includes("github.com")) {
    const match = repoUrl.match(/github\.com[:/](.+?\/.*?)(?:\.git)?$/);
    if (match) {
      const repoName = match[1];
      console.log(`▶ GitHub Actions(manual-deploy.yml) 트리거 중... (${repoName})`);
      try {
        execSync(`GITHUB_TOKEN="" gh workflow run "Manual Vercel Deploy" -R ${repoName}`);
        console.log("  ✓ 배포 워크플로가 성공적으로 시작되었습니다!");
        console.log(`  ✓ 진행 상황 확인: https://github.com/${repoName}/actions`);
        workflowSuccess = true;
      } catch (err) {
        console.log("  ⚠️ GitHub Actions 트리거 실패 (해당 워크플로가 없거나 권한 부족)");
      }
    }
  }

  // 3. 워크플로 트리거 실패 시 로컬 Vercel CLI 대체 시도
  if (!workflowSuccess) {
    console.log("▶ 로컬 Vercel CLI를 통한 프로덕션 배포 시도...");
    const vercelRes = spawnSync("vercel", ["deploy", "--prod", "--yes"], {
      stdio: "inherit",
      shell: true,
    });
    if (vercelRes.status !== 0) {
      throw new Error(`Vercel CLI 배포 실패 (코드: ${vercelRes.status}). Vercel 토큰 또는 로그인이 필요할 수 있습니다.`);
    }
    console.log("  ✓ 로컬 Vercel CLI 배포 완료");
  }

  console.log("\n🎉 [adbles_sh_supabse_vercel] 배포 프로세스가 정상적으로 종료되었습니다!");
} catch (err) {
  console.error("\n❌ 배포 중 오류 발생:", err.message);
  process.exit(1);
}

