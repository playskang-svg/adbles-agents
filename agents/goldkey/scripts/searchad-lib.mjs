/**
 * 네이버 검색광고 API 공용 모듈. searchad.mjs 와 goldkey.mjs 가 함께 쓴다.
 * 자격증명은 읽기만 하고 절대 출력하지 않는다.
 */
import { createHmac } from "node:crypto";
import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const BASE = "https://api.searchad.naver.com";

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const num = (v) => (typeof v === "number" ? v : Number(String(v).replace(/[^0-9]/g, "")) || 0);

/** 키가 없으면 null. 호출부가 자동완성으로 물러설 수 있게 한다. */
export function credsOrNull() {
  const envFile = join(ROOT, ".env");
  if (existsSync(envFile)) {
    for (const line of readFileSync(envFile, "utf8").split("\n")) {
      const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.+?)\s*$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
    }
  }
  const c = {
    apiKey: process.env.NAVER_AD_API_KEY,
    secret: process.env.NAVER_AD_SECRET_KEY,
    customer: process.env.NAVER_AD_CUSTOMER_ID,
  };
  return c.apiKey && c.secret && c.customer ? c : null;
}

export function creds() {
  const c = credsOrNull();
  if (c) return c;
  console.error(`검색광고 API 자격증명이 없다.

  ${join(ROOT, ".env")} 에 세 줄을 넣는다:
    NAVER_AD_API_KEY=...
    NAVER_AD_SECRET_KEY=...
    NAVER_AD_CUSTOMER_ID=...

  발급: searchad.naver.com → 도구 → API 사용 관리`);
  process.exit(1);
}

const sign = (ts, method, path, secret) =>
  createHmac("sha256", secret).update(`${ts}.${method}.${path}`).digest("base64");

/**
 * 키워드도구. hintKeywords 는 한 번에 5개까지.
 * 힌트에 넣은 키워드뿐 아니라 **연관 키워드를 검색량과 함께** 무더기로 돌려준다.
 * 이게 이 API의 진짜 값어치다 — 발굴 엔진으로 쓴다.
 */
export async function keywordTool(keywords, c) {
  const path = "/keywordstool";
  const ts = Date.now().toString();
  const qs = new URLSearchParams({
    hintKeywords: keywords.map((k) => k.replace(/\s/g, "")).join(","),
    showDetail: "1",
  });
  const res = await fetch(`${BASE}${path}?${qs}`, {
    headers: {
      "X-Timestamp": ts,
      "X-API-KEY": c.apiKey,
      "X-Customer": String(c.customer),
      "X-Signature": sign(ts, "GET", path, c.secret),
    },
  });
  if (!res.ok) {
    // 401/403 자격증명, 429 호출 한도. 구분해 알리고 무한 재시도하지 않는다.
    throw new Error(res.status === 429 ? "호출 한도 초과" : res.status === 401 || res.status === 403 ? "자격증명 오류" : `HTTP ${res.status}`);
  }
  const j = await res.json();
  return (j.keywordList ?? []).map((k) => ({
    keyword: k.relKeyword,
    pc: num(k.monthlyPcQcCnt),
    mobile: num(k.monthlyMobileQcCnt),
    total: num(k.monthlyPcQcCnt) + num(k.monthlyMobileQcCnt),
    comp: k.compIdx,        // 낮음 / 중간 / 높음
    adDepth: num(k.plAvgDepth),
  }));
}
