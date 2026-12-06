/**
 * registry/index.mjs — 제휴링크 중앙 레지스트리 로더.
 *
 * 모든 에이전트는 링크를 여기서만 꺼낸다. 경로를 각자 하드코딩하지 않는다.
 * (예전 linkmgr 가 /Users/sgk/dev/A-factory/... 를 박아 둬서 GitHub Actions 에서
 *  파일을 못 찾고 조용히 빈 결과를 냈다.)
 *
 *   import { loadRegistry, findLinks, getLink } from "../../registry/index.mjs";
 *   findLinks({ category: "moving", keyword: "포장이사" })
 *   getLink("vpn-nordvpn")
 *
 * 찾는 순서
 *   1. AFFILIATE_REGISTRY 환경변수 (파일 경로를 직접 지정할 때)
 *   2. 이 저장소의 registry/affiliate-links.json  ← CI·Codespaces 기본
 * 맥 로컬 A-factory 원본으로 떨어지지 않는다. 원본에는 키가 있고, 로컬과 CI가 서로 다른
 * 데이터를 보면 "로컬에선 되는데 새벽 배치에선 안 된다"가 재발한다.
 * 원본을 고쳤으면 scripts/sync-registry.mjs 로 여기에 반영한다.
 */
import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

export const REGISTRY_DIR = dirname(fileURLToPath(import.meta.url));
export const REGISTRY_FILE = process.env.AFFILIATE_REGISTRY || join(REGISTRY_DIR, "affiliate-links.json");

let cache = null;

/** 레지스트리 전체. 파일이 없으면 던진다 — 빈 결과로 조용히 넘어가지 않는다. */
export function loadRegistry() {
  if (cache) return cache;
  if (!existsSync(REGISTRY_FILE)) {
    throw new Error(`제휴 레지스트리가 없습니다: ${REGISTRY_FILE}`);
  }
  cache = JSON.parse(readFileSync(REGISTRY_FILE, "utf8"));
  return cache;
}

/** 사이트별 실측 링크 목록(`키 | 플랫폼 | URL` 한 줄 형식). 없으면 빈 배열. */
export function loadSiteList(fileName) {
  const p = join(REGISTRY_DIR, "sites", fileName);
  if (!existsSync(p)) return [];
  return readFileSync(p, "utf8")
    .split("\n")
    .map((line) => line.split("|").map((s) => s.trim()))
    .filter((parts) => parts.length >= 3 && /^https?:\/\//.test(parts[2]))
    .map(([key, platform, url]) => ({ key, platform, url }));
}

/** 운영 중(active)이거나 미리 확보(collected)한 링크만. review·retired 는 내보내지 않는다. */
function usable(link) {
  return !link.status || link.status === "active" || link.status === "collected";
}

/** link_key 로 한 건. 사용 불가 상태면 undefined. */
export function getLink(key) {
  const link = loadRegistry().links?.find((l) => l.key === key);
  return link && usable(link) ? link : undefined;
}

/** 글 슬러그에 지정된 링크 (slug_map). */
export function getLinkForSlug(slug) {
  const key = loadRegistry().slug_map?.[slug];
  return key ? getLink(key) : undefined;
}

/**
 * 카테고리·키워드로 후보를 고른다. 키워드가 링크의 keywords/label 과 겹칠수록 앞에 온다.
 * @param {{ category?: string | string[], keyword?: string, limit?: number }} q
 */
export function findLinks({ category, keyword, limit = 5 } = {}) {
  const cats = category ? (Array.isArray(category) ? category : [category]) : null;
  const kw = (keyword ?? "").toLowerCase().trim();

  return (loadRegistry().links ?? [])
    .filter(usable)
    .filter((l) => !cats || cats.includes(l.category))
    .map((l) => {
      let score = 0;
      if (kw) {
        const kws = (l.keywords ?? []).map((k) => String(k).toLowerCase());
        if (kws.some((k) => kw.includes(k) || k.includes(kw))) score += 3;
        const label = (l.label ?? "").toLowerCase();
        if (label && (kw.includes(label) || label.includes(kw))) score += 2;
      }
      return { link: l, score };
    })
    .filter((x) => !kw || x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.link);
}

/** 레지스트리 요약 — 에이전트 로그 첫 줄에 찍어 두면 어느 버전을 봤는지 남는다. */
export function registryInfo() {
  const r = loadRegistry();
  return {
    version: r.version,
    syncedAt: r.synced_at,
    linkCount: r.links?.length ?? 0,
    categories: [...new Set((r.links ?? []).map((l) => l.category))],
  };
}
