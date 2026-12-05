# -*- coding: utf-8 -*-
"""从 dist/index.html 抽取 HTML 版完整 UI 层，生成 UE WebBrowser 可加载的 ui.html。

抽取内容：
  - 两套 CSS（原样）
  - body 里的全部 UI DOM（仪表盘/小地图/工具栏/帮助/联机/画质/自学习/加载页）
  - 绘制与交互脚本：toast / fmt / drawDial / mapXY / drawMap / sectorName
    / 按钮绑定 / 面板切换 / 自学习面板渲染
  - 内置赛道数据（小地图轮廓用，不用 Three.js）
  - 对外接口 window.RX7Bridge.push(state)：UE 每帧灌数据

不抽取：Three.js 场景、物理、音频、车模、渲染。
"""
import re
import os
import json

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'dist', 'index.html')
OUT = os.path.join(ROOT, 'dist', 'ui.html')

s = open(SRC, encoding='utf-8', errors='ignore').read()

# ---------- 1. 两套 CSS 原样取出 ----------
styles = re.findall(r'<style[^>]*>(.*?)</style>', s, re.S)
css = '\n'.join(styles)

# ---------- 1.5 去掉 @media 响应式分支 ----------
# 原版是给手机/小窗口用的：pointer:coarse 会把工具栏改成横向换行、
# max-height:560 会把仪表盘挪到顶部。搬进 UE 后这些分支只会把布局改烂
# （小窗口里标题和速度叠在一起就是这么来的）。
# UE 侧改成「按 1920x1080 设计稿整体等比缩放」，布局必须恒定，所以整段删掉。
def _strip_media(text):
    out = []
    i = 0
    while True:
        k = text.find('@media', i)
        if k < 0:
            out.append(text[i:])
            return ''.join(out)
        out.append(text[i:k])
        j = text.find('{', k)
        if j < 0:
            return ''.join(out)
        depth = 0
        p = j
        while p < len(text):
            if text[p] == '{':
                depth += 1
            elif text[p] == '}':
                depth -= 1
                if depth == 0:
                    break
            p += 1
        i = p + 1

css = _strip_media(css)

# ---------- 2. UI DOM：从 <div id="top"> 到 loader 结束 ----------
body = s[s.find('<body'):s.find('<script')]
# 去掉 3D 容器与车模数据
body = re.sub(r'<div id="view"></div>\s*', '', body)
body = re.sub(r'<div id="vignette"></div>\s*', '', body)
# 去掉 touch（UE 里用键盘，不需要虚拟摇杆）
body = re.sub(r'<div id="touch">.*?</div>\s*</div>\s*</div>\s*', '', body, flags=re.S)
# 保留 loader：UE 版同样要有 HTML 原版那句「开始驾驶」的入场仪式，
# 但不能让它在 CEF 里一直挡着——driver 里会绑好按钮，点下才隐藏并通知 UE。
# 收尾标签清理
body = body.replace('<body>', '').strip()

# ---------- 3. 赛道数据（小地图用） ----------
m = re.search(r'<script type="application/json" id="trackData">(.*?)</script>', s, re.S)
raw = json.loads(m.group(1).strip())
pts = [[raw[i], raw[i + 1], raw[i + 2]] for i in range(0, len(raw), 3)]

# ---------- 4. 抽出需要的 JS 函数（按大括号配对，避免按行截断） ----------
def grab_func(name):
    """从 function name( 开始按括号配对取完整函数体。"""
    i = s.find('function ' + name + '(')
    if i < 0:
        raise RuntimeError('function not found: ' + name)
    j = s.find('{', i)
    depth = 0
    k = j
    while k < len(s):
        ch = s[k]
        if ch == '{':
            depth += 1
        elif ch == '}':
            depth -= 1
            if depth == 0:
                return s[i:k + 1]
        k += 1
    raise RuntimeError('unbalanced braces: ' + name)

js_parts = [grab_func(n) for n in ('toast', 'fmt', 'drawDial', 'mapXY', 'drawMap', 'sectorName')]

# 依赖的工具函数（drawDial 里用了 clamp）
mclamp = re.search(r'var clamp=function\(v,a,b\)\{[^}]*\};', s)
if mclamp:
    js_parts.insert(0, mclamp.group(0))

# SECTORS 是数据不是函数，单独取（sectorName 依赖它）
msec = re.search(r'var SECTORS=\[.*?\];', s, re.S)
if msec:
    js_parts.append(msec.group(0))

# ---------- 4.5 把 HTML 版自学习引擎原样搬进 UE 的 CEF UI ----------
# 用户要求「自学习同步过去」：UE 的 C++ 组件只做 5 参数在线微调，
# HTML 版那套七算法/狂飙后台进化、仿真评估、localStorage 续学必须同源。
# 这里直接注入源码字符串，不在 C++ 里重写一份，避免两份实现漂移。
SRC_DIR = os.path.join(ROOT, 'src')
def read_src(name):
    path = os.path.join(SRC_DIR, name)
    if not os.path.isfile(path):
        raise RuntimeError('self-learning source missing: ' + path)
    return open(path, encoding='utf-8').read()

# UE 的 Chaos 载具与 HTML 自行车模型不同，只同步两侧都能驱动的参数；
# 其余 29 个参数在 UE 里没有对应物理通道，交给后台引擎反而会学歪。
# ★ 只收窄 bounds，绝不覆盖 defaults：auto-core.js 的仿真需要完整 34 字段，
#   immigrants/crossover 都从 defaults 克隆；缺字段会让适应度变 NaN，
#   表现为后台代数在涨但 bestScore 永远 null / 面板 0 分。
# rev 递增一次，作废上次 NaN 状态写脏的 localStorage。
LEARN_BOUNDS = (
    'RX7_AUTO_BOUNDS = {VMAX:[16,42], BRK:[1.5,9], cornerScale:[0.35,0.95], '
    'sgNum:[4,18], kLatBase:[0.02,0.18]};\n'
    'RX7_AUTO_REV = 3;\n'
)

learn_block = (
    read_src('feedback.js') + '\n' +
    read_src('autopilot.js') + '\n' + LEARN_BOUNDS +
    # 12-05 补齐：HTML 的七算法库与选择器此前只进 dist/index.html，没进 UE CEF，
    # 导致 UE 面板看不到算法、自动驾驶也不会按工况换算法。这里与 HTML 同源注入。
    read_src('算法库.js') + '\n' +
    read_src('算法选择器.js') + '\n' +
    'var RX7_CORE_SRC = ' + json.dumps(read_src('auto-core.js'), ensure_ascii=False) + ';\n' +
    'var RX7_WORKER_SRC = ' + json.dumps(read_src('auto-trainer-worker.js'), ensure_ascii=False) + ';\n' +
    read_src('auto-trainer.js') + '\n' +
    read_src('ai-panel.js') + '\n' +
    read_src('ue-network.js') + '\n'
)

driver = r"""
/* ===== UE WebBrowser 桥 ===== */
var N = TRACK.length, P = [];
for (var i = 0; i < N; i++) { P.push({x: TRACK[i][0], z: TRACK[i][1], v: TRACK[i][2]}); }
/* 小地图用对象数组 P；后台自学习必须吃原版数组格式
   [x, z, tx, tz, v, s]——RX7Trainer.trackPoints() 按 a[0]~a[5] 读，
   传对象会把 x/z/tx/tz/v 全读成 undefined，适应度永远是 NaN。 */
var TRAIN_P = [], RUN = 0;
for (var i = 0; i < N; i++) {
  var a = TRACK[(i - 1 + N) % N], b = TRACK[(i + 1) % N];
  var tx = b[0] - a[0], tz = b[1] - a[1], tl = Math.hypot(tx, tz) || 1;
  TRAIN_P.push([TRACK[i][0], TRACK[i][1], tx / tl, tz / tl, TRACK[i][2], RUN]);
  var nx = TRACK[(i + 1) % N];
  RUN += Math.hypot(nx[0] - TRACK[i][0], nx[1] - TRACK[i][1]);
  P[i].tx = tx / tl; P[i].tz = tz / tl;
}
window.__rx7track = {P: TRAIN_P, N: N, LAP: RUN};
var mapBounds = (function () {
  var a = 1e9, b = -1e9, c2 = 1e9, d = -1e9;
  for (var i = 0; i < N; i++) {
    a = Math.min(a, P[i].x); b = Math.max(b, P[i].x);
    c2 = Math.min(c2, P[i].z); d = Math.max(d, P[i].z);
  }
  return {a: a, b: b, c: c2, d: d};
})();
var dctx = document.getElementById('dial').getContext('2d');
var mctx = document.getElementById('minimap').getContext('2d');
var car = {x: P[0].x, z: P[0].z};
var state = {
  speed: 0, rpm: 1000, gear: 0, lap: 0, best: 0, k: 0,
  auto: false, learn: true, off: false,
  gen: 0, imp: 0, score: 0, bestScore: 0, learnSec: 0,
  bgGen: 0, bgEval: 0, bgBest: 0, bgApplied: 0, bgAlgo: '狂飙 · 激进进化策略',
  bgMode: '—', bgAction: '启动中…',
  params: {}, peers: 0, rtt: 0, relay: false, connected: false,
  status: '未连接',
  view: 0, car: 'FC', time: '正午', sound: true,
  dmg: 0,
  /* 部件级车损位掩码：bit0=前杠 bit1=后杠 bit2=左前翼子板 bit3=右前翼子板
     bit4=左后翼子板 bit5=右后翼子板；与 HTML 的 RX7Damage.parts 同口径。 */
  dp: 0,
  /* 1.1.1R1 四轮胎压：C++ 每 0.1s 推 tFL/tFR/tRL/tRR 与 tb 爆胎位掩码 */
  tFL: 100, tFR: 100, tRL: 100, tRR: 100, tb: 0
};
var VIEW_NAME = ['追尾视角', '车头视角', '电影视角'];
function $(id) { return document.getElementById(id); }
function setText(id, v) { var e = $(id); if (e) e.textContent = v; }
function setHTML(id, v) { var e = $(id); if (e) e.innerHTML = v; }

window.RX7Bridge = {
  push: function (st) {
    if (!st) return;
    /* ★ 12-03 UE 自学习修复：CEF 的 setInterval 被严重节流，训练推进和
       面板刷新原来都挂在定时器上，结果 gen/evals 永远停在 0。
       C++ 每 0.1s 可靠调用本函数，这里顺带驱动一次训练器。 */
    window.RX7_UE_DRIVEN = true;
    for (var k in st) if (st.hasOwnProperty(k)) state[k] = st[k];
    /* ★ 12-03 方向盘自动回正：UE 每 0.1s 推真实转向输入（state.steer），
       虚拟方向盘据此旋转；松开 A/D 后 Chaos 转向归零，这里自然回到正位。
       旧版 wheelFace 只有 DOM/CSS、没有 JS 驱动，所以永远停在歪的角度。 */
    var wf = document.getElementById('wheelFace');
    if (wf && typeof st.steer === 'number') {
      wf.style.transform = 'rotate(' + (st.steer * 125).toFixed(1) + 'deg)';
    }
    /* 每 0.1s 把 UE 真车位置翻译成原版 state 包发给房间内玩家 */
    if (typeof RX7UENet !== 'undefined') RX7UENet.updateState(st);
    if (typeof window.__rx7TrainerTick === 'function') window.__rx7TrainerTick();
    render();
  },
  /* UE 侧按键后回写按钮文案 */
  setAuto: function (on) { state.auto = !!on; setHTML('bAuto', '<b>P</b>自动巡航 ' + (on ? '开启' : '关闭')); },
  setLearn: function (on) { state.learn = !!on; }
};

function render() {
  var kmh = state.speed * 3.6;
  var gear = state.gear;
  setText('gear', gear === 0 ? 'N' : String(gear));
  setText('rpmNum', String(Math.round(state.rpm)));
  var rf = $('rpmFill'); if (rf) rf.style.width = Math.max(3, Math.min(100, state.rpm / 8500 * 100)) + '%';
  setText('lapTime', fmt(state.lap));
  setText('bestTime', fmt(state.best));
  var sNow = (state.k >= 0 && P[state.k]) ? (state.k / N) * 20832 : 0;
  setText('secName', sectorName(sNow));
  setText('secKm', (sNow / 1000).toFixed(1) + ' 公里 / 20.8 公里');
  var off = $('offroad'); if (off) off.classList.toggle('on', !!state.off && state.speed > 2);
  /* 车辆损毁 HUD：与 HTML 版同一组 DOM id / 同一口径 */
  var df = $('dmgFill'); if (df) df.style.width = Math.max(0, Math.min(100, state.dmg || 0)) + '%';
  var dn = $('dmgNum'); if (dn) dn.textContent = Math.round(state.dmg || 0) + '%';
  var dw = $('dmgWrap'); if (dw) dw.classList.toggle('warn', (state.dmg || 0) >= 50);
  /* 1.1.1R1 四轮胎压 HUD：与 HTML 版同一组 DOM id / 同一爆胎位掩码 */
  var TIRE_IDS = ['tFL', 'tFR', 'tRL', 'tRR'];
  var TIRE_BITS = [1, 2, 4, 8];
  var TIRE_CN = ['左前', '右前', '左后', '右后'];
  var TIRE_VALS = {FL: 100, FR: 100, RL: 100, RR: 100};
  for (var ti = 0; ti < 4; ti++) {
    var tp = $(TIRE_IDS[ti]);
    var tv = Math.max(0, Math.min(100, Number(state[TIRE_IDS[ti]] || 0)));
    TIRE_VALS[TIRE_IDS[ti]] = tv;
    if (!tp) continue;
    var blown = ((state.tb || 0) & TIRE_BITS[ti]) !== 0;
    tp.textContent = blown ? (TIRE_CN[ti] + '爆') : (TIRE_CN[ti] + ' ' + Math.round(tv) + '%');
    tp.title = TIRE_CN[ti] + '轮胎完整度 ' + Math.round(tv) + '%' + (blown ? '（已爆胎）' : '');
    tp.className = 'tp' + (blown ? ' blown' : (tv < 35 ? ' warn' : ''));
  }
  /* 部件级车损 / 爆胎 / 操控下降：数值由 C++ 推，中文文案与 HTML 共用 feedback.js */
  if (typeof RX7Feedback !== 'undefined') {
    setText('dmgPart', RX7Feedback.partText(state.dp || 0, state.dmg || 0));
    setText('tireMsg', RX7Feedback.tireText(state.tb || 0, TIRE_VALS));
    setText('handling', RX7Feedback.handlingText(state.dmg || 0, state.tb || 0, TIRE_VALS));
    var tm = $('tireMsg');
    if (tm) tm.className = (state.tb || 0) ? 'blown' : 'ok';
    var hw = $('handling');
    if (hw) hw.className = ((state.dmg || 0) > 0 || (state.tb || 0)) ? 'warn' : 'ok';
  }
  /* 工具按钮文案跟随 UE 真实状态，否则点完按钮看着像没反应 */
  setHTML('bAuto', '<b>P</b>自动巡航 ' + (state.auto ? '开启' : '关闭'));
  setHTML('bView', '<b>C</b>视角 ' + (VIEW_NAME[state.view | 0] || '追尾视角'));
  setHTML('bCar', '<b>G</b>车型 ' + (state.car || '旋七'));
  setHTML('bTime', '<b>T</b>光照 ' + (state.time || '正午'));
  setHTML('bSound', '<b>M</b>引擎声 ' + (state.sound ? '开启' : '关闭'));
  drawDial(kmh, state.rpm);
  drawMap(state.k);

  /* 自学习面板 */
  setText('aiRun', state.learn ? '运行中' : '已暂停');
  var dot = $('aiDot'); if (dot) dot.classList.toggle('on', !!state.learn);
  setText('aiGen', String(state.gen));
  setText('aiImp', String(state.imp));
  setText('aiScore', Number(state.score || 0).toFixed(3));
  setText('aiBest', Number(state.bestScore || 0).toFixed(3));
  setText('aiTime', String(Math.round(state.learnSec || 0)));
  setText('aiBgGen', String(state.bgGen || 0));
  setText('aiBgEval', String(state.bgEval || 0));
  setText('aiBgBest', Number(state.bgBest || 0).toFixed(2));
  setText('aiBgApplied', String(state.bgApplied || 0));
  setText('aiBgAlgo', state.bgAlgo || '狂飙 · 激进进化策略');
  setText('aiBgMode', state.bgMode || '—');
  setText('aiBgAction', state.bgAction || '启动中…');
  /* HTML 同款自学习面板：收敛曲线 + 34 行参数表 + 算法选择按钮。
     ai-panel.js 的 init() 会重复绑定 L / bAI，这里只调 render，绑定仍走 UE 通道。 */
  if (typeof RX7AIPanel !== 'undefined') { try { RX7AIPanel.render(); } catch (e) {} }
  if (typeof RX7Algo !== 'undefined') { try { RX7Algo.render(); } catch (e) {} }

  /* 联机面板：CEF 客户端才是真实连接源，UE 推送只负责本地车位 */
  if (typeof RX7UENet !== 'undefined') {
    var ns = RX7UENet.status();
    setText('netStatus', ns.connected ? ('已连接 · ' + (ns.id || '') + ' · 房间 ' + ns.room) :
      (state.status || '未连接'));
    setText('netPeers', '在线 ' + (ns.connected ? ns.peers + 1 : 0) + ' 人 · RTT ' +
      (ns.rtt || '--') + 'ms · ' + (ns.connected ? '中继' : '离线'));
  } else {
    setText('netStatus', state.status || (state.connected ? '已连接' : '未连接'));
    setText('netPeers', '在线 ' + ((state.peers || 0) + 1) + ' 人 · RTT ' +
      (state.rtt || '--') + 'ms · ' + (state.relay ? '中继' : (state.connected ? 'P2P' : '离线')));
  }
}

/* ---- 面板切换 ---- */
function panelToggle(id) { var e = $(id); if (e) e.classList.toggle('on'); }

/* UE 热键（L 学习 / H 帮助）走这里开关面板；返回切换后是否打开。
   ★ 谁切都写时间戳：UE 轮询先切时，CEF 的 keydown 会在 600ms 内看到时间戳并让位；
   CEF 先切时发 uikey_L/H，UE 侧 LastUiKeyTime 会让位。双向防双切。 */
var RX7_PANEL_AT = {};
window.RX7UI = {
  toggle: function (id) {
    RX7_PANEL_AT[id] = Date.now();
    var e = $(id); if (!e) return false;
    e.classList.toggle('on'); return e.classList.contains('on');
  },
  open: function (id) { var e = $(id); if (e) e.classList.add('on'); },
  close: function (id) { var e = $(id); if (e) e.classList.remove('on'); },
  /* Y 雨效：C++ 只负责状态和 CVar，这里切一层轻量 CEF 雨幕，不抢 3D 焦点 */
  set: function (id, on) { var e = $(id); if (e) e.style.display = on ? 'block' : 'none'; }
};

/* ===== 缩放对齐 HTML =====
   ★ 12-03 修正：HTML 原版 UI 是固定 px、1:1 CSS 像素显示，不是按 1920 设计稿
   等比缩放。旧代码用 zoom = w/1920，在 1280x720 下只有 0.667，再加上下面
   那批「放大关键控件」的覆盖样式被一起缩掉，UE HUD 比 HTML 小一整圈。
   UE CEF 与 HTML 用同一套 CSS，直接 zoom=1 即可逐像素对齐。 */
function fitScreen() {
  document.documentElement.style.zoom = 1;
  window.RX7_SCALE = 1;
}
fitScreen();
window.addEventListener('resize', fitScreen);
/* 按钮 -> UE：用 rx7cmd:// 伪协议导航，UE 的 OnBeforeNavigation 拦截 */
function sendCmd(c) { try { location.href = 'rx7cmd://' + encodeURIComponent(c); } catch (e) {} }
window.RX7Command = sendCmd;
/* ===== 快捷键冗余通道 =====
   UE 侧用 PlayerController::IsInputKeyDown 读键；一旦鼠标点过 UI，CEF 抢走
   键盘焦点，UE 就再也收不到按键 —— 这就是「几乎所有快捷键都用不了」的根因。
   这里在 HTML 里监听同一批物理键（用 e.code，不受中文输入法影响），
   经 rx7cmd:// 回传 UE，与 UE 通道汇入同一个 DispatchKey，按时间窗/物理键去重，
   不会双触发。输入框聚焦时不拦截，保证联机聊天/房间号能正常打字。 */
var RX7_KEYMAP = { KeyP: 'P', KeyC: 'C', KeyT: 'T', KeyM: 'M',
                   KeyG: 'G', KeyL: 'L', KeyR: 'R', KeyH: 'H',
                   KeyN: 'N', KeyF: 'F', KeyY: 'Y', KeyB: 'B' };
/* L/H/N/F 面板由 UI 自己切最可靠：CEF 拿到键就直接切，并告诉 UE 别再 Exec 一次。
   Y/B 是效果开关，交给 C++ 切状态后再回调 RX7UI.set / 控制台变量。 */
var RX7_PANEL_KEYS = { KeyL: 'aiPanel', KeyH: 'help', KeyN: 'netPanel', KeyF: 'fxPanel' };
function rx7Typing(e) {
  var t = e.target;
  return !!(t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable));
}
window.addEventListener('keydown', function (e) {
  var k = RX7_KEYMAP[e.code];
  if (!k || rx7Typing(e) || e.repeat) return;
  if (RX7_PANEL_KEYS[e.code]) {
    var pid = RX7_PANEL_KEYS[e.code];
    if (!RX7_PANEL_AT[pid] || Date.now() - RX7_PANEL_AT[pid] > 600) RX7UI.toggle(pid);
    sendCmd('uikey_' + k);
  }
  sendCmd('key_' + k);
});
window.addEventListener('keyup', function (e) {
  var k = RX7_KEYMAP[e.code];
  if (!k || rx7Typing(e)) return;
  sendCmd('keyup_' + k);
});
/* 窗口失焦时补发所有 keyup，避免 UE 侧 bPrevKey 卡住导致热键永久失效 */
window.addEventListener('blur', function () {
  for (var k in RX7_KEYMAP) if (RX7_KEYMAP.hasOwnProperty(k)) sendCmd('keyup_' + RX7_KEYMAP[k]);
});
if ($('bNet')) $('bNet').onclick = function () { panelToggle('netPanel'); };
if ($('bFx')) $('bFx').onclick = function () { panelToggle('fxPanel'); };
if ($('bAI')) $('bAI').onclick = function () { panelToggle('aiPanel'); };
if ($('bHelp')) $('bHelp').onclick = function () { panelToggle('help'); };
if ($('aiToggle')) $('aiToggle').onclick = function () { sendCmd('toggleLearn'); };
if ($('aiBest2')) $('aiBest2').onclick = function () {
  var q = (typeof RX7Auto !== 'undefined') ? RX7Auto.get() : {};
  RX7Auto && RX7Auto.applyBest && RX7Auto.applyBest();
  sendCmd('applyBest:' + [q.VMAX, q.BRK, q.cornerScale, q.sgNum, q.kLatBase].join(','));
};
if ($('aiApply')) $('aiApply').onclick = function () {
  RX7Auto && RX7Auto.set && RX7Auto.set(RX7Auto.defaults());
  sendCmd('factory');
};
if ($('aiReset')) $('aiReset').onclick = function () { sendCmd('resetLearn'); };
/* 12-05 补齐：HTML 同款 Y 雨效 / B 泛光按钮，UE 侧真开关 */
if ($('fxRainBtn')) $('fxRainBtn').onclick = function () { sendCmd('fxRain'); };
if ($('fxBloomBtn')) $('fxBloomBtn').onclick = function () { sendCmd('fxBloom'); };
/* 工具按钮 -> 命令回调（UE 侧实现） */
['bView', 'bCar', 'bTime', 'bAuto', 'bSound', 'bReset', 'bRepair'].forEach(function (id) {
  var e = $(id);
  if (e) e.onclick = function () { sendCmd(id); };
});
/* UE 联机真实入口：CEF 直接连 rx7ws，协议与 HTML 原版一致 */
if ($('netUrl') && !$('netUrl').value) $('netUrl').value = 'wss://freewebforlhd.us.ci/rx7ws';
if ($('netRoom') && !$('netRoom').value) $('netRoom').value = 'NORDSCHLEI';
if ($('netJoin')) $('netJoin').onclick = function () {
  if (typeof RX7UENet === 'undefined') return;
  RX7UENet.connect(($('netUrl') || {}).value, ($('netRoom') || {}).value, ($('netName') || {}).value);
};
if ($('netLeave')) $('netLeave').onclick = function () {
  if (typeof RX7UENet !== 'undefined') RX7UENet.disconnect();
};
if ($('chatSend')) $('chatSend').onclick = function () {
  var v = ($('chatMsg') || {}).value || '';
  if (v) { if (typeof RX7UENet !== 'undefined') RX7UENet.chat(v); $('chatMsg').value = ''; }
};
if ($('chatMsg')) $('chatMsg').addEventListener('keydown', function (e) {
  if (e.key === 'Enter') { e.preventDefault(); if ($('chatSend')) $('chatSend').click(); }
});
/* ===== 开始页：和 HTML 原版一样保留「开始驾驶」仪式 =====
   UE 场景在 CEF 创建前已就绪，所以进度条直接拉满；点击按钮（或回车）
   才隐藏开始页，并通知 UE 侧解除待机。 */
(function () {
  var ld = $('loader');
  if (!ld) return;
  var bar = $('barFill'); if (bar) bar.style.width = '100%';
  var stat = $('loadStat');
  if (stat) stat.textContent = '场景已就绪 · 点击开始驾驶';
  var begun = false;
  var begin = function () {
    if (begun) return;
    begun = true;
    ld.style.display = 'none';
    window.RX7Command && window.RX7Command('start');
  };
  var btn = $('start');
  /* 原版 #start 默认 display:none，由场景加载完成回调打开；UE 里没有
     那个回调，必须在这里显式显示，否则loader 上只有进度条没有按钮。 */
  if (btn) { btn.style.display = 'block'; btn.onclick = begin; }
  document.addEventListener('keydown', function (e) {
    if (!begun && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault(); begin();
    }
  });
})();
document.body.style.background = 'transparent';
if (document.documentElement) document.documentElement.style.background = 'transparent';

render();

/* ===== HTML 版后台自学习引擎（与 exe 同源） =====
   UE 侧 C++ 只吃 5 个共用参数；这里跑完整仿真/进化，最优解经 rx7cmd://
   回灌 UE，再写进 SaveGame。面板的代数/评估数/最优分全部来自真实引擎。 */
if (typeof RX7Trainer !== 'undefined') {
  var rx7OrigIngest = RX7Auto.ingestBest;
  RX7Auto.ingestBest = function (p, meta) {
    rx7OrigIngest(p, meta);
    try {
      var q = RX7Auto.get(), st = RX7Trainer.stats();
      window.RX7Command && window.RX7Command('bgBest:' + [
        q.VMAX, q.BRK, q.cornerScale, q.sgNum, q.kLatBase,
        st.gen || 0, st.bestScore || 0, st.applied || 0
      ].join(','));
    } catch (e) {}
  };
  try { RX7Trainer.start(); } catch (e) {}

  /* ★ 12-03 UE 自学习失效根因：CEF 里 setInterval 被严重节流（可降到
     1 次/秒甚至停摆），驱动 Worker 的 90ms 定时器和面板刷新的 1s 定时器
     都靠不住 → gen/evals 永远停在 0，bgBest 也永远不回灌 UE。
     改为统一由 window.__rx7TrainerTick() 驱动：
       UE 里 C++ 每 0.1s 调 RX7Bridge.push() 时顺带调用；
       独立浏览器里没有 push，才回退到 setInterval。 */
  var rx7LastBgStat = 0;
  var rx7LastTrainPump = 0;
  var RX7_TRAIN_PUMP_MS = 1000;
  function rx7TrainerUiTick() {
    try {
      /* ★ 12-04 CPU 优化：UE 每 0.1s push 一次 HUD，但后台进化不需要
         10Hz。降到 1Hz，暂停学习时彻底不 pump。Worker 预算同时降到 12ms，
         综合 CPU 占用约为原来的 1/4；面板/自学习功能保持不变。 */
      var pumpNow = Date.now();
      if (state.learn !== false && pumpNow - rx7LastTrainPump >= RX7_TRAIN_PUMP_MS) {
        rx7LastTrainPump = pumpNow;
        if (typeof RX7Trainer.pump === 'function') RX7Trainer.pump();
      }
      var st = RX7Trainer.stats();
      state.bgGen = st.gen || 0; state.bgEval = st.evals || 0;
      state.bgBest = Number(st.bestScore || 0);
      state.bgApplied = st.applied || 0;
      state.bgAlgo = st.algoFull || st.algo || state.bgAlgo;
      state.bgMode = st.mode === 'worker' ? '独立线程' :
        (st.mode === 'fallback' ? '主线程分片' : (st.mode || '—'));
      state.bgAction = st.lastAction || (st.error ? st.error : '启动中…');
      var now = Date.now();
      if (now - rx7LastBgStat >= 1000) {
        rx7LastBgStat = now;
        window.RX7Command && window.RX7Command('bgStat:' + [
          st.gen || 0, st.evals || 0, st.bestScore || 0, st.applied || 0
        ].join(','));
      }
      render();
    } catch (e) {}
  }
  window.__rx7TrainerTick = rx7TrainerUiTick;
  setInterval(function () {
    if (window.RX7_UE_DRIVEN) return;  // UE 里由 push 驱动，避免重复推进
    rx7TrainerUiTick();
  }, 1000);
}

/* ===== 演示模式：?demo=1 时用假数据自转，便于浏览器里直接看 UI ===== */
if (/[?&]demo=1/.test(location.search)) {
  document.body.style.background = 'linear-gradient(#0a1a22,#123039)';
  var t0 = performance.now(), demoK = 0;
  setInterval(function () {
    var t = (performance.now() - t0) / 1000;
    demoK = (demoK + 3) % N;
    RX7Bridge.push({
      speed: 24 + 9 * Math.sin(t * 0.7), rpm: 4200 + 2600 * Math.sin(t * 1.3),
      gear: 3, lap: t % 620, best: 501.234, k: demoK,
      auto: true, learn: true, off: false,
      gen: Math.floor(t / 2), imp: Math.floor(t / 6),
      score: 0.25 + 0.1 * Math.sin(t), bestScore: 0.42,
      learnSec: t, bgGen: Math.floor(t / 3), bgEval: Math.floor(t / 1.5),
      bgBest: 5.31, bgApplied: Math.floor(t / 9),
      peers: 2, rtt: 48, relay: false, connected: true, status: '已连接 · 北环房间'
    });
  }, 100);
}
"""

html = """<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<title>旋七驾驶界面</title>
<style>
%s
/* ===== UE 覆盖层适配 ===== */
html,body{background:transparent !important;}
#view,#vignette,#touch{display:none !important;}
body{pointer-events:none;}
#loader,#loader *{pointer-events:auto !important;}
/* 开始页要在 3D 画面之上，但 CSS 原版 z-index:20 已够；只需确保透明背景不挡 UE */
#loader{background:rgba(4,10,16,.92) !important;}
/* 12-05：HTML 有 3D 雨，UE 先用轻量 CEF 雨幕补齐 Y 键内容；只用背景位移，
   不拦截鼠标，也不吃 3D 物理。 */
#rainFx{position:fixed;inset:0;z-index:14;display:none;pointer-events:none;
  background:repeating-linear-gradient(105deg,rgba(170,225,255,.28) 0 1px,transparent 1px 16px);
  opacity:.5;animation:rx7RainMove .55s linear infinite}
@keyframes rx7RainMove{from{background-position:0 0}to{background-position:-80px 220px}}
.panel,#tools,#dash,#top,#mapBox,.btn,#help,#netPanel,#fxPanel,#aiPanel{pointer-events:auto;}
/* 12-03：不再覆盖原版尺寸/字号。之前为了「1600x900 字号偏小」把 dial、
   minimap、按钮等整体放大，再叠 zoom=0.667，反而与 HTML 版越差越远。
   这里只保留透明背景、指针事件与开始页遮罩，尺寸完全交给 HTML 原版 CSS。 */
</style>
</head>
<body>
%s
<div id="rainFx"></div>
<script>
var TRACK = %s;
%s
%s
%s
</script>
</body>
</html>
""" % (css, body, json.dumps(pts, separators=(',', ':')), '\n'.join(js_parts), learn_block, driver)

os.makedirs(os.path.dirname(OUT), exist_ok=True)
with open(OUT, 'w', encoding='utf-8') as f:
    f.write(html)

print('WROTE', OUT)
print('size', os.path.getsize(OUT))
print('track pts', len(pts))
