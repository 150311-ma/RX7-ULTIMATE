/* ============================================================
 * RX7 ULTIMATE - 多人联机
 * WebRTC DataChannel P2P + WebSocket 信令 + 距离/RTT 超阈值自动中继
 * 中继地址可配置（黄启行博客服务器只需提供 ws 端点）
 * ============================================================ */

var RX7Net = (function () {
  var ws = null, myId = '', peers = {}, connected = false;
  var rtt = 0, lastPing = 0, timer = 0, seq = 0;
  var onStatus = function () {}, onPeers = function () {}, onChat = function () {};

  function colorOf(id) {
    var h = 0;
    for (var i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
    return Math.abs(h) % 0xffffff;
  }

  function makeCarMesh(id, name) {
    var g = new T.Group();
    var col = colorOf(id);
    var body = new T.Mesh(
      new T.BoxGeometry(1.8, 0.72, 4.2),
      new T.MeshStandardMaterial({ color: col, metalness: 0.55, roughness: 0.3 })
    );
    body.position.y = 0.75;
    body.castShadow = true;
    g.add(body);
    var cabin = new T.Mesh(
      new T.BoxGeometry(1.5, 0.5, 2.0),
      new T.MeshStandardMaterial({ color: 0x22333a, metalness: 0.2, roughness: 0.25 })
    );
    cabin.position.set(0, 1.32, -0.15);
    g.add(cabin);
    [-0.95, 0.95].forEach(function (x) {
      [-1.35, 1.35].forEach(function (z) {
        var wh = new T.Mesh(
          new T.CylinderGeometry(0.36, 0.36, 0.24, 12),
          new T.MeshStandardMaterial({ color: 0x111315, roughness: 0.9 })
        );
        wh.rotation.z = Math.PI / 2;
        wh.position.set(x, 0.38, z);
        g.add(wh);
      });
    });
    var cv = document.createElement('canvas');
    cv.width = 256; cv.height = 64;
    var cx = cv.getContext('2d');
    cx.fillStyle = 'rgba(6,18,24,.78)';
    cx.fillRect(0, 0, 256, 64);
    cx.strokeStyle = '#6ff0e0'; cx.lineWidth = 3; cx.strokeRect(2, 2, 252, 60);
    cx.fillStyle = '#eafff9'; cx.font = 'bold 26px sans-serif';
    cx.textAlign = 'center'; cx.textBaseline = 'middle';
    cx.fillText((name || id).slice(0, 14), 128, 32);
    var tx = new T.CanvasTexture(cv);
    tx.encoding = T.sRGBEncoding;
    var label = new T.Sprite(new T.SpriteMaterial({ map: tx, transparent: true, depthTest: false }));
    label.position.y = 2.3;
    label.scale.set(5, 1.25, 1);
    g.add(label);
    scene.add(g);
    return g;
  }

  function send(o) {
    if (ws && ws.readyState === 1) ws.send(JSON.stringify(o));
  }

  function sendToPeer(id, o) {
    var p = peers[id];
    if (!p) return;
    if (p.dc && p.dc.readyState === 'open' && rtt < RX7_CFG.relayRttMs) {
      try { p.dc.send(JSON.stringify(o)); return; } catch (e) {}
    }
    send({ t: 'relay', to: id, data: o });
  }

  function handleData(from, raw) {
    var m;
    try { m = JSON.parse(raw); } catch (e) { return; }
    var p = peers[from];
    if (!p) return;
    if (m.t === 'state') {
      p.target = m;
      if (!p.mesh) p.mesh = makeCarMesh(from, m.name || p.name);
    } else if (m.t === 'chat') {
      onChat(m.name || from, m.text);
    } else if (m.t === 'ping') {
      sendToPeer(from, { t: 'pong', ts: m.ts });
    } else if (m.t === 'pong') {
      rtt = Math.round(performance.now() - m.ts);
    }
  }

  function makePC(id, initiator) {
    var pc = new RTCPeerConnection({ iceServers: [{ urls: RX7_CFG.stun }] });
    var p = peers[id] || (peers[id] = { id: id, name: id, mesh: null, target: null });
    p.pc = pc;

    pc.onicecandidate = function (e) {
      if (e.candidate) send({ t: 'ice', to: id, candidate: e.candidate });
    };
    pc.onconnectionstatechange = function () {
      var st = pc.connectionState;
      if (st === 'failed' || st === 'disconnected') {
        if (p.dc) { try { p.dc.close(); } catch (e) {} p.dc = null; }
        onStatus('P2P 中断 · 已切换服务器中继');
      } else if (st === 'connected') {
        onStatus('P2P 直连已建立');
      }
    };
    if (initiator) {
      pc.ondatachannel = function (e) { bindDC(id, e.channel); };
      pc.createDataChannel('rx7', { ordered: false, maxRetransmits: 0 });
    } else {
      pc.ondatachannel = function (e) { bindDC(id, e.channel); };
    }
    return pc;
  }

  function bindDC(id, dc) {
    var p = peers[id];
    if (!p) return;
    p.dc = dc;
    dc.onmessage = function (e) { handleData(id, e.data); };
    dc.onopen = function () { onStatus('P2P 直连 · ' + (p.name || id)); };
  }

  function onSignal(m) {
    var id = m.from;
    if (m.t === 'welcome') {
      myId = m.id;
      connected = true;
      onStatus('已连接 · ' + myId + ' · 房间 ' + RX7_CFG.room);
      (m.peers || []).forEach(function (q) {
        if (!peers[q.id]) {
          peers[q.id] = {
            id: q.id, name: q.name, mesh: null, target: null, legacy: !!q.legacy
          };
          /* 原版玩家由兼容网关做 MQTT↔JSON 翻译，只走服务端中继。
             对 TA 发起 WebRTC 握手没有意义：DataChannel 标签(rx7state)与
             报文格式都不一样，握手会卡住并制造半截连接。 */
          if (!q.legacy) makePC(q.id, true);
        }
      });
      onPeers();
      return;
    }
    if (m.t === 'peer-join') {
      if (!peers[id]) {
        peers[id] = { id: id, name: m.name, mesh: null, target: null, legacy: !!m.legacy };
        onPeers(); onStatus(m.name + ' 加入了房间' + (m.legacy ? '（原版 · 中继）' : ''));
      }
      return;
    }
    if (m.t === 'peer-left') {
      var p = peers[id];
      if (p) {
        if (p.mesh) scene.remove(p.mesh);
        if (p.pc) try { p.pc.close(); } catch (e) {}
        delete peers[id];
        onPeers();
      }
      return;
    }
    if (m.t === 'offer') {
      var pc = peers[id] && peers[id].pc || makePC(id, false);
      pc.setRemoteDescription(new RTCSessionDescription(m.sdp)).then(function () {
        return pc.createAnswer();
      }).then(function (ans) {
        return pc.setLocalDescription(ans);
      }).then(function () {
        send({ t: 'answer', to: id, sdp: pc.localDescription });
      }).catch(function (e) { console.warn(e); });
      return;
    }
    if (m.t === 'answer') {
      var pc2 = peers[id] && peers[id].pc;
      if (pc2) pc2.setRemoteDescription(new RTCSessionDescription(m.sdp)).catch(function (e) { console.warn(e); });
      return;
    }
    if (m.t === 'ice') {
      var pc3 = peers[id] && peers[id].pc;
      if (pc3 && m.candidate) pc3.addIceCandidate(new RTCIceCandidate(m.candidate)).catch(function () {});
      return;
    }
    if (m.t === 'relay') {
      handleData(id, JSON.stringify(m.data));
      return;
    }
    if (m.t === 'chat') { onChat(m.name || id, m.text); return; }
    if (m.t === 'pong') { rtt = Math.round(performance.now() - m.ts); return; }
    if (m.t === 'status') { onStatus(m.msg); }
  }

  return {
    init: function (hooks) {
      if (hooks) {
        onStatus = hooks.status || onStatus;
        onPeers = hooks.peers || onPeers;
        onChat = hooks.chat || onChat;
      }
    },
    connect: function (url, room, name) {
      if (ws) { try { ws.close(); } catch (e) {} }
      RX7_CFG.signalUrl = url || RX7_CFG.signalUrl;
      RX7_CFG.room = room || RX7_CFG.room;
      RX7_CFG.playerName = name || RX7_CFG.playerName || ('RX-7-' + Math.floor(Math.random() * 900 + 100));
      try {
        ws = new WebSocket(RX7_CFG.signalUrl);
      } catch (e) { onStatus('服务器地址无效'); return; }
      ws.onopen = function () {
        send({ t: 'join', room: RX7_CFG.room, name: RX7_CFG.playerName });
      };
      ws.onmessage = function (e) {
        var m; try { m = JSON.parse(e.data); } catch (err) { return; }
        onSignal(m);
      };
      ws.onclose = function () {
        connected = false;
        onStatus('已断开信令服务器');
      };
      ws.onerror = function () { onStatus('无法连接服务器 · 检查地址或跨源设置'); };
    },
    disconnect: function () {
      send({ t: 'leave' });
      if (ws) try { ws.close(); } catch (e) {}
      ws = null; connected = false;
      Object.keys(peers).forEach(function (id) {
        var p = peers[id];
        if (p.mesh) scene.remove(p.mesh);
        if (p.pc) try { p.pc.close(); } catch (e) {}
      });
      peers = {}; myId = ''; onPeers();
    },
    update: function (dt) {
      timer += dt;
      if (connected && timer > 1 / RX7_CFG.netHz) {
        timer = 0;
        var st = {
          t: 'state', name: RX7_CFG.playerName,
          x: car.x, z: car.z, y: carRoot.position.y,
          yaw: car.yaw, speed: car.speed, steer: ctrl.steer,
          dmg: (typeof RX7Damage !== 'undefined') ? RX7Damage.damage : 0,
          /* 部件级车损：bit0=前杠 bit1=后杠 bit2=左前翼子板 bit3=右前翼子板
             bit4=左后翼子板 bit5=右后翼子板，与 UE 的 dp 字段同口径。 */
          dp: (typeof RX7Damage !== 'undefined') ? (RX7Damage.parts || 0) : 0,
          /* 1.1.1R1：bit0=FL bit1=FR bit2=RL bit3=RR，爆胎位掩码随 state 同步 */
          tb: (typeof RX7Tires !== 'undefined')
            ? ((RX7Tires.blown.FL ? 1 : 0) | (RX7Tires.blown.FR ? 2 : 0) |
               (RX7Tires.blown.RL ? 4 : 0) | (RX7Tires.blown.RR ? 8 : 0)) : 0,
          ts: performance.now()
        };
        Object.keys(peers).forEach(function (id) { sendToPeer(id, st); });
      }
      if (connected && performance.now() - lastPing > 2000) {
        lastPing = performance.now();
        send({ t: 'ping', ts: lastPing });
      }
      Object.keys(peers).forEach(function (id) {
        var p = peers[id];
        if (!p.target || !p.mesh) return;
        var a = 1 - Math.exp(-9 * dt);
        p.mesh.position.x += (p.target.x - p.mesh.position.x) * a;
        p.mesh.position.z += (p.target.z - p.mesh.position.z) * a;
        var dy = (p.target.y || 0) - p.mesh.position.y;
        p.mesh.position.y += dy * a;
        p.mesh.rotation.y += wrap(p.target.yaw - p.mesh.rotation.y) * a;
      });
    },
    chat: function (text) { send({ t: 'chat', text: text, name: RX7_CFG.playerName }); },
    status: function () {
      return {
        connected: connected, id: myId, rtt: rtt, peers: Object.keys(peers).length,
        relay: rtt >= RX7_CFG.relayRttMs
      };
    }
  };
})();
