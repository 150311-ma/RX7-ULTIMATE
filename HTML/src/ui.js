/* ============================================================
 * RX7 ULTIMATE - 面板与交互
 * ============================================================ */

var RX7UI = (function () {
  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }
  function logChat(name, text) {
    var box = $('netChat');
    if (!box) return;
    var d = document.createElement('div');
    d.innerHTML = '<b style="color:#6ff0e0">' + esc(name) + '</b> ' + esc(text);
    box.appendChild(d);
    box.scrollTop = box.scrollHeight;
  }
  function status(s) {
    if ($('netStatus')) $('netStatus').textContent = s;
  }
  function peers() {
    var s = RX7Net.status();
    if ($('netPeers')) {
      $('netPeers').textContent = '在线 ' + (s.peers + 1) + ' 人 · RTT ' +
        (s.rtt || '--') + 'ms · ' + (s.relay ? '中继' : (s.connected ? 'P2P' : '离线'));
    }
  }
  function toggle(id) {
    var e = $(id);
    if (e) e.classList.toggle('on');
  }

  return {
    init: function () {
      RX7Net.init({ status: status, peers: peers, chat: logChat });
      if ($('netUrl')) $('netUrl').value = RX7_CFG.signalUrl;
      if ($('netRoom')) $('netRoom').value = RX7_CFG.room;
      if ($('netName')) $('netName').value = RX7_CFG.playerName;
      if ($('fxSeedVal')) $('fxSeedVal').value = RX7_CFG.seed;
      if ($('fxRainBtn')) $('fxRainBtn').onclick = function () {
        RX7_CFG.rain = !RX7_CFG.rain;
        toast('雨效 · ' + (RX7_CFG.rain ? 'ON' : 'OFF'));
      };
      if ($('fxBloomBtn')) $('fxBloomBtn').onclick = function () {
        RX7_CFG.bloom = !RX7_CFG.bloom;
        toast('泛光 · ' + (RX7_CFG.bloom ? 'ON' : 'OFF'));
      };
      if ($('fxSeedBtn')) $('fxSeedBtn').onclick = function () {
        var v = parseInt($('fxSeedVal').value, 10) || 1337;
        var u = new URL(location.href);
        u.searchParams.set('seed', String(v));
        location.href = u.toString();
      };
      if ($('netJoin')) $('netJoin').onclick = function () {
        RX7Net.connect($('netUrl').value.trim(), $('netRoom').value.trim(), $('netName').value.trim());
      };
      if ($('netLeave')) $('netLeave').onclick = function () {
        RX7Net.disconnect(); status('已离开房间');
      };
      if ($('chatSend')) $('chatSend').onclick = function () {
        var v = $('chatMsg').value.trim();
        if (!v) return;
        RX7Net.chat(v);
        $('chatMsg').value = '';
      };
      if ($('chatMsg')) $('chatMsg').addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); $('chatSend').click(); }
      });
      if ($('bNet')) $('bNet').onclick = function () { toggle('netPanel'); };
      if ($('bFx')) $('bFx').onclick = function () { toggle('fxPanel'); };
      addEventListener('keydown', function (e) {
        if (e.code === 'KeyN') toggle('netPanel');
        else if (e.code === 'KeyF') toggle('fxPanel');
      });
      /* 邀请链接 ?auto=1：启动后自动连入房间，不必再手动点「连接」。
         兼容控制台生成的 ULTIMATE 链接带的正是这个参数。 */
      if (RX7_CFG.autoJoin) {
        setTimeout(function () {
          RX7Net.connect(RX7_CFG.signalUrl, RX7_CFG.room, RX7_CFG.playerName);
          status('邀请链接自动联机 · 房间 ' + RX7_CFG.room);
        }, 600);
      }

      /* exe 内置「原版联机兼容网关」入口：只有 Electron 里有 rx7Gateway，
         网页版 / APK 里这段自然不出现。点一下即可让原版页面连进本机房间。 */
      if (window.rx7Gateway && window.rx7Gateway.getInfo) {
        window.rx7Gateway.getInfo().then(function (info) {
          if (!info || !info.wsUrl) return;
          var panel = document.getElementById('netPanel');
          if (!panel || document.getElementById('rx7CompatBox')) return;
          var box = document.createElement('div');
          box.id = 'rx7CompatBox';
          box.style.cssText = 'margin-top:12px;padding:11px;border:1px solid rgba(255,184,92,.35);' +
            'border-radius:9px;background:rgba(255,184,92,.07);font-size:12px;line-height:1.7';
          var lan = (info.lanWsUrls || []).slice(0, 3).map(function (u) { return esc(u); }).join('<br>');
          box.innerHTML =
            '<div style="color:#ffb85c;font-weight:600;margin-bottom:5px">原版联机兼容 · 本机网关已启动</div>' +
            '<div style="color:#cfe6e2;word-break:break-all">信令地址：' + esc(info.wsUrl) + '</div>' +
            (lan ? '<div style="color:#8fa8ad;word-break:break-all;margin-top:4px">' +
              '局域网地址（给原版填 signal）：<br>' + lan + '</div>' : '') +
            '<div style="margin-top:9px;display:flex;gap:8px;flex-wrap:wrap">' +
            '<button id="rx7CompatJoin" type="button">连到本机网关</button>' +
            '<button id="rx7CompatOpen" type="button">打开兼容控制台</button>' +
            '</div>' +
            '<div style="color:#8fa8ad;margin-top:6px">原版玩家把邀请链接里的 signal 指向上面的地址，' +
            '并填同一个房间码即可同场。</div>';
          panel.appendChild(box);
          var bj = document.getElementById('rx7CompatJoin');
          if (bj) bj.onclick = function () {
            if ($('netUrl')) $('netUrl').value = info.wsUrl;
            var room = $('netRoom') ? $('netRoom').value.trim() : RX7_CFG.room;
            var name = $('netName') ? $('netName').value.trim() : RX7_CFG.playerName;
            RX7Net.connect(info.wsUrl, room, name);
            toast('已连到本机兼容网关 · 房间 ' + (room || RX7_CFG.room));
          };
          var bo = document.getElementById('rx7CompatOpen');
          if (bo) bo.onclick = function () { window.rx7Gateway.openCompat(); };
        }).catch(function () {});
      }
    }
  };
})();
