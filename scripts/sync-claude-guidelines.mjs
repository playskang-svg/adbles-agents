#!/usr/bin/env node
/**
 * 공통 Claude 지침을 함대 전체 워크스페이스에 배포한다.
 *
 * 원본(정본)
 *   fleet/claude/GUIDELINES.md   → 각 워크스페이스 CLAUDE.md 안의 관리 블록
 *   fleet/claude/memory/*.md     → ~/.claude/projects/-workspaces-<name>/memory/
 *
 * CLAUDE.md는 마커 블록만 갈아끼우므로 저장소별 기존 내용은 그대로 남는다.
 * Codespace를 새로 만들면 메모리는 사라지므로 부트스트랩에서 다시 부르면 된다.
 *
 *   node scripts/sync-claude-guidelines.mjs [옵션]
 *     --dry-run          바꾸지 않고 무엇이 바뀔지만 출력
 *     --only=a,b         해당 워크스페이스만
 *     --skip-memory      메모리 배포 생략
 *     --skip-claude-md   CLAUDE.md 배포 생략
 *     --root=/workspaces 워크스페이스 루트 (기본 /workspaces)
 */

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(fileURLToPath(import.meta.url), '../..');
const SRC_GUIDELINES = path.join(REPO, 'fleet/claude/GUIDELINES.md');
const SRC_MEMORY = path.join(REPO, 'fleet/claude/memory');

const GUIDE_START = '<!-- FLEET:CLAUDE-GUIDELINES:START -->';
const GUIDE_END = '<!-- FLEET:CLAUDE-GUIDELINES:END -->';
const INDEX_START = '<!-- FLEET:MEMORY-INDEX:START -->';
const INDEX_END = '<!-- FLEET:MEMORY-INDEX:END -->';
const ORIGIN_NOTE =
  '<!-- 이 블록은 adbles-agents/fleet/claude/GUIDELINES.md 에서 생성된다. 여기서 고치지 말고 원본을 고친 뒤 `npm run sync:claude` 를 실행할 것. -->';

const argv = process.argv.slice(2);
const flag = (name) => argv.includes(`--${name}`);
const value = (name, fallback) => {
  const hit = argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};

const DRY = flag('dry-run');
const SKIP_MEMORY = flag('skip-memory');
const SKIP_CLAUDE_MD = flag('skip-claude-md');
const ROOT = value('root', '/workspaces');
const ONLY = value('only', '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

/** /workspaces/vpn → -workspaces-vpn (Claude Code의 프로젝트 키 규칙) */
const projectKey = (dir) => dir.replace(/\//g, '-');

function discoverWorkspaces() {
  return fs
    .readdirSync(ROOT, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .filter((name) => fs.existsSync(path.join(ROOT, name, '.git')))
    .filter((name) => ONLY.length === 0 || ONLY.includes(name))
    .sort();
}

/** 마커 사이를 body로 교체한다. 마커가 없으면 끝에 덧붙이고, 파일이 없으면 만든다. */
function upsertBlock(filePath, start, end, body, headerWhenNew) {
  const block = `${start}\n${body}\n${end}`;
  const exists = fs.existsSync(filePath);
  const before = exists ? fs.readFileSync(filePath, 'utf8') : '';

  let after;
  if (!exists) {
    after = `${headerWhenNew}\n\n${block}\n`;
  } else if (before.includes(start) && before.includes(end)) {
    const head = before.slice(0, before.indexOf(start));
    const tail = before.slice(before.indexOf(end) + end.length);
    after = `${head}${block}${tail}`;
  } else {
    after = `${before.replace(/\s*$/, '')}\n\n${block}\n`;
  }

  if (after === before) return 'unchanged';
  if (!DRY) {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, after);
  }
  if (!exists) return 'created';
  return before.includes(start) ? 'updated' : 'appended';
}

function syncClaudeMd(name) {
  const guidelines = fs.readFileSync(SRC_GUIDELINES, 'utf8').trim();
  const body = `${ORIGIN_NOTE}\n\n# 공통 운영 지침 (함대 전역)\n\n${guidelines}`;
  return upsertBlock(
    path.join(ROOT, name, 'CLAUDE.md'),
    GUIDE_START,
    GUIDE_END,
    body,
    `# ${name}`
  );
}

function syncMemory(name) {
  const dest = path.join(os.homedir(), '.claude/projects', projectKey(`${ROOT}/${name}`), 'memory');
  const files = fs.readdirSync(SRC_MEMORY).filter((f) => f.endsWith('.md') && f !== 'MEMORY.md');

  let copied = 0;
  for (const file of files) {
    const src = fs.readFileSync(path.join(SRC_MEMORY, file), 'utf8');
    const target = path.join(dest, file);
    if (fs.existsSync(target) && fs.readFileSync(target, 'utf8') === src) continue;
    if (!DRY) {
      fs.mkdirSync(dest, { recursive: true });
      fs.writeFileSync(target, src);
    }
    copied += 1;
  }

  // 인덱스는 관리 블록만 교체한다 — 프로젝트별로 쌓인 다른 메모리 줄은 보존.
  const indexBody = fs.readFileSync(path.join(SRC_MEMORY, 'MEMORY.md'), 'utf8').trim();
  if (!DRY) fs.mkdirSync(dest, { recursive: true });
  const indexState = upsertBlock(
    path.join(dest, 'MEMORY.md'),
    INDEX_START,
    INDEX_END,
    indexBody,
    '<!-- 프로젝트 메모리 인덱스 -->'
  );

  if (copied === 0 && indexState === 'unchanged') return 'unchanged';
  return `${copied}개 파일, 인덱스 ${indexState}`;
}

function main() {
  if (!fs.existsSync(SRC_GUIDELINES)) {
    console.error(`원본이 없다: ${SRC_GUIDELINES}`);
    process.exit(1);
  }

  const workspaces = discoverWorkspaces();
  if (workspaces.length === 0) {
    console.error(`${ROOT} 아래에 git 워크스페이스가 없다.`);
    process.exit(1);
  }

  console.log(`${DRY ? '[모의 실행] ' : ''}워크스페이스 ${workspaces.length}개\n`);
  console.log(`${'워크스페이스'.padEnd(22)} ${'CLAUDE.md'.padEnd(12)} 메모리`);
  console.log('-'.repeat(60));

  for (const name of workspaces) {
    const md = SKIP_CLAUDE_MD ? 'skip' : syncClaudeMd(name);
    const mem = SKIP_MEMORY ? 'skip' : syncMemory(name);
    console.log(`${name.padEnd(22)} ${String(md).padEnd(12)} ${mem}`);
  }

  console.log(
    DRY
      ? '\n모의 실행이라 아무것도 쓰지 않았다. 실제로 반영하려면 --dry-run 을 빼고 다시 실행.'
      : '\n완료. CLAUDE.md 변경분은 각 저장소에서 따로 커밋해야 다른 기기에 넘어간다.'
  );
}

main();
