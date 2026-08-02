#!/usr/bin/env node
/**
 * 交叉引用完整性檢查
 *
 * 本 Power 的 steering 之間大量互相引用章節編號（例如 `weapon-stats.md` §2.3）。
 * 章節一旦重排，這些引用會靜默失效——讀者被導到不存在的地方，而沒有任何錯誤訊息。
 *
 * 這支腳本掃描 POWER.md 與 steering/*.md，抽出所有 `檔名.md` §編號 形式的引用，
 * 驗證目標檔案存在、且該編號確實對應一個標題。
 *
 * 退出碼：0 = 全部解析成功；1 = 有斷掉的引用。
 */

import { readFileSync, readdirSync } from 'node:fs';
import { join, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

/** 本 Power 之外的 Power，引用它們的章節無法在本 repo 內驗證 */
const EXTERNAL_POWERS = new Set([
  'server-authority.md',
  'latency-compensation.md',
  'anti-cheat.md',
]);

function loadDocs() {
  const docs = new Map();
  docs.set('POWER.md', readFileSync(join(ROOT, 'POWER.md'), 'utf8'));
  const steeringDir = join(ROOT, 'steering');
  for (const f of readdirSync(steeringDir).filter((f) => f.endsWith('.md'))) {
    docs.set(basename(f), readFileSync(join(steeringDir, f), 'utf8'));
  }
  return docs;
}

/** 抽出檔案裡所有帶編號的標題，例如 "## 2.3 xxx" 或 "### 4.2. xxx" → "2.3" / "4.2" */
function extractSections(text) {
  const sections = new Set();
  const re = /^#{2,4}\s+(\d+(?:\.\d+)*)\.?\s/gm;
  let m;
  while ((m = re.exec(text)) !== null) sections.add(m[1]);
  return sections;
}

function sortSections(set) {
  return [...set].sort((a, b) => {
    const pa = a.split('.').map(Number);
    const pb = b.split('.').map(Number);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
      const d = (pa[i] ?? 0) - (pb[i] ?? 0);
      if (d !== 0) return d;
    }
    return 0;
  });
}

function main() {
  const docs = loadDocs();
  const sections = new Map();
  for (const [name, text] of docs) sections.set(name, extractSections(text));

  const verbose = process.argv.includes('--verbose');
  if (verbose) {
    console.log('=== 各檔案的章節編號 ===');
    for (const name of [...sections.keys()].sort()) {
      console.log(`${name}: ${sortSections(sections.get(name)).join(', ') || '(無編號章節)'}`);
    }
    console.log('');
  }

  // `檔名.md` §X.Y  — 允許 § 前後有空白
  const refRe = /`([a-z0-9-]+\.md)`\s*§\s*(\d+(?:\.\d+)*)/g;

  const broken = [];
  const external = [];
  let resolved = 0;

  for (const [src, text] of docs) {
    const lines = text.split('\n');
    lines.forEach((line, i) => {
      let m;
      refRe.lastIndex = 0;
      while ((m = refRe.exec(line)) !== null) {
        const [, target, sec] = m;
        if (EXTERNAL_POWERS.has(target)) {
          external.push({ src, line: i + 1, target, sec });
          continue;
        }
        if (!docs.has(target)) {
          broken.push({ src, line: i + 1, target, sec, reason: '目標檔案不存在' });
          continue;
        }
        if (sections.get(target).has(sec)) {
          resolved++;
        } else {
          broken.push({
            src,
            line: i + 1,
            target,
            sec,
            reason: `目標檔案沒有 §${sec}（實際有：${sortSections(sections.get(target)).join(', ')}）`,
          });
        }
      }
    });
  }

  console.log(`交叉引用檢查：解析成功 ${resolved} 筆，外部 Power ${external.length} 筆（不驗證），斷掉 ${broken.length} 筆`);

  if (external.length && verbose) {
    console.log('\n外部 Power 引用（需人工於該 Power 更新時複查）：');
    for (const e of external) console.log(`  ${e.src}:${e.line} → \`${e.target}\` §${e.sec}`);
  }

  if (broken.length) {
    console.error('\n斷掉的引用：');
    for (const b of broken) {
      console.error(`  ${b.src}:${b.line} → \`${b.target}\` §${b.sec}`);
      console.error(`      ${b.reason}`);
    }
    process.exit(1);
  }

  console.log('全部引用有效。');
}

main();
