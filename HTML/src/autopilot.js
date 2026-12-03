/* ============================================================
 * RX7 ULTIMATE · 自学习巡航模型（运行时参数层 + 在线自适应）
 *
 * 分两层，各司其职：
 *  A. 离线进化训练台（tools/evolution-server.js + tools/sim.js）
 *     仿真器可以在完全相同的工况下重复实验，因此用 (1+1)-ES /
 *     小种群进化做严谨的参数搜索，收敛后把最优参数写回本文件。
 *  B. 游戏内在线自适应（本文件）
 *     真实驾驶不可能重跑「同一段弯」做 A/B 对比，所以不做候选
 *     对照实验，改为「观测信号 → 小步有界调整」+ 精英保留回滚：
 *     每 5 秒游戏时间评估一次窗口指标，按外跑趋势 / 脱轨比例 /
 *     速度达成率 / 转向抖动微调参数；一旦连续变差就回滚到历史
 *     最优。结果：越开越稳，学坏能自动退回去，且跨会话持久化。
 *
 * 两层共用 RX7_AUTO_DEFAULTS / RX7_AUTO_BOUNDS。
 * 训练台「应用最优参数」会直接改写 __AUTO_PARAMS_BEGIN__ 区块，
 * 因此该区块格式必须保持为单行一个参数的字面量对象。
 *
 * 本文件被 tools/build.js 注入游戏主作用域，暴露全局 RX7Auto。
 * get() 返回的是实时引用（热路径每帧读取，不能 clone），
 * 需要拷贝请用 snapshot()。
 * ============================================================ */

/* __AUTO_PARAMS_BEGIN__ */
var RX7_AUTO_DEFAULTS = {
  VMAX: 30.709645,
  BRK: 7.829244,
  cornerScale: 0.73175,
  scanPoints: 235,
  scanDist: 489.900185,
  targetMin: 15.965632,
  thrHyst: 0.137508,
  brkHyst: 2.169236,
  lookBase: 7.404734,
  lookScale: 0.518247,
  lookMin: 7.216765,
  lookMax: 13.502851,
  turnLimit: 0.79566,
  tanMix: 1,
  sgNum: 15.958862,
  sgMin: 0.793557,
  sgMax: 1.158925,
  kLatBase: 0.040019,
  kLatScale: 0.000546,
  kLatMin: 0.073772,
  kLatMax: 0.143656,
  yawGapThreshold: 0.604216,
  yawGapGain: 2.040841,
  yawGapDamp: 0.26551,
  slipSpeedGate: 8.025743,
  slipThreshold: 0.566333,
  yawDampBase: 2.604521,
  slipDampThreshold: 0.345429,
  yawDampGain: 16.801919,
  yawRateLimit: 1.3081,
  wSpeed: 0.55,
  wLat: 1,
  wOff: 3,
  wSteer: 0.06
};
/* __AUTO_PARAMS_END__ */

/* 出厂参数版本戳：训练台每次「应用最优参数并重建」后应递增。
   游戏内 localStorage 存档会记录 rev；一旦出厂参数升级，旧存档
   （含旧 params / 旧 best / 旧 bestScore）整体作废，避免用户实测时
   被上一版学出来的坏参数覆盖掉新训练结果。
   ★ 必须放在 __AUTO_PARAMS_END__ 区块之外：训练台只替换区块内容。 */
var RX7_AUTO_REV = 2;

/* 参数安全边界：离线进化与在线自适应都被 clamp 在这里，
   防止模型学到「高速不刹车」这类危险解。 */
var RX7_AUTO_BOUNDS = {
  VMAX: [16, 42], BRK: [1.5, 9], cornerScale: [0.35, 0.95],
  scanPoints: [80, 400], scanDist: [200, 900], targetMin: [4, 16],
  thrHyst: [0, 1.5], brkHyst: [0, 4],
  lookBase: [2, 14], lookScale: [0.15, 0.9], lookMin: [4, 16], lookMax: [12, 34],
  turnLimit: [0.3, 1.8], tanMix: [1, 10],
  sgNum: [4, 18], sgMin: [0.2, 0.9], sgMax: [0.7, 1.8],
  kLatBase: [0.02, 0.18], kLatScale: [0.0002, 0.005],
  kLatMin: [0.02, 0.2], kLatMax: [0.08, 0.3],
  yawGapThreshold: [0.5, 2.0], yawGapGain: [0.5, 4], yawGapDamp: [0.1, 0.9],
  slipSpeedGate: [3, 15], slipThreshold: [0.2, 1.0],
  yawDampBase: [0.5, 5], slipDampThreshold: [0.1, 0.6],
  yawDampGain: [3, 30], yawRateLimit: [0.8, 2.4],
  wSpeed: [0, 2], wLat: [0, 3], wOff: [0, 8], wSteer: [0, 0.3]
};

var RX7Auto = (function () {
  var KEY = 'rx7_autopilot_v1';
  var WINDOW_SEC = 5;          // 一个评估窗口的游戏时长
  var EDGE_SEC = 1.5;          // 窗口头/尾各取 1.5 秒比较 lat 趋势
  var MAX_HISTORY = 240;

  function clone(o) { var r = {}, k; for (k in o) if (o.hasOwnProperty(k)) r[k] = o[k]; return r; }
  function num(v, d) { return (typeof v === 'number' && isFinite(v)) ? v : d; }
  function clampP(p) {
    var r = clone(RX7_AUTO_DEFAULTS), k;
    for (k in RX7_AUTO_BOUNDS) {
      if (!RX7_AUTO_BOUNDS.hasOwnProperty(k)) continue;
      var b = RX7_AUTO_BOUNDS[k], v = num(p[k], r[k]);
      r[k] = v < b[0] ? b[0] : (v > b[1] ? b[1] : v);
      if (k === 'scanPoints' || k === 'tanMix') r[k] = Math.round(r[k]);
    }
    return r;
  }

  var params = clone(RX7_AUTO_DEFAULTS);
  var best = clone(RX7_AUTO_DEFAULTS);
  var bestScore = -Infinity;
  var gen = 0, improved = 0, badStreak = 0, lastScore = 0;
  var trainerGen = 0, trainerScore = null;
  var running = true, lastAction = '等待首个评估窗口', history = [];
  var acc = null, totalFrames = 0, totalTime = 0;

  function blank() {
    return { dt: 0, reward: 0, latEarly: 0, latEarlyDt: 0, latLate: 0, latLateDt: 0,
      offDt: 0, speedSum: 0, targetSum: 0, steerSum: 0, absLatMax: 0 };
  }
  acc = blank();

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify({
        v: 1, rev: RX7_AUTO_REV, params: params, best: best, bestScore: bestScore,
        gen: gen, improved: improved, history: history.slice(-MAX_HISTORY),
        trainerGen: trainerGen, trainerScore: trainerScore
      }));
    } catch (e) {}
  }
  function load() {
    try {
      var o = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (!o || o.v !== 1) return;
      /* 出厂参数已升级：整体丢弃旧存档（含旧 params / best / bestScore），
         强制以新训练的出厂值起步，之后由在线学习重新积累。 */
      if (o.rev !== RX7_AUTO_REV) {
        try { localStorage.removeItem(KEY); } catch (e2) {}
        lastAction = '出厂巡航参数已升级 → 采用新训练结果，旧学习存档作废';
        return;
      }
      params = clampP(o.params || {});
      best = clampP(o.best || {});
      bestScore = num(o.bestScore, -Infinity);
      gen = num(o.gen, 0) | 0;
      improved = num(o.improved, 0) | 0;
      trainerGen = num(o.trainerGen, 0) | 0;
      trainerScore = (typeof o.trainerScore === 'number' && isFinite(o.trainerScore)) ? o.trainerScore : null;
      history = Array.isArray(o.history) ? o.history.slice(-MAX_HISTORY) : [];
      lastAction = '已恢复上次学习进度（第 ' + gen + ' 代）';
    } catch (e) {}
  }
  load();

  /* ---- 单帧奖励：跑得快、贴中线、不脱轨、转向平稳 ---- */
  function rewardOf(s, dt) {
    var p = params;
    var lat = Math.abs(s.lat || 0) / 6.6;
    var r = p.wSpeed * Math.min((s.speed || 0) / 30, 1.2)
      - p.wLat * Math.min(lat * lat, 2.56)
      - p.wOff * (s.offTrack ? 1 : 0)
      - p.wSteer * Math.abs(s.steerTarget || 0);
    return r * dt;
  }

  function step(p, key, factor) {
    var b = RX7_AUTO_BOUNDS[key], v = p[key] * factor;
    p[key] = v < b[0] ? b[0] : (v > b[1] ? b[1] : v);
  }

  /* ---- 窗口结束：按观测指标做一次小步有界自适应 ---- */
  function finishWindow() {
    if (acc.dt < 1.0) { acc = blank(); return; }
    var ratio = function (a, b) { return b > 0.01 ? a / b : 0; };
    var offRatio = acc.offDt / acc.dt;
    var latEarly = ratio(acc.latEarly, acc.latEarlyDt);
    var latLate = ratio(acc.latLate, acc.latLateDt);
    var latTrend = latLate - latEarly;
    var speedRatio = ratio(acc.speedSum, acc.targetSum);
    var steerMean = ratio(acc.steerSum, acc.dt);
    var score = acc.reward / acc.dt;

    var acts = [];
    if (offRatio > 0.02 || latTrend > 0.45 || acc.absLatMax > 6.6) {
      /* 往外跑 / 脱轨：更早刹车、压低极速、加强回中 */
      step(params, 'VMAX', 0.985); step(params, 'BRK', 1.02);
      step(params, 'cornerScale', 0.992); step(params, 'kLatBase', 1.02);
      acts.push('检测到外跑 → 提前刹车 / 加强回中');
    } else if (speedRatio < 0.72 && offRatio === 0) {
      /* 太保守：缓慢放开速度 */
      step(params, 'VMAX', 1.012); step(params, 'BRK', 0.994);
      step(params, 'cornerScale', 1.006);
      acts.push('速度达成率偏低 → 适度提速');
    } else if (latTrend < -0.15 && offRatio === 0 && speedRatio < 0.9) {
      step(params, 'VMAX', 1.006);
      acts.push('回中稳定 → 微提速');
    }
    if (steerMean > 0.55) { step(params, 'sgNum', 0.99); acts.push('转向抖动偏大 → 降增益'); }
    else if (steerMean < 0.16 && latTrend > 0.2) { step(params, 'sgNum', 1.01); acts.push('回中偏慢 → 提增益'); }

    /* 精英保留：分数创新高才更新 best；连续 3 个窗口变差则回滚 */
    if (score > bestScore) {
      bestScore = score; best = clone(params); improved++; badStreak = 0;
      acts.push('刷新历史最优');
    } else {
      badStreak++;
      if (badStreak >= 3) { params = clone(best); badStreak = 0; acts.push('连续变差 → 回滚到历史最优'); }
    }

    gen++; lastScore = score;
    history.push({ gen: gen, score: +score.toFixed(4), best: +(bestScore === -Infinity ? 0 : bestScore).toFixed(4),
      lat: +latLate.toFixed(2), off: +offRatio.toFixed(3), spd: +speedRatio.toFixed(2) });
    if (history.length > MAX_HISTORY) history.shift();
    lastAction = acts.length ? acts.join('；') : '保持当前参数';
    if (gen % 3 === 0) save();
    acc = blank();
  }

  return {
    /* 热路径：返回实时引用，调用方只读 */
    get: function () { return params; },
    snapshot: function () { return clone(params); },
    bounds: function () { return RX7_AUTO_BOUNDS; },
    defaults: function () { return clone(RX7_AUTO_DEFAULTS); },
    /* 合并参数并 clamp；来自训练台 / 调试钩子 */
    set: function (patch) {
      if (!patch) return clone(params);
      var k;
      for (k in patch) if (patch.hasOwnProperty(k) && RX7_AUTO_BOUNDS.hasOwnProperty(k)) {
        params[k] = patch[k];
      }
      params = clampP(params);
      return clone(params);
    },
    /* 训练台把离线最优解注入游戏 */
    setBest: function (p, score) {
      var c = clampP(p || {});
      params = clone(c); best = clone(c);
      bestScore = (typeof score === 'number' && isFinite(score)) ? score : -Infinity;
      badStreak = 0; save();
      return clone(params);
    },
    reset: function () {
      params = clone(RX7_AUTO_DEFAULTS); best = clone(RX7_AUTO_DEFAULTS);
      bestScore = -Infinity; gen = 0; improved = 0; badStreak = 0;
      lastScore = 0; history = []; acc = blank();
      lastAction = '已重置为出厂参数'; save();
      return clone(params);
    },
    applyBest: function () { params = clone(best); badStreak = 0; lastAction = '已载入历史最优参数'; return clone(params); },
    /* exe 内置后台训练器注入「经过 11 组工况验证」的最优解。
       两套评分量纲不同（在线是每秒奖励 ~0.4，后台是加权 fitness ~5），
       所以重置 bestScore 让在线学习重新积累窗口，避免被判成永远没进步。 */
    ingestBest: function (p, meta) {
      var c = clampP(p || {});
      params = clone(c); best = clone(c);
      bestScore = -Infinity; badStreak = 0;
      trainerGen = (meta && typeof meta.gen === 'number') ? meta.gen : trainerGen;
      trainerScore = (meta && typeof meta.score === 'number' && isFinite(meta.score)) ? meta.score : trainerScore;
      lastAction = '后台自学习第 ' + trainerGen + ' 代 · 验证得分 ' +
        (trainerScore === null ? '—' : Number(trainerScore).toFixed(3)) + ' → 已应用到当前驾驶';
      save();
      return clone(params);
    },
    startTraining: function () { running = true; lastAction = '在线学习已开启'; },
    stopTraining: function () { running = false; lastAction = '在线学习已暂停'; },
    isRunning: function () { return running; },

    /* 每帧由自动巡航控制器调用（仅自动巡航开启时） */
    observe: function (s, dt) {
      if (!s || !(dt > 0)) return;
      totalFrames++; totalTime += dt;
      if (!running) return;
      var lat = Math.abs(s.lat || 0), t = acc.dt;
      acc.dt += dt;
      acc.reward += rewardOf(s, dt);
      if (t < EDGE_SEC) { acc.latEarly += lat * dt; acc.latEarlyDt += dt; }
      if (t > WINDOW_SEC - EDGE_SEC) { acc.latLate += lat * dt; acc.latLateDt += dt; }
      if (s.offTrack) acc.offDt += dt;
      acc.speedSum += (s.speed || 0) * dt;
      acc.targetSum += Math.max(1, s.target || 30) * dt;
      acc.steerSum += Math.abs(s.steerTarget || 0) * dt;
      if (lat > acc.absLatMax) acc.absLatMax = lat;
      if (acc.dt >= WINDOW_SEC) finishWindow();
    },

    stats: function () {
      return {
        running: running, gen: gen, improved: improved,
        score: +lastScore.toFixed(4),
        bestScore: bestScore === -Infinity ? null : +bestScore.toFixed(4),
        lastAction: lastAction, frames: totalFrames, seconds: +totalTime.toFixed(1),
        trainerGen: trainerGen, trainerScore: trainerScore,
        params: clone(params), best: clone(best),
        history: history.slice(-MAX_HISTORY)
      };
    },
    save: save
  };
})();
