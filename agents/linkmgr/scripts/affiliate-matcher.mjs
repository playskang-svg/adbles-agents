#!/usr/bin/env node
/**
 * affiliate-matcher.mjs — 제휴링크(Affiliate Links) 검색, 매핑, 추천
 * 
 * 중앙 제휴 레지스트리(registry/affiliate-links.json)와
 * 여행/숙소 실측 링크(registry/sites/)를 조회하여:
 * 1. 키워드 및 사이트 카테고리에 최적화된 제휴 링크 추출
 * 2. 이사/수리: 숨고(LinkPrice) 견적 링크, 오늘의집(Tenping) 자재 링크
 * 3. 여행: 3hoursahead(세시간전) 아고다 숙소, 클룩 입장권/패스, 야놀자/여기어때
 * 4. 보안/IT: NordVPN, ExpressVPN, Surfshark
 */

import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { homedir } from "node:os";

/*
 * 제휴링크는 중앙 저장소(adbles-agents)의 registry/ 에서 읽는다.
 * 예전엔 /Users/sgk/dev/A-factory/... 맥 절대경로를 박아 둬서 GitHub Actions 에서는
 * 파일이 없어 매칭이 조용히 0건이었다.
 *
 * registry/index.mjs 를 import 하지 않고 여기서 직접 찾는 이유: 이 파일은 두 곳에서 돈다.
 *   - adbles-agents/agents/linkmgr/scripts/  (CI)    → ../../../registry 가 저장소 루트
 *   - ~/dev/Agent/linkmgr/scripts/            (맥 스킬) → 같은 상대경로가 ~/dev/registry 라 없다
 * 정적 import 는 둘 중 한쪽에서 모듈 로드 자체가 깨지므로 후보를 차례로 확인한다.
 */
const HERE = dirname(fileURLToPath(import.meta.url));
// 맥 원본(A-factory)은 마지막 후보다. 중앙 저장소에 registry/ 가 아직 없는 맥에서
// 로컬 스킬이 깨지지 않게 남겨 둔 것이고, 쓰일 때마다 경고를 낸다 — 거기서 읽고 있다는 건
// CI(새벽 배치)가 보는 데이터와 다를 수 있다는 뜻이다.
const LOCAL_MASTER = join(homedir(), "dev", "A-factory", "affiliate-links.json");
const REGISTRY_CANDIDATES = [
  process.env.AFFILIATE_REGISTRY,
  join(HERE, "..", "..", "..", "registry", "affiliate-links.json"),
  join(homedir(), "dev", "adbles-agents", "registry", "affiliate-links.json"),
  LOCAL_MASTER,
].filter(Boolean);

let resolved = null;
function resolveRegistryFile() {
  if (resolved) return resolved;
  resolved = REGISTRY_CANDIDATES.find((p) => existsSync(p));
  if (!resolved) {
    // 빈 결과로 넘어가면 "링크가 없는 글"이 조용히 발행된다. 멈추는 편이 낫다.
    throw new Error(`제휴 레지스트리가 없습니다. 찾아본 경로:\n  ${REGISTRY_CANDIDATES.join("\n  ")}`);
  }
  if (resolved === LOCAL_MASTER) {
    console.error(
      "⚠ 중앙 레지스트리를 못 찾아 맥 원본(A-factory)을 읽습니다. CI와 데이터가 다를 수 있습니다.\n" +
        "  ~/dev/adbles-agents 에서 git pull 하거나 node scripts/sync-registry.mjs 로 맞추세요.",
    );
  }
  return resolved;
}

function loadRegistry() {
  return JSON.parse(readFileSync(resolveRegistryFile(), "utf8"));
}

/** registry/sites/ 의 `키 | 플랫폼 | URL` 목록 (A-factory 원본이면 같은 폴더에 있다) */
function loadSiteList(fileName) {
  const base = dirname(resolveRegistryFile());
  const p = [join(base, "sites", fileName), join(base, fileName)].find((x) => existsSync(x));
  if (!p) return [];
  return readFileSync(p, "utf8")
    .split("\n")
    .map((line) => line.split("|").map((x) => x.trim()))
    .filter((parts) => parts.length >= 3 && /^https?:\/\//.test(parts[2]))
    .map(([key, platform, url]) => ({ key, platform, url }));
}

export function loadAffiliateDatabase() {
  const registry = loadRegistry();
  return {
    links: registry.links || [],
    topicMap: registry.topic_map || {},
    japanLinks: loadSiteList("japan-noluga-links-result.txt").map((l) => ({ ...l, category: "travel_japan" })),
    cheonanLinks: loadSiteList("cheonan-links-result.txt").map((l) => ({ ...l, category: "accommodation_cheonan" })),
  };
}

/**
 * 키워드 및 사이트 유형에 맞는 제휴 링크를 추천한다.
 */
export function matchAffiliateLinks(siteKey, keyword, limit = 5) {
  const db = loadAffiliateDatabase();
  const kw = keyword.toLowerCase();
  const matches = [];

  const addMatch = (item, matchType, score) => {
    if (!matches.some(m => m.key === item.key && m.url === item.url)) {
      matches.push({ ...item, matchType, score });
    }
  };

  // 1. 중앙 레지스트리 links 키워드 매칭
  for (const l of db.links) {
    let score = 0;
    const lKeywords = (l.keywords || []).map(k => k.toLowerCase());
    const labelLower = (l.label || "").toLowerCase();

    // 키워드 직접 포함
    if (lKeywords.some(k => kw.includes(k) || k.includes(kw))) {
      score += 3;
    }
    if (labelLower && (kw.includes(labelLower) || labelLower.includes(kw))) {
      score += 2;
    }

    // 도메인/사이트별 카테고리 필터링
    if (siteKey.includes("isa") || siteKey.includes("이사")) {
      if (l.category === "moving" || l.category === "repair") score += 1;
    } else if (siteKey.includes("japan") || siteKey.includes("일본")) {
      if (l.category === "travel" || l.category === "travel_japan") score += 1;
    } else if (siteKey.includes("vpn")) {
      if (l.category === "vpn") score += 3;
    } else if (siteKey.includes("cheonan") || siteKey.includes("천안")) {
      if (l.category === "accommodation") score += 1;
    }

    if (score > 0) {
      addMatch({
        key: l.key,
        label: l.label,
        category: l.category,
        cta: l.cta || `${l.label} 확인하기`,
        url: l.url,
        network: l.network || "registry",
      }, "keyword_match", score);
    }
  }

  // 2. 일본여행 전문 링크 매칭 (세시간전 아고다/클룩)
  if (siteKey.includes("japan") || siteKey.includes("일본") || /오사카|도쿄|후쿠오카|교토|유니버설|usj|스카이|전철|패스|eSIM|숙소|호텔|투어/.test(kw)) {
    for (const jl of db.japanLinks) {
      const k = jl.key.toLowerCase();
      let match = false;
      if (kw.includes("도쿄") && k.includes("tokyo")) match = true;
      if (kw.includes("신주쿠") && k.includes("shinjuku")) match = true;
      if (kw.includes("시부야") && k.includes("shibuya")) match = true;
      if (kw.includes("오사카") && k.includes("osaka")) match = true;
      if (kw.includes("후쿠오카") && k.includes("fukuoka")) match = true;
      if (kw.includes("하카타") && k.includes("hakata")) match = true;
      if ((kw.includes("유니버설") || kw.includes("usj")) && k.includes("usj")) match = true;
      if (kw.includes("어메이징") && k.includes("amazing")) match = true;
      if (kw.includes("스카이트리") && k.includes("skytree")) match = true;
      if (kw.includes("호텔") && k.includes("hotel")) match = true;

      if (match) {
        addMatch({
          key: jl.key,
          label: `${jl.key} (${jl.platform})`,
          category: "travel_japan",
          cta: `${jl.platform} 최저가 예약 및 패스 확인`,
          url: jl.url,
          network: `3hoursahead (${jl.platform})`
        }, "travel_japan_match", 3);
      }
    }
  }

  // 3. 천안 숙소 링크 매칭 (여기어때/야놀자)
  if (siteKey.includes("cheonan") || siteKey.includes("천안") || /천안|소노벨|어반스테이|신부동|불당동|호텔|모텔/.test(kw)) {
    for (const cl of db.cheonanLinks) {
      const k = cl.key.toLowerCase();
      let match = false;
      if (kw.includes("소노벨") && k.includes("sonobelle")) match = true;
      if (kw.includes("어반스테이") && k.includes("urbanstay")) match = true;
      if (kw.includes("불당") && k.includes("hound")) match = true;
      if (kw.includes("호텔") || kw.includes("숙소")) match = true;

      if (match) {
        addMatch({
          key: cl.key,
          label: `${cl.key} (${cl.platform})`,
          category: "accommodation_cheonan",
          cta: `${cl.platform} 실시간 객실 및 특가 확인`,
          url: cl.url,
          network: `3hoursahead (${cl.platform})`
        }, "cheonan_hotel_match", 2);
      }
    }
  }

  // 4. 이사/수리 토픽 맵 기본 Fallback
  if (matches.length === 0 && (siteKey.includes("isa") || siteKey.includes("이사"))) {
    // 기본 견적 링크 제안
    const fallback = db.links.find(l => l.key === "move-packing" || l.key === "repair-install");
    if (fallback) {
      addMatch({
        key: fallback.key,
        label: fallback.label,
        category: fallback.category,
        cta: fallback.cta,
        url: fallback.url,
        network: fallback.network
      }, "category_fallback", 1);
    }
  }

  return matches.sort((a, b) => b.score - a.score).slice(0, limit);
}

// 직접 CLI 실행 시
if (process.argv[1] && process.argv[1].endsWith("affiliate-matcher.mjs")) {
  const argv = process.argv.slice(2);
  const arg = (n, d = null) => {
    const i = argv.indexOf(`--${n}`);
    return i === -1 ? d : (argv[i + 1] ?? true);
  };
  const site = arg("site", "isatips");
  const kw = arg("kw");

  if (!kw || kw === true) {
    console.log(`사용법: node scripts/affiliate-matcher.mjs --site <사이트약칭> --kw "<키워드>"`);
    process.exit(1);
  }

  const results = matchAffiliateLinks(site, kw);
  console.log(`💼 [${site}] "${kw}" 에 적합한 제휴 링크 (${results.length}건):\n`);
  for (const [idx, r] of results.entries()) {
    console.log(`[${idx + 1}] 키: ${r.key} (${r.network})`);
    console.log(`    명칭: ${r.label}`);
    console.log(`    CTA 문구: "${r.cta}"`);
    console.log(`    링크 URL: ${r.url}`);
    console.log();
  }
}
