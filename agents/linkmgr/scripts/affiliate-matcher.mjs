#!/usr/bin/env node
/**
 * affiliate-matcher.mjs — 제휴링크(Affiliate Links) 검색, 매핑, 추천
 * 
 * 중앙 제휴 레지스트리(~/dev/A-factory/affiliate-links.json)와
 * 여행/숙소 실측 링크(japan-noluga, cheonan-links)를 조회하여:
 * 1. 키워드 및 사이트 카테고리에 최적화된 제휴 링크 추출
 * 2. 이사/수리: 숨고(LinkPrice) 견적 링크, 오늘의집(Tenping) 자재 링크
 * 3. 여행: 3hoursahead(세시간전) 아고다 숙소, 클룩 입장권/패스, 야놀자/여기어때
 * 4. 보안/IT: NordVPN, ExpressVPN, Surfshark
 */

import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const MAC_BASE = "/Users/sgk/dev/A-factory";
const CS_BASE = "/workspaces/isatipsadbles/data";
const A_FACTORY_FILE = existsSync(join(CS_BASE, "affiliate-links.json")) ? join(CS_BASE, "affiliate-links.json") : join(MAC_BASE, "affiliate-links.json");
const JAPAN_LINKS_FILE = join(MAC_BASE, "japan-noluga-links-result.txt");
const CHEONAN_LINKS_FILE = join(MAC_BASE, "cheonan-links-result.txt");

export function loadAffiliateDatabase() {
  const db = {
    links: [],
    topicMap: {},
    japanLinks: [],
    cheonanLinks: []
  };

  if (existsSync(A_FACTORY_FILE)) {
    try {
      const data = JSON.parse(readFileSync(A_FACTORY_FILE, "utf8"));
      db.links = data.links || [];
      db.topicMap = data.topic_map || {};
    } catch (e) {
      console.error("A-factory affiliate-links.json 읽기 오류:", e.message);
    }
  }

  // 일본여행 링크 로드
  if (existsSync(JAPAN_LINKS_FILE)) {
    try {
      const lines = readFileSync(JAPAN_LINKS_FILE, "utf8").split("\n");
      for (const line of lines) {
        const parts = line.split("|").map(s => s.trim());
        if (parts.length >= 3) {
          db.japanLinks.push({
            key: parts[0],
            platform: parts[1],
            url: parts[2],
            category: "travel_japan"
          });
        }
      }
    } catch (e) {
      // ignore
    }
  }

  // 천안 숙소 링크 로드
  if (existsSync(CHEONAN_LINKS_FILE)) {
    try {
      const lines = readFileSync(CHEONAN_LINKS_FILE, "utf8").split("\n");
      for (const line of lines) {
        const parts = line.split("|").map(s => s.trim());
        if (parts.length >= 3) {
          db.cheonanLinks.push({
            key: parts[0],
            platform: parts[1],
            url: parts[2],
            category: "accommodation_cheonan"
          });
        }
      }
    } catch (e) {
      // ignore
    }
  }

  return db;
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

  // 1. A-factory 중앙 links 키워드 매칭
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
        network: l.network || "A-factory",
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
