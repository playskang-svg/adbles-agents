// fleet.json(정본) + profiles + sitemgr 롤업 → src/data.generated.json
// 런타임에 GitHub 를 읽지 않도록 배포 시점에 묶는다. 롤업은 매일 재배포로 갱신된다.
import { readFileSync, writeFileSync, existsSync } from "node:fs";

const root = new URL("../", import.meta.url);
const has = (p) => existsSync(new URL(p, root));
const read = (p) => JSON.parse(readFileSync(new URL(p, root), "utf8"));

const fleet = read("fleet/fleet.json");
const rollupPath = "agents/sitemgr/data/fleet-latest.json";
const rollup = has(rollupPath) ? read(rollupPath) : null;
const rows = Object.fromEntries((rollup?.rows || []).map((r) => [r.key, r]));

const sites = fleet.sites.map((s) => {
  const pPath = `fleet/profiles/${s.key}.json`;
  const p = has(pPath) ? read(pPath) : {};
  const r = rows[s.key];
  return {
    key: s.key,
    label: s.label,
    domain: s.domain,
    cluster: s.cluster || "미분류",
    pipeline: s.pipeline || {},
    reader: p.persona?.reader || "",
    axes: p.topics?.axes || [],
    engine: p.search?.primaryEngine || "",
    // 운영 정보 — DASH_KEY 인증이 있을 때만 응답에 실린다
    ops: {
      repo: s.repo,
      note: s.note || "",
      health: r?.health || null,
      checkedAt: r?.checkedAt || null,
      blockers: r?.blockers || [],
      warnings: r?.warnings || [],
      workflows: (r?.workflows || []).map((w) => ({ name: w.name, last: w.last, recentFailures: w.recentFailures })),
    },
  };
});

const out = { builtAt: new Date().toISOString(), rollupAt: rollup?.at || null, sites };
writeFileSync(new URL("src/data.generated.json", import.meta.url), JSON.stringify(out));
console.log(`data.generated.json: ${sites.length} sites, rollup ${out.rollupAt || "없음"}`);
