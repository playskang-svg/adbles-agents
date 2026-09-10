#!/usr/bin/env node
/**
 * 네이버 서치어드바이저 — 반자동 등록 가이드
 *
 * 네이버는 공개 색인 요청 API가 없다.
 * 이 스크립트는:
 *   1. 브라우저를 자동으로 열어 서치어드바이저로 이동
 *   2. 사이트 URL을 클립보드에 복사
 *   3. 터미널에 단계별 가이드를 출력
 *   4. robots.txt 가 없으면 생성
 *   5. 네이버 소유권 확인 HTML 파일을 public/ 에 미리 생성 (안내)
 *
 * 명령
 *   node scripts/naver-guide.mjs --site 이사팁스
 */

import { readFileSync, existsSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { execSync } from "node:child_process";

const ROOT       = join(dirname(fileURLToPath(import.meta.url)), "..");
const SITES_JSON = join(ROOT, "..", "rankcheck", "sites.json");

const argv = process.argv.slice(2);
const arg  = (n, d = null) => { const i = argv.indexOf(`--${n}`); return i === -1 ? d : (argv[i + 1] ?? true); };

function siteConfig(alias) {
  const cfg = JSON.parse(readFileSync(SITES_JSON, "utf8"));
  for (const [key, s] of Object.entries(cfg.sites)) {
    if (key === alias || s.aliases?.includes(alias)) return { key, ...s };
  }
  console.error(`모르는 약칭: ${alias}`);
  process.exit(1);
}

function ensureRobotsTxt(pubDir, domain) {
  const dest = join(pubDir, "robots.txt");
  if (existsSync(dest)) {
    console.log("  ✓ robots.txt 이미 존재");
    return;
  }
  const content = `User-agent: *
Allow: /

Sitemap: https://${domain}/sitemap.xml
`;
  writeFileSync(dest, content, "utf8");
  console.log(`  ✓ robots.txt 생성됨 → ${dest}`);
}

function openBrowser(url) {
  try {
    // macOS
    execSync(`open "${url}"`, { stdio: "ignore" });
  } catch {
    try {
      // Linux
      execSync(`xdg-open "${url}"`, { stdio: "ignore" });
    } catch {
      // Windows
      try { execSync(`start "" "${url}"`, { stdio: "ignore" }); } catch {}
    }
  }
}

function copyToClipboard(text) {
  try {
    execSync(`echo "${text}" | pbcopy`, { stdio: "ignore" }); // macOS
    return true;
  } catch {
    try {
      execSync(`echo "${text}" | xclip -selection clipboard`, { stdio: "ignore" });
      return true;
    } catch {
      return false;
    }
  }
}

async function main() {
  const alias = arg("site");
  if (!alias) { console.error("--site <약칭>"); process.exit(1); }

  const site   = siteConfig(alias);
  const siteUrl = `https://${site.domain}`;
  const dir    = site.dir?.replace(/^~/, process.env.HOME);
  const pubDir = dir ? join(dir, "public") : null;

  // robots.txt 확인·생성
  if (pubDir && existsSync(pubDir)) {
    ensureRobotsTxt(pubDir, site.domain);
  }

  // 클립보드에 URL 복사
  const copied = copyToClipboard(siteUrl);

  console.log(`
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  네이버 서치어드바이저 등록 가이드
  대상 사이트: ${siteUrl}
  ${copied ? "✓ URL이 클립보드에 복사됐다." : ""}
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  브라우저가 서치어드바이저로 열린다.
  아래 순서대로 진행한다:

  [1단계] 사이트 추가
     "사이트 추가" 버튼 클릭
     URL 입력: ${siteUrl}
     (클립보드에 복사돼 있으므로 그냥 붙여넣기)

  [2단계] 소유권 확인
     HTML 파일 다운로드 방식 선택 (가장 간단)
     다운로드된 naverXXXXXXXX.html 파일을 확인한다.

  [3단계] 소유권 파일 배포
     받은 파일을 프로젝트의 public/ 에 복사한다:
     ${pubDir ? `cp ~/Downloads/naverXXXXXXXX.html ${pubDir}/` : "public/ 디렉터리에 복사"}
     그리고 배포한다 (Cloudflare Workers 등).
     배포 완료 후 서치어드바이저에서 "확인" 클릭.

  [4단계] sitemap.xml 제출
     웹마스터 도구 → 요청 → 사이트맵 제출
     URL: ${siteUrl}/sitemap.xml

  [5단계] RSS 제출 (선택)
     URL: ${siteUrl}/rss.xml

  [6단계] 수집 요청
     웹마스터 도구 → 요청 → 웹 페이지 수집
     홈 URL을 먼저 제출한다: ${siteUrl}/

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  ※ 네이버는 등록 후 색인에 1~2주 걸릴 수 있다.
  ※ 색인 확인: rankcheck로 \`node scripts/rank.mjs index --site ${alias}\`
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
`);

  // 브라우저 열기
  const naverUrl = "https://searchadvisor.naver.com/console/board";
  console.log(`  브라우저 여는 중: ${naverUrl}\n`);
  openBrowser(naverUrl);
}

await main();
