/**
 * 武器表層級的稽核 — 引擎中立
 *
 * `shooter-math.mjs` 算單把武器；本檔案算**武器之間**的關係，以及整張表的體檢。
 *
 * 三個核心檢定（`weapon-balance.md` §3.1）：
 *   - 支配性檢定：有沒有武器在所有距離帶都不劣於其他武器 → 失衡，必須改設計
 *   - 分化檢定：每把武器是否都有一個「嚴格最優且邊際 ≥ m」的距離帶 → 沒有的武器玩家沒理由選
 *   - 邊界體檢：有沒有傷害值壓在 ceil 邊界上 → 之後任何「微調」都是 25–100% 的 TTK 變動
 *
 * ⚠ 通過檢定 ≠ 平衡。這些是**必要條件不是充分條件**：
 * 它們排除「有支配解」與「有廢武器」兩類結構性問題，不能保證好玩。
 * 手感、機動性、彈藥經濟等成本軸完全不在這張表裡（`weapon-balance.md` §4）。
 */

import {
  shotsToKill,
  tShot,
  ttk,
  effectiveTtk,
  damageBandForShots,
  boundaryProximity,
  magazineEfficiency,
  thetaTarget,
  pHit,
  headshotMarginalValue,
  dStep,
} from './shooter-math.mjs';

/** 預設分化邊際門檻。低於 10% 的差距落在人類瞄準變異範圍內，玩家感受不到。`MEDIUM` */
export const DEFAULT_MARGIN = 0.1;

// ─────────────────────────────────────────────────────────────
// 距離帶計算
// ─────────────────────────────────────────────────────────────

/**
 * 對一把武器、一個距離帶，算出 n / p / eTTK。
 *
 * @param weapon { name, dmg, rpm, spread, distribution, dmgMax?, dmgMin?, dNear?, dFar? }
 * @param band   { name, distance }
 * @param ctx    { hp, targetRadius }
 */
export function evaluateBand(weapon, band, ctx) {
  const { hp, targetRadius } = ctx;
  const { distance } = band;

  // 有衰減參數時套用；否則用固定傷害
  let dmg = weapon.dmg;
  if (weapon.dmgMax != null && weapon.dmgMin != null && weapon.dNear != null && weapon.dFar != null) {
    if (distance <= weapon.dNear) dmg = weapon.dmgMax;
    else if (distance >= weapon.dFar) dmg = weapon.dmgMin;
    else {
      dmg =
        weapon.dmgMax -
        ((weapon.dmgMax - weapon.dmgMin) * (distance - weapon.dNear)) / (weapon.dFar - weapon.dNear);
    }
  }

  const n = shotsToKill(hp, dmg);
  const ts = tShot(weapon.rpm);
  const tt = thetaTarget(targetRadius, distance);
  const p = pHit({ thetaTarget: tt, spread: weapon.spread, distribution: weapon.distribution });

  return {
    weapon: weapon.name,
    band: band.name,
    distance,
    dmg,
    n,
    tShot: ts,
    paperTtk: (n - 1) * ts,
    thetaTarget: tt,
    pHit: p,
    eTtk: effectiveTtk({ n, pHit: p, tShot: ts }),
  };
}

/** 建立完整的 武器 × 距離帶 矩陣。 */
export function buildMatrix(weapons, bands, ctx) {
  return weapons.map((w) => {
    const cells = bands.map((b) => evaluateBand(w, b, ctx));
    return {
      weapon: w.name,
      cells,
      // n=1 → TTK 恆為 0，該武器不在 TTK 的度量空間裡（weapon-balance.md §4.2）
      isOneShotKill: cells.some((c) => c.n === 1),
      // 明示排除：例如多彈丸武器的 eTTK 不成立（weapon-stats.md §4.3）
      excludedFromMatrix: w.excludeFromMatrix === true,
      excludeReason: w.excludeReason ?? null,
    };
  });
}

/**
 * 把不適用 eTTK 的武器從 TTK 比較中排除。
 *
 * 兩類會被排除：
 *
 * 1. **單發擊殺武器**（`n=1`）。TTK 恆為 0，放進 eTTK 比較會得到「它支配全場」的結論 ——
 *    數學上正確但設計上無意義。依 `weapon-balance.md` §4.2 必須換一套度量：
 *    `eTTK_OSK = t_ready + (1/p_req - 1) × (t_shot + t_bolt)`，且 `p_req` 必須實測。
 *
 * 2. **明示排除**（`excludeFromMatrix: true`）。最常見的是多彈丸武器：`weapon-stats.md` §4.3
 *    指出彈丸來自同一擴散圖樣、空間相關，且失手的一發仍造成傷害，因此期望 TTK 需要模擬，
 *    不是 `eTTK` 能表達的。硬算會得到一個看起來精確但實際錯誤的數字。
 */
export function partitionByMetricSpace(matrix) {
  const skip = (r) => r.isOneShotKill || r.excludedFromMatrix;
  return {
    comparable: matrix.filter((r) => !skip(r)),
    oneShotKill: matrix.filter((r) => r.isOneShotKill).map((r) => r.weapon),
    explicitlyExcluded: matrix
      .filter((r) => r.excludedFromMatrix && !r.isOneShotKill)
      .map((r) => ({ weapon: r.weapon, reason: r.excludeReason })),
  };
}

// ─────────────────────────────────────────────────────────────
// 支配性檢定  —  weapon-balance.md §3.1
// ─────────────────────────────────────────────────────────────

/**
 * 若存在某把武器在**每個**距離帶的 eTTK 都 ≤ 所有其他武器 → 支配，失衡。
 *
 * 回傳 { passed, dominators }。passed=false 時必須改設計而不是改數值。
 */
export function dominanceTest(matrix) {
  const { comparable, oneShotKill, explicitlyExcluded } = partitionByMetricSpace(matrix);
  const bandCount = comparable[0]?.cells.length ?? 0;
  const dominators = [];

  for (const row of comparable) {
    let dominatesAll = true;
    for (let b = 0; b < bandCount; b++) {
      const mine = row.cells[b].eTtk;
      const bestOther = Math.min(
        ...comparable.filter((r) => r.weapon !== row.weapon).map((r) => r.cells[b].eTtk)
      );
      if (!(mine <= bestOther + 1e-12)) {
        dominatesAll = false;
        break;
      }
    }
    if (dominatesAll && comparable.length > 1) dominators.push(row.weapon);
  }

  return {
    passed: dominators.length === 0,
    dominators,
    oneShotKillExcluded: oneShotKill,
    explicitlyExcluded,
    inconclusive: comparable.length < 2,
  };
}

// ─────────────────────────────────────────────────────────────
// 分化檢定  —  weapon-balance.md §3.1
// ─────────────────────────────────────────────────────────────

/**
 * 每把武器都必須有一個距離帶，它在該帶嚴格最優且領先次佳 ≥ margin。
 *
 * 這是「情境分化」的量化定義 —— 不是「每把槍有自己的特色」這種說法。
 * 找不到那個帶的武器，玩家沒有理由選它。
 */
export function differentiationTest(matrix, margin = DEFAULT_MARGIN) {
  const { comparable, oneShotKill, explicitlyExcluded } = partitionByMetricSpace(matrix);
  const bandCount = comparable[0]?.cells.length ?? 0;
  const results = [];

  for (const row of comparable) {
    let best = null;
    for (let b = 0; b < bandCount; b++) {
      const mine = row.cells[b].eTtk;
      const others = comparable.filter((r) => r.weapon !== row.weapon).map((r) => r.cells[b].eTtk);
      if (others.length === 0) continue;
      const runnerUp = Math.min(...others);
      const achievedMargin = runnerUp / mine - 1;
      if (mine < runnerUp && achievedMargin >= margin) {
        if (!best || achievedMargin > best.margin) {
          best = { band: row.cells[b].band, distance: row.cells[b].distance, margin: achievedMargin };
        }
      }
    }
    results.push({ weapon: row.weapon, hasNiche: best !== null, niche: best });
  }

  return {
    passed: results.every((r) => r.hasNiche),
    results,
    margin,
    oneShotKillExcluded: oneShotKill,
    explicitlyExcluded,
    inconclusive: comparable.length < 2,
  };
}

// ─────────────────────────────────────────────────────────────
// 單表體檢  —  weapon-stats.md §7.1 的檢查清單
// ─────────────────────────────────────────────────────────────

/**
 * 對單把武器跑 `weapon-stats.md` §7.1 的交付前檢查。
 *
 * 回傳 findings 陣列，每筆 { severity, code, message }。
 * severity: 'error'（一定有問題）| 'warning'（很可能不是本意）| 'info'（要確認是刻意的）
 */
export function auditWeapon(weapon, ctx) {
  const { hp } = ctx;
  const findings = [];
  const push = (severity, code, message) => findings.push({ severity, code, message });

  const n = shotsToKill(hp, weapon.dmg);
  const band = damageBandForShots(hp, n);
  const prox = boundaryProximity(hp, weapon.dmg);

  // 1. 傷害壓在 ceil 邊界上
  if (prox.onLowerEdge && n > 1) {
    push(
      'warning',
      'DAMAGE_ON_LOWER_EDGE',
      `傷害 ${weapon.dmg} 正好在 n=${n} 的下界（區間 ${band.lo}–${band.hi}）。` +
        `再降 1 點就跌進 ${n + 1} 發，TTK +${(((n + 1) / n - 1) * 100).toFixed(0)}%。` +
        `建議往區間中間取值。`
    );
  } else if (prox.toLower === 1 && n > 1) {
    push(
      'warning',
      'DAMAGE_NEAR_LOWER_EDGE',
      `傷害 ${weapon.dmg} 距離 n=${n} 的下界只有 1 點（區間 ${band.lo}–${band.hi}）。` +
        `任何「微調」都會跨界。`
    );
  }

  // 2. 低彈數武器的邊界風險更高（weapon-stats.md §2.2）
  if (n >= 2 && n <= 3 && band.width <= 20 && prox.toLower <= 2) {
    push(
      'warning',
      'LOW_SHOT_COUNT_NEAR_EDGE',
      `n=${n} 的武器跨界代價是 TTK +${(((n + 1) / n - 1) * 100).toFixed(0)}%，` +
        `而目前距下界僅 ${prox.toLower} 點。擊殺彈數越少的武器，傷害值越要遠離邊界。`
    );
  }

  // 3. 連發對齊（weapon-stats.md §4.2）
  if (weapon.burstLen && weapon.burstLen > 1) {
    if (n % weapon.burstLen !== 0) {
      const wasted = weapon.burstLen - (n % weapon.burstLen);
      push(
        'error',
        'BURST_MISALIGNED',
        `連發數 ${weapon.burstLen}、擊殺彈數 ${n} 不是整數倍：` +
          `需打 ${Math.ceil(n / weapon.burstLen)} 輪、發射 ${Math.ceil(n / weapon.burstLen) * weapon.burstLen} 發、浪費 ${wasted} 發，` +
          `且 TTK 跳一整個連發週期。應讓 n 落在 ${weapon.burstLen} 的整數倍。`
      );
    }
  }

  // 4. 彈匣浪費（weapon-stats.md §3.3）
  if (weapon.mag) {
    const { killsPerMag, waste } = magazineEfficiency(weapon.mag, n);
    if (waste > 0) {
      const magForOneMore = (killsPerMag + 1) * n;
      push(
        'info',
        'MAG_WASTE',
        `彈匣 ${weapon.mag} / n=${n} → ${killsPerMag} 次擊殺、浪費 ${waste} 發。` +
          `彈匣改為 ${magForOneMore} 可得 ${killsPerMag + 1} 次擊殺（+${(((killsPerMag + 1) / killsPerMag - 1) * 100).toFixed(0)}%）。` +
          `確認目前的浪費是刻意的。`
      );
    }
  }

  // 5. 部位倍率的邊際價值（weapon-stats.md §6.2）
  if (weapon.headMultiplier && weapon.headMultiplier > 1) {
    const rows = headshotMarginalValue({ hp, dmg: weapon.dmg, multiplier: weapon.headMultiplier });
    const deadRows = rows.filter((r) => r.saved === 0);
    if (deadRows.length > 0) {
      push(
        'warning',
        'HEADSHOT_NO_MARGINAL_VALUE',
        `第 ${deadRows.map((r) => r.headshots).join('、')} 發部位命中沒有省下任何一發` +
          `（總彈數序列 ${rows.map((r) => r.totalShots).join(' → ')}）。` +
          `玩家會體驗成「爆頭沒用」。調整傷害或倍率讓每一發都有邊際價值。`
      );
    }
  }

  // 6. 距離衰減的階梯位置（weapon-balance.md §2.3）
  if (weapon.dmgMax != null && weapon.dmgMin != null && weapon.dNear != null && weapon.dFar != null) {
    const steps = [];
    for (let k = 1; k <= 20; k++) {
      const d = dStep({ n: k, hp, dmgMax: weapon.dmgMax, dmgMin: weapon.dmgMin, dNear: weapon.dNear, dFar: weapon.dFar });
      if (d != null) steps.push({ fromShots: k, toShots: k + 1, distance: d });
    }
    if (steps.length === 0) {
      push(
        'warning',
        'DECAY_NO_STEP',
        `傷害從 ${weapon.dmgMax} 衰減到 ${weapon.dmgMin}，但衰減範圍內沒有任何 TTK 階梯` +
          `（全程都在 n=${shotsToKill(hp, weapon.dmgMax)} 區間內）。這個衰減對 TTK 零影響，只是數字在動。`
      );
    } else {
      push(
        'info',
        'DECAY_STEPS',
        `玩家實際感受到的斷點在 ${steps.map((s) => `${s.distance.toFixed(1)} m（${s.fromShots}→${s.toShots} 發）`).join('、')}。` +
          `⚠ 不要用 d_near=${weapon.dNear} 或 d_far=${weapon.dFar} 當 UI 上的「有效射程」。`
      );
    }
  }

  // 7. 單發擊殺武器不在 TTK 度量空間（weapon-balance.md §4.2）
  if (n === 1) {
    push(
      'info',
      'ONE_SHOT_KILL',
      `n=1 → TTK = 0，這把武器不在 TTK 的度量空間裡。` +
        `必須改用 t_ready + (1/p_req - 1) × (t_shot + t_bolt)，且 p_req 必須實測。`
    );
  }

  return {
    weapon: weapon.name,
    n,
    band,
    paperTtk: ttk(hp, weapon.dmg, weapon.rpm),
    findings,
  };
}

/** 對整張表跑體檢。 */
export function auditTable(weapons, ctx) {
  return weapons.map((w) => auditWeapon(w, ctx));
}

// ─────────────────────────────────────────────────────────────
// HP 變動的連動  —  weapon-stats.md §5
// ─────────────────────────────────────────────────────────────

/**
 * HP 從 hpBefore 改成 hpAfter 時，重算整張表並列出誰跨了邊界。
 *
 * HP 調整是一次**不均勻**的全域 nerf，且每把武器被 nerf 的幅度不同 ——
 * 它實質上是一次重排武器強弱順序的操作。這是最常被忽略的連動。
 */
export function hpChangeImpact(weapons, hpBefore, hpAfter) {
  return weapons.map((w) => {
    const nBefore = shotsToKill(hpBefore, w.dmg);
    const nAfter = shotsToKill(hpAfter, w.dmg);
    const ts = tShot(w.rpm);
    const ttkBefore = (nBefore - 1) * ts;
    const ttkAfter = (nAfter - 1) * ts;

    let deltaPct;
    if (ttkBefore === 0 && ttkAfter === 0) deltaPct = 0;
    else if (ttkBefore === 0) deltaPct = Infinity; // 失去單發擊殺
    else deltaPct = (ttkAfter / ttkBefore - 1) * 100;

    return {
      weapon: w.name,
      dmg: w.dmg,
      rpm: w.rpm,
      nBefore,
      nAfter,
      ttkBefore,
      ttkAfter,
      crossedBoundary: nBefore !== nAfter,
      deltaPct,
      lostOneShotKill: nBefore === 1 && nAfter > 1,
    };
  });
}

// ─────────────────────────────────────────────────────────────
// 報告格式化
// ─────────────────────────────────────────────────────────────

const fmt = (x, d = 3) => (Number.isFinite(x) ? x.toFixed(d) : String(x));

/** 把矩陣印成可讀的表格（給 CLI 用）。 */
export function formatMatrix(matrix, bands) {
  const lines = [];
  const header = ['武器'.padEnd(10), ...bands.map((b) => `${b.name}(${b.distance}m)`.padStart(16))];
  lines.push(header.join(' │ '));
  lines.push('─'.repeat(header.join(' │ ').length));
  for (const row of matrix) {
    const cells = row.cells.map((c) => `${fmt(c.eTtk)} (p=${fmt(c.pHit, 3)})`.padStart(16));
    lines.push([row.weapon.padEnd(10), ...cells].join(' │ '));
  }
  return lines.join('\n');
}

/** 把體檢結果印成可讀報告。 */
export function formatAudit(audits) {
  const icon = { error: '✗', warning: '⚠', info: 'ℹ' };
  const lines = [];
  for (const a of audits) {
    lines.push(
      `\n${a.weapon} — n=${a.n}、傷害區間 ${a.band.lo}–${a.band.hi === Infinity ? '∞' : a.band.hi}、紙面 TTK ${fmt(a.paperTtk)} s`
    );
    if (a.findings.length === 0) {
      lines.push('  （無發現）');
      continue;
    }
    for (const f of a.findings) lines.push(`  ${icon[f.severity]} [${f.code}] ${f.message}`);
  }
  return lines.join('\n');
}
