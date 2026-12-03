/* ============================================================
 * RX7 ULTIMATE · exe 内置自学习引擎「狂飙」
 *
 * ★ 这是真正"装在同一个 exe 里"的学习器：用户打开游戏正常玩，
 *   引擎就在后台自己重跑 11 组工况、自己验证、自己进化参数。
 *   不需要外部 Node 服务、不需要打开训练台网页、不需要联网。
 *
 * 「狂飙」= 激进进化策略，相对旧版 (1+4)-ES 全面加码：
 *   · μ=3 精英父代池（旧版只有 1 个父代）
 *   · λ=8 候选/代（旧版 4）
 *   · 均匀 + 混合交叉重组（旧版纯变异）
 *   · 18% 随机移民：直接从全边界随机撒个体，防种群早熟
 *   · 每 10 代「暴走世代」：σ×2.5、扰动参数数翻三倍
 *   · Metropolis 概率接纳略差解进池尾，温度逐代衰减
 *   · σ 从 0.28 起、0.997 慢退火、下限 0.05（旧版 0.06→0.015）
 *   · 历史最优永不丢失，刷新即回注到当前驾驶
 *
 * 运行环境两种（同一份源码，由 auto-trainer.js 选择）：
 *   A. Web Worker：独立线程全速跑，完全不占渲染帧
 *   B. 主线程降级：每帧只给 3~4ms 预算分片推进
 *
 * 关键：step(budgetMs) 可中断，仿真拆成 rx7SimCreate/Advance/Result
 * 逐段推进，随时可停，因此绝不会造成掉帧或界面卡死。
 * ============================================================ */

var RX7Engine = (function () {
  var ALGO_NAME = '狂飙';
  var ALGO_FULL = '狂飙 · 激进进化策略';
  var LAM = 8;                   // 每代候选数
  var MU = 3;                    // 精英父代池规模
  var CHUNK = 240;               // 每次推进的物理步数（约 3ms）
  var MAX_HISTORY = 200;
  var SIGMA0 = 0.28;             // 初始扰动强度
  var SIGMA_MIN = 0.05;          // 退火下限（长期保持探索）
  var ANNEAL = 0.997;            // 慢退火
  var IMMIGRANT_RATE = 0.18;     // 随机移民概率
  var RAMPAGE_EVERY = 10;        // 每几代一次暴走世代
  var RAMPAGE_SIGMA = 2.5;       // 暴走世代 σ 放大
  var METROPOLIS_DECAY = 0.996;  // 接纳差解的温度衰减
  var now = (typeof performance !== 'undefined' && performance.now)
    ? function () { return performance.now(); }
    : function () { return Date.now(); };

  var E = {
    ready: false, C: null, bounds: null, keys: [], base: null,
    gen: 0, evals: 0, improved: 0, sigma: SIGMA0,
    parents: [],                // [{p:参数, f:得分}] 精英父代池
    parent: null, parentScore: -Infinity,
    best: null, bestScore: -Infinity,
    pool: [], poolIdx: 0, genBest: null, baselineDone: false,
    cur: null, justImproved: false, history: [], lastAction: '初始化',
    immigrants: 0, rampage: false
  };

  function clone(o) { var r = {}, k; for (k in o) if (o.hasOwnProperty(k)) r[k] = o[k]; return r; }
  function clampNum(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function gauss() {
    var u = 0, v = 0;
    while (!u) u = Math.random();
    while (!v) v = Math.random();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }
  function tempNow() { return Math.max(0.05, Math.pow(METROPOLIS_DECAY, E.gen)); }
  function sigmaNow() {
    return Math.max(SIGMA_MIN, E.sigma * Math.pow(ANNEAL, E.gen)) *
      (E.rampage ? RAMPAGE_SIGMA : 1);
  }

  /* 随机移民：在全部边界内均匀撒一个全新个体，w* 权重保持出厂值 */
  function randomIndividual() {
    var c = clone(E.base), i, k, b;
    for (i = 0; i < E.keys.length; i++) {
      k = E.keys[i]; b = E.bounds[k];
      c[k] = b[0] + Math.random() * (b[1] - b[0]);
      if (k === 'scanPoints' || k === 'tanMix') c[k] = Math.round(c[k]);
    }
    return c;
  }

  /* 混合交叉：一半基因二选一，一半基因在两父代之间外推（BLX-α 风格） */
  function crossover(a, b) {
    var c = clone(a), i, k, lo, hi, span;
    for (i = 0; i < E.keys.length; i++) {
      k = E.keys[i];
      if (Math.random() < 0.5) {
        c[k] = Math.random() < 0.5 ? a[k] : b[k];
      } else {
        lo = Math.min(a[k], b[k]); hi = Math.max(a[k], b[k]); span = hi - lo;
        c[k] = clampNum(lo - 0.25 * span + Math.random() * 1.5 * span,
          E.bounds[k][0], E.bounds[k][1]);
      }
      if (k === 'scanPoints' || k === 'tanMix') c[k] = Math.round(c[k]);
    }
    return c;
  }

  function mutate(p, sg, nForce) {
    var c = clone(p), n = nForce || (1 + Math.floor(Math.random() * 4)), i;
    for (i = 0; i < n; i++) {
      var k = E.keys[Math.floor(Math.random() * E.keys.length)], b = E.bounds[k], span = b[1] - b[0];
      c[k] = clampNum(c[k] + gauss() * sg * span, b[0], b[1]);
      if (k === 'scanPoints' || k === 'tanMix') c[k] = Math.round(c[k]);
    }
    return c;
  }

  function makePool() {
    E.rampage = (E.gen > 0 && E.gen % RAMPAGE_EVERY === 0);
    var a = [], sg = sigmaNow(), i;
    if (E.rampage) E.lastAction = '第 ' + E.gen + ' 代：暴走世代 · σ 放大 ' + RAMPAGE_SIGMA + ' 倍';
    for (i = 0; i < LAM; i++) {
      if (Math.random() < IMMIGRANT_RATE) {
        a.push(randomIndividual()); E.immigrants++;
        continue;
      }
      var p1 = E.parents[Math.floor(Math.random() * E.parents.length)];
      var p2 = E.parents[Math.floor(Math.random() * E.parents.length)];
      a.push(mutate(crossover(p1.p, p2.p), sg,
        E.rampage ? (6 + Math.floor(Math.random() * 5)) : 0));
    }
    return a;
  }

  function newCandidate(p) { return { params: p, scen: 0, rows: [], sim: null }; }

  function finishCandidate(f) {
    E.evals++;
    if (!E.baselineDone) {
      E.baselineDone = true;
      E.parentScore = f;
      if (f > E.bestScore) { E.bestScore = f; E.best = clone(E.parent); E.justImproved = true; }
      E.parents = [{ p: clone(E.parent), f: f }];
      E.lastAction = '当前参数复验完成 → 狂飙算法开始后台进化（每代 ' + LAM + ' 个候选）';
      E.pool = makePool(); E.poolIdx = 0; E.genBest = { f: -Infinity, p: null };
      E.cur = newCandidate(E.pool[0]);
      return;
    }
    if (f > E.genBest.f) { E.genBest.f = f; E.genBest.p = clone(E.cur.params); }
    E.poolIdx++;
    if (E.poolIdx < E.pool.length) { E.cur = newCandidate(E.pool[E.poolIdx]); return; }

    /* ---- 一代结束：精英池 + Metropolis 接纳，历史最优永不丢失 ---- */
    var oldParentScore = E.parentScore;
    E.gen++;
    if (E.genBest.f > oldParentScore) {
      E.improved++;
      E.lastAction = '第 ' + E.gen + ' 代：父代提升 → ' + E.genBest.f.toFixed(3);
    }
    if (E.genBest.f > E.bestScore) {
      E.bestScore = E.genBest.f; E.best = clone(E.genBest.p); E.justImproved = true;
      E.lastAction = '第 ' + E.gen + ' 代：刷新历史最优 → ' + E.genBest.f.toFixed(3) + '（已应用）';
    }

    var merged = E.parents.slice();
    merged.push({ p: clone(E.genBest.p), f: E.genBest.f });
    if (E.best) merged.push({ p: clone(E.best), f: E.bestScore });
    merged.sort(function (x, y) { return y.f - x.f; });
    /* 近似同分解去重，保住池子的多样性 */
    var uniq = [], u, j, dup;
    for (u = 0; u < merged.length && uniq.length < MU + 3; u++) {
      dup = false;
      for (j = 0; j < uniq.length; j++)
        if (Math.abs(merged[u].f - uniq[j].f) < 1e-6) { dup = true; break; }
      if (!dup) uniq.push(merged[u]);
    }
    E.parents = uniq.slice(0, MU);
    /* 温度高时故意把略差解塞进池尾，防止整池收敛到一个局部最优 */
    if (uniq.length > MU && Math.random() < tempNow() * 0.4) {
      var idx = MU + Math.floor(Math.random() * Math.min(3, uniq.length - MU));
      if (uniq[idx]) E.parents[MU - 1] = { p: clone(uniq[idx].p), f: uniq[idx].f };
    }
    E.parent = clone(E.parents[0].p);
    E.parentScore = E.parents[0].f;

    E.history.push({ gen: E.gen, best: +E.bestScore.toFixed(3), cur: +E.parentScore.toFixed(3) });
    if (E.history.length > MAX_HISTORY) E.history.shift();
    E.pool = makePool(); E.poolIdx = 0; E.genBest = { f: -Infinity, p: null };
    E.cur = newCandidate(E.pool[0]);
  }

  function snapshot() {
    return {
      ready: E.ready,
      algo: ALGO_NAME, algoFull: ALGO_FULL, lam: LAM, mu: MU,
      immigrants: E.immigrants, rampage: E.rampage, temp: +tempNow().toFixed(3),
      gen: E.gen, evals: E.evals, improved: E.improved,
      sigma: +sigmaNow().toFixed(4),
      bestScore: isFinite(E.bestScore) ? +E.bestScore.toFixed(4) : null,
      curScore: isFinite(E.parentScore) ? +E.parentScore.toFixed(4) : null,
      bestParams: E.best ? clone(E.best) : null,
      parentParams: E.parent ? clone(E.parent) : null,
      justImproved: E.justImproved,
      lastAction: E.lastAction,
      history: E.history.slice(-MAX_HISTORY)
    };
  }

  var api = {
    /* msg: { P:[{x,z,tx,tz,v,s,h}...], bounds, base, start:{params,best,gen,sigma,bestScore,algo} } */
    init: function (msg) {
      E.C = rx7MakeSimContext(msg.P, msg.P.length);
      E.bounds = msg.bounds; E.base = msg.base;
      E.keys = [];
      for (var k in E.bounds)
        if (E.bounds.hasOwnProperty(k) && !/^w[A-Z]/.test(k)) E.keys.push(k);
      var st = msg.start || {};
      E.parent = clone(st.params && st.params.VMAX ? st.params : msg.base);
      E.best = clone(st.best && st.best.VMAX ? st.best : E.parent);
      E.gen = st.gen || 0;
      /* 旧算法存档的 σ 很小，直接沿用会让「狂飙」一启动就退化成保守搜索 */
      E.sigma = (st.algo === ALGO_NAME && typeof st.sigma === 'number' && isFinite(st.sigma))
        ? st.sigma : SIGMA0;
      E.bestScore = (typeof st.bestScore === 'number' && isFinite(st.bestScore))
        ? st.bestScore : -Infinity;
      E.parentScore = -Infinity;
      E.parents = [];
      E.immigrants = 0; E.rampage = false;
      E.pool = [clone(E.parent)]; E.poolIdx = 0;
      E.genBest = { f: -Infinity, p: null }; E.baselineDone = false;
      E.justImproved = false; E.history = [];
      E.cur = newCandidate(E.pool[0]);
      E.ready = true;
      E.lastAction = '狂飙算法已启动 · 正在复验当前参数（后台运行，不影响游戏）';
      return snapshot();
    },

    /* 推进最多 budgetMs 毫秒的仿真；返回状态快照。可随时中断、随时继续。 */
    step: function (budgetMs) {
      if (!E.ready) return snapshot();
      var t0 = now(), guard = 0;
      while (now() - t0 < budgetMs && guard++ < 4000) {
        if (!E.cur.sim) {
          E.cur.sim = rx7SimCreate(E.cur.params, RX7_SCENARIOS[E.cur.scen], E.C);
        }
        var done = rx7SimAdvance(E.cur.sim, CHUNK);
        if (!done) continue;
        var r = rx7SimResult(E.cur.sim);
        E.cur.rows.push({ name: RX7_SCENARIOS[E.cur.scen].name,
          score: +r.score.toFixed(3), maxLat: r.maxLat,
          offRatio: +r.offRatio.toFixed(3), avgSpeed: r.avgSpeed,
          earlyExit: r.earlyExit });
        E.cur.sim = null; E.cur.scen++;
        if (E.cur.scen < RX7_SCENARIOS.length) continue;
        /* 11 组工况全部跑完 → 用共用的适应度公式结算这个候选 */
        var agg = rx7Aggregate(E.cur.rows);
        finishCandidate(agg.fitness);
      }
      var out = snapshot();
      E.justImproved = false;   /* 交给主线程消费一次即可 */
      return out;
    },
    snapshot: snapshot,
    isReady: function () { return E.ready; }
  };
  return api;
})();

/* Worker 环境才挂消息适配；主线程降级时用 new Function(...) 取 RX7Engine，
   这里不会覆盖 window.onmessage，也不会污染游戏全局。 */
if (typeof WorkerGlobalScope !== 'undefined' && typeof self !== 'undefined' &&
    self instanceof WorkerGlobalScope) {
  self.onmessage = function (e) {
    var m = e.data || {};
    if (m.type === 'init') {
      self.postMessage({ type: 'ready', state: RX7Engine.init(m) });
    } else if (m.type === 'step') {
      self.postMessage({ type: 'state', state: RX7Engine.step(m.budget || 45) });
    } else if (m.type === 'snapshot') {
      self.postMessage({ type: 'state', state: RX7Engine.snapshot() });
    }
  };
}
