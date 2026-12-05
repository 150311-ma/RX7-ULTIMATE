/* ============================================================
 * RX7 ULTIMATE · UE CEF 联机客户端
 *
 * 外部协议与 HTML 原版 src/network.js 完全同源：
 *   join / welcome / peer-join / peer-left / chat / ping / pong
 *   relay -> { t:'state', x,z,y,yaw,speed,steer,seq,ts }
 * 跨协议由 server/worker-compat.js 翻译成原版 MQTT 包，
 * 因此 UE 车能同时被 HTML ULTIMATE 客户端和原版页面看到。
 *
 * 与 HTML 版不同的是：这里没有 THREE 场景，远端车位通过
 * rx7cmd://netGhost:<id>,<x>,<z>,<y>,<ueYaw>,<speed> 交给 C++ 画 ghost 车。
 * ============================================================ */
var RX7UENet = (function () {
  var WS = null, myId = '', connected = false;
  var peers = {}, room = 'NORDSCHLEI', name = '', rtt = 0, lastPing = 0, seq = 0;
  var URL = 'wss://freewebforlhd.us.ci/rx7ws';

  /* HTML 原版赛道坐标 → UE 赛道坐标。由 rx7_source.html 内嵌 trackData 与
     tools/track-data.json 逐点最小二乘拟合（1318 点最大误差 <1mm）：
     单位是米→厘米，外加 1.054 倍缩放与平移；方向只差 90° 基准。
     两份坐标都保留在各自真相源里，不要把它们混成一套。 */
  var TS = 1.05416572070297, TX = -1195.0022863979264, TZ = 2981.4441792959606;
  function htmlToUe(x, z, y) {
    return { x: (x * TS + TX) * 100, z: (z * TS + TZ) * 100, y: (y || 0) * 100 };
  }
  function ueToHtml(x, y, z) {
    return { x: (x / 100 - TX) / TS, z: (y / 100 - TZ) / TS, y: (z || 0) / 100 };
  }
  function htmlYawToUe(rad) { return 90 - (Number(rad) || 0) * 180 / Math.PI; }
  function ueYawToHtml(deg) { return (90 - (Number(deg) || 0)) * Math.PI / 180; }

  function cmd(c) { try { window.RX7Command && window.RX7Command(c); } catch (e) {} }
  function send(o) { if (WS && WS.readyState === 1) WS.send(JSON.stringify(o)); }
  function setStatus(s) { var e = document.getElementById('netStatus'); if (e) e.textContent = s; }
  function refresh() {
    var n = Object.keys(peers).length;
    var e = document.getElementById('netPeers');
    if (e) e.textContent = '在线 ' + (connected ? n + 1 : 0) + ' 人 · RTT ' +
      (rtt || '--') + 'ms · ' + (connected ? '中继' : '离线');
  }
  function chatLine(text) {
    var box = document.getElementById('netChat');
    if (!box) return;
    var d = document.createElement('div');
    d.textContent = text;
    box.appendChild(d);
    box.scrollTop = box.scrollHeight;
  }

  function handle(m) {
    if (!m || typeof m !== 'object') return;
    if (m.t === 'welcome') {
      myId = m.id || ''; connected = true;
      (m.peers || []).forEach(function (q) { peers[q.id] = { name: q.name, legacy: !!q.legacy }; });
      setStatus('已连接 · ' + myId + ' · 房间 ' + room);
      refresh();
      return;
    }
    if (m.t === 'peer-join') {
      if (m.from && !peers[m.from]) {
        peers[m.from] = { name: m.name || m.from, legacy: !!m.legacy };
        chatLine((m.name || m.from) + ' 加入房间' + (m.legacy ? '（原版）' : ''));
        refresh();
      }
      return;
    }
    if (m.t === 'peer-left') {
      var id = m.from;
      if (id && peers[id]) delete peers[id];
      cmd('netClear:' + (id || ''));
      refresh();
      return;
    }
    if (m.t === 'pong') {
      rtt = Math.max(0, Math.round(Date.now() - Number(m.ts || Date.now())));
      refresh();
      return;
    }
    if (m.t === 'chat') {
      chatLine((m.name || m.from || '玩家') + '：' + (m.text || ''));
      return;
    }
    /* 原版 MQTT 客户端 Inbound 也走 relay：worker-compat 已统一成这个形状 */
    if (m.t === 'relay') {
      /* 房间中继可能把本地 relay 回传给自己；不过滤就会在自己的 RX7
         底下生成一辆同位置幽灵车，看起来像「车下面还有一辆车」。 */
      if (m.from && m.from === myId) return;
      var d = m.data || {};
      if (d.t === 'state' && m.from) {
        peers[m.from] = peers[m.from] || { name: d.name || m.from };
        peers[m.from].state = d;
        /* HTML yaw 的 0 朝 +Z，UE yaw 的 0 朝 +X：UE = 90 - HTML。
           坐标同样要从 HTML 赛道系换到 UE 赛道系，否则远车会出现在
           地图另一头（两版赛道差 1.054 倍缩放 + 平移）。 */
        var u = htmlToUe(d.x || 0, d.z || 0, d.y || 0);
        var ueYaw = htmlYawToUe(d.yaw);
        cmd('netGhost:' + [m.from, u.x.toFixed(1), u.z.toFixed(1), u.y.toFixed(1),
          ueYaw.toFixed(2), d.speed || 0, d.dmg || 0, d.tb || 0, d.dp || 0].join(','));
      } else if (d.t === 'chat') {
        chatLine((d.name || m.from || '玩家') + '：' + (d.text || ''));
      }
      return;
    }
  }

  /* C++ 每 0.1s 推一次 UE 厘米系车位（netX/netZ/netYaw 度），
     这里反算回 HTML 原版赛道系再发 state，保证原版玩家看到车在正确位置。 */
  function updateState(st) {
    if (!connected || !st || st.netX === undefined) return;
    var h = ueToHtml(st.netX, st.netZ, st.netY);
    var d = {
      t: 'state', name: name, x: h.x, z: h.z, y: h.y,
      yaw: ueYawToHtml(st.netYaw), speed: st.netSpeed || 0, steer: st.netSteer || 0,
      dmg: st.dmg || 0,
      dp: st.dp || 0,
      tb: st.tb || 0,
      seq: ++seq, ts: Date.now()
    };
    Object.keys(peers).forEach(function (id) { send({ t: 'relay', to: id, data: d }); });
  }

  function connect(url, roomCode, nick) {
    URL = (url || URL).trim();
    room = (roomCode || room).replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 10) || 'NORDSCHLEI';
    name = (nick || ('RX7-UE-' + Math.floor(Math.random() * 900 + 100))).slice(0, 20);
    if (WS) { try { WS.close(); } catch (e) {} }
    peers = {}; connected = false; rtt = 0;
    cmd('netClear');
    refresh();
    setStatus('连接中 · ' + room);
    try {
      WS = new WebSocket(URL);
    } catch (e) {
      setStatus('服务器地址无效');
      return;
    }
    WS.onopen = function () { send({ t: 'join', room: room, name: name }); };
    WS.onmessage = function (e) {
      var m; try { m = JSON.parse(e.data); } catch (err) { return; }
      handle(m);
    };
    WS.onclose = function () {
      connected = false; peers = {};
      cmd('netClear');
      setStatus('已断开'); refresh();
    };
    WS.onerror = function () { setStatus('连接失败 · 检查服务器地址'); };
  }

  function disconnect() {
    send({ t: 'leave' });
    if (WS) { try { WS.close(); } catch (e) {} }
    WS = null; connected = false; peers = {};
    cmd('netClear');
    setStatus('已离开房间'); refresh();
  }

  function chat(text) {
    var v = String(text || '').slice(0, 200);
    if (!v) return;
    send({ t: 'chat', text: v, name: name });
    chatLine('我：' + v);
  }

  function status() {
    return { connected: connected, id: myId, peers: Object.keys(peers).length,
             rtt: rtt, relay: connected, room: room, name: name, url: URL };
  }

  return { connect: connect, disconnect: disconnect, updateState: updateState,
           chat: chat, status: status };
})();
