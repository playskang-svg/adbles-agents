#!/usr/bin/env node
/**
 * coupang-client.mjs — Coupang Partners Open API HMAC-SHA256 Client
 * 
 * 쿠팡 파트너스 검색 API 공식 연동 모듈:
 * - HMAC-SHA256 서명 자동 생성 (node:crypto 내장 모듈 사용)
 * - 환경변수 또는 ~/dev/A-factory/affiliate-links.json 에서 안전하게 자격증명 로드
 * - 실시간 상품 검색 및 로켓배송/가격/이미지/파트너스 딥링크 추출
 * - 로컬 캐시(data/coupang-cache.json)를 통한 중복 호출 방지 및 속도 최적화
 */

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createHmac } from "node:crypto";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const CACHE_FILE = join(ROOT, "data", "coupang-cache.json");
const CS_BASE = "/workspaces/isatipsadbles/data";
const A_FACTORY_FILE = existsSync(join(CS_BASE, "affiliate-links.json")) ? join(CS_BASE, "affiliate-links.json") : "/Users/sgk/dev/A-factory/affiliate-links.json";

const API_HOST = "https://api-gateway.coupang.com";
const SEARCH_PATH = "/v2/providers/affiliate_open_api/apis/openapi/products/search";
export const COUPANG_DISCLOSURE = "이 포스팅은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.";

/**
 * 자격증명을 안전하게 로드한다.
 * 우선순위: 1. process.env 2. A-factory/affiliate-links.json
 */
export function getCredentials() {
  let accessKey = process.env.COUPANG_ACCESS_KEY;
  let secretKey = process.env.COUPANG_SECRET_KEY;

  if (!accessKey || !secretKey) {
    if (existsSync(A_FACTORY_FILE)) {
      try {
        const af = JSON.parse(readFileSync(A_FACTORY_FILE, "utf8"));
        if (af.coupang?.access_key && af.coupang?.secret_key) {
          accessKey = af.coupang.access_key;
          secretKey = af.coupang.secret_key;
        }
      } catch (e) {
        // ignore error
      }
    }
  }

  return { accessKey, secretKey };
}

function signedDate() {
  return new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "").slice(2);
}

function createAuthorization(method, path, query, accessKey, secretKey) {
  const datetime = signedDate();
  const message = `${datetime}${method}${path}${query}`;
  const signature = createHmac("sha256", secretKey).update(message).digest("hex");
  return `CEA algorithm=HmacSHA256, access-key=${accessKey}, signed-date=${datetime}, signature=${signature}`;
}

function loadCache() {
  if (!existsSync(CACHE_FILE)) return {};
  try {
    return JSON.parse(readFileSync(CACHE_FILE, "utf8"));
  } catch {
    return {};
  }
}

function saveCache(cache) {
  try {
    writeFileSync(CACHE_FILE, JSON.stringify(cache, null, 2), "utf8");
  } catch (e) {
    console.error("쿠팡 캐시 저장 실패:", e.message);
  }
}

/**
 * 키워드로 쿠팡 상품을 검색한다.
 * @param {string} keyword - 검색할 상품 키워드
 * @param {object} options - { limit, subId, bypassCache }
 */
export async function searchCoupang(keyword, options = {}) {
  const { limit = 3, subId = "linkmgr", bypassCache = false } = options;
  if (!keyword) throw new Error("검색 키워드가 필요합니다.");

  const cacheKey = `${keyword.trim().toLowerCase()}:${limit}`;
  const cache = loadCache();

  // 24시간 이내 캐시 확인
  const now = Date.now();
  if (!bypassCache && cache[cacheKey] && (now - cache[cacheKey].timestamp < 86400000)) {
    return {
      keyword,
      fromCache: true,
      disclosure: COUPANG_DISCLOSURE,
      products: cache[cacheKey].products
    };
  }

  const { accessKey, secretKey } = getCredentials();
  if (!accessKey || !secretKey) {
    throw new Error("쿠팡 파트너스 API 자격증명(COUPANG_ACCESS_KEY, COUPANG_SECRET_KEY)을 찾을 수 없습니다.");
  }

  const queryParams = { keyword: keyword.trim(), limit: String(limit) };
  if (subId) queryParams.subId = subId;
  const query = new URLSearchParams(queryParams).toString();

  const auth = createAuthorization("GET", SEARCH_PATH, query, accessKey, secretKey);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);

  try {
    const res = await fetch(`${API_HOST}${SEARCH_PATH}?${query}`, {
      headers: {
        Authorization: auth,
        "Content-Type": "application/json;charset=UTF-8"
      },
      signal: controller.signal
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`쿠팡 API 호출 실패 (${res.status}): ${errText}`);
    }

    const json = await res.json();
    const rawList = Array.isArray(json.data) ? json.data : (json.data?.productData || []);

    const products = rawList.map((item) => ({
      id: String(item.productId || ""),
      name: item.productName || "",
      price: typeof item.productPrice === "number" ? item.productPrice : null,
      priceFormatted: typeof item.productPrice === "number" ? `${item.productPrice.toLocaleString()}원` : "가격 정보 확인",
      imageUrl: item.productImage || null,
      url: item.productUrl || "",
      isRocket: Boolean(item.isRocket),
      isFreeShipping: Boolean(item.isFreeShipping)
    })).filter((p) => p.name && p.url);

    // 캐시 저장
    cache[cacheKey] = {
      timestamp: now,
      products
    };
    saveCache(cache);

    return {
      keyword,
      fromCache: false,
      disclosure: COUPANG_DISCLOSURE,
      products
    };
  } finally {
    clearTimeout(timer);
  }
}

// 직접 CLI 실행 시
if (process.argv[1] && process.argv[1].endsWith("coupang-client.mjs")) {
  const argv = process.argv.slice(2);
  const arg = (n, d = null) => {
    const i = argv.indexOf(`--${n}`);
    return i === -1 ? d : (argv[i + 1] ?? true);
  };
  const kw = arg("kw");
  const limit = Number(arg("limit", 3));

  if (!kw || kw === true) {
    console.log(`사용법: node scripts/coupang-client.mjs --kw "<검색어>" [--limit 3]`);
    process.exit(1);
  }

  console.log(`🔍 쿠팡 파트너스 API 상품 검색: "${kw}" (최대 ${limit}건)...\n`);
  searchCoupang(kw, { limit })
    .then((res) => {
      console.log(`결과 (${res.fromCache ? "로컬 캐시" : "실시간 API"}): 총 ${res.products.length}건\n`);
      for (const [idx, p] of res.products.entries()) {
        console.log(`[${idx + 1}] ${p.name}`);
        console.log(`    가격: ${p.priceFormatted} | 로켓배송: ${p.isRocket ? "🚀 로켓" : "일반"} | 무료배송: ${p.isFreeShipping ? "무료" : "유료"}`);
        console.log(`    링크: ${p.url}`);
        if (p.imageUrl) console.log(`    이미지: ${p.imageUrl}`);
        console.log();
      }
      console.log(`📌 법적 고지 문구:`);
      console.log(`   "${res.disclosure}"`);
    })
    .catch((err) => {
      console.error("❌ 오류 발생:", err.message);
      process.exit(1);
    });
}
