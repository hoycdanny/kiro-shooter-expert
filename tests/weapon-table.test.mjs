/**
 * weapon-table 回歸測試
 *
 * 與 shooter-math.test.mjs 同一原則：所有數字都從 steering 抄來並註明章節。
 * 這裡覆蓋的是**表層級**的檢定 —— 支配性、分化、HP 連動、交付前體檢。
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import {
  buildMatrix,
  dominanceTest,
  differentiationTest,
  auditWeapon,
  auditTable,
  hpChangeImpact,
  partitionByMetricSpace,
  DEFAULT_MARGIN,
} from '../tools/weapon-table.mjs';

const near = (actual, expected, msg, digits = 3) =>
  assert.equal(Number(actual.toFixed(digits)), expected, msg);

const findCell = (matrix, weapon, band) =>
  matrix.find((r) => r.weapon === weapon).cells.find((c) => c.band === band);

// weapon-balance.md §3.2 的設定
const CTX = { hp: 100, targetRadius: 0.3 };
const BANDS = [
  { name: '近', distance: 10 },
  { name: '中', distance: 25 },
  { name: '遠', distance: 45 },
];

/** §3.2 的失衡版本（DMR 支配全場） */
const WEAPONS_BROKEN = [
  { name: 'SMG', dmg: 20, rpm: 900, spread: 1.2, distribution: 'area-uniform' },
  { name: 'AR', dmg: 30, rpm: 600, spread: 0.6, distribution: 'area-uniform' },
  { name: 'DMR', dmg: 50, rpm: 250, spread: 0.25, distribution: 'area-uniform' },
];

/** §3.3 的修正版本（DMR 的 RPM 250 → 150） */
const WEAPONS_FIXED = WEAPONS_BROKEN.map((w) => (w.name === 'DMR' ? { ...w, rpm: 150 } : w));

// ═════════════════════════════════════════════════════════════
describe('weapon-balance.md §3.2 — 支配性檢定失敗的範例', () => {
  const matrix = buildMatrix(WEAPONS_BROKEN, BANDS, CTX);

  test('紙面 TTK 與擊殺彈數', () => {
    const rows = { SMG: [5, 0.267], AR: [4, 0.3], DMR: [2, 0.24] };
    for (const [name, [n, paper]] of Object.entries(rows)) {
      const cell = findCell(matrix, name, '近');
      assert.equal(cell.n, n, `${name} 的 n`);
      near(cell.paperTtk, paper, `${name} 的紙面 TTK`);
    }
  });

  test('目標角半徑', () => {
    near(findCell(matrix, 'AR', '近').thetaTarget, 1.718, '10 m');
    near(findCell(matrix, 'AR', '中').thetaTarget, 0.688, '25 m');
    near(findCell(matrix, 'AR', '遠').thetaTarget, 0.382, '45 m');
  });

  test('命中機率表（面積均勻分佈）', () => {
    const expected = {
      SMG: [1.0, 0.3282, 0.1013],
      AR: [1.0, 1.0, 0.4053],
      DMR: [1.0, 1.0, 1.0],
    };
    for (const [name, ps] of Object.entries(expected)) {
      BANDS.forEach((b, i) => {
        near(findCell(matrix, name, b.name).pHit, ps[i], `${name} @${b.distance}m`, 4);
      });
    }
  });

  test('有效 TTK 表', () => {
    const expected = {
      SMG: [0.267, 0.949, 3.223],
      AR: [0.3, 0.3, 0.887],
      DMR: [0.24, 0.24, 0.24],
    };
    for (const [name, es] of Object.entries(expected)) {
      BANDS.forEach((b, i) => {
        near(findCell(matrix, name, b.name).eTtk, es[i], `${name} @${b.distance}m`);
      });
    }
  });

  test('DMR 在三個距離帶都最快 → 支配性檢定失敗', () => {
    const r = dominanceTest(matrix);
    assert.equal(r.passed, false);
    assert.deepEqual(r.dominators, ['DMR']);
  });

  test('紙面 TTK 看起來只快 20%，不像失衡 —— 這就是要算 eTTK 的理由', () => {
    const dmrPaper = findCell(matrix, 'DMR', '近').paperTtk;
    const arPaper = findCell(matrix, 'AR', '近').paperTtk;
    near(arPaper / dmrPaper - 1, 0.25, '紙面上 AR 只慢 25%');
    // 但 DMR 的擴散小，p 在所有距離都是 1，eTTK 從不惡化
    assert.equal(findCell(matrix, 'DMR', '遠').pHit, 1);
    near(findCell(matrix, 'AR', '遠').eTtk / findCell(matrix, 'DMR', '遠').eTtk, 3.696, '遠距實際差 3.7 倍');
  });

  test('失衡版本的分化檢定也失敗（SMG 與 AR 沒有最優距離帶）', () => {
    const r = differentiationTest(matrix);
    assert.equal(r.passed, false);
    const noNiche = r.results.filter((x) => !x.hasNiche).map((x) => x.weapon);
    assert.deepEqual(noNiche, ['SMG', 'AR']);
  });
});

// ═════════════════════════════════════════════════════════════
describe('weapon-balance.md §3.3 — 只動射速的修正', () => {
  const matrix = buildMatrix(WEAPONS_FIXED, BANDS, CTX);

  test('DMR 的 RPM 降到 150 後紙面 TTK = 0.400', () => {
    near(findCell(matrix, 'DMR', '近').paperTtk, 0.4);
  });

  test('修正後的有效 TTK 表', () => {
    const expected = {
      SMG: [0.267, 0.949, 3.223],
      AR: [0.3, 0.3, 0.887],
      DMR: [0.4, 0.4, 0.4],
    };
    for (const [name, es] of Object.entries(expected)) {
      BANDS.forEach((b, i) => {
        near(findCell(matrix, name, b.name).eTtk, es[i], `${name} @${b.distance}m`);
      });
    }
  });

  test('支配性檢定通過', () => {
    const r = dominanceTest(matrix);
    assert.equal(r.passed, true);
    assert.deepEqual(r.dominators, []);
    assert.deepEqual(r.oneShotKillExcluded, [], '無單發擊殺武器');
    assert.deepEqual(r.explicitlyExcluded, []);
    assert.equal(r.inconclusive, false);
  });

  test('分化檢定通過：三把武器各有一個邊際 ≥ 10% 的最優距離帶', () => {
    const r = differentiationTest(matrix, DEFAULT_MARGIN);
    assert.equal(r.passed, true);

    const byName = Object.fromEntries(r.results.map((x) => [x.weapon, x]));
    assert.equal(byName.SMG.niche.band, '近');
    assert.equal(byName.AR.niche.band, '中');
    assert.equal(byName.DMR.niche.band, '遠');

    // 文件用表格上的三位小數值計算，故得 12.4%；精確值為 12.5%
    near(byName.SMG.niche.margin, 0.125, '近距 SMG 領先 12.5%');
    near(byName.AR.niche.margin, 0.333, '中距 AR 領先 33.3%');
    near(byName.DMR.niche.margin, 1.217, '遠距 DMR 領先 122%');

    for (const x of r.results) {
      assert.ok(x.niche.margin >= 0.1, `${x.weapon} 的邊際應 ≥ 10%`);
    }
  });

  test('修正手段用射速而非傷害：DMR 傷害降到 49 會過度修正', () => {
    // dmg=50 落在 n=2 的區間（50–99），往下調 1 點就跌進 n=3
    const audit = auditWeapon({ name: 'DMR', dmg: 50, rpm: 250 }, CTX);
    assert.equal(audit.n, 2);
    assert.equal(audit.band.lo, 50, '50 正好是 n=2 的下界');

    const at49 = auditWeapon({ name: 'DMR-49', dmg: 49, rpm: 250 }, CTX);
    assert.equal(at49.n, 3, '降 1 點 → 3 發');
    near(at49.paperTtk, 0.48, 'TTK 從 0.240 直接變 0.480');
  });
});

// ═════════════════════════════════════════════════════════════
describe('weapon-stats.md §5 — HP 變動是不均勻的全域 nerf', () => {
  const weapons = [
    { name: 'A', dmg: 100, rpm: 150 },
    { name: 'B', dmg: 50, rpm: 300 },
    { name: 'C', dmg: 34, rpm: 600 },
    { name: 'D', dmg: 30, rpm: 600 },
    { name: 'E', dmg: 25, rpm: 600 },
    { name: 'F', dmg: 20, rpm: 600 },
  ];

  test('HP 100 → 110 的完整連動表', () => {
    const rows = hpChangeImpact(weapons, 100, 110);
    const byName = Object.fromEntries(rows.map((r) => [r.name ?? r.weapon, r]));

    const expected = {
      A: { nBefore: 1, nAfter: 2, ttkBefore: 0.0, ttkAfter: 0.4 },
      B: { nBefore: 2, nAfter: 3, ttkBefore: 0.2, ttkAfter: 0.4 },
      C: { nBefore: 3, nAfter: 4, ttkBefore: 0.2, ttkAfter: 0.3 },
      D: { nBefore: 4, nAfter: 4, ttkBefore: 0.3, ttkAfter: 0.3 },
      E: { nBefore: 4, nAfter: 5, ttkBefore: 0.3, ttkAfter: 0.4 },
      F: { nBefore: 5, nAfter: 6, ttkBefore: 0.4, ttkAfter: 0.5 },
    };

    for (const [name, e] of Object.entries(expected)) {
      const r = byName[name];
      assert.equal(r.nBefore, e.nBefore, `${name} 的 n@100`);
      assert.equal(r.nAfter, e.nAfter, `${name} 的 n@110`);
      near(r.ttkBefore, e.ttkBefore, `${name} 的 TTK@100`);
      near(r.ttkAfter, e.ttkAfter, `${name} 的 TTK@110`);
    }
  });

  test('同一個 +10% 的 HP 調整，六把武器的 nerf 幅度各不相同', () => {
    const rows = hpChangeImpact(weapons, 100, 110);
    const byName = Object.fromEntries(rows.map((r) => [r.weapon, r]));

    assert.equal(byName.A.lostOneShotKill, true, 'A 失去單發擊殺');
    assert.equal(byName.A.deltaPct, Infinity);
    near(byName.B.deltaPct, 100, 'B +100%');
    near(byName.C.deltaPct, 50, 'C +50%');
    near(byName.D.deltaPct, 0, 'D 完全沒被影響');
    near(byName.E.deltaPct, 33.333, 'E +33%');
    near(byName.F.deltaPct, 25, 'F +25%');
  });

  test('傷害最高的武器受害最深 —— 直覺相反', () => {
    const rows = hpChangeImpact(weapons.filter((w) => w.name !== 'A'), 100, 110);
    const byName = Object.fromEntries(rows.map((r) => [r.weapon, r]));
    assert.ok(byName.B.deltaPct > byName.C.deltaPct);
    assert.ok(byName.C.deltaPct > byName.E.deltaPct);
    assert.ok(byName.E.deltaPct > byName.F.deltaPct);
  });

  test('HP 調整會重排武器強弱順序', () => {
    // HP=100 時 C（0.200）明顯快於 D（0.300）
    const rows = hpChangeImpact([weapons[2], weapons[3]], 100, 150);
    const [c, d] = rows;
    assert.ok(c.ttkBefore < d.ttkBefore, 'HP=100：C 快於 D');
    near(c.ttkAfter, 0.4);
    near(d.ttkAfter, 0.4);
    assert.equal(c.ttkAfter, d.ttkAfter, 'HP=150：兩者完全等價');
  });
});

// ═════════════════════════════════════════════════════════════
describe('enemy-and-bot-ai.md §3.2 — 敵人 HP 是最糟的難度旋鈕', () => {
  test('普通 100 → 困難 150 的削弱幅度是 +33% 到 +100%，不均勻', () => {
    const weapons = [
      { name: 'a', dmg: 50, rpm: 300 },
      { name: 'b', dmg: 34, rpm: 600 },
      { name: 'c', dmg: 30, rpm: 600 },
      { name: 'd', dmg: 25, rpm: 600 },
      { name: 'e', dmg: 20, rpm: 600 },
    ];
    const rows = hpChangeImpact(weapons, 100, 150);
    const expected = [
      { n: [2, 3], ttk: [0.2, 0.4], delta: 100 },
      { n: [3, 5], ttk: [0.2, 0.4], delta: 100 },
      { n: [4, 5], ttk: [0.3, 0.4], delta: 33.333 },
      { n: [4, 6], ttk: [0.3, 0.5], delta: 66.667 },
      { n: [5, 8], ttk: [0.4, 0.7], delta: 75 },
    ];

    rows.forEach((r, i) => {
      const e = expected[i];
      assert.equal(r.nBefore, e.n[0], `${r.weapon} 的 n@100`);
      assert.equal(r.nAfter, e.n[1], `${r.weapon} 的 n@150`);
      near(r.ttkBefore, e.ttk[0]);
      near(r.ttkAfter, e.ttk[1]);
      near(r.deltaPct, e.delta, `${r.weapon} 的變化幅度`);
    });
  });
});

// ═════════════════════════════════════════════════════════════
describe('weapon-stats.md §7.1 — 交付前體檢', () => {
  test('偵測傷害壓在 ceil 邊界上', () => {
    const a = auditWeapon({ name: 'edge', dmg: 25, rpm: 600 }, CTX);
    const codes = a.findings.map((f) => f.code);
    assert.ok(codes.includes('DAMAGE_ON_LOWER_EDGE'), '25 是 n=4 的下界');
  });

  test('區間中間取值不觸發邊界警告', () => {
    const a = auditWeapon({ name: 'safe', dmg: 29, rpm: 600 }, CTX);
    const codes = a.findings.map((f) => f.code);
    assert.ok(!codes.includes('DAMAGE_ON_LOWER_EDGE'));
    assert.ok(!codes.includes('DAMAGE_NEAR_LOWER_EDGE'));
  });

  test('偵測連發未對齊（§4.2）', () => {
    // b=3、dmg=30 → n=4，不是 3 的倍數
    const bad = auditWeapon({ name: 'burst-bad', dmg: 30, rpm: 900, burstLen: 3 }, CTX);
    const f = bad.findings.find((x) => x.code === 'BURST_MISALIGNED');
    assert.ok(f, '應偵測到未對齊');
    assert.equal(f.severity, 'error');
    assert.match(f.message, /浪費 2 發/);

    // dmg=34 → n=3，正好一輪
    const good = auditWeapon({ name: 'burst-good', dmg: 34, rpm: 900, burstLen: 3 }, CTX);
    assert.ok(!good.findings.some((x) => x.code === 'BURST_MISALIGNED'));
  });

  test('偵測爆頭邊際價值斷點（§6.2 範例 B）', () => {
    const a = auditWeapon({ name: 'headshot-dead', dmg: 30, rpm: 600, headMultiplier: 1.5 }, CTX);
    const f = a.findings.find((x) => x.code === 'HEADSHOT_NO_MARGINAL_VALUE');
    assert.ok(f, 'dmg=30、m=1.5 的第二發爆頭沒有價值');

    // 範例 A：dmg=25、m=2 每一發都有價值
    const ok = auditWeapon({ name: 'headshot-ok', dmg: 25, rpm: 600, headMultiplier: 2 }, CTX);
    assert.ok(!ok.findings.some((x) => x.code === 'HEADSHOT_NO_MARGINAL_VALUE'));
  });

  test('偵測衰減範圍內沒有 TTK 階梯（§2.3）', () => {
    const a = auditWeapon(
      { name: 'no-step', dmg: 30, rpm: 600, dmgMax: 30, dmgMin: 26, dNear: 20, dFar: 50 },
      CTX
    );
    const f = a.findings.find((x) => x.code === 'DECAY_NO_STEP');
    assert.ok(f, '30→26 全程都在 n=4 區間內');
  });

  test('回報衰減階梯的實際位置，並警告不要用 d_near/d_far 當有效射程', () => {
    const a = auditWeapon(
      { name: 'has-step', dmg: 30, rpm: 600, dmgMax: 30, dmgMin: 20, dNear: 20, dFar: 50 },
      CTX
    );
    const f = a.findings.find((x) => x.code === 'DECAY_STEPS');
    assert.ok(f);
    assert.match(f.message, /35\.0 m（4→5 發）/);
    assert.match(f.message, /不要用 d_near=20 或 d_far=50/);
  });

  test('偵測彈匣浪費並給出改善建議（§3.3）', () => {
    const a = auditWeapon({ name: 'mag', dmg: 25, rpm: 600, mag: 30 }, CTX);
    const f = a.findings.find((x) => x.code === 'MAG_WASTE');
    assert.ok(f);
    assert.match(f.message, /7 次擊殺、浪費 2 發/);
    assert.match(f.message, /彈匣改為 32 可得 8 次擊殺/);
  });

  test('標示單發擊殺武器不在 TTK 度量空間（§4.2）', () => {
    const a = auditWeapon({ name: 'sniper', dmg: 100, rpm: 150 }, CTX);
    assert.equal(a.n, 1);
    assert.ok(a.findings.some((x) => x.code === 'ONE_SHOT_KILL'));
  });

  test('auditTable 對整張表逐把跑', () => {
    const audits = auditTable(WEAPONS_FIXED, CTX);
    assert.equal(audits.length, 3);
    assert.deepEqual(audits.map((a) => a.weapon), ['SMG', 'AR', 'DMR']);
    assert.deepEqual(audits.map((a) => a.n), [5, 4, 2]);
  });
});

// ═════════════════════════════════════════════════════════════
describe('weapon-balance.md §4.2 / weapon-stats.md §4.3 — 度量空間的分割', () => {
  test('單發擊殺武器被自動排除，不會產生「它支配全場」的無意義結論', () => {
    const weapons = [
      { name: 'AR', dmg: 30, rpm: 600, spread: 0.6, distribution: 'area-uniform' },
      { name: 'SMG', dmg: 20, rpm: 900, spread: 1.2, distribution: 'area-uniform' },
      { name: '狙擊槍', dmg: 120, rpm: 40, spread: 0.1, distribution: 'area-uniform' },
    ];
    const matrix = buildMatrix(weapons, BANDS, CTX);

    const sniper = matrix.find((r) => r.weapon === '狙擊槍');
    assert.equal(sniper.isOneShotKill, true, 'dmg=120 > HP=100 → n=1');
    assert.equal(sniper.cells[0].n, 1);
    assert.equal(sniper.cells[0].paperTtk, 0, 'TTK 恆為 0');

    const { comparable, oneShotKill } = partitionByMetricSpace(matrix);
    assert.deepEqual(oneShotKill, ['狙擊槍']);
    assert.deepEqual(comparable.map((r) => r.weapon), ['AR', 'SMG']);

    const dom = dominanceTest(matrix);
    assert.deepEqual(dom.oneShotKillExcluded, ['狙擊槍']);
    assert.ok(!dom.dominators.includes('狙擊槍'), '不應把 OSK 武器列為支配者');
  });

  test('明示排除需要 excludeReason —— 多彈丸武器的 eTTK 不成立', () => {
    const weapons = [
      { name: 'AR', dmg: 30, rpm: 600, spread: 0.6, distribution: 'area-uniform' },
      { name: 'SMG', dmg: 20, rpm: 900, spread: 1.2, distribution: 'area-uniform' },
      {
        name: '霰彈槍',
        dmg: 20,
        rpm: 70,
        spread: 3.5,
        distribution: 'area-uniform',
        excludeFromMatrix: true,
        excludeReason: '彈丸不獨立，期望 TTK 需模擬',
      },
    ];
    const matrix = buildMatrix(weapons, BANDS, CTX);

    const { comparable, explicitlyExcluded } = partitionByMetricSpace(matrix);
    assert.deepEqual(comparable.map((r) => r.weapon), ['AR', 'SMG']);
    assert.deepEqual(explicitlyExcluded, [{ weapon: '霰彈槍', reason: '彈丸不獨立，期望 TTK 需模擬' }]);
  });

  test('可比較的武器少於 2 把時檢定無法判定，而不是假裝通過', () => {
    const weapons = [
      { name: 'AR', dmg: 30, rpm: 600, spread: 0.6, distribution: 'area-uniform' },
      { name: '狙擊槍', dmg: 120, rpm: 40, spread: 0.1, distribution: 'area-uniform' },
    ];
    const matrix = buildMatrix(weapons, BANDS, CTX);
    assert.equal(dominanceTest(matrix).inconclusive, true);
    assert.equal(differentiationTest(matrix).inconclusive, true);
  });
});
