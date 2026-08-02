#!/usr/bin/env node
/**
 * 武器表稽核 CLI
 *
 * 用法：
 *   node tools/audit.mjs templates/weapon-tables/pvp-symmetric.json
 *   node tools/audit.mjs <表.json> --hp 150        覆寫 HP 並重算全表（weapon-stats.md §5）
 *   node tools/audit.mjs <表.json> --json          輸出機器可讀的 JSON
 *
 * 這支 CLI 把 `weapon-stats.md` §7.1 與 `weapon-balance.md` §7 的交付前檢查清單
 * 變成一條命令。它不判斷手感、不給建議值，只回報**可推導**的結果與已知的結構性風險。
 *
 * 退出碼：0 = 無 error 級發現；1 = 有 error 級發現（例如連發未對齊、支配性檢定失敗）
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import {
  buildMatrix,
  dominanceTest,
  differentiationTest,
  auditTable,
  hpChangeImpact,
  formatMatrix,
  formatAudit,
  DEFAULT_MARGIN,
} from './weapon-table.mjs';

function parseArgs(argv) {
  const args = { file: null, hp: null, json: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--json') args.json = true;
    else if (a === '--hp') args.hp = Number(argv[++i]);
    else if (!a.startsWith('--')) args.file = a;
  }
  return args;
}

function usage() {
  console.error(`用法：node tools/audit.mjs <武器表.json> [--hp N] [--json]

範例：
  node tools/audit.mjs templates/weapon-tables/pvp-symmetric.json
  node tools/audit.mjs templates/weapon-tables/pvp-symmetric.json --hp 110
`);
  process.exit(2);
}

function main() {
  const { file, hp: hpOverride, json } = parseArgs(process.argv.slice(2));
  if (!file) usage();

  const table = JSON.parse(readFileSync(resolve(file), 'utf8'));
  const originalHp = table.context.hp;
  const ctx = { ...table.context, hp: hpOverride ?? originalHp };
  const margin = table.margin ?? DEFAULT_MARGIN;

  const audits = auditTable(table.weapons, ctx);
  const matrix = buildMatrix(table.weapons, table.bands, ctx);
  const dominance = dominanceTest(matrix);
  const differentiation = differentiationTest(matrix, margin);
  const hpImpact = hpOverride && hpOverride !== originalHp
    ? hpChangeImpact(table.weapons, originalHp, hpOverride)
    : null;

  const errorCount = audits.reduce(
    (acc, a) => acc + a.findings.filter((f) => f.severity === 'error').length,
    0
  );
  const failed = errorCount > 0 || !dominance.passed || !differentiation.passed;

  if (json) {
    console.log(
      JSON.stringify(
        { table: table.name, context: ctx, margin, audits, matrix, dominance, differentiation, hpImpact, failed },
        null,
        2
      )
    );
    process.exit(failed ? 1 : 0);
  }

  const rule = '═'.repeat(72);
  console.log(rule);
  console.log(`武器表稽核：${table.name}`);
  console.log(`HP = ${ctx.hp}${hpOverride && hpOverride !== originalHp ? `（覆寫，原為 ${originalHp}）` : ''}` +
    ` · 目標半徑 = ${ctx.targetRadius} m · 分化邊際門檻 = ${(margin * 100).toFixed(0)}%`);
  console.log(rule);

  if (hpImpact) {
    console.log(`\n── HP 變動連動（${originalHp} → ${hpOverride}）── weapon-stats.md §5`);
    console.log('HP 調整是一次不均勻的全域 nerf，每把武器被 nerf 的幅度不同。\n');
    for (const r of hpImpact) {
      const flag = r.lostOneShotKill
        ? '★ 失去單發擊殺'
        : r.crossedBoundary
          ? `跨界 ${r.nBefore}→${r.nAfter} 發`
          : '未跨界';
      const delta = Number.isFinite(r.deltaPct) ? `${r.deltaPct >= 0 ? '+' : ''}${r.deltaPct.toFixed(0)}%` : 'n/a';
      console.log(
        `  ${r.weapon.padEnd(12)} dmg=${String(r.dmg).padStart(4)} ` +
          `TTK ${r.ttkBefore.toFixed(3)} → ${r.ttkAfter.toFixed(3)}  ${delta.padStart(6)}  ${flag}`
      );
    }
  }

  console.log('\n── 單把武器體檢 ── weapon-stats.md §7.1');
  console.log(formatAudit(audits));

  console.log('\n── 有效 TTK 矩陣 ── weapon-balance.md §2.2');
  console.log('⚠ 距離帶若非來自關卡實測，以下結論建立在假設值上（§2.1）。\n');
  console.log(formatMatrix(matrix, table.bands));

  if (dominance.oneShotKillExcluded.length > 0 || dominance.explicitlyExcluded.length > 0) {
    console.log('\n── 已從 TTK 比較中排除 ──');
    if (dominance.oneShotKillExcluded.length > 0) {
      console.log(`  ${dominance.oneShotKillExcluded.join('、')}：單發擊殺（n=1 → TTK=0）— weapon-balance.md §4.2`);
      console.log('    這類武器不在 TTK 的度量空間裡，放進 eTTK 比較會得到「它支配全場」的無意義結論。');
      console.log('    必須改用：eTTK_OSK = t_ready + (1/p_req - 1) × (t_shot + t_bolt)');
      console.log('    ⚠ p_req 由人類瞄準精度主導，必須實測 —— 不能用擴散幾何估算。');
    }
    for (const e of dominance.explicitlyExcluded) {
      console.log(`  ${e.weapon}：明示排除`);
      console.log(`    ${e.reason ?? '（未填 excludeReason）'}`);
    }
  }

  console.log('\n── 支配性檢定 ── weapon-balance.md §3.1');
  if (dominance.inconclusive) {
    console.log('  — 無法判定：可比較的武器少於 2 把。');
  } else if (dominance.passed) {
    console.log('  ✓ 通過：沒有武器在所有距離帶都不劣於其他武器。');
  } else {
    console.log(`  ✗ 失敗：${dominance.dominators.join('、')} 在每個距離帶都不劣於任何武器。`);
    console.log('    這是結構性失衡，必須改設計而不是改數值。');
  }

  console.log('\n── 分化檢定 ── weapon-balance.md §3.1');
  if (differentiation.passed) {
    console.log(`  ✓ 通過：每把武器都有邊際 ≥ ${(margin * 100).toFixed(0)}% 的最優距離帶。`);
  } else {
    console.log('  ✗ 失敗：以下武器沒有任何嚴格最優的距離帶，玩家沒有理由選它：');
  }
  for (const r of differentiation.results) {
    if (r.hasNiche) {
      console.log(
        `      ${r.weapon.padEnd(12)} 最優於「${r.niche.band}」（${r.niche.distance} m），領先次佳 ${(r.niche.margin * 100).toFixed(1)}%`
      );
    } else {
      console.log(`      ${r.weapon.padEnd(12)} ✗ 無最優距離帶`);
    }
  }

  console.log(`\n${rule}`);
  console.log('通過檢定不等於平衡。這兩個檢定是必要條件不是充分條件：');
  console.log('它們排除「有支配解」與「有廢武器」兩類結構性問題，不能保證好玩。');
  console.log('手感、機動性、彈藥經濟、資訊暴露等成本軸完全不在這張表裡（weapon-balance.md §4）。');
  console.log('必須真人試玩的項目見 verification-policy.md §6。');
  console.log(rule);

  process.exit(failed ? 1 : 0);
}

main();
