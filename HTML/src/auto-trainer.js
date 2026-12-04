/* ============================================================
 * RX7 ULTIMATE · exe 内置后台自学习调度器（主线程侧）
 *
 * 用户打开游戏即在后台自动运行，无需任何外部服务 / 网页 / 联网：
 *   1. 用游戏内真实赛道 P 构造仿真上下文（训练的就是玩家实际跑的赛道）
 *   2. 优先把 auto-core.js + auto-trainer-worker.js 塞进 Blob Web Worker，
 *      独立线程跑，完全不占渲染帧；Worker 不可用则自动降级为每帧 2.5ms 分片
 *   3. 每次引擎刷新历史最优 → RX7Auto.ingestBest() 立刻应用到当前驾驶，
 *      并把进化状态存进 localStorage，下次打开 exe 接着学（代数不重置）
 *
 * 与在线自适应（RX7Auto.observe）分工：
 *   - 在线自适应：用玩家真实驾驶数据做实时小步微调 / 学坏回滚
 *   - 本引擎：在后台重跑标准化工况做严谨 A/B 验证与参数进化
 *   两者共用同一组参数，最优解由本引擎注入，量纲冲突由 ingestBest 隔离。
 * ============================================================ */

var RX7Trainer = (function () {
  var KEY = 'rx7_trainer_v1';
  var $mode = 'idle', running = false, startedAt = 0, applied = 0;
  var engine = null, worker = null, busy = false, timer = null, rafId = 0;
  var state = null, lastError = '';

  function rev() { return (typeof RX7_AUTO_REV !== 'undefined') ? RX7_AUTO_REV : 1; }
  function clone(o) { var r = {}, k; for (k in o) if (o.hasOwnProperty(k)) r[k] = o[k]; return r; }

  var ALGO = '狂飙';
  function loadState() {
    try {
      var o = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (!o || o.v !== 1 || o.rev !== rev()) return null;
      /* 换算法后，旧存档里的小 σ 会让「狂飙」一启动就退化成保守搜索：
         保留已学到的参数 / 代数，只把 σ 清空让引擎按激进初值重启。 */
      if (o.algo !== ALGO) o.sigma = null;
      return o;
    } catch (e) { return null; }
  }
  function saveState(s) {
    if (!s) return;
    try {
      localStorage.setItem(KEY, JSON.stringify({
        v: 1, rev: rev(), algo: ALGO,
        params: s.parentParams, best: s.bestParams,
        gen: s.gen, sigma: s.sigma, bestScore: s.bestScore,
        evals: s.evals, improved: s.improved, savedAt: Date.now()
      }));
    } catch (e) {}
  }

  function trackPoints() {
    var raw = window.__rx7track;
    if (!raw || !raw.P || !raw.P.length) throw new Error('赛道数据未就绪');
    var out = [], i, a;
    for (i = 0; i < raw.P.length; i++) {
      a = raw.P[i];
      out.push({ x: a[0], z: a[1], tx: a[2], tz: a[3], v: a[4], s: a[5], h: 0 });
    }
    return out;
  }

  function handleState(s) {
    if (!s) return;
    state = s;
    if (s.justImproved && s.bestParams) {
      /* 玩家在算法选择器里手动锁定某套算法时，后台仍继续训练与验证，
         但不把新解热注入覆盖玩家选中的参数（切回「自动」后立即恢复）。 */
      var canApply = !(typeof RX7Auto !== 'undefined' && RX7Auto.isAutoMode &&
        !RX7Auto.isAutoMode());
      if (canApply && typeof RX7Auto !== 'undefined' && RX7Auto.ingestBest)
        RX7Auto.ingestBest(s.bestParams, { gen: s.gen, score: s.bestScore });
      if (canApply) applied++; else state.lastAction = '后台新解已验证并暂存 · 当前算法被手动锁定';
      saveState(s);
    } else if (s.evals > 0 && s.evals % 12 === 0) {
      saveState(s);
    }
  }

  function makeEngineFallback() {
    /* 同一份源码在主线程里跑，按帧预算分片，绝不卡住渲染 */
    var f = new Function(RX7_CORE_SRC + '\n' + RX7_WORKER_SRC + '\n; return RX7Engine;');
    engine = f();
    $mode = 'fallback';
    var tick = function () {
      if (!running) return;
      /* UE CEF 里由 RX7Bridge.push() 统一驱动 pump；这里再跑 rAF 就是
         双重推进，白白吃 CPU。独立浏览器才用 rAF 兜底。 */
      if (window.RX7_UE_DRIVEN) return;
      if (engine && engine.isReady()) handleState(engine.step(2.5));
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
  }

  function initEngine() {
    var P = trackPoints();
    var saved = loadState();
    var cur = (typeof RX7Auto !== 'undefined') ? RX7Auto.get() : null;
    var msg = {
      P: P,
      bounds: clone(RX7_AUTO_BOUNDS),
      base: clone(RX7_AUTO_DEFAULTS),
      start: {
        params: saved && saved.params ? saved.params : cur,
        best: saved && saved.best ? saved.best : cur,
        gen: saved ? saved.gen : 0,
        sigma: saved ? saved.sigma : 0.28,
        bestScore: saved ? saved.bestScore : null,
        algo: saved ? (saved.algo || ALGO) : ALGO
      }
    };
    /* 上次学到的最优参数一启动就生效 */
    if (saved && saved.best && typeof RX7Auto !== 'undefined' && RX7Auto.ingestBest)
      RX7Auto.ingestBest(saved.best, { gen: saved.gen || 0, score: saved.bestScore });

    if ($mode === 'worker' && worker) {
      worker.postMessage({ type: 'init', P: msg.P, bounds: msg.bounds,
        base: msg.base, start: msg.start });
      /* Worker 里自己会 post ready；主线程收到后开始定时驱动 */
    } else if (engine) {
      engine.init(msg);
    }
  }

  /* ★ 12-03：把「推进一步」抽成可外部调用的 pump()。
     UE CEF 里 setInterval 被严重节流（可降到 1 次/秒甚至停摆），
     定时驱动不可靠 → 后台代数永远停在 0。改为由 RX7Bridge.push()
     （C++ 每 0.1s 可靠调用）直接 pump，训练才能持续推进。 */
  function pump() {
    if (!running) return;
    if (worker) {
      if (busy) return;
      busy = true;
      /* 45ms/100ms 等于长期吃掉半个核心；UE 只要求「持续学习」，
         不需要实时追帧。12ms 已够进化推进，CPU 直接降到约 1/4。 */
      try { worker.postMessage({ type: 'step', budget: 12 }); }
      catch (e) { busy = false; }
    } else if (engine && engine.isReady()) {
      handleState(engine.step(2.5));
    }
  }

  function driveWorker() {
    timer = setInterval(pump, 90);
  }

  function start() {
    if (running) return stats();
    running = true; startedAt = Date.now(); lastError = '';
    try {
      /* 强制降级开关：?aiworker=0 或 __rx7train.forceFallback()，用于验证兜底路径 */
      var forceFallback = /[?&]aiworker=0/.test(location.search) || window.__rx7NoWorker === true;
      if (typeof Worker !== 'undefined' && typeof Blob !== 'undefined' &&
          typeof URL !== 'undefined' && URL.createObjectURL && !forceFallback &&
          typeof RX7_CORE_SRC === 'string' && typeof RX7_WORKER_SRC === 'string') {
        var blob = new Blob([RX7_CORE_SRC + '\n' + RX7_WORKER_SRC],
          { type: 'application/javascript' });
        var url = URL.createObjectURL(blob);
        worker = new Worker(url);
        $mode = 'worker';
        worker.onmessage = function (e) {
          var m = e.data || {};
          if (m.type === 'ready') {
            handleState(m.state);
            driveWorker();
          } else if (m.type === 'state') {
            busy = false;
            handleState(m.state);
          }
        };
        worker.onerror = function (ev) {
          /* Worker 起不来 / 被 CSP 拦 → 无缝切到主线程分片，不让学习中断 */
          lastError = 'Worker 不可用，已切换主线程分片：' + (ev.message || 'unknown');
          try { worker.terminate(); } catch (e2) {}
          worker = null; busy = false;
          if (timer) { clearInterval(timer); timer = null; }
          makeEngineFallback();
          initEngine();
        };
        initEngine();
      } else {
        makeEngineFallback();
        initEngine();
      }
    } catch (e) {
      lastError = '初始化降级：' + (e.message || e);
      try { if (worker) worker.terminate(); } catch (e2) {}
      worker = null;
      makeEngineFallback();
      initEngine();
    }
    return stats();
  }

  function stop() {
    running = false;
    if (timer) { clearInterval(timer); timer = null; }
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    if (worker) { try { worker.terminate(); } catch (e) {} worker = null; }
    busy = false;
    if (state) saveState(state);
    return stats();
  }

  function stats() {
    return {
      mode: $mode, running: running, applied: applied,
      algo: state ? state.algo : ALGO,
      algoFull: state ? state.algoFull : '狂飙 · 激进进化策略',
      lam: state ? state.lam : 8, mu: state ? state.mu : 3,
      immigrants: state ? state.immigrants : 0,
      rampage: state ? state.rampage : false,
      gen: state ? state.gen : 0, evals: state ? state.evals : 0,
      improved: state ? state.improved : 0,
      sigma: state ? state.sigma : null,
      bestScore: state ? state.bestScore : null,
      curScore: state ? state.curScore : null,
      lastAction: state ? state.lastAction : '未启动',
      history: state ? state.history : [],
      seconds: running ? Math.round((Date.now() - startedAt) / 1000) : 0,
      error: lastError
    };
  }

  return {
    start: start,
    stop: stop,
    stats: stats,
    pump: pump,
    getState: function () { return state; },
    /* 测试 / 省电用：关掉后台学习 */
    forceFallback: function () { window.__rx7NoWorker = true; },
    reset: function () {
      try { localStorage.removeItem(KEY); } catch (e) {}
      return stats();
    }
  };
})();
