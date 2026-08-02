#!/usr/bin/env node
/**
 * templates/ 驗證
 *
 * templates 若與 tools/ 的實際欄位名脫節，使用者拿範本去跑會失敗 —— 而且是靜默失敗
 * （欄位名錯了通常得到 undefined，不是錯誤）。這支腳本確保範本一直是可用的。
 *
 * 檢查項目：
 *   1. 所有 .json 語法合法
 *   2. 武器表範本有必要欄位，且能被 weapon-table.mjs 實際載入並跑完稽核
 *   3. 每個擴散數值都標明了分佈型態（recoil-and-spread.md §4.2 的硬性要求）
 *   4. 標為 isNegativeExample / 檔名含 failure 的範本確實會被檢定抓到
 *
 * 退出碼：0 = 全部通過；1 = 有問題。
 */

import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildMatrix, dominanceTest, differentiationTest, auditTable, DEFAULT_MARGIN } from './weapon-table.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const TEMPLATES = join(ROOT, 'templates');

const VALID_DISTRIBUTIONS = new Set(['area-uniform', 'radius-uniform', 'gaussian']);

const problems = [];
const notes = [];
let checked = 0;

const fail = (file, msg) => problems.push(`${file}: ${msg}`);

/** 遞迴收集所有 .json */
function collectJson(dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...collectJson(p));
    else if (entry.name.endsWith('.json')) out.push(p);
  }
  return out;
}

function relative(p) {
  return p.slice(ROOT.length + 1);
}

// ── 1. JSON 語法 ──────────────────────────────────────────────
if (!existsSync(TEMPLATES)) {
  console.error('找不到 templates/ 目錄');
  process.exit(1);
}

const jsonFiles = collectJson(TEMPLATES);
const parsed = new Map();

for (const f of jsonFiles) {
  checked++;
  try {
    parsed.set(f, JSON.parse(readFileSync(f, 'utf8')));
  } catch (e) {
    fail(relative(f), `JSON 語法錯誤 — ${e.message}`);
  }
}

// ── 2. 武器表範本 ────────────────────────────────────────────
for (const [f, data] of parsed) {
  const rel = relative(f);
  if (!rel.includes('weapon-tables')) continue;

  // 必要欄位
  for (const field of ['name', 'context', 'bands', 'weapons']) {
    if (data[field] == null) fail(rel, `缺少必要欄位 "${field}"`);
  }
  if (data.context && data.context.hp == null) fail(rel, 'context 缺少 hp');
  if (data.context && data.context.targetRadius == null) fail(rel, 'context 缺少 targetRadius');

  if (!Array.isArray(data.bands) || data.bands.length === 0) {
    fail(rel, 'bands 必須是非空陣列');
    continue;
  }
  for (const b of data.bands) {
    if (b.name == null || b.distance == null) fail(rel, `band 缺少 name 或 distance：${JSON.stringify(b)}`);
  }

  if (!Array.isArray(data.weapons) || data.weapons.length === 0) {
    fail(rel, 'weapons 必須是非空陣列');
    continue;
  }

  for (const w of data.weapons) {
    if (w.name == null) fail(rel, `武器缺少 name：${JSON.stringify(w)}`);
    if (typeof w.dmg !== 'number' || w.dmg <= 0) fail(rel, `${w.name} 的 dmg 必須是正數`);
    if (typeof w.rpm !== 'number' || w.rpm <= 0) fail(rel, `${w.name} 的 rpm 必須是正數`);

    // recoil-and-spread.md §4.2：擴散數值必須連帶分佈型態
    if (w.spread != null) {
      if (w.distribution == null) {
        fail(rel, `${w.name} 有 spread 但沒標 distribution —— 未標明分佈型態的擴散規格是不完整的（recoil-and-spread.md §4.2）`);
      } else if (!VALID_DISTRIBUTIONS.has(w.distribution)) {
        fail(rel, `${w.name} 的 distribution "${w.distribution}" 無效；必須是 ${[...VALID_DISTRIBUTIONS].join(' / ')}`);
      }
    }
  }

  // 能不能真的跑完稽核
  const hasSpread = data.weapons.every((w) => w.spread != null && w.distribution != null);
  if (!hasSpread) {
    notes.push(`${rel}: 部分武器缺 spread/distribution，跳過矩陣檢定（單表體檢仍可跑）`);
    try {
      auditTable(data.weapons, data.context);
    } catch (e) {
      fail(rel, `auditTable 執行失敗 — ${e.message}`);
    }
    continue;
  }

  let matrix, dom, diff;
  try {
    auditTable(data.weapons, data.context);
    matrix = buildMatrix(data.weapons, data.bands, data.context);
    dom = dominanceTest(matrix);
    diff = differentiationTest(matrix, data.margin ?? DEFAULT_MARGIN);
  } catch (e) {
    fail(rel, `稽核執行失敗 — ${e.message}`);
    continue;
  }

  // ── 4. 反例範本必須真的是壞的 ──
  if (dom.oneShotKillExcluded.length > 0) {
    notes.push(
      `${rel}: ${dom.oneShotKillExcluded.join('、')} 為單發擊殺，已依 weapon-balance.md §4.2 從 TTK 比較中排除`
    );
  }
  for (const e of dom.explicitlyExcluded) {
    if (!e.reason) {
      fail(rel, `${e.weapon} 標了 excludeFromMatrix 但沒填 excludeReason —— 排除必須有明示理由`);
    } else {
      notes.push(`${rel}: ${e.weapon} 明示排除於 TTK 比較（${e.reason.slice(0, 40)}…）`);
    }
  }

  const isNegative = basename(f).includes('failure') || data.isNegativeExample === true;
  if (isNegative) {
    if (dom.passed && diff.passed) {
      fail(rel, '標示為反例，但支配性與分化檢定都通過了 —— 這個範本已失去示範價值');
    } else {
      notes.push(
        `${rel}: 反例如預期被抓到（支配性 ${dom.passed ? '通過' : '失敗'}、分化 ${diff.passed ? '通過' : '失敗'}）`
      );
    }
  } else if (dom.inconclusive) {
    notes.push(`${rel}: 可比較的武器少於 2 把，檢定無法判定`);
  } else if (!dom.passed) {
    fail(rel, `非反例範本卻在支配性檢定失敗：${dom.dominators.join('、')} 支配全場`);
  } else if (!diff.passed) {
    const noNiche = diff.results.filter((r) => !r.hasNiche).map((r) => r.weapon);
    fail(rel, `非反例範本卻在分化檢定失敗：${noNiche.join('、')} 沒有最優距離帶`);
  } else {
    notes.push(`${rel}: 支配性與分化檢定皆通過`);
  }
}

// ── 3. Markdown 範本存在性 ───────────────────────────────────
const mdFiles = [];
(function collectMd(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name);
    if (entry.isDirectory()) collectMd(p);
    else if (entry.name.endsWith('.md')) mdFiles.push(p);
  }
})(TEMPLATES);

for (const f of mdFiles) {
  checked++;
  const text = readFileSync(f, 'utf8');
  if (!text.includes('File Purpose')) {
    fail(relative(f), '缺少 <!-- File Purpose / 本檔案用途: ... --> 標頭');
  }
}

// ── 結果 ─────────────────────────────────────────────────────
console.log(`templates 驗證：檢查 ${checked} 個檔案（${parsed.size} JSON、${mdFiles.length} Markdown）`);

if (notes.length) {
  console.log('');
  for (const n of notes) console.log(`  · ${n}`);
}

if (problems.length) {
  console.error(`\n發現 ${problems.length} 個問題：`);
  for (const p of problems) console.error(`  ✗ ${p}`);
  process.exit(1);
}

console.log('\n全部通過。');
