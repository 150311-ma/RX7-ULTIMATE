/* ============================================================
 * RX7 ULTIMATE · 自动驾驶算法选择器
 *
 * 打开「自学习」面板（L）即可看到选择器；开启自动巡航（P）时，
 * 会按当前车速 / 赛道段 / 帧率从七套已验证算法里自动选用最合适的
 * 一套，并把参数热应用到 RX7Auto。也可点按钮手动锁定某一套，
 * 锁定后后台自学习仍继续验证，但不再覆盖当前算法。
 *
 * 本模块自包含：CSS 与 DOM 都在运行时注入，不依赖 build.js 改版式。
 * 依赖（同作用域、由 build.js 按顺序注入）：
 *   RX7Auto（src/autopilot.js）、RX7_ALGO_LIBRARY（src/算法库.js）
 * ============================================================ */
var RX7Algo = (function () {
  var KEY = 'rx7_algo_v1';
  var LIB = [], SCENES = [], liveItem = null;
  var algoMode = '自动', currentAlgo = '自动', algoReason = '等待自动巡航启动';
  var lastCallMs = 0, lastPickMs = 0, lastToastAlgo = '';

  function clone(o) { var r = {}, k; for (k in o) if (o.hasOwnProperty(k)) r[k] = o[k]; return r; }
  function find(name) {
    for (var i = 0; i < LIB.length; i++) if (LIB[i].name === name) return LIB[i];
    return null;
  }
  function list() {
    return LIB.map(function (x) {
      return { name: x.name, desc: x.desc, score: x.score, worstLat: x.worstLat };
    });
  }
  function saveMode() {
    try { localStorage.setItem(KEY, JSON.stringify({ v: 1, mode: algoMode, current: currentAlgo })); }
    catch (e) {}
  }
  function loadMode() {
    try {
      var o = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (!o || o.v !== 1) return;
      if (typeof o.mode === 'string') algoMode = o.mode;
      if (typeof o.current === 'string') currentAlgo = o.current;
    } catch (e) {}
  }
  function currentIdx() {
    try { return (typeof car !== 'undefined' && car && isFinite(car.lastIdx)) ? car.lastIdx : 0; }
    catch (e) { return 0; }
  }
  function trackN() { return (window.__rx7track && window.__rx7track.N) || 1318; }

  function nearestScene(ctx) {
    if (!SCENES.length) return { index: 0, name: '当前路段', weight: 1 };
    var N = trackN(), bi = 0, bd = Infinity, i, s, di, d;
    for (i = 0; i < SCENES.length; i++) {
      s = SCENES[i];
      di = Math.abs((s.idx || 0) - (ctx.idx || 0));
      di = Math.min(di, N - di);
      d = di / 140 + Math.abs((s.speed || 0) - (ctx.speed || 0)) / 9;
      if (d < bd) { bd = d; bi = i; }
    }
    return { index: bi, name: SCENES[bi].name, weight: SCENES[bi].weight || 1 };
  }
  function nearestRobust(rows, dt) {
    if (!rows || !rows.length) return null;
    var best = rows[0], bd = Infinity, i, x;
    for (i = 0; i < rows.length; i++) {
      x = Math.abs((rows[i].dt || 0) - (dt || 0.0167));
      if (x < bd) { bd = x; best = rows[i]; }
    }
    return best;
  }
  function applyAlgo(it, reason) {
    if (!it) return;
    /* setBest 会同时重置 params / best / bestScore / badStreak，
       避免在线学习把刚选中的算法又回滚到旧参数 */
    RX7Auto.setBest(it.params || {}, -Infinity);
    currentAlgo = it.name;
    algoReason = reason || ('已选用 ' + it.name);
    saveMode();
  }
  function pick(ctx) {
    var pool = LIB.slice();
    if (liveItem) pool.push(liveItem);
    if (!pool.length) return;
    var sc = nearestScene(ctx), bestIt = null, bestVal = -Infinity, i, it, row, v, rob;
    for (i = 0; i < pool.length; i++) {
      it = pool[i];
      row = (it.scenes && (it.scenes[sc.index] || it.scenes[0])) || { score: 0, maxLat: 6.6 };
      v = (row.score || 0) * (sc.weight || 1);
      rob = nearestRobust(it.robust, ctx.dt);
      if (rob) {
        v -= Math.max(0, (rob.worstLat || 0) - 6.6) * 0.12;
        v -= Math.min(1, rob.offSum || 0) * 0.5;
        if ((ctx.dt || 0.0167) > 0.025) v -= (rob.worstLat || 0) * 0.03;
      }
      v += (it.score || 0) * 0.02;
      if (it.live) v += 0.25;   /* 后台刚验证过的实时解优先 */
      if (v > bestVal) { bestVal = v; bestIt = it; }
    }
    if (!bestIt) return;
    var why = '自动选用 · ' + sc.name + ' / 车速 ' + Math.round(ctx.speed || 0) + ' / ' + bestIt.name;
    /* 只有算法真的换了才重置参数，否则别打断在线学习的 5 秒窗口 */
    if (bestIt.name !== currentAlgo) applyAlgo(bestIt, why);
    else algoReason = why;
  }
  function onAutoDrive(ctx) {
    if (!ctx) return;
    var now = Date.now();
    var justOn = (now - lastCallMs) > 800;   /* 超过 0.8 秒没喂帧 = 刚重新开启巡航 */
    lastCallMs = now;
    if (algoMode !== '自动') return;
    if (!justOn && (now - lastPickMs) < 3000) return;
    lastPickMs = now;
    pick(ctx);
    if (justOn && currentAlgo !== lastToastAlgo) {
      lastToastAlgo = currentAlgo;
      if (typeof toast === 'function') toast('自动巡航 · 已选用「' + currentAlgo + '」');
    }
  }
  function select(name) {
    if (name === '自动' || !name) {
      algoMode = '自动'; currentAlgo = '自动';
      algoReason = '自动模式 · 开启自动巡航后按工况自动选用';
      lastCallMs = 0; lastPickMs = 0;
      saveMode(); render();
      if (typeof toast === 'function') toast('已切换为自动选用算法');
      return { mode: '自动', current: currentAlgo };
    }
    var it = find(name);
    if (!it) return null;
    algoMode = name;
    applyAlgo(it, '手动锁定 · ' + name + '（后台自学习不再覆盖）');
    render();
    if (typeof toast === 'function') toast('已锁定算法：' + name);
    return { mode: name, current: currentAlgo };
  }

  /* ---- 与 RX7Auto / 后台训练器接线（猴子补丁，不改原模块）---- */
  var origStats = RX7Auto.stats, origObserve = RX7Auto.observe, origIngest = RX7Auto.ingestBest;
  RX7Auto.setLibrary = function (lib) {
    if (!lib || !lib.algos || !lib.algos.length) return 0;
    LIB = lib.algos; SCENES = lib.scenes || [];
    loadMode();
    if (algoMode !== '自动') {
      var it = find(algoMode);
      if (it) applyAlgo(it, '已恢复上次锁定 · ' + algoMode);
      else { algoMode = '自动'; currentAlgo = '自动'; algoReason = '原锁定算法已失效 → 自动选用'; }
    }
    buildUI();
    return LIB.length;
  };
  RX7Auto.list = list;
  RX7Auto.select = select;
  RX7Auto.isAutoMode = function () { return algoMode === '自动'; };
  RX7Auto.onAutoDrive = onAutoDrive;
  RX7Auto.current = function () { return { mode: algoMode, current: currentAlgo, reason: algoReason }; };
  RX7Auto.stats = function () {
    var s = origStats.call(RX7Auto);
    s.algoMode = algoMode; s.currentAlgo = currentAlgo; s.algoReason = algoReason;
    s.algoList = list();
    s.liveAlgo = liveItem ? { name: liveItem.name, score: liveItem.score } : null;
    if (algoMode !== '自动' && /后台自学习/.test(s.lastAction || ''))
      s.lastAction = '手动锁定 ' + algoMode + ' · 后台新解已暂存，未覆盖当前算法';
    return s;
  };
  RX7Auto.observe = function (s, dt) {
    origObserve.call(RX7Auto, s, dt);
    /* observe 只在自动巡航开启时被调用 —— 这就是「用户使用自动驾驶」的天然入口 */
    onAutoDrive({
      dt: dt, speed: (s && s.speed) || 0, lat: (s && s.lat) || 0,
      idx: currentIdx(), offTrack: !!(s && s.offTrack)
    });
  };
  RX7Auto.ingestBest = function (p, meta) {
    if (algoMode !== '自动') return clone(origStats.call(RX7Auto).params);
    var applied = origIngest.call(RX7Auto, p, meta);
    var base = find('狂飙') || LIB[0];
    liveItem = {
      name: '狂飙 · 实时进化', desc: '后台自学习刚验证出的最优解',
      score: (meta && typeof meta.score === 'number') ? meta.score : 0,
      worstLat: base ? base.worstLat : 4.75, offSum: 0,
      params: applied, scenes: base ? base.scenes : [], robust: base ? base.robust : [],
      live: true
    };
    currentAlgo = liveItem.name;
    algoReason = '后台自学习第 ' + ((meta && meta.gen) || 0) + ' 代 · 验证得分 ' +
      (liveItem.score ? liveItem.score.toFixed(3) : '—') + ' → 已应用';
    return applied;
  };

  /* ---- 运行时注入 CSS / DOM（无需改 build.js 的版式）---- */
  function buildUI() {
    if (document.getElementById('rx7AlgoStyle')) return;
    var css = document.createElement('style');
    css.id = 'rx7AlgoStyle';
    css.textContent = [
      '.aiAlgoBox{margin-top:11px;padding:9px 10px;border:1px solid rgba(255,190,100,.42);',
      '  border-radius:7px;background:rgba(28,20,8,.72)}',
      '.aiAlgoBox .bgTitle{color:#ffcf8a;font-size:12px;margin-bottom:5px;letter-spacing:.5px}',
      '#aiAlgoList{display:grid;grid-template-columns:repeat(4,1fr);gap:5px;margin-top:8px}',
      '.aiAlgoBtn{text-align:center;padding:6px 2px;border-radius:5px;cursor:pointer;user-select:none;',
      '  font-size:11px;background:rgba(255,190,100,.08);border:1px solid rgba(255,190,100,.28);color:#e8dcc4}',
      '.aiAlgoBtn:hover{background:rgba(255,190,100,.22)}',
      '.aiAlgoBtn.sel{background:rgba(255,190,100,.32);border-color:#ffcf8a;color:#fff6e2;font-weight:700}',
      '#aiAlgoWhy{margin-top:7px;font-size:11px;color:#c8b48c;line-height:1.5}'
    ].join('');
    document.head.appendChild(css);
    var panel = document.getElementById('aiPanel');
    if (!panel) return;   /* DOM 未就绪时由定时器重试 */
    var box = document.createElement('div');
    box.className = 'aiAlgoBox';
    box.innerHTML =
      '<div class="bgTitle">驾驶算法 · 自动选用</div>' +
      '<div class="aiStat"><span>当前算法</span><b id="aiCurAlgo">自动</b></div>' +
      '<div id="aiAlgoList"></div>' +
      '<div id="aiAlgoWhy">开启自动巡航（P）时按车速 / 赛道段 / 帧率自动挑选；点选可手动锁定。</div>' +
      '<div class="fxnote">手动锁定后，后台自学习仍继续验证，但不再覆盖你选的算法。</div>';
    var bg = panel.querySelector('.aiBgBox');
    if (bg) panel.insertBefore(box, bg); else panel.appendChild(box);
    var names = ['自动'].concat(LIB.map(function (x) { return x.name; }));
    document.getElementById('aiAlgoList').innerHTML = names.map(function (n) {
      return '<div class="aiAlgoBtn" data-name="' + n + '">' + n + '</div>';
    }).join('');
    document.getElementById('aiAlgoList').onclick = function (e) {
      var t = e.target;
      if (!t || !t.getAttribute) return;
      var n = t.getAttribute('data-name');
      if (n) select(n);
    };
  }
  function render() {
    var cur = document.getElementById('aiCurAlgo');
    if (cur) cur.textContent = currentAlgo;
    var why = document.getElementById('aiAlgoWhy');
    if (why) why.textContent = algoReason;
    var btns = document.querySelectorAll('#aiAlgoList .aiAlgoBtn');
    for (var i = 0; i < btns.length; i++) {
      btns[i].className = 'aiAlgoBtn' +
        (btns[i].getAttribute('data-name') === algoMode ? ' sel' : '');
    }
  }
  setInterval(function () { if (!document.getElementById('rx7AlgoStyle')) buildUI(); render(); }, 500);

  return {
    setLibrary: function (lib) { return RX7Auto.setLibrary(lib); },
    list: list, select: select, render: render,
    /* 调试 / 冒烟测试入口：模块被注入在游戏 IIFE 内，外部拿不到 RX7_ALGO_LIBRARY */
    library: function () { return { scenes: SCENES, algos: LIB }; },
    current: function () {
      return { mode: algoMode, current: currentAlgo, reason: algoReason, live: liveItem };
    }
  };
})();

/* 库已由 build.js 按序注入，这里立即装载；随后暴露给调试 / 冒烟测试 */
if (typeof RX7_ALGO_LIBRARY !== 'undefined') {
  RX7Algo.setLibrary(RX7_ALGO_LIBRARY);
  window.RX7_ALGO_LIBRARY = RX7_ALGO_LIBRARY;
}
window.RX7Algo = RX7Algo;
