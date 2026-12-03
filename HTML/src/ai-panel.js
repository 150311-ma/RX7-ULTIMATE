/* ============================================================
 * RX7 ULTIMATE - 游戏内自学习面板
 * 图形化展示在线学习状态：收敛曲线、代数、得分、参数表、控制按钮。
 * 按 L 或点「自学习」按钮打开。仅在面板可见时刷新，避免每帧开销。
 * ============================================================ */

var RX7AIPanel = (function () {
  var $ = function (id) { return document.getElementById(id); };
  var prev = {};

  function fmt(v) {
    if (typeof v !== 'number' || !isFinite(v)) return '—';
    if (Math.abs(v) >= 100) return v.toFixed(0);
    if (Math.abs(v) >= 1) return v.toFixed(3);
    return v.toFixed(4);
  }

  function drawChart(h) {
    var c = $('aiChart'); if (!c) return;
    var ctx = c.getContext('2d'), W = c.width, H = c.height;
    ctx.clearRect(0, 0, W, H);
    if (!h || h.length < 2) {
      ctx.fillStyle = '#7fa5a3';
      ctx.font = '11px "PingFang UI SC","苹方UI-简","PingFang SC","Microsoft YaHei",sans-serif';
      ctx.fillText('等待评估窗口（每 5 秒一代）…', 10, H / 2);
      return;
    }
    var vals = [], bests = [], i;
    for (i = 0; i < h.length; i++) { vals.push(h[i].score); bests.push(h[i].best); }
    var lo = Math.min.apply(null, vals.concat(bests));
    var hi = Math.max.apply(null, vals.concat(bests));
    if (hi - lo < 0.01) { hi += 0.01; lo -= 0.01; }
    var pad = 6;
    function X(n) { return pad + n * (W - 2 * pad) / (h.length - 1); }
    function Y(v) { return H - pad - (v - lo) / (hi - lo) * (H - 2 * pad); }
    ctx.strokeStyle = 'rgba(140,220,215,.12)'; ctx.lineWidth = 1;
    for (var g = 1; g < 4; g++) {
      var y = H * g / 4; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255,190,100,.85)'; ctx.lineWidth = 1.6; ctx.beginPath();
    for (i = 0; i < h.length; i++) i ? ctx.lineTo(X(i), Y(bests[i])) : ctx.moveTo(X(i), Y(bests[i]));
    ctx.stroke();
    ctx.strokeStyle = 'rgba(110,240,224,.9)'; ctx.lineWidth = 1.4; ctx.beginPath();
    for (i = 0; i < h.length; i++) i ? ctx.lineTo(X(i), Y(vals[i])) : ctx.moveTo(X(i), Y(vals[i]));
    ctx.stroke();
    ctx.fillStyle = '#7fa5a3'; ctx.font = '10px "PingFang UI SC","苹方UI-简","PingFang SC","Microsoft YaHei",sans-serif';
    ctx.fillText('得分 ' + hi.toFixed(2), 6, 12);
    ctx.fillText(lo.toFixed(2), 6, H - 4);
  }

  function render() {
    var panel = $('aiPanel');
    if (!panel || !panel.classList.contains('on')) return;
    var s = RX7Auto.stats();
    if ($('aiDot')) $('aiDot').className = 'aiDot' + (s.running ? ' on' : '');
    if ($('aiRun')) $('aiRun').textContent = s.running ? '学习中' : '已暂停';
    if ($('aiGen')) $('aiGen').textContent = s.gen;
    if ($('aiImp')) $('aiImp').textContent = s.improved;
    if ($('aiScore')) $('aiScore').textContent = s.score === null ? '—' : fmt(s.score);
    if ($('aiBest')) $('aiBest').textContent = s.bestScore === null ? '—' : fmt(s.bestScore);
    if ($('aiTime')) $('aiTime').textContent = s.seconds.toFixed(0);
    if ($('aiAction')) $('aiAction').textContent = s.lastAction;
    if ($('aiToggle')) $('aiToggle').textContent = s.running ? '暂停学习' : '继续学习';

    /* exe 内置后台自学习（无需外部服务，打开程序即自动运行） */
    if (typeof RX7Trainer !== 'undefined') {
      var ts = RX7Trainer.stats();
      if ($('aiBgAlgo')) $('aiBgAlgo').textContent = ts.algoFull || ts.algo || '狂飙';
      if ($('aiBgPop')) $('aiBgPop').textContent =
        (ts.lam || 8) + ' 候选 / ' + (ts.mu || 3) + ' 父代 · 随机移民 ' +
        (ts.immigrants || 0) + (ts.rampage ? ' · 暴走世代' : '');
      if ($('aiBgMode')) $('aiBgMode').textContent =
        ts.mode === 'worker' ? '独立后台线程' :
        (ts.mode === 'fallback' ? '主线程分片' : '未启动');
      if ($('aiBgDot')) $('aiBgDot').className = 'aiDot' + (ts.running ? ' on' : '');
      if ($('aiBgGen')) $('aiBgGen').textContent = ts.gen;
      if ($('aiBgEval')) $('aiBgEval').textContent = ts.evals;
      if ($('aiBgBest')) $('aiBgBest').textContent = ts.bestScore === null ? '—' : fmt(ts.bestScore);
      if ($('aiBgApplied')) $('aiBgApplied').textContent = ts.applied;
      if ($('aiBgAction')) $('aiBgAction').textContent =
        ts.lastAction + (ts.error ? ' · ' + ts.error : '');
    }

    var b = RX7Auto.bounds(), p = s.params, best = s.best, k;
    var out = '<table><thead><tr><th>参数</th><th>当前</th><th>历史最优</th></tr></thead><tbody>';
    for (k in b) {
      if (!b.hasOwnProperty(k)) continue;
      var cur = p[k], old = prev[k];
      var cls = old === undefined ? '' : (cur > old ? 'up' : (cur < old ? 'dn' : ''));
      out += '<tr><td>' + k + '</td><td class="' + cls + '">' + fmt(cur) +
        '</td><td>' + fmt(best[k]) + '</td></tr>';
      prev[k] = cur;
    }
    out += '</tbody></table>';
    if ($('aiParams')) $('aiParams').innerHTML = out;
    drawChart(s.history);
  }

  function toggle() {
    var e = $('aiPanel');
    if (e) { e.classList.toggle('on'); render(); }
  }

  return {
    init: function () {
      if ($('bAI')) $('bAI').onclick = toggle;
      addEventListener('keydown', function (e) { if (e.code === 'KeyL') toggle(); });
      if ($('aiToggle')) $('aiToggle').onclick = function () {
        if (RX7Auto.isRunning()) RX7Auto.stopTraining(); else RX7Auto.startTraining();
        render();
      };
      if ($('aiBest2')) $('aiBest2').onclick = function () {
        RX7Auto.applyBest(); if (typeof toast === 'function') toast('已载入历史最优参数'); render();
      };
      if ($('aiApply')) $('aiApply').onclick = function () {
        RX7Auto.set(RX7Auto.defaults()); if (typeof toast === 'function') toast('已恢复出厂参数'); render();
      };
      if ($('aiReset')) $('aiReset').onclick = function () {
        RX7Auto.reset();
        /* 后台训练器也要一起重置，否则会立刻把旧最优解注入回来 */
        if (typeof RX7Trainer !== 'undefined') {
          RX7Trainer.reset(); RX7Trainer.stop(); RX7Trainer.start();
        }
        if (typeof toast === 'function') toast('模型已重置，后台学习重新开始'); render();
      };
      if ($('aiToggle')) $('aiToggle').textContent = RX7Auto.isRunning() ? '暂停学习' : '继续学习';
      setInterval(render, 500);
      render();
    },
    render: render
  };
})();
