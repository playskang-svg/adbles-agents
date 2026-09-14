#!/usr/bin/env node
/**
 * 맥 로컬 발행기 — 함대 저장소를 돌며 밀린 대기열을 집필·수정한다.
 *
 * 여기가 요금제로 도는 유일한 곳이다. Claude Code 구독 인증은 맥 키체인에 있고
 * 클라우드 러너는 그걸 읽을 수 없다. 그래서 LLM이 필요한 일만 여기로 내렸다.
 *
 * ANTHROPIC_API_KEY 를 명시적으로 지운다 — 환경에 남아 있으면 claude가 그걸 먼저 집어
 * 요금제 대신 API 과금으로 넘어간다. 아무 경고 없이.
 *
 *   node fleet-publish.mjs run                  # 대기열 있는 곳 전부
 *   node fleet-publish.mjs run --site isatips   # 한 곳만
 *   node fleet-publish.mjs run --dry-run        # 집필까지만, 커밋·푸시 안 함
 *   node fleet-publish.mjs status               # 어디에 뭐가 밀려 있나
 */
import { readFileSync, writeFileSync, existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";
import { execFileSync, spawnSync } from "node:child_process";
import { ROOT, fleet, arg, flag } from "../runner/profile.mjs";

const expand = (p) => p.replace(/^~/, homedir());
const MODEL = arg("model", "claude-opus-5");

// 요금제로만 돈다. 환경에 키가 있으면 claude가 그쪽을 먼저 쓴다 — 조용히 과금된다.
const ENV = { ...process.env };
delete ENV.ANTHROPIC_API_KEY;
delete ENV.ANTHROPIC_AUTH_TOKEN;

const git = (dir, args, allowFail = true) => {
  try { return execFileSync("git", ["--no-optional-locks", ...args], { cwd: dir, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim(); }
  catch (e) { if (allowFail) return null; throw e; }
};

function queues(dir) {
  const q = join(dir, ".fleet", "queue");
  return ["publish.json", "linkfix.json", "affiliate.json"]
    .map((f) => join(q, f))
    .filter(existsSync)
    .map((f) => ({ file: f, job: JSON.parse(readFileSync(f, "utf8")) }));
}

/** 대화형 세션이 아니므로 claude 출력을 그대로 흘려보낸다 — 무슨 일이 벌어지는지 보여야 한다. */
function claude(dir, prompt, { allowWrite = true } = {}) {
  const tools = allowWrite
    ? "Read Edit Write Grep Glob Bash(node *) Bash(npm run *) Bash(git diff*) Bash(git status*)"
    : "";
  const args = [
    "--print", prompt,
    "--model", MODEL,
    "--permission-mode", allowWrite ? "acceptEdits" : "default",
    "--add-dir", ROOT,
    "--allowedTools", tools,
    "--disallowedTools", allowWrite ? "WebFetch Bash(git push*) Bash(git commit*)" : "Read Write Edit Bash WebFetch Grep Glob",
  ];
  const r = spawnSync("claude", args, { cwd: dir, env: ENV, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"], timeout: 1800000 });
  if (r.error) throw new Error(`claude 실행 실패: ${r.error.message}`);
  if (r.status !== 0) throw new Error(`claude 종료코드 ${r.status}`);
  return r.stdout || "";
}

function runOne(s) {
  const dir = expand(s.localDir);
  const tag = s.label;
  if (!existsSync(join(dir, ".git"))) return { site: s.key, skipped: "git 저장소 아님" };

  // 규칙: 작업 시작할 때 pull 먼저. 이력이 갈라져 있으면 손대지 않는다.
  git(dir, ["fetch", "origin"]);
  const branch = git(dir, ["rev-parse", "--abbrev-ref", "HEAD"]) || "main";
  if (git(dir, ["rev-parse", "--verify", "--quiet", `origin/${branch}`])) {
    if (!git(dir, ["merge-base", branch, `origin/${branch}`])) {
      return { site: s.key, skipped: "로컬과 원격 이력이 갈라져 있다" };
    }
    git(dir, ["pull", "--rebase", "--autostash", "origin", branch]);
  }

  const qs = queues(dir);
  if (!qs.length) return { site: s.key, skipped: "대기열 없음" };

  // 남의 미커밋 변경 위에서 작업하지 않는다 — 커밋할 때 섞여 올라간다.
  const dirty = (git(dir, ["status", "--porcelain"]) || "").split("\n")
    .filter((l) => l && !l.includes(".fleet/"));
  if (dirty.length) return { site: s.key, skipped: `미커밋 변경 ${dirty.length}건이 있다` };

  const done = [];
  let stashed = 0;
  for (const { file, job } of qs) {
    console.log(`\n${"━".repeat(60)}\n▶ ${tag} — ${job.type}\n${"━".repeat(60)}`);

    if (job.type === "publish") {
      // 한 번에 여러 제목을 맡기면 모델이 첫 글만 작성하고도 성공 종료할 수 있다.
      // 한 편씩 처리하고, 성공한 제목만 대기열에서 제거해 나머지가 유실되지 않게 한다.
      const currentTitles = (job.titles || []).slice(0, 1);
      if (!currentTitles.length) { rmSync(file); continue; }
      writeFileSync(join(dir, ".fleet", "titles.json"), JSON.stringify(currentTitles, null, 2));
      writeFileSync(join(dir, ".fleet", "links.json"), JSON.stringify(job.links || [], null, 2));
      execFileSync("node", [join(ROOT, "runner", "build-prompt.mjs"),
        "--site", s.key, "--stage", "postgen",
        "--titles", join(dir, ".fleet", "titles.json"),
        "--links", join(dir, ".fleet", "links.json"),
        "--out", join(dir, ".fleet", "prompt.md")], { stdio: "inherit" });

      claude(dir, readFileSync(join(dir, ".fleet", "prompt.md"), "utf8"));

      // 품질 게이트 — 심사관도 여기서 요금제로 돈다.
      const gate = spawnSync("node", [join(ROOT, "runner", "quality-gate.mjs"), "--site", s.key,
        "--report", join(dir, ".fleet", "gate.json"), "--judge-via", "cli", "--model", MODEL],
        { cwd: dir, env: ENV, stdio: "inherit" });
      for (const f of ["titles.json", "links.json", "prompt.md", "gate.json"]) {
        const p = join(dir, ".fleet", f); if (existsSync(p)) rmSync(p);
      }
      if (gate.status !== 0) {
        console.log(`\n✖ ${tag} 품질 게이트 반려 — 재고에 넣지 않습니다. 대기열은 남겨 둡니다.\n`);
        git(dir, ["checkout", "--", "."]);
        return { site: s.key, failed: "품질 게이트 반려" };
      }
      if (flag("dry-run")) {
        console.log(`\n미리보기 — ${tag} 변경을 작업 트리에 남겨 둡니다. git diff 로 확인하세요.\n`);
        return { site: s.key, dryRun: true, done: ["publish"] };
      }
      // 글은 재고로 들어간다. 지금 내보내지 않는다 —
      // 한 번에 몰아 쓴 것을 한 번에 뿌리면 발행이 뭉치고 그다음이 빈다.
      const st = spawnSync("node", [join(ROOT, "runner", "inventory.mjs"), "stash", "--site", s.key,
        "--title", job.titles[0]?.title || "", "--keyword", job.titles[0]?.keyword || ""],
        { cwd: dir, stdio: "inherit" });
      if (st.status !== 0) return { site: s.key, failed: "재고 저장 실패" };
      stashed++;
      const remaining = (job.titles || []).slice(currentTitles.length);
      if (remaining.length) {
        writeFileSync(file, JSON.stringify({ ...job, titles: remaining }, null, 2) + "\n");
        done.push(job.type);
        // 사이트당 한 편만 만든다. 다음 실행이 다음 제목을 이어서 처리한다.
        break;
      }
    } else if (job.type === "linkfix" || job.type === "affiliate") {
      // 링크 수정과 제휴 갱신은 재고로 미루지 않는다.
      // 깨진 링크나 품절 상품을 며칠 방치할 이유가 없다.
      claude(dir, job.instructions);
      if (flag("dry-run")) {
        console.log(`\n미리보기 — ${tag} 링크 수정을 작업 트리에 남겨 둡니다.\n`);
        return { site: s.key, dryRun: true, done: ["linkfix"] };
      }
      // 링크 수정은 재고로 미루지 않는다. 깨진 링크를 며칠 방치할 이유가 없다.
    }

    rmSync(file);
    done.push(job.type);
  }

  if (!git(dir, ["status", "--porcelain"])) return { site: s.key, skipped: "변경 없음 (대기열만 정리)" };

  const stage = done.includes("linkfix") ? "linkfix"
              : done.includes("affiliate") ? "affiliate"
              : "inventory";
  const r = spawnSync("node", [join(ROOT, "runner", "commit.mjs"), "--site", s.key, "--stage", stage],
    { cwd: dir, stdio: "inherit" });
  if (r.status !== 0) return { site: s.key, failed: "커밋·푸시 실패" };
  return { site: s.key, published: true, stashed, done };
}

function cmdRun() {
  const only = arg("site");
  const sites = fleet().sites.filter((s) => !only || s.key === only);

  // claude 가 요금제로 붙어 있는지 먼저 본다. 없으면 전부 헛돈다.
  const probe = spawnSync("claude", ["--version"], { env: ENV, encoding: "utf8" });
  if (probe.status !== 0) {
    console.error("\n✖ claude CLI 를 찾을 수 없습니다. 맥에서 실행하고 있는지 확인하세요.\n");
    process.exit(1);
  }
  console.log(`\n▶ 함대 발행 — ${sites.length}개 사이트 · 모델 ${MODEL} · 요금제 인증`);
  if (process.env.ANTHROPIC_API_KEY) console.log("  ⚠ 환경에 ANTHROPIC_API_KEY 가 있지만 이 실행에서는 무시합니다 (요금제로 돕니다)");

  const results = [];
  for (const s of sites) {
    try { results.push(runOne(s)); }
    catch (e) { results.push({ site: s.key, failed: String(e.message).slice(0, 200) }); }
  }

  console.log(`\n${"━".repeat(60)}\n결과\n${"━".repeat(60)}`);
  for (const r of results) {
    const s = fleet().sites.find((x) => x.key === r.site);
    if (r.published) console.log(`  ✓ ${s.label.padEnd(14)} ${r.done.join(", ")} 발행·푸시`);
    else if (r.dryRun) console.log(`  ◦ ${s.label.padEnd(14)} ${r.done.join(", ")} 미리보기`);
    else if (r.failed) console.log(`  ✖ ${s.label.padEnd(14)} ${r.failed}`);
    else console.log(`  · ${s.label.padEnd(14)} ${r.skipped}`);
  }
  const n = results.filter((r) => r.published).length;
  console.log(`\n발행 ${n}건. 푸시된 저장소는 Actions가 빌드·배포·색인까지 이어서 합니다.\n`);
}

function cmdStatus() {
  console.log(`\n▶ 대기열 현황\n`);
  let total = 0;
  for (const s of fleet().sites) {
    const dir = expand(s.localDir);
    if (!existsSync(dir)) continue;
    const qs = queues(dir);
    if (!qs.length) continue;
    for (const { job } of qs) {
      const age = Math.round((Date.now() - new Date(job.createdAt)) / 3600000);
      const what = job.type === "publish" ? `글 ${job.titles.length}건` : `링크결함 ${job.fixable}건`;
      console.log(`  ${s.label.padEnd(14)} ${job.type.padEnd(8)} ${what.padEnd(14)} ${age}시간 전`);
      total++;
    }
  }
  console.log(total ? `\n대기 ${total}건. \`node scripts/fleet-publish.mjs run\` 으로 처리합니다.\n`
                    : `  밀린 것이 없습니다.\n`);
}

const table = { run: cmdRun, status: cmdStatus };
(table[process.argv[2]] || (() => {
  console.error(`사용법:
  node fleet-publish.mjs run    [--site <key>] [--dry-run] [--model claude-opus-5]
  node fleet-publish.mjs status`);
  process.exit(1);
}))();
