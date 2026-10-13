#!/usr/bin/env node
/**
 * coupang-cards.mjs — 쿠팡 파트너스 상품 카드 HTML 생성기
 *
 * 키워드별로 쿠팡 검색 API를 호출해 붙여넣기용 HTML 스니펫을 만든다.
 * 인라인 스타일만 쓰므로 티스토리·블로그스팟·정적 페이지에 그대로 붙일 수 있다.
 * 최상단에 쿠팡 파트너스 고지 문구가 자동으로 들어간다.
 *
 * 사용법:
 *   node scripts/coupang-cards.mjs --kw "실리콘 실란트,욕실 수전" [--limit 3] [--title "집수리 추천템"] [--out data/cards/x.html]
 *
 * 주의: 검색 API는 시간당 호출 제한이 있다. 키워드 1개 = 호출 1회(24시간 캐시 적용).
 */

import { writeFileSync, mkdirSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { searchCoupang, COUPANG_DISCLOSURE } from "./coupang-client.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function card(p) {
  const badges = [
    p.isRocket ? `<span style="display:inline-block;padding:2px 6px;font-size:11px;color:#fff;background:#346aff;border-radius:4px;">로켓배송</span>` : "",
    p.isFreeShipping ? `<span style="display:inline-block;padding:2px 6px;font-size:11px;color:#346aff;background:#eef3ff;border-radius:4px;">무료배송</span>` : ""
  ].filter(Boolean).join(" ");
  return `    <a href="${esc(p.url)}" target="_blank" rel="sponsored nofollow noopener" style="display:flex;flex-direction:column;text-decoration:none;color:#111827;background:#fff;border:1px solid #e5e7eb;border-radius:10px;overflow:hidden;">
      <img src="${esc(p.imageUrl)}" alt="${esc(p.name)}" loading="lazy" width="300" height="300" style="width:100%;height:auto;aspect-ratio:1/1;object-fit:contain;background:#fafafa;display:block;">
      <span style="display:flex;flex-direction:column;gap:6px;padding:10px 12px 12px;flex:1;">
        <span style="font-size:13px;line-height:1.4;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;">${esc(p.name)}</span>
        <span style="font-size:15px;font-weight:700;color:#e11d48;">${esc(p.priceFormatted)}</span>
        ${badges ? `<span>${badges}</span>` : ""}
        <span style="margin-top:auto;padding:7px 0;text-align:center;font-size:13px;font-weight:600;color:#fff;background:#111827;border-radius:6px;">쿠팡에서 보기</span>
      </span>
    </a>`;
}

function section(keyword, products) {
  return `  <h3 style="margin:24px 0 10px;font-size:17px;">${esc(keyword)}</h3>
  <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:12px;">
${products.map(card).join("\n")}
  </div>`;
}

export async function buildCards(keywords, { limit = 3, title = "", subId = "cards" } = {}) {
  const sections = [];
  const failed = [];
  for (const kw of keywords) {
    try {
      const res = await searchCoupang(kw, { limit, subId });
      if (res.products.length) sections.push(section(kw, res.products));
      else failed.push(`${kw} (결과 없음)`);
    } catch (e) {
      failed.push(`${kw} (${e.message})`);
    }
  }
  const html = `<!-- 쿠팡 파트너스 상품 카드 · 생성일 ${new Date().toISOString().slice(0, 10)} · 가격은 생성 시점 기준 -->
<div class="coupang-cards" style="max-width:860px;margin:0 auto;font-family:-apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo','Malgun Gothic',sans-serif;">
  <p role="note" style="margin:0 0 16px;padding:8px 12px;font-size:12px;line-height:1.5;color:#92400e;background:#fffbeb;border:1px solid #fde68a;border-radius:8px;">${esc(COUPANG_DISCLOSURE)}</p>
${title ? `  <h2 style="margin:0 0 4px;font-size:20px;">${esc(title)}</h2>\n` : ""}${sections.join("\n")}
  <p style="margin:16px 0 0;font-size:11px;color:#9ca3af;">가격·배송 조건은 변동될 수 있으며 구매 시점의 쿠팡 페이지 기준입니다.</p>
</div>
`;
  return { html, count: sections.length, failed };
}

if (process.argv[1] && process.argv[1].endsWith("coupang-cards.mjs")) {
  const argv = process.argv.slice(2);
  const arg = (n, d = null) => {
    const i = argv.indexOf(`--${n}`);
    return i === -1 ? d : (argv[i + 1] ?? d);
  };
  const kw = arg("kw");
  if (!kw) {
    console.log(`사용법: node scripts/coupang-cards.mjs --kw "키워드1,키워드2" [--limit 3] [--title "제목"] [--out 경로]`);
    process.exit(1);
  }
  const keywords = kw.split(",").map((s) => s.trim()).filter(Boolean);
  const out = resolve(arg("out", join(ROOT, "data", "cards", "coupang-cards.html")));
  const { html, count, failed } = await buildCards(keywords, { limit: Number(arg("limit", 3)), title: arg("title", "") });
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, html, "utf8");
  console.log(`✅ ${count}/${keywords.length}개 키워드 카드 생성 → ${out}`);
  if (failed.length) console.log(`⚠️ 실패: ${failed.join(", ")}`);
}
