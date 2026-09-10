#!/usr/bin/env node
/**
 * external-sources.mjs — 공신력 있는 외부 출처(E-E-A-T 신뢰도) 검색 및 추천
 * 
 * 정부24, 대법원 인터넷등기소, 법제처 국가법령정보센터, 일본정부관광국(JNTO),
 * 철도/공항 공식 포털 등 공공기관 및 1차 출처 링크를 매핑하여
 * 검색엔진의 E-E-A-T 평가를 극대화하고 독자에게 검증된 팩트를 제공합니다.
 */

import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SOURCES_FILE = join(ROOT, "data", "external-sources.json");

export function matchExternalSources(siteKey, keyword, limit = 3) {
  if (!existsSync(SOURCES_FILE)) return [];

  const data = JSON.parse(readFileSync(SOURCES_FILE, "utf8"));
  const kw = keyword.toLowerCase();
  const scored = [];

  for (const [catKey, category] of Object.entries(data.categories || {})) {
    // 사이트와 카테고리 적합도 가중치
    let categoryWeight = 1.0;
    if ((siteKey.includes("isa") || siteKey.includes("이사")) && catKey === "moving_repair") categoryWeight = 2.5;
    if ((siteKey.includes("japan") || siteKey.includes("일본")) && catKey === "japan_travel") categoryWeight = 2.5;
    if ((siteKey.includes("cheonan") || siteKey.includes("천안")) && catKey === "cheonan_local") categoryWeight = 2.5;
    if (siteKey.includes("vpn") && catKey === "vpn_security") categoryWeight = 2.5;

    for (const src of category.sources || []) {
      let matchCount = 0;
      for (const k of src.keywords || []) {
        if (kw.includes(k.toLowerCase()) || k.toLowerCase().includes(kw)) {
          matchCount++;
        }
      }

      // 기본 카테고리 매칭 점수
      let score = matchCount * 2.0 * categoryWeight;
      if (categoryWeight > 2.0 && matchCount === 0) {
        score = 0.5; // 동일 도메인이면 기본 후보 제공
      }

      if (score > 0) {
        scored.push({
          name: src.name,
          url: src.url,
          authority: src.authority,
          categoryName: category.name,
          score,
          suggestedAnchor: `[공식 출처] ${src.name} 바로가기`
        });
      }
    }
  }

  return scored.sort((a, b) => b.score - a.score).slice(0, limit);
}

// 직접 CLI 실행 시
if (process.argv[1] && process.argv[1].endsWith("external-sources.mjs")) {
  const argv = process.argv.slice(2);
  const arg = (n, d = null) => {
    const i = argv.indexOf(`--${n}`);
    return i === -1 ? d : (argv[i + 1] ?? true);
  };
  const site = arg("site", "isatips");
  const kw = arg("kw");

  if (!kw || kw === true) {
    console.log(`사용법: node scripts/external-sources.mjs --site <사이트약칭> --kw "<키워드>"`);
    process.exit(1);
  }

  const results = matchExternalSources(site, kw);
  console.log(`🏛️ [${site}] "${kw}" 추천 외부 공공 출처 (${results.length}건):\n`);
  for (const [idx, r] of results.entries()) {
    console.log(`[${idx + 1}] ${r.name} (${r.authority})`);
    console.log(`    URL: ${r.url}`);
    console.log(`    앵커 제안: ${r.suggestedAnchor}`);
    console.log();
  }
}
