/**
 * 射擊遊戲設計數學庫 — 引擎中立的純函式
 *
 * 本檔案是 steering 裡所有標註 `HIGH`（可推導、可驗算）公式的可執行版本。
 * 它的存在理由不是「提供工具」，而是**讓文件裡的每個數值範例都能被機器複核**：
 * tests/ 底下的每個測試案例都是從 steering 抄下來的數字，並註明來源章節。
 * 文件被改壞時測試會紅，而不是靜默地留下錯誤的數學。
 *
 * 全部是純函式，無引擎依賴、無外部套件、無副作用。
 * 角度單位一律為「度」（degree），時間一律為「秒」，除非函式名另有標示。
 *
 * 對應章節見各函式的 @see 標註。
 */

// ─────────────────────────────────────────────────────────────
// 數值工具
// ─────────────────────────────────────────────────────────────

/** 相對容差；用於吸附浮點運算造成的「幾乎是整數」 */
export const EPS = 1e-9;

const DEG = 180 / Math.PI;
const RAD = Math.PI / 180;

/**
 * 相對容差吸附後取 ceil。
 *
 * 直接 `Math.ceil(hp/dmg)` 在 dmg 為 HP/n 型的浮點數時會多算一發，
 * 例如 150/(150/7) === 7.000000000000001 → ceil = 8。
 * 見 `verification-policy.md` §3.2 對此 bug 的完整說明與為何不能用絕對位移。
 */
export function ceilWithTolerance(x, eps = EPS) {
  const r = Math.round(x);
  if (Math.abs(x - r) < eps * Math.max(1, Math.abs(x))) return r;
  return Math.ceil(x);
}

function assertPositive(name, v) {
  if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0) {
    throw new RangeError(`${name} 必須是有限正數，收到 ${v}`);
  }
}

function assertProbability(name, v) {
  if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0 || v > 1) {
    throw new RangeError(`${name} 必須落在 (0, 1]，收到 ${v}`);
  }
}

const round = (x, d = 6) => {
  const f = 10 ** d;
  return Math.round(x * f) / f;
};

// ─────────────────────────────────────────────────────────────
// 1. 核心 TTK  —  shooter-general.md §4 / weapon-stats.md §1
// ─────────────────────────────────────────────────────────────

/** 射擊間隔（秒）。@see shooter-general.md §4 */
export function tShot(rpm) {
  assertPositive('rpm', rpm);
  return 60 / rpm;
}

/**
 * 擊殺所需彈數 n = ceil(HP / dmg)。
 * @see weapon-stats.md §1 · verification-policy.md §3.2（邊界與浮點案例）
 */
export function shotsToKill(hp, dmg) {
  assertPositive('hp', hp);
  assertPositive('dmg', dmg);
  return ceilWithTolerance(hp / dmg);
}

/**
 * TTK = (n - 1) × t_shot。
 *
 * 是 (n-1) 不是 n：第一發不需要等待射擊間隔。
 * 寫成 n × t_shot 會讓整張表一致偏高一個間隔，對低彈數武器的相對誤差最大。
 * @see weapon-stats.md §1 · shooter-general.md §4.1
 */
export function ttk(hp, dmg, rpm) {
  return (shotsToKill(hp, dmg) - 1) * tShot(rpm);
}

/** DPS = dmg × RPM / 60。⚠ 不可作為平衡度量。@see weapon-stats.md §3 */
export function dps(dmg, rpm) {
  assertPositive('dmg', dmg);
  assertPositive('rpm', rpm);
  return (dmg * rpm) / 60;
}

/** 持續 DPS（含換彈）。@see weapon-stats.md §3.4 */
export function sustainedDps({ mag, dmg, rpm, tReload }) {
  assertPositive('mag', mag);
  assertPositive('dmg', dmg);
  assertPositive('rpm', rpm);
  if (tReload < 0) throw new RangeError('tReload 不可為負');
  return (mag * dmg) / (mag * tShot(rpm) + tReload);
}

/** 由目標 TTK 反解 RPM。射速是連續軸，是精細調整的正確位置。@see weapon-stats.md §2.6 */
export function rpmForTargetTtk(n, ttkTarget) {
  if (!Number.isInteger(n) || n < 2) {
    throw new RangeError(`n 必須是 ≥ 2 的整數（n=1 時 TTK 恆為 0，無法反解），收到 ${n}`);
  }
  assertPositive('ttkTarget', ttkTarget);
  return ((n - 1) * 60) / ttkTarget;
}

/** 彈數從 n 增加到 n+1 時的 TTK 倍率 = n/(n-1)。@see weapon-stats.md §2.2 */
export function ttkRatio(n) {
  if (!Number.isInteger(n) || n < 2) {
    throw new RangeError(`n 必須是 ≥ 2 的整數，收到 ${n}`);
  }
  return n / (n - 1);
}

// ─────────────────────────────────────────────────────────────
// 2. ceil 斷崖與傷害臨界點  —  weapon-stats.md §2
// ─────────────────────────────────────────────────────────────

/**
 * 達成 n 發擊殺的整數傷害區間 [lo, hi]，不可達時回傳 null。
 * 區間為 dmg ∈ [HP/n, HP/(n-1))，取其中的整數。
 * @see weapon-stats.md §2.3
 */
export function damageBandForShots(hp, n) {
  assertPositive('hp', hp);
  if (!Number.isInteger(n) || n < 1) throw new RangeError(`n 必須是正整數，收到 ${n}`);
  const lo = ceilWithTolerance(hp / n);
  if (n === 1) return { lo, hi: Infinity, width: Infinity };
  const upperExclusive = hp / (n - 1);
  // 最大整數 < upperExclusive
  let hi = Math.ceil(upperExclusive) - 1;
  if (Math.abs(upperExclusive - Math.round(upperExclusive)) < EPS) hi = Math.round(upperExclusive) - 1;
  if (hi < lo) return null; // 區間內沒有整數 → 該彈數不可達
  return { lo, hi, width: hi - lo + 1 };
}

/** n 發擊殺是否可用整數傷害達成。@see weapon-stats.md §2.4 */
export function isShotCountReachable(hp, n) {
  return damageBandForShots(hp, n) !== null;
}

/**
 * 傷害臨界點清單（遞減）。只有跨過這些值才會改變擊殺彈數。
 * @see weapon-stats.md §2.3
 */
export function damageBreakpoints(hp, maxShots = null) {
  assertPositive('hp', hp);
  const limit = maxShots ?? Math.ceil(hp);
  const out = [];
  for (let n = 1; n <= limit; n++) {
    const v = ceilWithTolerance(hp / n);
    if (v < 1) break;
    if (!out.includes(v)) out.push(v);
  }
  return out;
}

/**
 * 讓 1..N 每個擊殺彈數都能用整數傷害達成所需的最小 HP。
 * 依據：區間寬度 = HP/(n(n-1))，寬度 ≥ 1 才保證含整數。
 * @see weapon-stats.md §2.4
 */
export function minHpForShotResolution(N) {
  if (!Number.isInteger(N) || N < 2) throw new RangeError(`N 必須是 ≥ 2 的整數，收到 ${N}`);
  return N * (N - 1);
}

/**
 * 傷害值離 ceil 邊界有多近 —— 交付前的體檢項目。
 * 壓在邊界上（±1 就跨界）的傷害值，之後任何「微調」都是 25–100% 的 TTK 變動。
 * @see weapon-stats.md §2.5 · §7.1
 */
export function boundaryProximity(hp, dmg) {
  const n = shotsToKill(hp, dmg);
  const band = damageBandForShots(hp, n);
  return {
    n,
    band,
    toLower: dmg - band.lo, // 再降這麼多就跨進 n+1 發
    toUpper: band.hi === Infinity ? Infinity : band.hi - dmg,
    onLowerEdge: dmg === band.lo,
    onUpperEdge: band.hi !== Infinity && dmg === band.hi,
  };
}

// ─────────────────────────────────────────────────────────────
// 3. 彈匣  —  weapon-stats.md §3.3
// ─────────────────────────────────────────────────────────────

/** 彈匣擊殺數與浪費彈數 —— 第二個斷崖。@see weapon-stats.md §3.3 */
export function magazineEfficiency(mag, n) {
  assertPositive('mag', mag);
  if (!Number.isInteger(n) || n < 1) throw new RangeError(`n 必須是正整數，收到 ${n}`);
  return { killsPerMag: Math.floor(mag / n), waste: mag % n };
}

// ─────────────────────────────────────────────────────────────
// 4. 連發 / 霰彈 / 蓄力  —  weapon-stats.md §4
// ─────────────────────────────────────────────────────────────

/** 連發武器第 k 發的發射時刻。@see weapon-stats.md §4.2 */
export function burstShotTime(k, { burstLen, tShot: ts, tCycle }) {
  if (!Number.isInteger(k) || k < 1) throw new RangeError(`k 必須是正整數，收到 ${k}`);
  if (!Number.isInteger(burstLen) || burstLen < 1) throw new RangeError('burstLen 必須是正整數');
  return Math.floor((k - 1) / burstLen) * tCycle + ((k - 1) % burstLen) * ts;
}

/** 連發武器的 TTK = 第 n 發的時刻。@see weapon-stats.md §4.2 */
export function burstTtk(hp, dmg, { burstLen, rpmBurst, tCycle }) {
  const n = shotsToKill(hp, dmg);
  return burstShotTime(n, { burstLen, tShot: tShot(rpmBurst), tCycle });
}

/**
 * 連發武器「乾淨」的傷害臨界點：讓 n 落在 burstLen 的整數倍，
 * 不浪費子彈也不多等一整個連發週期。
 * @see weapon-stats.md §4.2
 */
export function cleanBurstDamages(hp, burstLen, maxRounds = 3) {
  const out = [];
  for (let r = 1; r <= maxRounds; r++) {
    const n = r * burstLen;
    out.push({ rounds: r, n, minDamage: ceilWithTolerance(hp / n) });
  }
  return out;
}

/** 一發霰彈擊殺所需命中的彈丸數 h = ceil(HP / 單顆傷害)。@see weapon-stats.md §4.3 */
export function pelletsNeeded(hp, damagePerPellet) {
  return shotsToKill(hp, damagePerPellet);
}

function binomialCoefficient(n, k) {
  if (k < 0 || k > n) return 0;
  let r = 1;
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
  return r;
}

/**
 * 霰彈一發擊殺機率 P(X ≥ h)，X ~ Binomial(pellets, q)。
 *
 * ⚠ 假設彈丸獨立命中，屬 `MEDIUM`：實際彈丸來自同一擴散圖樣、空間相關；
 * 且失手的一發仍造成傷害，故期望 TTK ≠ 1/P，需模擬。
 * @see weapon-stats.md §4.3
 */
export function shotgunOneShotKillProb({ pellets, pelletsNeeded: h, hitProb: q }) {
  if (!Number.isInteger(pellets) || pellets < 1) throw new RangeError('pellets 必須是正整數');
  if (!Number.isInteger(h) || h < 1) throw new RangeError('pelletsNeeded 必須是正整數');
  if (q < 0 || q > 1) throw new RangeError('hitProb 必須落在 [0, 1]');
  if (h > pellets) return 0;
  let p = 0;
  for (let i = h; i <= pellets; i++) {
    p += binomialCoefficient(pellets, i) * q ** i * (1 - q) ** (pellets - i);
  }
  return p;
}

/**
 * 蓄力／拉栓武器的 TTK。
 * t_charge 不受 (n-1) 折扣 —— 每次交戰都要付一次，因此是平衡單發擊殺武器的主要槓桿。
 * @see weapon-stats.md §4.4
 */
export function chargeTtk({ hp, dmg, rpm, tCharge = 0, tBolt = 0 }) {
  const n = shotsToKill(hp, dmg);
  return tCharge + (n - 1) * (tShot(rpm) + tBolt);
}

// ─────────────────────────────────────────────────────────────
// 5. 部位倍率  —  weapon-stats.md §6
// ─────────────────────────────────────────────────────────────

/** 達成 k 發部位擊殺所需的最小倍率 m ≥ HP/(k × dmg)。@see weapon-stats.md §6.1 */
export function multiplierForShots(hp, dmg, k) {
  assertPositive('hp', hp);
  assertPositive('dmg', dmg);
  if (!Number.isInteger(k) || k < 1) throw new RangeError(`k 必須是正整數，收到 ${k}`);
  return hp / (k * dmg);
}

/**
 * h 發部位命中 + 其餘身體命中時的總彈數。
 * @see weapon-stats.md §6.2
 */
export function mixedHitShots({ hp, dmg, multiplier, headshots }) {
  assertPositive('hp', hp);
  assertPositive('dmg', dmg);
  if (!Number.isInteger(headshots) || headshots < 0) throw new RangeError('headshots 必須是非負整數');
  const headDamage = dmg * multiplier;
  const dealt = headshots * headDamage;
  if (dealt >= hp - EPS) return shotsToKill(hp, headDamage);
  return headshots + shotsToKill(hp - dealt, dmg);
}

/**
 * 部位命中的邊際價值表：0、1、2… 發部位命中各自的總彈數。
 * 用來檢查「每一發爆頭是否都省下一發」——有斷點時玩家會體驗成「爆頭沒用」。
 * @see weapon-stats.md §6.2
 */
export function headshotMarginalValue({ hp, dmg, multiplier, maxHeadshots = null }) {
  const cap = maxHeadshots ?? shotsToKill(hp, dmg * multiplier);
  const rows = [];
  let prev = null;
  for (let h = 0; h <= cap; h++) {
    const total = mixedHitShots({ hp, dmg, multiplier, headshots: h });
    rows.push({ headshots: h, totalShots: total, saved: prev === null ? null : prev - total });
    prev = total;
    if (total === h) break; // 全部由部位命中達成，再加也沒意義
  }
  return rows;
}

/** 浮動傷害對應的擊殺彈數範圍。範圍是否跨臨界點必須是刻意決定。@see weapon-stats.md §6.3 */
export function variableDamageShotRange(hp, dmgLow, dmgHigh) {
  if (dmgLow > dmgHigh) throw new RangeError('dmgLow 不可大於 dmgHigh');
  const nMin = shotsToKill(hp, dmgHigh);
  const nMax = shotsToKill(hp, dmgLow);
  return { nMin, nMax, crossesBreakpoint: nMin !== nMax };
}

// ─────────────────────────────────────────────────────────────
// 6. 命中機率與擴散  —  recoil-and-spread.md §4
// ─────────────────────────────────────────────────────────────

/** 目標角半徑（度）= atan(r / d)。@see shooter-general.md §4 */
export function thetaTarget(targetRadius, distance) {
  assertPositive('targetRadius', targetRadius);
  assertPositive('distance', distance);
  return Math.atan(targetRadius / distance) * DEG;
}

/**
 * 擴散到命中機率 —— 分佈型態決定一切。
 *
 * 同一個「擴散 1.5°」在三種分佈下命中率差 3.3 倍，
 * 所以**任何擴散數值都必須連帶說明分佈型態**，沒標的規格是不完整的。
 *
 * @param distribution 'area-uniform' | 'radius-uniform' | 'gaussian'
 * @param spread 前兩者為圓錐半角 θs（度）；gaussian 為每軸標準差 σ（度）
 * @see recoil-and-spread.md §4.2
 */
export function pHit({ thetaTarget: tt, spread, distribution }) {
  assertPositive('thetaTarget', tt);
  assertPositive('spread', spread);
  switch (distribution) {
    case 'area-uniform':
      return Math.min(1, (tt / spread) ** 2);
    case 'radius-uniform':
      return Math.min(1, tt / spread);
    case 'gaussian':
      return 1 - Math.exp(-(tt ** 2) / (2 * spread ** 2));
    default:
      throw new RangeError(
        `未知的分佈型態 "${distribution}"；必須是 area-uniform / radius-uniform / gaussian`
      );
  }
}

/**
 * 瞄準輔助（等效放大目標角半徑 g 倍）後的命中機率。
 * 在面積均勻假設下 P' = min(1, g² × P)：g=1.2 就讓命中率提高 44%。
 * @see recoil-and-spread.md §6.2
 */
export function aimAssistPHit(baseP, g) {
  if (baseP < 0 || baseP > 1) throw new RangeError('baseP 必須落在 [0, 1]');
  assertPositive('g', g);
  return Math.min(1, g ** 2 * baseP);
}

// ─────────────────────────────────────────────────────────────
// 7. 後座力  —  recoil-and-spread.md §2–3
// ─────────────────────────────────────────────────────────────

/**
 * 連發期間有恢復時，累積後座偏移的穩定值（不動點）。
 *
 * o = v_base × c / (1 - c)，c = exp(-t_shot / tau_r)
 *
 * 這是「我的後座力模式沒作用」的第一個檢查點：
 * 若 t_delay < t_shot，恢復會吃掉累積，後座力實質不存在。
 * @see recoil-and-spread.md §2.4
 */
export function recoilFixedPoint({ vBase, tShot: ts, tauRecover }) {
  assertPositive('vBase', vBase);
  assertPositive('tShot', ts);
  assertPositive('tauRecover', tauRecover);
  const c = Math.exp(-ts / tauRecover);
  return { c, stableOffset: (vBase * c) / (1 - c) };
}

/** 完全抵銷等速垂直後座所需的下拉角速度（度／秒）。@see recoil-and-spread.md §3.2 */
export function omegaCompensation(vBase, rpm) {
  assertPositive('vBase', vBase);
  assertPositive('rpm', rpm);
  return (vBase * rpm) / 60;
}

/** N 發期間的平均補償需求（略高於穩定值：第 1 發沒有對應的等待時間）。@see recoil-and-spread.md §3.2 */
export function omegaCompensationFinite(N, vBase, ts) {
  if (!Number.isInteger(N) || N < 2) throw new RangeError('N 必須是 ≥ 2 的整數');
  return (N * vBase) / ((N - 1) * ts);
}

/**
 * 後座力是不是實質技巧門檻的下界檢定。
 *
 * 不補償時仍留在目標上的發數 ≈ floor(θ_target / v_base) + 1。
 * 若該值 ≥ n，後座力不影響擊殺，只是畫面在動。
 *
 * ⚠ 假設玩家瞄在靜止目標中心，故為**下界檢定**（「連這樣都不必補償就一定不是門檻」）。
 * @see recoil-and-spread.md §3.3
 */
export function recoilGate({ targetRadius, distance, vBase, n }) {
  const tt = thetaTarget(targetRadius, distance);
  const shotsOnTarget = Math.floor(tt / vBase) + 1;
  return { thetaTarget: tt, shotsOnTarget, isSkillGate: shotsOnTarget < n };
}

/** 後座力開始成為門檻的臨界距離 d_crit = r / tan((n-1) × v_base)。@see recoil-and-spread.md §3.3 */
export function recoilCriticalDistance({ targetRadius, vBase, n }) {
  assertPositive('targetRadius', targetRadius);
  assertPositive('vBase', vBase);
  if (!Number.isInteger(n) || n < 2) throw new RangeError('n 必須是 ≥ 2 的整數');
  return targetRadius / Math.tan((n - 1) * vBase * RAD);
}

// ─────────────────────────────────────────────────────────────
// 8. 有效 TTK 與距離衰減  —  weapon-balance.md §1–2
// ─────────────────────────────────────────────────────────────

/**
 * 有效 TTK（含命中率）= (n / p - 1) × t_shot。
 *
 * 用途是**篩選**出 30%、50% 量級的失衡，不是判定 5% 的差距——
 * 它的四個假設（命中獨立、p 固定、目標持續可見、人類誤差可併入 p）在實戰都會失真。
 * @see weapon-balance.md §1.2 · §1.3
 */
export function effectiveTtk({ n, pHit: p, tShot: ts }) {
  if (!Number.isInteger(n) || n < 1) throw new RangeError('n 必須是正整數');
  assertProbability('pHit', p);
  assertPositive('tShot', ts);
  return (n / p - 1) * ts;
}

/**
 * 單發擊殺武器的替代度量。
 *
 * n=1 時 TTK 恆為 0，這類武器不在 TTK 的度量空間裡。
 * t_ready 不受 (n-1) 折扣，是平衡它們的主要槓桿；
 * p_req 由人類瞄準精度主導，**必須實測，不能用擴散幾何估算**。
 * @see weapon-balance.md §4.2
 */
export function effectiveTtkOneShotKill({ tReady, pRequired, tShot: ts, tBolt = 0 }) {
  assertProbability('pRequired', pRequired);
  return tReady + (1 / pRequired - 1) * (ts + tBolt);
}

/** 線性距離衰減後的傷害。@see weapon-balance.md §2.3 */
export function damageAtDistance({ distance, dmgMax, dmgMin, dNear, dFar }) {
  if (distance <= dNear) return dmgMax;
  if (distance >= dFar) return dmgMin;
  return dmgMax - ((dmgMax - dmgMin) * (distance - dNear)) / (dFar - dNear);
}

/**
 * 擊殺彈數從 n 變成 n+1 的距離（傷害跌破 HP/n 的位置）。
 *
 * **這是玩家實際感受到的斷點**，不是 d_near / d_far。
 * 回傳 null 表示這個階梯不落在衰減範圍內（衰減對 TTK 零影響，或早在 d_near 前就跨過）。
 * @see weapon-balance.md §2.3
 */
export function dStep({ n, hp, dmgMax, dmgMin, dNear, dFar }) {
  if (!Number.isInteger(n) || n < 1) throw new RangeError('n 必須是正整數');
  if (dmgMax <= dmgMin) throw new RangeError('dmgMax 必須大於 dmgMin');
  const threshold = hp / n;
  const d = dNear + ((dFar - dNear) * (dmgMax - threshold)) / (dmgMax - dmgMin);
  if (d < dNear - EPS || d > dFar + EPS) return null;
  return d;
}

/**
 * 衰減傷害取整造成的階梯位移上限。
 * 這是「規格寫 35 m、實測 36.5 m」這類對不上的來源；取整規則要寫進規格。
 * @see weapon-balance.md §2.4
 */
export function dStepRoundingShift({ dNear, dFar, dmgMax, dmgMin }) {
  return (0.5 * (dFar - dNear)) / (dmgMax - dmgMin);
}

// ─────────────────────────────────────────────────────────────
// 8b. 命中判定架構  —  hit-detection.md §1.2 / §2.3 / §4.2
// ─────────────────────────────────────────────────────────────

/**
 * projectile 打橫移目標所需的預瞄角（度）= atan(s / v)。
 *
 * **與距離無關** —— 反直覺但可驗算：等速彈的角度偏移在任何距離都相同。
 * @see hit-detection.md §1.2
 */
export function leadAngle(targetSpeed, projectileSpeed) {
  assertPositive('projectileSpeed', projectileSpeed);
  if (targetSpeed < 0) throw new RangeError('targetSpeed 不可為負');
  return Math.atan(targetSpeed / projectileSpeed) * DEG;
}

/**
 * projectile 的下墜量與補償角。
 *
 * 下墜量隨距離平方成長，下墜角隨距離線性成長。
 * g 可以不是 9.81 —— 遊戲常用縮放後的重力，那是設計參數。
 * @see hit-detection.md §1.2
 */
export function projectileDrop({ distance, speed, gravity = 9.81 }) {
  assertPositive('distance', distance);
  assertPositive('speed', speed);
  const tFlight = distance / speed;
  const drop = 0.5 * gravity * tFlight ** 2;
  return { tFlight, drop, thetaDrop: Math.atan(drop / distance) * DEG };
}

/**
 * 「免費爆頭」效應：擴散大的武器自動獲得的期望傷害加成。
 *
 * 期望倍率 = f × m_head + (1-f) × 1，其中 f 是頭部在投影面積中的佔比。
 * 這會抵銷「擴散是缺點」的設計意圖 —— 部位倍率 + 大擴散 = 對不精確武器的隱性加成。
 *
 * ⚠ 公式屬 `HIGH`（期望值定義），但 f 與「彈著在輪廓內均勻分佈」的假設屬 `MEDIUM`：
 * 實際 f 要在目標角色模型上量測投影面積，且不同體型與姿勢的 f 不同。
 * @see hit-detection.md §2.3
 */
export function expectedHitMultiplier(headAreaFraction, headMultiplier) {
  if (headAreaFraction < 0 || headAreaFraction > 1) {
    throw new RangeError('headAreaFraction 必須落在 [0, 1]');
  }
  return headAreaFraction * headMultiplier + (1 - headAreaFraction) * 1;
}

/**
 * 穿透後的有效傷害與擊殺彈數。
 *
 * 乘法衰減永不歸零；減法衰減會歸零。兩者對「穿幾層還有殺傷力」的表達完全不同，
 * 必須寫進規格而不是留給實作決定。
 *
 * ⚠ 穿透衰減的百分比不等於 TTK 的百分比：
 * dmg=34、HP=100、穿一層衰減 25% → 有效 25.5 → n 從 3 變 4 → TTK +50%（不是 −25%）。
 * @see hit-detection.md §4.2 · weapon-stats.md §2.3
 */
export function penetratedDamage({ dmg, layers, decay, mode = 'multiplicative' }) {
  assertPositive('dmg', dmg);
  if (!Number.isInteger(layers) || layers < 0) throw new RangeError('layers 必須是非負整數');
  let effective;
  if (mode === 'multiplicative') {
    effective = dmg * (1 - decay) ** layers;
  } else if (mode === 'subtractive') {
    effective = Math.max(0, dmg - decay * layers);
  } else {
    throw new RangeError(`未知的衰減模式 "${mode}"；必須是 multiplicative / subtractive`);
  }
  return effective;
}

/**
 * 伺服器端射速上限驗證的窗內允許發數。
 *
 * 用「時間窗內的總發數」而非相鄰兩發的間隔，才能容許網路抖動造成的成堆到達。
 * @see hit-detection.md §3.3
 */
export function fireRateWindowAllowance({ window, tShot: ts, tolerance = 0 }) {
  assertPositive('window', window);
  assertPositive('tShot', ts);
  return Math.ceil(window / ts) + tolerance;
}

// ─────────────────────────────────────────────────────────────
// 9. 敵人與 Bot  —  enemy-and-bot-ai.md §4
// ─────────────────────────────────────────────────────────────

/**
 * Bot 擊殺時間與玩家反制窗口。
 *
 * 窗口 ≤ 0 表示被埋伏時玩家在物理上無法反應 —— 體驗是「莫名其妙就死了」而非「我輸了」。
 * ⚠ tPlayerReact 屬 `UNVERIFIED`，必須用自己玩家的實測值。
 * @see enemy-and-bot-ai.md §4.2 · §4.3（單發擊殺敵人的預告）
 */
export function counterWindow({ tReact, tConverge, eTtkBot, tTelegraph = 0, tPlayerReact }) {
  const botKillTime = tReact + tConverge + eTtkBot + tTelegraph;
  const window = botKillTime - tPlayerReact;
  return { botKillTime, window, isPhysicallyImpossible: window <= 0 };
}

/** 瞄準誤差隨時間指數收斂。@see enemy-and-bot-ai.md §4.1 */
export function aimError({ t, error0, errorMin, tau }) {
  assertPositive('tau', tau);
  return errorMin + (error0 - errorMin) * Math.exp(-t / tau);
}

// ─────────────────────────────────────────────────────────────
// 10. 樣本量  —  verification-policy.md §4.3 / §4.6
// ─────────────────────────────────────────────────────────────

/**
 * 單一比例估計的樣本量 N ≈ z² p(1-p) / e²（常態近似，預設 95% 信賴）。
 *
 * ⚠ 發數不是獨立樣本：同一輪連發內的命中受後座力累積影響而相關。
 * 以「連發」或「交戰」為抽樣單位，或乘上設計效應 D（D 必須從資料估計，本 Power 無預設值）。
 * @see verification-policy.md §4.3
 */
export function sampleSizeProportion({ p = 0.5, marginOfError, z = 1.96 }) {
  assertPositive('marginOfError', marginOfError);
  if (p <= 0 || p >= 1) throw new RangeError('p 必須落在 (0, 1)');
  return (z ** 2 * p * (1 - p)) / marginOfError ** 2;
}

/**
 * 雙比例檢定的每組樣本量（預設 95% 信賴、80% 檢定力，比例在 0.5 附近）。
 *
 * 意義：要證明「這把武器強 2 個百分點」每組約需 9,800 場。
 * **小幅度的平衡差異在實測上幾乎不可證** —— 這正是 eTTK 篩選必須在上線前做完的理由。
 * @see verification-policy.md §4.6
 */
export function sampleSizeTwoProportion({ p1 = 0.5, p2 = 0.5, detectableDiff, zAlpha = 1.96, zBeta = 0.84 }) {
  assertPositive('detectableDiff', detectableDiff);
  const variance = p1 * (1 - p1) + p2 * (1 - p2);
  return ((zAlpha + zBeta) ** 2 * variance) / detectableDiff ** 2;
}

// ─────────────────────────────────────────────────────────────
// 匯出彙整（方便一次引入）
// ─────────────────────────────────────────────────────────────

export const helpers = { round, DEG, RAD };
