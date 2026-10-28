// all.adbles.com — 함대 사이트를 클러스터로 묶어 한 화면에서 보는 대시보드
//   GET /                 페이지
//   GET /api/sites        공개 정보(사이트·클러스터·주제축)
//   GET /api/live?site=k  사이트 1개 실시간 점검(홈 응답·제목·사이트맵) — 10분 캐시
//   GET /api/ops          운영 정보(저장소·sitemgr 롤업) — DASH_KEY 쿠키 필요
//   GET /?key=...         DASH_KEY 로그인, /logout 로그아웃
import data from "./data.generated.json";
import { PAGE } from "./page.js";

const LIVE_TTL = 600;
const UA = "Mozilla/5.0 (compatible; adbles-dashboard/1.0; +https://all.adbles.com)";
const NOINDEX = { "x-robots-tag": "noindex, nofollow", "referrer-policy": "no-referrer" };

const json = (body, init = {}) =>
  new Response(JSON.stringify(body), {
    ...init,
    headers: { "content-type": "application/json; charset=utf-8", ...NOINDEX, ...(init.headers || {}) },
  });

function cookie(req, name) {
  const m = (req.headers.get("cookie") || "").match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`));
  return m ? decodeURIComponent(m[1]) : null;
}

async function sha256(s) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// 쿠키에는 키 원문 대신 해시를 넣는다
async function authed(req, env) {
  if (!env.DASH_KEY) return false;
  const c = cookie(req, "dk");
  return !!c && c === (await sha256(env.DASH_KEY));
}

async function get(url, ms = 8000) {
  const t0 = Date.now();
  try {
    const res = await fetch(url, { headers: { "user-agent": UA }, redirect: "follow", signal: AbortSignal.timeout(ms) });
    const text = res.ok ? (await res.text()).slice(0, 2_000_000) : "";
    return { status: res.status, ok: res.ok, ms: Date.now() - t0, text, finalUrl: res.url };
  } catch (e) {
    return { status: 0, ok: false, ms: Date.now() - t0, text: "", error: String(e?.name || e) };
  }
}

const decode = (s) =>
  s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim();

export function parseSitemap(xml) {
  const isIndex = /<sitemapindex[\s>]/i.test(xml);
  const blocks = xml.match(isIndex ? /<sitemap>[\s\S]*?<\/sitemap>/gi : /<url>[\s\S]*?<\/url>/gi) || [];
  const items = blocks.map((b) => ({
    loc: decode((b.match(/<loc>([\s\S]*?)<\/loc>/i) || [])[1] || ""),
    lastmod: decode((b.match(/<lastmod>([\s\S]*?)<\/lastmod>/i) || [])[1] || "") || null,
  })).filter((i) => i.loc);
  return { isIndex, items };
}

async function probe(site) {
  const base = `https://${site.domain}`;
  const [home, sm] = await Promise.all([get(`${base}/`), get(`${base}/sitemap.xml`)]);
  const title = decode((home.text.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || "");

  let urls = [];
  let sitemapStatus = sm.status;
  if (sm.ok) {
    const top = parseSitemap(sm.text);
    if (top.isIndex) {
      // 하위 사이트맵은 최대 8개까지 — Worker 서브요청 한도 안에서
      const kids = await Promise.all(top.items.slice(0, 8).map((i) => get(i.loc)));
      for (const k of kids) if (k.ok) urls.push(...parseSitemap(k.text).items);
    } else urls = top.items;
  }
  const dated = urls.filter((u) => u.lastmod && !Number.isNaN(Date.parse(u.lastmod)));
  dated.sort((a, b) => Date.parse(b.lastmod) - Date.parse(a.lastmod));
  const weekAgo = Date.now() - 7 * 864e5;

  return {
    key: site.key,
    checkedAt: new Date().toISOString(),
    home: { status: home.status, ok: home.ok, ms: home.ms, error: home.error || null, title },
    sitemap: {
      status: sitemapStatus,
      count: urls.length,
      lastmod: dated[0]?.lastmod || null,
      week: dated.filter((u) => Date.parse(u.lastmod) >= weekAgo).length,
      recent: dated.slice(0, 6),
    },
  };
}

const publicSite = ({ ops, ...rest }) => rest;

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);

    if (url.pathname === "/robots.txt")
      return new Response("User-agent: *\nDisallow: /\n", { headers: { "content-type": "text/plain", ...NOINDEX } });

    if (url.pathname === "/logout")
      return new Response(null, { status: 302, headers: { location: "/", "set-cookie": "dk=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Lax" } });

    if (url.pathname === "/" && url.searchParams.has("key")) {
      if (!env.DASH_KEY || url.searchParams.get("key") !== env.DASH_KEY)
        return new Response("키가 맞지 않습니다", { status: 403, headers: { "content-type": "text/plain; charset=utf-8", ...NOINDEX } });
      const v = await sha256(env.DASH_KEY);
      return new Response(null, {
        status: 302,
        headers: { location: "/", "set-cookie": `dk=${v}; Path=/; Max-Age=2592000; Secure; HttpOnly; SameSite=Lax` },
      });
    }

    if (url.pathname === "/") {
      return new Response(PAGE, {
        headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache", ...NOINDEX },
      });
    }

    if (url.pathname === "/api/sites") {
      return json({
        builtAt: data.builtAt,
        rollupAt: data.rollupAt,
        authed: await authed(req, env),
        opsEnabled: !!env.DASH_KEY,
        sites: data.sites.map(publicSite),
      });
    }

    if (url.pathname === "/api/ops") {
      if (!(await authed(req, env))) return json({ error: "unauthorized" }, { status: 401 });
      return json({ rollupAt: data.rollupAt, ops: Object.fromEntries(data.sites.map((s) => [s.key, s.ops])) });
    }

    if (url.pathname === "/api/live") {
      const site = data.sites.find((s) => s.key === url.searchParams.get("site"));
      if (!site) return json({ error: "unknown site" }, { status: 404 });

      const fresh = url.searchParams.has("fresh");
      const cache = caches.default;
      const cacheKey = new Request(`https://all.adbles.com/__live/${site.key}`);
      if (!fresh) {
        const hit = await cache.match(cacheKey);
        if (hit) return hit;
      }
      const res = json(await probe(site), { headers: { "cache-control": `public, max-age=${LIVE_TTL}` } });
      ctx.waitUntil(cache.put(cacheKey, res.clone()));
      return res;
    }

    return new Response("Not found", { status: 404, headers: NOINDEX });
  },
};
