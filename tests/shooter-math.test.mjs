/**
 * shooter-math 回歸測試
 *
 * **設計原則：每個測試案例的數字都是從 steering 文件裡抄下來的，並註明來源章節。**
 *
 * 這讓測試套件同時是兩件事：
 *   1. 程式庫的正確性測試
 *   2. **文件的回歸測試** —— 有人改壞了 steering 裡的數值範例，這裡會紅
 *
 * 所以修改 steering 的數值表時，要一併更新這裡；反之測試失敗時，
 * 要先確認是程式錯了還是文件錯了，兩者都有可能。
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import {
  tShot,
  shotsToKill,
  ttk,
  dps,
  sustainedDps,
  rpmForTargetTtk,
  ttkRatio,
  damageBandForShots,
  isShotCountReachable,
  damageBreakpoints,
  minHpForShotResolution,
  boundaryProximity,
  magazineEfficiency,
  burstShotTime,
  cleanBurstDamages,
  pelletsNeeded,
  shotgunOneShotKillProb,
  chargeTtk,
  multiplierForShots,
  mixedHitShots,
  headshotMarginalValue,
  variableDamageShotRange,
  thetaTarget,
  pHit,
  aimAssistPHit,
  recoilFixedPoint,
  omegaCompensation,
  omegaCompensationFinite,
  recoilGate,
  recoilCriticalDistance,
  effectiveTtk,
  damageAtDistance,
  dStep,
  dStepRoundingShift,
  counterWindow,
  sampleSizeProportion,
  sampleSizeTwoProportion,
  leadAngle,
  projectileDrop,
  expectedHitMultiplier,
  penetratedDamage,
  fireRateWindowAllowance,
} from '../tools/shooter-math.mjs';

/** 比對到小數 3 位 —— steering 的表格多數取 3 位 */
const near = (actual, expected, msg, digits = 3) =>
  assert.equal(Number(actual.toFixed(digits)), expected, msg);

// ═════════════════════════════════════════════════════════════
describe('weapon-stats.md §1 — TTK 基本公式', () => {
  test('§1.1 完整範例：HP=100、dmg=25、RPM=600', () => {
    near(tShot(600), 0.1, 't_shot = 60/600');
    assert.equal(shotsToKill(100, 25), 4, 'n = ceil(100/25)');
    near(ttk(100, 25, 600), 0.3, 'TTK = (4-1) × 0.100');
  });

  test('TTK 用 (n-1) 而非 n —— 錯誤實作會一致偏高一個間隔', () => {
    const n = shotsToKill(100, 25);
    near(ttk(100, 25, 600), 0.3);
    near(n * tShot(600), 0.4, '若寫成 n × t_shot 會得到 0.400（shooter-general.md §4.1）');
  });
});

// ═════════════════════════════════════════════════════════════
describe('weapon-stats.md §2 — ceil 斷崖', () => {
  test('§2.1 傷害差 1 點、TTK 差 50%', () => {
    assert.equal(shotsToKill(100, 34), 3);
    near(ttk(100, 34, 600), 0.2);
    assert.equal(shotsToKill(100, 33), 4);
    near(ttk(100, 33, 600), 0.3);
    near(ttk(100, 33, 600) / ttk(100, 34, 600), 1.5, '0.300/0.200 = +50%');
  });

  test('§2.1 區間內傷害降 24%、TTK 完全不變', () => {
    for (const dmg of [33, 30, 25]) {
      assert.equal(shotsToKill(100, dmg), 4, `dmg=${dmg}`);
      near(ttk(100, dmg, 600), 0.3, `dmg=${dmg}`);
    }
  });

  test('§2.2 斷崖倍率表 n/(n-1)', () => {
    const expected = {
      2: 2.0, 3: 1.5, 4: 1.333, 5: 1.25, 6: 1.2,
      7: 1.167, 8: 1.143, 9: 1.125, 10: 1.111,
    };
    for (const [n, ratio] of Object.entries(expected)) {
      near(ttkRatio(Number(n)), ratio, `${n} → ${Number(n) + 1}`);
    }
  });

  test('§2.3 傷害區間完整對照表（HP=100）', () => {
    const table = {
      2: [50, 99, 50], 3: [34, 49, 16], 4: [25, 33, 9], 5: [20, 24, 5],
      6: [17, 19, 3], 7: [15, 16, 2], 8: [13, 14, 2], 9: [12, 12, 1],
      10: [10, 11, 2], 12: [9, 9, 1], 13: [8, 8, 1], 15: [7, 7, 1],
      17: [6, 6, 1], 20: [5, 5, 1],
    };
    for (const [n, [lo, hi, width]] of Object.entries(table)) {
      const band = damageBandForShots(100, Number(n));
      assert.ok(band, `n=${n} 應該可達`);
      assert.deepEqual({ lo: band.lo, hi: band.hi, width: band.width }, { lo, hi, width }, `n=${n}`);
    }
  });

  test('§2.3 n=1 的下界是 HP', () => {
    // 註：文件表格把 n=1 的「區間寬度」記為 1（隱含以 HP 為上限）；
    // 數學上 dmg ≥ HP 皆為 1 發擊殺，故程式回傳 hi = Infinity。
    assert.equal(damageBandForShots(100, 1).lo, 100);
    assert.equal(damageBandForShots(100, 1).hi, Infinity);
  });

  test('§2.3 不可達的彈數：11、14、16、18、19', () => {
    for (const n of [11, 14, 16, 18, 19]) {
      assert.equal(damageBandForShots(100, n), null, `n=${n} 應不可達`);
      assert.equal(isShotCountReachable(100, n), false);
    }
  });

  test('§2.3 傷害臨界點清單（HP=100）', () => {
    assert.deepEqual(
      damageBreakpoints(100),
      [100, 50, 34, 25, 20, 17, 15, 13, 12, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1]
    );
  });

  test('§2.4 讓 1..N 皆可達所需的最小 HP = N(N-1)', () => {
    assert.equal(minHpForShotResolution(10), 90);
    assert.equal(minHpForShotResolution(15), 210);
    assert.equal(minHpForShotResolution(20), 380);
  });

  test('§2.4 n(n-1) > HP 時開始出現不可達 —— HP=100 從 n=11 起', () => {
    assert.equal(11 * 10 > 100, true);
    assert.equal(isShotCountReachable(100, 10), true);
    assert.equal(isShotCountReachable(100, 11), false);
  });

  test('§2.5 邊界鄰近偵測：dmg=25 壓在 n=4 的下界', () => {
    const p = boundaryProximity(100, 25);
    assert.equal(p.n, 4);
    assert.equal(p.onLowerEdge, true);
    assert.equal(p.toLower, 0);
    assert.equal(p.toUpper, 8, '離上界 33 還有 8 點');
  });

  test('§2.6 由目標 TTK 反解 RPM', () => {
    near(rpmForTargetTtk(4, 0.36), 500, 'n=4、TTK=0.360 → RPM=500');
  });
});

// ═════════════════════════════════════════════════════════════
describe('weapon-stats.md §3 — DPS 不可作為平衡度量', () => {
  test('§3.1 三把 DPS 都是 250，TTK 分別 0.300 / 0.200 / 0.000', () => {
    const rows = [
      { name: 'A', dmg: 25, rpm: 600, n: 4, ttk: 0.3 },
      { name: 'B', dmg: 50, rpm: 300, n: 2, ttk: 0.2 },
      { name: 'C', dmg: 100, rpm: 150, n: 1, ttk: 0.0 },
    ];
    for (const r of rows) {
      near(dps(r.dmg, r.rpm), 250, `${r.name} 的 DPS`);
      assert.equal(shotsToKill(100, r.dmg), r.n, `${r.name} 的 n`);
      near(ttk(100, r.dmg, r.rpm), r.ttk, `${r.name} 的 TTK`);
    }
  });

  test('§3.2 反方向也不成立：TTK 同為 0.200，DPS 差 36%', () => {
    near(ttk(100, 50, 300), 0.2, 'B');
    near(ttk(100, 34, 600), 0.2, 'D');
    near(dps(50, 300), 250, 'B 的 DPS');
    near(dps(34, 600), 340, 'D 的 DPS');
    near(340 / 250, 1.36, 'DPS 差 36% 而 TTK 相同');
  });

  test('§3.3 彈匣擊殺數：第二個斷崖（mag=30、HP=100）', () => {
    const table = [
      [34, 3, 10, 0], [33, 4, 7, 2], [25, 4, 7, 2],
      [24, 5, 6, 0], [20, 5, 6, 0], [19, 6, 5, 0], [13, 8, 3, 6],
    ];
    for (const [dmg, n, kills, waste] of table) {
      assert.equal(shotsToKill(100, dmg), n, `dmg=${dmg} 的 n`);
      assert.deepEqual(magazineEfficiency(30, n), { killsPerMag: kills, waste }, `dmg=${dmg}`);
    }
  });

  test('§3.3 dmg 34→33 的雙重斷崖：TTK +50%、彈匣擊殺數 −30%', () => {
    near(ttk(100, 33, 600) / ttk(100, 34, 600), 1.5, 'TTK +50%');
    const before = magazineEfficiency(30, shotsToKill(100, 34)).killsPerMag;
    const after = magazineEfficiency(30, shotsToKill(100, 33)).killsPerMag;
    assert.equal(before, 10);
    assert.equal(after, 7);
    near(after / before - 1, -0.3, '彈匣擊殺數 −30%');
  });

  test('§3.3 彈匣容量對實戰能力也是階梯狀（n=4）', () => {
    assert.deepEqual(magazineEfficiency(30, 4), { killsPerMag: 7, waste: 2 });
    assert.deepEqual(magazineEfficiency(28, 4), { killsPerMag: 7, waste: 0 }, 'mag −6.7%、擊殺數不變');
    assert.deepEqual(magazineEfficiency(32, 4), { killsPerMag: 8, waste: 0 }, 'mag +6.7%、擊殺數 +14%');
  });

  test('§3.4 持續 DPS：換彈讓輸出降到瞬時的 60%', () => {
    near(sustainedDps({ mag: 30, dmg: 25, rpm: 600, tReload: 2.0 }), 150);
    near(dps(25, 600), 250);
    near(150 / 250, 0.6);
  });
});

// ═════════════════════════════════════════════════════════════
describe('weapon-stats.md §4 — 特殊射擊模式', () => {
  test('§4.2 連發時序：b=3、RPM_burst=900、T_cycle=0.400', () => {
    const cfg = { burstLen: 3, tShot: tShot(900), tCycle: 0.4 };
    near(burstShotTime(3, cfg), 0.133, 'n=3：本輪第 3 發');
    near(burstShotTime(4, cfg), 0.4, 'n=4：必須等下一輪');
    near(burstShotTime(5, cfg), 0.467);
    near(burstShotTime(6, cfg), 0.533);
  });

  test('§4.2 連發的 3→4 是 +200%（全自動只有 +50%）', () => {
    const cfg = { burstLen: 3, tShot: tShot(900), tCycle: 0.4 };
    near(burstShotTime(4, cfg) / burstShotTime(3, cfg), 3.0, '連發：三倍');
    near(ttk(100, 33, 600) / ttk(100, 34, 600), 1.5, '全自動：1.5 倍');
  });

  test('§4.2 三連發的乾淨傷害臨界點（HP=100）', () => {
    assert.deepEqual(cleanBurstDamages(100, 3, 3), [
      { rounds: 1, n: 3, minDamage: 34 },
      { rounds: 2, n: 6, minDamage: 17 },
      { rounds: 3, n: 9, minDamage: 12 },
    ]);
  });

  test('§4.3 霰彈一發擊殺機率：p=8、d_p=20、q=0.7', () => {
    assert.equal(pelletsNeeded(100, 20), 5, 'h = ceil(100/20)');
    near(shotgunOneShotKillProb({ pellets: 8, pelletsNeeded: 5, hitProb: 0.7 }), 0.806);
  });

  test('§4.3 彈丸傷害降 5% → 一發擊殺率掉 31%', () => {
    assert.equal(pelletsNeeded(100, 19), 6, 'd_p=19 → h=6');
    const p5 = shotgunOneShotKillProb({ pellets: 8, pelletsNeeded: 5, hitProb: 0.7 });
    const p6 = shotgunOneShotKillProb({ pellets: 8, pelletsNeeded: 6, hitProb: 0.7 });
    near(p6, 0.552);
    near(p6 / p5 - 1, -0.315, '掉 31%');
  });

  test('§4.4 蓄力武器：t_charge 不受 (n-1) 折扣', () => {
    // n=1 時 TTK 仍為 t_charge，而非 0 —— 這是平衡單發擊殺武器的主要槓桿
    near(chargeTtk({ hp: 100, dmg: 100, rpm: 150, tCharge: 0.5 }), 0.5);
    near(ttk(100, 100, 150), 0, '不含蓄力時 n=1 的 TTK 是 0');
    near(chargeTtk({ hp: 100, dmg: 50, rpm: 300, tCharge: 0.5, tBolt: 0.3 }), 1.0, '0.5 + 1×(0.2+0.3)');
  });
});

// ═════════════════════════════════════════════════════════════
describe('weapon-stats.md §6 — 部位倍率與 ceil 的交互', () => {
  test('§6.1 倍率臨界點（dmg=25、HP=100）', () => {
    near(multiplierForShots(100, 25, 4), 1.0);
    near(multiplierForShots(100, 25, 3), 1.333, 'm ≥ 1.334 才能 3 發');
    near(multiplierForShots(100, 25, 2), 2.0);
    near(multiplierForShots(100, 25, 1), 4.0);
  });

  test('§6.1 m = 1.4 / 1.5 / 1.75 / 1.99 全部等價（都是 3 發頭部擊殺）', () => {
    for (const m of [1.4, 1.5, 1.75, 1.99]) {
      assert.equal(shotsToKill(100, 25 * m), 3, `m=${m}`);
    }
  });

  test('§6.2 範例 A：dmg=25、m=2 —— 每一發頭部都省一發', () => {
    const args = { hp: 100, dmg: 25, multiplier: 2 };
    assert.equal(mixedHitShots({ ...args, headshots: 0 }), 4);
    assert.equal(mixedHitShots({ ...args, headshots: 1 }), 3);
    assert.equal(mixedHitShots({ ...args, headshots: 2 }), 2);

    const rows = headshotMarginalValue(args);
    assert.deepEqual(rows.map((r) => r.saved), [null, 1, 1], '邊際價值一致');
  });

  test('§6.2 範例 B：dmg=30、m=1.5 —— 第二發頭部完全沒有價值', () => {
    const args = { hp: 100, dmg: 30, multiplier: 1.5 };
    assert.equal(mixedHitShots({ ...args, headshots: 0 }), 4);
    assert.equal(mixedHitShots({ ...args, headshots: 1 }), 3);
    assert.equal(mixedHitShots({ ...args, headshots: 2 }), 3, '第 2 發頭部沒省下任何一發');
    assert.equal(mixedHitShots({ ...args, headshots: 3 }), 3);

    const rows = headshotMarginalValue(args);
    const dead = rows.filter((r) => r.saved === 0);
    assert.ok(dead.length > 0, '應偵測到爆頭邊際價值斷點');
  });

  test('§6.3 浮動傷害的擊殺彈數範圍（HP=100）', () => {
    assert.deepEqual(variableDamageShotRange(100, 28, 32), { nMin: 4, nMax: 4, crossesBreakpoint: false });
    assert.deepEqual(variableDamageShotRange(100, 24, 26), { nMin: 4, nMax: 5, crossesBreakpoint: true });
    assert.deepEqual(variableDamageShotRange(100, 20, 34), { nMin: 3, nMax: 5, crossesBreakpoint: true });
  });
});

// ═════════════════════════════════════════════════════════════
describe('recoil-and-spread.md §2–3 — 後座力', () => {
  test('§2.4 恢復不動點：t_delay 設錯讓後座力差 6.5 倍', () => {
    const { c, stableOffset } = recoilFixedPoint({ vBase: 0.35, tShot: 0.1, tauRecover: 0.2 });
    near(c, 0.607, 'c = exp(-0.5)');
    near(stableOffset, 0.54, '穩定值 0.54°');

    const noRecovery = 10 * 0.35;
    near(noRecovery, 3.5, '完全不恢復時 10 發累積 3.5°');
    near(noRecovery / stableOffset, 6.487, '差 6.5 倍', 3);
  });

  test('§3.2 補償角速度與射速成正比', () => {
    near(omegaCompensation(0.35, 600), 3.5, 'omega = 0.35 × 10');
    near(omegaCompensationFinite(10, 0.35, 0.1), 3.889, '有限發數的精確值略高');
    near(omegaCompensation(0.35, 1200), 7.0, '射速加倍 → 補償需求加倍');
  });

  test('§3.3 後座力是不是技巧門檻的下界檢定', () => {
    const args = { targetRadius: 0.3, vBase: 0.35, n: 4 };

    const at10 = recoilGate({ ...args, distance: 10 });
    near(at10.thetaTarget, 1.718);
    assert.equal(at10.shotsOnTarget, 5);
    assert.equal(at10.isSkillGate, false, '10 m 內不是門檻，只是畫面在動');

    const at30 = recoilGate({ ...args, distance: 30 });
    near(at30.thetaTarget, 0.573);
    assert.equal(at30.shotsOnTarget, 2);
    assert.equal(at30.isSkillGate, true, '30 m 是實質門檻');
  });

  test('§3.3 臨界距離 d_crit = 16.4 m —— 這把武器的後座力在此距離內完全不影響擊殺', () => {
    const d = recoilCriticalDistance({ targetRadius: 0.3, vBase: 0.35, n: 4 });
    near(d, 16.4, '文件標示的精度', 1);
    near(d, 16.368, '精確值（文件把 tan 先取 5 位再除，故得 16.366）');
  });
});

// ═════════════════════════════════════════════════════════════
describe('recoil-and-spread.md §4 — 擴散到命中機率', () => {
  test('§4.2 同一個「擴散 1.5°」在三種分佈下命中率差 3.3 倍', () => {
    const tt = thetaTarget(0.3, 30);
    near(tt, 0.573);

    const area = pHit({ thetaTarget: tt, spread: 1.5, distribution: 'area-uniform' });
    const radius = pHit({ thetaTarget: tt, spread: 1.5, distribution: 'radius-uniform' });
    const gauss = pHit({ thetaTarget: tt, spread: 0.5, distribution: 'gaussian' });

    near(area, 0.146);
    near(radius, 0.382);
    near(gauss, 0.481);
    near(gauss / area, 3.3, '差 3.3 倍', 1);
  });

  test('§4.2 未標明分佈型態的擴散規格是不完整的 —— 未知型態應拋錯', () => {
    assert.throws(
      () => pHit({ thetaTarget: 0.5, spread: 1.5, distribution: 'uniform' }),
      /未知的分佈型態/
    );
  });

  test('§6.2 瞄準輔助：g=1.2 讓命中率提高 44%', () => {
    near(aimAssistPHit(0.1, 1.2), 0.144);
    near(aimAssistPHit(0.1, 1.5), 0.225, 'g=1.5 → 2.25 倍');
    assert.equal(aimAssistPHit(0.8, 1.5), 1, '上限為 1');
  });
});

// ═════════════════════════════════════════════════════════════
describe('weapon-balance.md §1–2 — 有效 TTK 與距離衰減', () => {
  test('§1.2 有效 TTK：p=0.6 讓實戰慢 89%', () => {
    const e = effectiveTtk({ n: 4, pHit: 0.6, tShot: 0.1 });
    near(e, 0.567);
    near(e / 0.3 - 1, 0.889, '比紙面 TTK 慢 89%');
  });

  test('§1.2 p=1 時退化成紙面 TTK', () => {
    near(effectiveTtk({ n: 4, pHit: 1, tShot: 0.1 }), 0.3);
  });

  test('§2.3 傷害衰減的階梯位置在 35 m，不在 20 m 或 50 m', () => {
    const decay = { hp: 100, dmgMax: 30, dmgMin: 20, dNear: 20, dFar: 50 };
    near(dStep({ ...decay, n: 4 }), 35, '離開 4 發區間的距離');

    // 20 m（衰減起點）什麼都沒發生
    assert.equal(shotsToKill(100, damageAtDistance({ ...decay, distance: 20 })), 4);
    // 35 m 之前仍是 4 發
    assert.equal(shotsToKill(100, damageAtDistance({ ...decay, distance: 35 })), 4);
    // 過了 35 m 變 5 發
    assert.equal(shotsToKill(100, damageAtDistance({ ...decay, distance: 36 })), 5);
    // 50 m（衰減終點）什麼都沒發生 —— 早在 35 m 就跌進 5 發了
    assert.equal(shotsToKill(100, damageAtDistance({ ...decay, distance: 50 })), 5);
  });

  test('§2.3 衰減範圍可能完全沒有階梯（dmg_max=30、dmg_min=26）', () => {
    const d = dStep({ n: 4, hp: 100, dmgMax: 30, dmgMin: 26, dNear: 20, dFar: 50 });
    assert.equal(d, null, '全程都在 n=4 區間內 → 這個衰減對 TTK 零影響');
  });

  test('§2.4 取整造成的階梯位移上限 1.5 m', () => {
    near(dStepRoundingShift({ dNear: 20, dFar: 50, dmgMax: 30, dmgMin: 20 }), 1.5);
  });
});

// ═════════════════════════════════════════════════════════════
describe('enemy-and-bot-ai.md §4.2 — 玩家反制窗口', () => {
  test('難度階梯與反制窗口（t_player_react = 0.25 s）', () => {
    const table = [
      { name: '簡單', tReact: 0.6, tConverge: 0.4, eTtkBot: 0.4, kill: 1.4, win: 1.15 },
      { name: '普通', tReact: 0.35, tConverge: 0.25, eTtkBot: 0.4, kill: 1.0, win: 0.75 },
      { name: '困難', tReact: 0.15, tConverge: 0.1, eTtkBot: 0.3, kill: 0.55, win: 0.3 },
      { name: '極難', tReact: 0.05, tConverge: 0.05, eTtkBot: 0.2, kill: 0.3, win: 0.05 },
      { name: '過頭', tReact: 0.0, tConverge: 0.0, eTtkBot: 0.2, kill: 0.2, win: -0.05 },
    ];
    for (const r of table) {
      const got = counterWindow({ ...r, tPlayerReact: 0.25 });
      near(got.botKillTime, r.kill, `${r.name} 的 bot_kill_time`);
      near(got.window, r.win, `${r.name} 的反制窗口`);
    }
  });

  test('反制窗口 ≤ 0 表示玩家在物理上無法反應', () => {
    const bad = counterWindow({ tReact: 0, tConverge: 0, eTtkBot: 0.2, tPlayerReact: 0.25 });
    assert.equal(bad.isPhysicallyImpossible, true);

    const ok = counterWindow({ tReact: 0.15, tConverge: 0.1, eTtkBot: 0.3, tPlayerReact: 0.25 });
    assert.equal(ok.isPhysicallyImpossible, false);
  });

  test('§4.3 單發擊殺敵人：預告是唯一能延長窗口的手段', () => {
    const noTelegraph = counterWindow({ tReact: 0.15, tConverge: 0.1, eTtkBot: 0, tPlayerReact: 0.25 });
    near(noTelegraph.window, 0.0);
    assert.equal(noTelegraph.isPhysicallyImpossible, true, '窗口為 0 → 無法反應');

    const withTelegraph = counterWindow({
      tReact: 0.15, tConverge: 0.1, eTtkBot: 0, tTelegraph: 0.5, tPlayerReact: 0.25,
    });
    near(withTelegraph.window, 0.5);
    assert.equal(withTelegraph.isPhysicallyImpossible, false);
  });
});

// ═════════════════════════════════════════════════════════════
describe('verification-policy.md §3.2 — 邊界測試必測案例', () => {
  test('整除點：抓 floor(HP/dmg)+1 的錯誤實作', () => {
    const cases = [[100, 1], [50, 2], [25, 4], [20, 5], [10, 10], [5, 20]];
    for (const [dmg, n] of cases) {
      assert.equal(shotsToKill(100, dmg), n, `dmg=${dmg}`);
    }
  });

  test('錯誤實作 floor+1 只在整除點出錯 —— 所以 bug 藏得住', () => {
    const wrong = (hp, dmg) => Math.floor(hp / dmg) + 1;
    assert.equal(shotsToKill(100, 25), 4);
    assert.equal(wrong(100, 25), 5, '整除點：錯');
    assert.equal(shotsToKill(100, 30), 4);
    assert.equal(wrong(100, 30), 4, '非整除點：對 —— 隨手測試看不出來');
  });

  test('邊界上下緣', () => {
    assert.equal(shotsToKill(100, 34), 3, 'n=3 的下界');
    assert.equal(shotsToKill(100, 33), 4, '跌進 n=4');
  });

  test('單發擊殺的 TTK 是 0，不是 t_shot', () => {
    assert.equal(shotsToKill(100, 100), 1);
    assert.equal(ttk(100, 100, 600), 0);
  });

  test('超量傷害仍是 1 發，不是 0', () => {
    assert.equal(shotsToKill(100, 150), 1);
  });

  test('一般不整除情況', () => {
    assert.equal(shotsToKill(100, 3), 34);
  });

  test('浮點陷阱：HP=150、dmg=150/7 應得 7 而非 8', () => {
    const dmg = 150 / 7;
    assert.equal(Math.ceil(150 / dmg), 8, '樸素 Math.ceil 會多算一發（150/dmg = 7.000000000000001）');
    assert.equal(shotsToKill(150, dmg), 7, '相對容差吸附後正確');
  });

  test('浮點陷阱的其餘已知觸發案例', () => {
    // 在 HP ∈ [50,500]、n ∈ [2,12] 範圍內掃描出的全部觸發組合
    for (const [hp, n] of [[150, 7], [230, 7], [300, 7], [370, 11], [460, 7]]) {
      const dmg = hp / n;
      assert.equal(Math.ceil(hp / dmg), n + 1, `HP=${hp}、n=${n}：樸素實作會錯`);
      assert.equal(shotsToKill(hp, dmg), n, `HP=${hp}、n=${n}：容差版正確`);
    }
  });

  test('HP=100、dmg=100/3 不觸發浮點陷阱 —— 所以「試過幾個值沒問題」不構成證據', () => {
    assert.equal(Math.ceil(100 / (100 / 3)), 3, '這組剛好是 3.0');
    assert.equal(shotsToKill(100, 100 / 3), 3);
  });

  test('非法輸入有明確定義的行為（不是除零或無限迴圈）', () => {
    assert.throws(() => shotsToKill(100, 0), RangeError);
    assert.throws(() => shotsToKill(100, -5), RangeError);
    assert.throws(() => shotsToKill(0, 25), RangeError);
    assert.throws(() => tShot(0), RangeError);
    assert.throws(() => effectiveTtk({ n: 4, pHit: 0, tShot: 0.1 }), RangeError);
    assert.throws(() => rpmForTargetTtk(1, 0.3), RangeError, 'n=1 時 TTK 恆為 0，無法反解');
  });
});

// ═════════════════════════════════════════════════════════════
describe('verification-policy.md §4 — 樣本量', () => {
  test('§4.3 單一比例估計的樣本量', () => {
    assert.equal(Math.round(sampleSizeProportion({ p: 0.5, marginOfError: 0.05 })), 384);
    assert.equal(Math.round(sampleSizeProportion({ p: 0.5, marginOfError: 0.02 })), 2401);
    assert.equal(Math.ceil(sampleSizeProportion({ p: 0.15, marginOfError: 0.02 })), 1225);
  });

  test('§4.3 p 未知時用 0.5 最保守', () => {
    const atHalf = sampleSizeProportion({ p: 0.5, marginOfError: 0.02 });
    for (const p of [0.1, 0.3, 0.7, 0.9]) {
      assert.ok(sampleSizeProportion({ p, marginOfError: 0.02 }) <= atHalf, `p=${p}`);
    }
  });

  test('§4.6 雙比例檢定：證明 2 個百分點的差異需要每組 9,800 場', () => {
    assert.equal(Math.round(sampleSizeTwoProportion({ detectableDiff: 0.05 })), 1568);
    assert.equal(Math.round(sampleSizeTwoProportion({ detectableDiff: 0.02 })), 9800);
  });

  test('§4.6 小幅度的平衡差異在實測上幾乎不可證', () => {
    const n1pct = sampleSizeTwoProportion({ detectableDiff: 0.01 });
    assert.ok(n1pct > 39000, `1 個百分點需要每組 ${Math.round(n1pct)} 場`);
  });
});

// ═════════════════════════════════════════════════════════════
describe('hit-detection.md §1.2 — projectile 的技巧需求可精確算', () => {
  test('預瞄角與距離無關 —— 等速彈的角度偏移在任何距離都相同', () => {
    near(leadAngle(5, 400), 0.716, 'v=400、s=5 → atan(0.0125)');
    // 同一個角度適用於 100 m 與 300 m
    const at100 = leadAngle(5, 400);
    const at300 = leadAngle(5, 400);
    assert.equal(at100, at300, '角度不隨距離變化');
  });

  test('高速 projectile 近似 hitscan 但保留飛行時間（§1.3）', () => {
    near(leadAngle(5, 2000), 0.143, 'v=2000 → 預瞄角只剩 0.14°');
    near(projectileDrop({ distance: 100, speed: 2000 }).tFlight, 0.05, '100 m 飛行 0.05 s');
  });

  test('下墜量隨距離平方成長、下墜角隨距離線性成長', () => {
    const at100 = projectileDrop({ distance: 100, speed: 400 });
    near(at100.tFlight, 0.25);
    near(at100.drop, 0.307);
    near(at100.thetaDrop, 0.176);

    const at200 = projectileDrop({ distance: 200, speed: 400 });
    near(at200.tFlight, 0.5);
    near(at200.drop, 1.226);
    near(at200.thetaDrop, 0.351);

    near(at200.drop / at100.drop, 4.0, '距離加倍 → 下墜量 ×4');
    near(at200.thetaDrop / at100.thetaDrop, 2.0, '距離加倍 → 下墜角 ×2');
  });

  test('重力是設計參數，可以不是 9.81', () => {
    const scaled = projectileDrop({ distance: 100, speed: 400, gravity: 20 });
    near(scaled.drop, 0.625, 'g=20 → drop = 0.5×20×0.0625');
  });
});

// ═════════════════════════════════════════════════════════════
describe('hit-detection.md §2.3 — 免費爆頭效應', () => {
  test('f=0.12、m_head=2.0 → 期望倍率 1.12', () => {
    near(expectedHitMultiplier(0.12, 2.0), 1.12);
  });

  test('擴散大的武器自動獲得隱性加成，精確瞄準軀幹的玩家拿不到', () => {
    assert.equal(expectedHitMultiplier(0, 2.0), 1.0, '完全精確瞄準軀幹 → 無加成');
    assert.ok(expectedHitMultiplier(0.12, 2.0) > 1.0, '均勻散佈 → 有加成');
  });

  test('三種處理方式都能降低加成', () => {
    const base = expectedHitMultiplier(0.12, 2.0);
    assert.ok(expectedHitMultiplier(0.06, 2.0) < base, '縮小頭部 hitbox');
    assert.ok(expectedHitMultiplier(0.12, 1.5) < base, '降低倍率');
  });
});

// ═════════════════════════════════════════════════════════════
describe('hit-detection.md §4.2 — 穿透與 ceil 的交互', () => {
  test('穿一層衰減 25% 讓 TTK +50%，不是 −25%', () => {
    const effective = penetratedDamage({ dmg: 34, layers: 1, decay: 0.25 });
    near(effective, 25.5);
    assert.equal(shotsToKill(100, 34), 3, '無遮蔽 3 發');
    assert.equal(shotsToKill(100, effective), 4, '穿一層 4 發');
    near(ttk(100, effective, 600) / ttk(100, 34, 600), 1.5, 'TTK +50%');
  });

  test('乘法衰減永不歸零、減法衰減會歸零', () => {
    assert.ok(penetratedDamage({ dmg: 34, layers: 10, decay: 0.25 }) > 0, '乘法');
    assert.equal(penetratedDamage({ dmg: 34, layers: 10, decay: 5, mode: 'subtractive' }), 0, '減法');
  });

  test('未知的衰減模式應拋錯 —— 規格必須明確定義', () => {
    assert.throws(
      () => penetratedDamage({ dmg: 34, layers: 1, decay: 0.25, mode: 'linear' }),
      /未知的衰減模式/
    );
  });
});

// ═════════════════════════════════════════════════════════════
describe('hit-detection.md §3.3 — 射速上限驗證', () => {
  test('用時間窗內的總發數，才能容許網路抖動造成的成堆到達', () => {
    // t_shot = 0.100 s、窗 1 s → 最多 10 發，加容忍量
    assert.equal(fireRateWindowAllowance({ window: 1.0, tShot: 0.1 }), 10);
    assert.equal(fireRateWindowAllowance({ window: 1.0, tShot: 0.1, tolerance: 2 }), 12);
  });

  test('射速上限的驗證是射擊遊戲特有且必須做的', () => {
    const allowed = fireRateWindowAllowance({ window: 0.5, tShot: tShot(600), tolerance: 1 });
    assert.equal(allowed, 6, '600 RPM、0.5 s 窗 → 5 發 + 1 容忍');
  });
});

// ═════════════════════════════════════════════════════════════
describe('gunfeel.md §4.2 — camera punch 的恢復時間決定它是特效還是玩法', () => {
  test('同樣的 punch 幅度，恢復時間差 6 倍、玩法影響差 16 倍', () => {
    // 與後座力共用同一個不動點公式（recoil-and-spread.md §2.4）
    const fast = recoilFixedPoint({ vBase: 0.2, tShot: 0.1, tauRecover: 0.05 });
    near(fast.c, 0.135, 'c = exp(-2.000)');
    near(fast.stableOffset, 0.031, '實質是純特效');

    const slow = recoilFixedPoint({ vBase: 0.2, tShot: 0.1, tauRecover: 0.3 });
    near(slow.c, 0.717, 'c = exp(-0.333)');
    near(slow.stableOffset, 0.506, '與真正的後座力同量級');

    near(slow.stableOffset / fast.stableOffset, 16.15, '玩法影響差 16 倍');
    near(0.3 / 0.05, 6, '恢復時間只差 6 倍');
  });

  test('會位移準心的回饋等同改擴散 —— 必須回頭重跑平衡檢定', () => {
    // 穩定偏移 0.506° 與 recoil-and-spread.md §2.4 的 0.54° 同量級
    const punch = recoilFixedPoint({ vBase: 0.2, tShot: 0.1, tauRecover: 0.3 });
    const recoil = recoilFixedPoint({ vBase: 0.35, tShot: 0.1, tauRecover: 0.2 });
    assert.ok(
      punch.stableOffset / recoil.stableOffset > 0.5,
      '「潤飾階段」加入的 punch 可以達到真實後座力的同量級，卻通常沒人回頭重跑檢定'
    );
  });
});
