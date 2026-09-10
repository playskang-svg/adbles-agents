#!/usr/bin/env node
/**
 * linkmgr.mjs — 내부링크·외부링크·제휴링크·쿠팡API 원스톱 수집 및 연결 매니저
 *
 * 사용법:
 *   node scripts/linkmgr.mjs collect   --site <약칭> --kw "<키워드>" [--slug <슬러그>] [--coupang] [--save]
 *   node scripts/linkmgr.mjs internal  --site <약칭> --kw "<키워드>" [--slug <슬러그>]
 *   node scripts/linkmgr.mjs external  --site <약칭> --kw "<키워드>"
 *   node scripts/linkmgr.mjs affiliate --site <약칭> --kw "<키워드>"
 *   node scripts/linkmgr.mjs coupang   --kw "<상품키워드>" [--limit 3] [--save]
 *   node scripts/linkmgr.mjs status    --site <약칭>
 *   node scripts/linkmgr.mjs register  --site <약칭> --from <소스슬러그> --to <타깃슬러그>
 */

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { recommendInternalLinks, resolveSite, scanExistingArticles, getInboundLinkCounts } from "./internal-linker.mjs";
import { matchExternalSources } from "./external-sources.mjs";
import { matchAffiliateLinks } from "./affiliate-matcher.mjs";
import { searchCoupang, COUPANG_DISCLOSURE } from "./coupang-client.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const COLLECTED_FILE = join(ROOT, "data", "collected-links.json");

const argv = process.argv.slice(2);
const cmd = argv[0];
const arg = (n, d = null) => {
  const i = argv.indexOf(`--${n}`);
  return i === -1 ? d : (argv[i + 1] ?? true);
};
const hasFlag = (n) => argv.includes(`--${n}`);
const die = (m) => { console.error(`❌ ${m}`); process.exit(1); };

function saveCollectedHistory(entry) {
  try {
    let hist = { updated_at: new Date().toISOString(), history: [] };
    if (existsSync(COLLECTED_FILE)) {
      hist = JSON.parse(readFileSync(COLLECTED_FILE, "utf8"));
    }
    hist.history.unshift(entry);
    if (hist.history.length > 200) hist.history = hist.history.slice(0, 200);
    hist.updated_at = new Date().toISOString();
    writeFileSync(COLLECTED_FILE, JSON.stringify(hist, null, 2), "utf8");
  } catch (e) {
    console.error("수집 이력 저장 실패:", e.message);
  }
}

/**
 * 1. 종합 수집 (collect)
 * 포스팅 작성 전/중에 필요한 모든 링크 패키지를 원스톱으로 수집한다.
 */
async function cmdCollect() {
  const siteKey = arg("site");
  const kw = arg("kw");
  const slug = arg("slug");
  const needCoupang = hasFlag("coupang") || /자재|부품|실리콘|파우치|캐리어|어댑터|우산|도어락|손잡이|줄자|테이프|수전|필터|거치대|박스|에어캡/.test(kw || "");
  const save = hasFlag("save");

  if (!siteKey || !kw) {
    die(`--site 와 --kw 가 필요합니다.\n예시: node scripts/linkmgr.mjs collect --site 이사팁스 --kw "싱크대 수전 셀프 교체"`);
  }

  const s = resolveSite(siteKey);
  console.log(`========================================================================`);
  console.log(`🔗 linkmgr — [${s.aliases?.[0] || s.key}] 포스팅 링크 패키지 수집`);
  console.log(`   키워드: "${kw}" ${slug ? `(슬러그: ${slug})` : ""}`);
  console.log(`========================================================================\n`);

  // 1. 내부링크 추천
  const internalRes = recommendInternalLinks(siteKey, kw, slug, 4);
  console.log(`📌 [1] 내부링크 (SEO 구조화 & 체류시간 증대)`);
  if (internalRes.recommendations.length) {
    for (const [i, r] of internalRes.recommendations.entries()) {
      console.log(`   (${i + 1}) [${r.title}](https://${s.domain}/articles/${r.slug})`);
      console.log(`       └─ 권장 앵커: ${r.suggestedAnchor} (연관도 ${(r.score * 100).toFixed(0)}%)`);
    }
  } else {
    console.log(`   (등록된 연관 내부 글 없음)`);
  }

  if (internalRes.orphanArticles?.length) {
    console.log(`   💡 고립 문서 방지 추천 (현재 링크 유입이 0개인 글):`);
    for (const o of internalRes.orphanArticles) {
      console.log(`       └─ [${o.title}](https://${s.domain}/articles/${o.slug})`);
    }
  }
  console.log();

  // 2. 공공·공식 외부 출처 (E-E-A-T)
  const extRes = matchExternalSources(siteKey, kw, 3);
  console.log(`🏛️ [2] 공식 외부 출처 (E-E-A-T 전문성 및 팩트 보강)`);
  if (extRes.length) {
    for (const [i, r] of extRes.entries()) {
      console.log(`   (${i + 1}) [${r.name}](${r.url}) — ${r.authority}`);
      console.log(`       └─ 앵커 문구: "${r.suggestedAnchor}"`);
    }
  } else {
    console.log(`   (매핑된 특정 외부 출처 없음)`);
  }
  console.log();

  // 3. 제휴링크 (숨고, 오늘의집, 세시간전 OTA, VPN)
  const affRes = matchAffiliateLinks(siteKey, kw, 4);
  console.log(`💼 [3] 관련 제휴 서비스 링크 (CPA / CPS 전환)`);
  if (affRes.length) {
    for (const [i, r] of affRes.entries()) {
      console.log(`   (${i + 1}) [${r.label}] (${r.network})`);
      console.log(`       └─ CTA 제안: "${r.cta}"`);
      console.log(`       └─ 이동 URL: ${r.url}`);
    }
  } else {
    console.log(`   (매핑된 제휴 서비스 없음)`);
  }
  console.log();

  // 4. 쿠팡 파트너스 실물 상품 (필요 시)
  let coupangRes = null;
  if (needCoupang) {
    console.log(`🛒 [4] 쿠팡 파트너스 실물 상품 (실시간 API 조회)`);
    try {
      coupangRes = await searchCoupang(kw, { limit: 2 });
      if (coupangRes?.products?.length) {
        for (const [i, p] of coupangRes.products.entries()) {
          console.log(`   (${i + 1}) ${p.name}`);
          console.log(`       └─ 가격: ${p.priceFormatted} | 배송: ${p.isRocket ? "🚀 로켓배송" : "일반배송"}`);
          console.log(`       └─ 링크: ${p.url}`);
        }
        console.log(`   📌 법적 고지 문구: "${COUPANG_DISCLOSURE}"`);
      } else {
        console.log(`   (조회된 관련 쿠팡 상품 없음)`);
      }
    } catch (err) {
      console.log(`   ⚠ 쿠팡 API 조회 생략/실패: ${err.message}`);
    }
    console.log();
  }

  // 5. $postgen 협업용 마크다운 코드 블록 출력
  console.log(`------------------------------------------------------------------------`);
  console.log(`📋 $postgen 본문 삽입용 추천 코드 조각:`);
  console.log(`------------------------------------------------------------------------`);
  if (internalRes.recommendations.length) {
    const topInt = internalRes.recommendations[0];
    console.log(`> **함께 읽으면 도움되는 글**:\n> [${topInt.title}](https://${s.domain}/articles/${topInt.slug})`);
    console.log();
  }
  if (affRes.length) {
    const topAff = affRes[0];
    console.log(`> 💡 **비용 절약 팁**: 견적 전 [${topAff.label}](${topAff.url})에서 미리 조건을 비교해 보세요.`);
    console.log();
  }
  if (extRes.length) {
    const topExt = extRes[0];
    console.log(`> 🏛️ **공식 확인**: 정확한 법령 및 규정은 [${topExt.name}](${topExt.url})에서 조회할 수 있습니다.`);
    console.log();
  }
  if (coupangRes?.products?.length) {
    const topCp = coupangRes.products[0];
    console.log(`> 🛠 **준비물**: [${topCp.name}](${topCp.url}) (${topCp.priceFormatted})\n> <small>(${COUPANG_DISCLOSURE})</small>`);
    console.log();
  }
  console.log(`------------------------------------------------------------------------`);

  // 저장 플래그가 있거나 기본적으로 이력 기록
  if (save || true) {
    saveCollectedHistory({
      collected_at: new Date().toISOString(),
      site: s.key,
      domain: s.domain,
      keyword: kw,
      slug: slug || null,
      internal: internalRes.recommendations.map(r => ({ slug: r.slug, title: r.title })),
      external: extRes.map(e => ({ name: e.name, url: e.url })),
      affiliate: affRes.map(a => ({ key: a.key, label: a.label, url: a.url })),
      coupang: coupangRes?.products || []
    });
  }
}

/**
 * 2. 내부링크 추천 전용
 */
function cmdInternal() {
  const siteKey = arg("site");
  const kw = arg("kw");
  const slug = arg("slug");
  if (!siteKey || !kw) die(`--site 와 --kw 가 필요합니다.`);
  const res = recommendInternalLinks(siteKey, kw, slug);
  console.log(`🔗 [${res.site.aliases?.[0] || res.site.key}] "${kw}" 내부링크 추천:\n`);
  res.recommendations.forEach((r, i) => {
    console.log(`[${i + 1}] /articles/${r.slug}`);
    console.log(`    제목: ${r.title}`);
    console.log(`    연관도: ${(r.score * 100).toFixed(1)}% | 유입링크: ${r.inboundCount}개`);
    console.log(`    앵커 제안: ${r.suggestedAnchor}\n`);
  });
}

/**
 * 3. 외부 출처 추천 전용
 */
function cmdExternal() {
  const siteKey = arg("site", "isatips");
  const kw = arg("kw");
  if (!kw) die(`--kw 가 필요합니다.`);
  const res = matchExternalSources(siteKey, kw);
  console.log(`🏛️ [${siteKey}] "${kw}" 외부 공공 출처 추천:\n`);
  res.forEach((r, i) => {
    console.log(`[${i + 1}] ${r.name} (${r.authority})`);
    console.log(`    URL: ${r.url}`);
    console.log(`    앵커: ${r.suggestedAnchor}\n`);
  });
}

/**
 * 4. 제휴링크 추천 전용
 */
function cmdAffiliate() {
  const siteKey = arg("site", "isatips");
  const kw = arg("kw");
  if (!kw) die(`--kw 가 필요합니다.`);
  const res = matchAffiliateLinks(siteKey, kw);
  console.log(`💼 [${siteKey}] "${kw}" 제휴 링크 추천:\n`);
  res.forEach((r, i) => {
    console.log(`[${i + 1}] ${r.label} [${r.key}] (${r.network})`);
    console.log(`    CTA: "${r.cta}"`);
    console.log(`    URL: ${r.url}\n`);
  });
}

/**
 * 5. 쿠팡 검색 전용
 */
async function cmdCoupang() {
  const kw = arg("kw");
  const limit = Number(arg("limit", 3));
  if (!kw) die(`--kw 가 필요합니다.`);
  console.log(`🔍 쿠팡 파트너스 실시간 검색: "${kw}"\n`);
  const res = await searchCoupang(kw, { limit });
  res.products.forEach((p, i) => {
    console.log(`[${i + 1}] ${p.name}`);
    console.log(`    가격: ${p.priceFormatted} | ${p.isRocket ? "🚀 로켓배송" : "일반배송"}`);
    console.log(`    링크: ${p.url}\n`);
  });
  console.log(`📌 고지 문구: "${res.disclosure}"`);
}

/**
 * 6. 사이트 링크 현황 및 고립문서 진단 (status)
 */
function cmdStatus() {
  const siteKey = arg("site");
  if (!siteKey) die(`--site <약칭> 이 필요합니다.`);
  const s = resolveSite(siteKey);
  const articles = scanExistingArticles(s.dir);
  const inboundCounts = getInboundLinkCounts(s.dir);

  console.log(`📊 [${s.aliases?.[0] || s.key}] (${s.domain}) 링크 현황 점검\n`);
  console.log(`  총 등록 글: ${articles.length}건`);

  const internalLinksFile = join(s.dir, "lib", "internal-links.ts");
  console.log(`  internal-links.ts: ${existsSync(internalLinksFile) ? "존재함 (○)" : "미존재 (✗)"}`);

  const orphans = articles.filter(a => (inboundCounts[a.slug] || 0) === 0);
  console.log(`  인바운드 0건 (고립된 글): ${orphans.length}건`);
  if (orphans.length) {
    orphans.slice(0, 10).forEach(o => {
      console.log(`    ⚠ /articles/${o.slug} (${o.title})`);
    });
    if (orphans.length > 10) console.log(`    ... 외 ${orphans.length - 10}건`);
  }
}

/**
 * 7. lib/internal-links.ts에 링크 관계 등록 (register)
 */
function cmdRegister() {
  const siteKey = arg("site");
  const fromSlug = arg("from");
  const toSlug = arg("to");
  if (!siteKey || !fromSlug || !toSlug) {
    die(`--site, --from <소스슬러그>, --to <타깃슬러그> 가 모두 필요합니다.`);
  }
  const s = resolveSite(siteKey);
  const linksFile = join(s.dir, "lib", "internal-links.ts");
  if (!existsSync(linksFile)) {
    die(`internal-links.ts 파일이 없습니다: ${linksFile}`);
  }

  let src = readFileSync(linksFile, "utf8");
  // Check if fromSlug exists in curatedLinks
  if (src.includes(`"${fromSlug}":`)) {
    // Add toSlug if not already present
    const regex = new RegExp(`("${fromSlug}":\\s*\\[[^\\]]*)\\]`);
    if (regex.test(src)) {
      if (src.includes(`"${toSlug}"`)) {
        console.log(`ℹ 이미 등록되어 있습니다: ${fromSlug} -> ${toSlug}`);
        return;
      }
      src = src.replace(regex, `$1, "${toSlug}"]`);
      writeFileSync(linksFile, src, "utf8");
      console.log(`✅ ${fromSlug} 에 ${toSlug} 링크 추가 완료!`);
      return;
    }
  }

  // If fromSlug not present in curatedLinks, try adding
  if (src.includes("const curatedLinks: Record<string, string[]> = {")) {
    const insertPoint = "const curatedLinks: Record<string, string[]> = {";
    src = src.replace(insertPoint, `${insertPoint}\n  "${fromSlug}": ["${toSlug}"],`);
    writeFileSync(linksFile, src, "utf8");
    console.log(`✅ curatedLinks에 새 슬러그 등록 완료: "${fromSlug}": ["${toSlug}"]`);
  } else {
    console.log(`⚠ curatedLinks 객체를 찾을 수 없어 수동 등록이 필요합니다.`);
  }
}

const commands = {
  collect: cmdCollect,
  internal: cmdInternal,
  external: cmdExternal,
  affiliate: cmdAffiliate,
  coupang: cmdCoupang,
  status: cmdStatus,
  register: cmdRegister
};

if (!commands[cmd]) {
  console.log(`
linkmgr — 링크 수집 및 제휴 연계 전담 에이전트

사용법:
  node scripts/linkmgr.mjs collect   --site <사이트> --kw "<키워드>" [--slug <슬러그>] [--coupang] [--save]
  node scripts/linkmgr.mjs internal  --site <사이트> --kw "<키워드>" [--slug <슬러그>]
  node scripts/linkmgr.mjs external  --site <사이트> --kw "<키워드>"
  node scripts/linkmgr.mjs affiliate --site <사이트> --kw "<키워드>"
  node scripts/linkmgr.mjs coupang   --kw "<상품키워드>" [--limit 3]
  node scripts/linkmgr.mjs status    --site <사이트>
  node scripts/linkmgr.mjs register  --site <사이트> --from <출발슬러그> --to <도착슬러그>
`);
  process.exit(1);
}

Promise.resolve(commands[cmd]()).catch(e => die(e.message));
