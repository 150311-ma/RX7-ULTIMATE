/*
 * RX7 ULTIMATE 构建脚本
 * 把 src/ 模块注入原始单文件 HTML，生成 dist/index.html
 * 原始 rx7_source.html 是唯一真相源，本脚本只读取不修改它。
 * 任何锚点找不到立即抛错，不许静默产出半成品。
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SRC = path.join(ROOT, 'rx7_source.html');
const OUT = path.join(ROOT, 'dist', 'index.html');

let html = fs.readFileSync(SRC, 'utf8');

function once(anchor, label) {
  const n = html.split(anchor).length - 1;
  if (n !== 1) throw new Error(`锚点异常 [${label}] 出现 ${n} 次，应为 1 次`);
}
function sub(anchor, replacement, label) {
  if (process.env.RX7_BUILD_TRACE) process.stdout.write('SUB ' + label + ' len=' + html.length + '\n');
  once(anchor, label);
  /* 必须用函数式替换：replacement 里若出现 $& / $` / $' / $$ 等，
     String.replace 的字符串模式会把它当作特殊展开，把整份 HTML
     反复插入导致堆内存爆炸。函数返回的字符串不会被解释。 */
  html = html.replace(anchor, function () { return replacement; });
}
function readMod(name) {
  return fs.readFileSync(path.join(ROOT, 'src', name), 'utf8');
}

/* ---------- 1. 标题 ---------- */
sub('<title>旋七终极版 · 纽博格林北环驾驶模拟器</title>',
  '<title>旋七终极版 · 纽博格林北环联机驾驶模拟器</title>', 'title');

/* ---------- 2. CSS ---------- */
const CSS = `
<style id="rx7UltimateStyle">
#netPanel,#fxPanel{position:fixed;top:150px;right:18px;width:306px;max-height:70vh;overflow:auto;
  background:rgba(9,20,27,.92);border:1px solid rgba(140,220,215,.35);border-radius:10px;
  box-shadow:0 12px 40px rgba(0,0,0,.45);padding:14px 15px;display:none;z-index:60;
  font-family:"PingFang UI SC","苹方UI-简","PingFang SC","Microsoft YaHei",sans-serif;color:#e8f4f3;font-size:13px}
#netPanel.on,#fxPanel.on{display:block}
#netPanel h3,#fxPanel h3{margin:0 0 11px;font-size:14px;color:#6ff0e0;letter-spacing:1px}
#netPanel label,#fxPanel label{display:block;margin:9px 0 4px;color:#9fc7c4;font-size:12px}
#netPanel input,#fxPanel input{width:100%;box-sizing:border-box;background:rgba(5,14,19,.85);
  border:1px solid rgba(140,220,215,.3);border-radius:6px;color:#eafff9;padding:7px 9px;font-size:13px;outline:none}
#netPanel input:focus,#fxPanel input:focus{border-color:#6ff0e0}
.rx7row{display:flex;gap:8px;margin-top:12px}
.rx7btn{flex:1;text-align:center;padding:8px 6px;border-radius:6px;cursor:pointer;user-select:none;
  background:rgba(110,240,224,.12);border:1px solid rgba(110,240,224,.45);color:#d8fff7}
.rx7btn:hover{background:rgba(110,240,224,.25)}
.rx7btn.warn{border-color:rgba(255,110,90,.55);color:#ffc9bf;background:rgba(255,90,90,.10)}
#netStatus,#netPeers{margin-top:9px;font-size:12px;color:#9fc7c4;line-height:1.6}
#netChat{margin-top:9px;height:105px;overflow:auto;background:rgba(4,12,16,.7);
  border:1px solid rgba(140,220,215,.18);border-radius:6px;padding:7px;font-size:12px;line-height:1.6}
#netChat div{margin-bottom:3px;word-break:break-all}
#chatRow{display:flex;gap:6px;margin-top:7px}
#chatRow input{flex:1}
#chatRow .rx7btn{flex:0 0 56px}
.fxnote{margin-top:10px;font-size:11px;color:#7fa5a3;line-height:1.6}
#newBadge{position:fixed;left:18px;top:96px;font-size:11px;color:rgba(160,220,214,.55);
  letter-spacing:2px;pointer-events:none;z-index:5}
/* ---- 车辆损毁 HUD（与 UE 版 UI 同一套）---- */
#dmgWrap{display:flex;align-items:center;gap:7px;margin-top:7px;padding-top:6px;
  border-top:1px solid rgba(140,220,215,.14)}
#dmgWrap span{font-size:10px;color:#8fb5b2;letter-spacing:1px;white-space:nowrap}
#dmgBar{flex:1;height:7px;border-radius:4px;background:rgba(5,14,19,.85);
  border:1px solid rgba(140,220,215,.22);overflow:hidden}
#dmgFill{display:block;height:100%;width:0%;border-radius:4px;
  background:linear-gradient(90deg,#5fe3a1,#ffd06a,#ff5f5f);transition:width .18s}
#dmgNum{font-size:11px;color:#d8fff7;min-width:36px;text-align:right;font-weight:500}
#dmgWrap.warn #dmgNum{color:#ff9f8f}
/* ---- 1.1.1R1 四轮胎压 HUD ---- */
#tireWrap{display:flex;align-items:center;gap:4px;margin-top:5px;font-size:8px;flex-wrap:wrap}
#tireWrap span{font-size:9px;color:#8fb5b2;letter-spacing:1px;white-space:nowrap;margin-right:2px}
#tireWrap .tp{font-style:normal;padding:2px 3px;border-radius:3px;min-width:36px;text-align:center;
  color:#bff8ef;background:rgba(95,227,161,.12);border:1px solid rgba(95,227,161,.35)}
#tireWrap .tp.warn{color:#ffd06a;background:rgba(255,208,106,.12);border-color:rgba(255,208,106,.5)}
#tireWrap .tp.blown{color:#ff8f7f;background:rgba(255,95,95,.18);border-color:rgba(255,95,95,.7);
  box-shadow:0 0 8px rgba(255,80,70,.45)}
/* ---- 部件级车损 / 爆胎 / 操控中文反馈 ---- */
#dmgPartWrap,#tireMsgWrap,#handlingWrap{display:flex;align-items:flex-start;gap:6px;margin-top:3px;
  font-size:9px;line-height:1.35}
#dmgPartWrap span,#tireMsgWrap span,#handlingWrap span{color:#7fa5a3;white-space:nowrap;flex:0 0 24px}
#dmgPartWrap b,#tireMsgWrap b,#handlingWrap b{font-weight:500;color:#d8fff7;flex:1}
#dmgPartWrap b{color:#ffc9a8}
#tireMsgWrap b.blown,#handlingWrap b.warn{color:#ff9f8f}
/* ---- 自学习面板（苹方字体，与游戏 UI 一致）---- */
#aiPanel{position:fixed;top:150px;right:18px;width:336px;max-height:80vh;overflow:auto;
  background:rgba(9,20,27,.95);border:1px solid rgba(140,220,215,.35);border-radius:10px;
  box-shadow:0 12px 40px rgba(0,0,0,.5);padding:14px 15px;display:none;z-index:62;
  font-family:"PingFang UI SC","苹方UI-简","PingFang SC","Microsoft YaHei",sans-serif;color:#e8f4f3;font-size:12px}
#aiPanel.on{display:block}
#aiPanel h3{margin:0 0 6px;font-size:14px;color:#6ff0e0;letter-spacing:1px}
#aiPanel .sub{color:#7fa5a3;font-size:11px;line-height:1.6;margin-bottom:10px}
.aiStat{display:flex;justify-content:space-between;padding:4px 0;border-bottom:1px solid rgba(140,220,215,.1)}
.aiStat b{color:#d8fff7;font-weight:500}
.aiDot{display:inline-block;width:8px;height:8px;border-radius:50%;background:#ffb45f;margin-right:6px}
.aiDot.on{background:#5fe3a1;box-shadow:0 0 8px #5fe3a1}
#aiChart{width:100%;height:92px;display:block;margin:10px 0 4px;background:rgba(4,12,16,.7);
  border:1px solid rgba(140,220,215,.18);border-radius:6px}
#aiParams{margin-top:8px;max-height:210px;overflow:auto;border:1px solid rgba(140,220,215,.14);border-radius:6px}
#aiParams table{width:100%;border-collapse:collapse;font-size:11px}
#aiParams th{position:sticky;top:0;background:#0d2730;color:#9fc7c4;padding:5px 6px;text-align:left;font-weight:500}
#aiParams td{padding:3px 6px;border-top:1px solid rgba(140,220,215,.08);color:#c9e6e3}
#aiParams td.up{color:#ffcf8a}
#aiParams td.dn{color:#8fd8ff}
#aiAction{margin-top:9px;color:#9fc7c4;font-size:11px;line-height:1.6;min-height:32px}
#aiPanel .rx7btn{font-size:12px}
.aiBgBox{margin-top:11px;padding:9px 10px;border:1px solid rgba(110,240,224,.32);
  border-radius:7px;background:rgba(6,24,30,.78)}
.aiBgBox .bgTitle{color:#6ff0e0;font-size:12px;margin-bottom:5px;letter-spacing:.5px}
</style>`;
sub('</head>', CSS + '\n</head>', 'head css');

/* ---------- 3. 工具按钮 ---------- */
sub('  <div class="btn" id="bHelp"><b>H</b>操作说明</div>',
  '  <div class="btn" id="bHelp"><b>H</b>操作说明</div>\n' +
  '  <div class="btn" id="bNet"><b>N</b>联机</div>\n' +
  '  <div class="btn" id="bFx"><b>F</b>画质</div>\n' +
  '  <div class="btn" id="bAI"><b>L</b>自学习</div>', 'tools buttons');

/* ---------- 4. 面板 HTML ---------- */
const PANELS = `
<div id="newBadge">旋七终极版 1.1.1修订1 · 物理增强 · 爆胎增强 · 联机 · 本机自学习</div>
<div class="panel" id="netPanel">
  <h3>多人联机</h3>
  <label>信令 / 中继服务器（WebSocket）</label>
  <input id="netUrl" spellcheck="false" placeholder="ws://localhost:8080 或 wss://你的服务器/rx7ws">
  <label>房间号</label>
  <input id="netRoom" value="nordschleife">
  <label>昵称</label>
  <input id="netName" placeholder="车友昵称">
  <div class="rx7row">
    <div class="rx7btn" id="netJoin">加入房间</div>
    <div class="rx7btn warn" id="netLeave">离开</div>
  </div>
  <div id="netStatus">未连接</div>
  <div id="netPeers">离线</div>
  <div id="netChat"></div>
  <div id="chatRow">
    <input id="chatMsg" placeholder="说点什么…">
    <div class="rx7btn" id="chatSend">发送</div>
  </div>
  <div class="fxnote">P2P 直连优先；RTT 超阈值或穿透失败自动走服务器中继。按 N 收起。</div>
</div>
<div class="panel" id="fxPanel">
  <h3>画面 / 地形</h3>
  <label>地形种子（换一个 = 换一片山地）</label>
  <input id="fxSeedVal" type="number">
  <div class="rx7row">
    <div class="rx7btn" id="fxSeedBtn">应用并重载</div>
  </div>
  <div class="rx7row">
    <div class="rx7btn" id="fxRainBtn">雨效 Y</div>
    <div class="rx7btn" id="fxBloomBtn">泛光 B</div>
  </div>
  <div class="fxnote">阴影 2048 · 动态车灯 · 轮胎痕迹 · ACES 色调映射。按 F 收起。</div>
</div>
<div class="panel" id="aiPanel">
  <h3>自学习巡航 / 狂飙算法</h3>
  <div class="sub">学习就装在这个程序里，打开即自动开始，不用联网、不用另开任何服务：后台自己重跑全赛道工况做验证并进化参数，同时按你的真实驾驶数据实时微调。进度自动保存，下次打开接着学。</div>
  <div class="aiStat"><span>在线自适应</span><b><span class="aiDot" id="aiDot"></span><span id="aiRun">—</span></b></div>
  <div class="aiStat"><span>已学习代数 / 优化次数</span><b><span id="aiGen">0</span> / <span id="aiImp">0</span></b></div>
  <div class="aiStat"><span>本窗口得分 / 历史最优</span><b><span id="aiScore">—</span> / <span id="aiBest">—</span></b></div>
  <div class="aiStat"><span>累计巡航时长</span><b><span id="aiTime">0</span> s</b></div>
  <canvas id="aiChart" width="306" height="92"></canvas>
  <div class="aiBgBox">
    <div class="bgTitle"><span class="aiDot on" id="aiBgDot"></span>后台自学习 · 狂飙激进进化</div>
    <div class="aiStat"><span>进化算法</span><b id="aiBgAlgo">狂飙 · 激进进化策略</b></div>
    <div class="aiStat"><span>种群规模</span><b id="aiBgPop">8 候选 / 3 父代</b></div>
    <div class="aiStat"><span>运行方式</span><b id="aiBgMode">—</b></div>
    <div class="aiStat"><span>后台代数 / 验证次数</span><b><span id="aiBgGen">0</span> / <span id="aiBgEval">0</span></b></div>
    <div class="aiStat"><span>验证得分 / 已应用</span><b><span id="aiBgBest">—</span> / <span id="aiBgApplied">0</span></b></div>
    <div id="aiBgAction" class="fxnote">启动中…</div>
  </div>
  <div class="rx7row">
    <div class="rx7btn" id="aiToggle">暂停学习</div>
    <div class="rx7btn" id="aiBest2">载入最优</div>
  </div>
  <div class="rx7row">
    <div class="rx7btn" id="aiApply">应用出厂</div>
    <div class="rx7btn warn" id="aiReset">重置模型</div>
  </div>
  <div id="aiParams"></div>
  <div id="aiAction">等待数据…</div>
  <div class="fxnote">按 L 收起本面板。开发者批量训练台只是可选工具，正常使用完全不需要。</div>
</div>
`;
sub('<div id="loader">', PANELS + '<div id="loader">', 'panels html');

/* ---------- 5. 帮助说明追加 ---------- */
sub('  <div class="row"><span><kbd>G</kbd> 切换车型 FD / FC</span><span><kbd>M</kbd> 引擎声 · <kbd>H</kbd> 说明</span></div>',
  '  <div class="row"><span><kbd>G</kbd> 切换车型 FD / FC</span><span><kbd>M</kbd> 引擎声 · <kbd>H</kbd> 说明</span></div>\n' +
  '  <div class="row"><span><kbd>N</kbd> 多人联机</span><span><kbd>F</kbd> 画质 / 地形</span></div>\n' +
  '  <div class="row"><span><kbd>Y</kbd> 雨效</span><span><kbd>B</kbd> 泛光</span></div>\n' +
  '  <div class="row"><span><kbd>P</kbd> 自动巡航</span><span><kbd>L</kbd> 自学习面板</span></div>', 'help rows');

/* ---------- 6. 配置注入 ---------- */
const cfgAnchor = 'var T=THREE, $=function(id){return document.getElementById(id);};';
sub(cfgAnchor, cfgAnchor + '\n' + readMod('config.js'), 'config inject');

/* ---------- 7. 地形注入（必须在赛道数据之前） ---------- */
const rndAnchor = 'var rnd=function(seed){var x=Math.sin(seed*127.1+311.7)*43758.5453;return x-Math.floor(x);};';
sub(rndAnchor, rndAnchor + '\n' + readMod('terrain.js'), 'terrain inject');

/* ---------- 8. 替换高度函数 ---------- */
const heightAnchor = 'function heightAt(x,z){return 1.15*(26*Math.sin(x*0.0013+z*0.0009)+14*Math.sin(x*0.0031-z*0.0024)\n  +7*Math.sin(x*0.0071+z*0.0053)+3*Math.sin(x*0.016-z*0.013));}';
sub(heightAnchor, 'function heightAt(x,z){return rx7HeightAt(x,z);}', 'heightAt replace');

/* ---------- 9. 主模块注入 ----------
 * autopilot.js 必须排在 physics.js 之前：stepVehiclePhysics 每帧会读
 * RX7Auto.get()，而 RX7Auto 是 var 赋值的 IIFE，需在调用前完成定义。
 */
const bootAnchor = '/* ============================ 启动 ============================ */';
/* 内置后台自学习器：把同一份 auto-core.js 与 Worker 代码作为字符串注入。
   Worker 由 Blob 创建，不引用任何外部文件 → 单个 HTML / exe / APK 内即可运行。
   jsLiteral 防住源码里出现 </script 提前闭合 HTML 脚本块。 */
function jsLiteral(s) {
  return JSON.stringify(s).replace(/<\/script/gi, '<\\/script');
}
const coreSrc = readMod('auto-core.js');
const workerSrc = readMod('auto-trainer-worker.js');
const core = [
  readMod('autopilot.js'),
  coreSrc,
  readMod('feedback.js'),
  readMod('damage.js'),
  readMod('tires.js'),
  readMod('physics.js'),
  readMod('render-boost.js'),
  readMod('network.js'),
  readMod('ui.js'),
  'var RX7_CORE_SRC = ' + jsLiteral(coreSrc) + ';',
  'var RX7_WORKER_SRC = ' + jsLiteral(workerSrc) + ';',
  readMod('auto-trainer.js'),
  readMod('ai-panel.js'),
  readMod('算法库.js'),
  readMod('算法选择器.js')
].join('\n\n');
sub(bootAnchor, core + '\n\n' + bootAnchor, 'core modules inject');

/* ---------- 10. 物理块替换 ---------- */
const pStart = '  var steerRate=Math.abs(ctrl.steerTarget)>Math.abs(ctrl.steer)?1.25:(3.2+Math.min(1.8,spd*0.045));';
const pEnd = '  car.z+=Math.cos(car.moveYaw)*spd*dt;';
function between(start, end) {
  const a = html.indexOf(start);
  const b = html.indexOf(end, a);
  if (a < 0 || b < 0) throw new Error('物理锚点缺失');
  return html.slice(a, b + end.length);
}
const physBlock = between(pStart, pEnd);
const physNew = [
  '  var a=0,gripF=1,diff=0,wheelAng=0;',
  '  var _phys=stepVehiclePhysics(dt,spd);',
  '  spd=_phys.speed;a=_phys.a;gripF=_phys.gripF;diff=_phys.diff;wheelAng=_phys.wheelAng;',
  '  if(wheelHeld)$(\'wheelFace\').style.transform=\'rotate(\'+(ctrl.steer*125).toFixed(1)+\'deg)\';',
  '  /* 车辆损毁：冷却计时 + 车漆/抖动视觉，每帧推进 */',
  '  if(typeof RX7Damage!=="undefined")RX7Damage.update(dt,spd);'
].join('\n');
sub(physBlock, physNew, 'physics replace');

/* ---------- 10b. 自动巡航控制器替换 ----------
 * 原版只看前方 9~24m 的一个点、用 tp.v*0.78 定速，新物理阻力更小能跑到
 * 更高速度，导致入弯来不及减速 → 冲出赛道打转。现改为：
 *   - 前瞻距离随速度增长，且用前瞻点赛道切线作目标航向
 *   - 扫描前方一段赛道的最低建议速度，按刹车距离提前减速
 *   - 转向增益随速度收敛 + 横向偏差保持
 *   - ESC 失稳只切油刹车，绝不夺转向权
 *   - 掉头保护：车头严重偏离切线时温和拉回
 * 所有系数来自 RX7Auto.get()（运行时可调 / 可学习），不再硬编码。
 */
const aStart = '  if(autoDrive){\n    var proj0=projectTrack(car.x,car.z,k);';
const aEnd = '    ctrl.thrTarget=car.speed<target?1:0;ctrl.brkTarget=car.speed>target+2?1:0;ctrl.handbrake=0;\n  }';
const autoBlock = between(aStart, aEnd);
const autoNew = [
  '  if(autoDrive){',
  '    /* 控制器与离线仿真器共用 src/auto-core.js 的同一份纯函数实现，',
  '       保证训练台搜出的参数在真实游戏里行为一致。 */',
  '    var AP=RX7Auto.get();',
  '    var _st={yawRate:yawRate};',
  '    var _ac=rx7AutoControl(car,ctrl,_st,k,dt,AP,{P:P,N:N,wrap:wrap,clamp:clamp,projectTrack:projectTrack});',
  '    yawRate=_st.yawRate;',
  '    window.__rx7auto={spd0:_ac.spd0,target:_ac.target,allowed:_ac.allowed,thrT:ctrl.thrTarget,brkT:ctrl.brkTarget,',
  '      unstable:_ac.unstable,slip:_ac.slip,overYaw:0,sg:_ac.sg,look:_ac.look,tpV:_ac.tpV,',
  '      wheelAng:wheelAng,lat:_ac.lat,steerT:ctrl.steerTarget};',
  '    /* 在线自适应学习：每帧喂观测，内部按 5 秒窗口评估并微调参数 */',
  '    RX7Auto.observe({lat:_ac.lat,speed:_ac.spd0,target:_ac.target,steerTarget:ctrl.steerTarget,',
  '      offTrack:(offTrack||Math.abs(_ac.lat)>6.6)},dt);',
  '  }'
].join('\n');
sub(autoBlock, autoNew, 'autopilot replace');

/* ---------- 11. 渲染调用替换 ---------- */
sub('if(!started){renderer.render(scene,camera);return;}',
  'if(!started){RX7Render.render();return;}\n' +
  '  /* 逐千米对比：冻结物理但保留渲染，保证定点截图确定性 */\n' +
  '  if(window.__rx7freeze){RX7Render.render();return;}', 'render idle replace');
sub('  renderer.render(scene,camera);\n}\naddEventListener(\'resize\'',
  '  RX7Render.update(dt, vehicleSlip());\n  RX7Net.update(dt);\n  RX7Render.render();\n}\naddEventListener(\'resize\'',
  'render main replace');

/* ---------- 11b. 车身姿态 + 相机：把「轻飘飘」改成有重量 ---------- */
sub('  carPitch.rotation.x=pitchNow+clamp(-a*0.0012,-0.012,0.012);\n' +
  '  var latAcc=spd*yawRate;\n' +
  '  carPitch.rotation.z=clamp(latAcc*0.0070,-0.075,0.075);',
  '  carPitch.rotation.x=pitchNow+clamp(-a*0.0038,-0.05,0.05)' +
  '+(typeof RX7Damage!=="undefined"?RX7Damage.shake*0.02*Math.sin(performance.now()*0.05):0);\n' +
  '  var latAcc=spd*yawRate;\n' +
  '  carPitch.rotation.z=clamp(latAcc*0.016,-0.17,0.17)' +
  '+(typeof RX7Damage!=="undefined"?RX7Damage.shake*0.03*Math.sin(performance.now()*0.07):0);',
  'body attitude');
sub('    var back=8.5+spd*0.032;\n' +
  '    var desired=new T.Vector3(car.x-lookAheadX*back,sy+2.9+spd*0.008,car.z-lookAheadZ*back);\n' +
  '    camera.position.lerp(desired,1-Math.pow(0.0015,dt));\n' +
  '    camera.lookAt(car.x+lookAheadX*10,sy+1.0,car.z+lookAheadZ*10);',
  '    var back=7.3+spd*0.018;\n' +
  '    var desired=new T.Vector3(car.x-lookAheadX*back,sy+2.42+spd*0.002,car.z-lookAheadZ*back);\n' +
  '    camera.position.lerp(desired,1-Math.pow(0.0025,dt));\n' +
  '    camera.lookAt(car.x+lookAheadX*9,sy+0.85,car.z+lookAheadZ*9);',
  'camera weight');

/* ---------- 12. resize ---------- */
sub('  renderer.setSize(innerWidth,innerHeight);fitStartBanner();',
  '  renderer.setSize(innerWidth,innerHeight);fitStartBanner();RX7Render.resize();', 'resize hook');

/* ---------- 13. 启动初始化 + 调试 / 训练钩子 ---------- */
sub('setTime(1);',
  'RX7Render.init();\nRX7UI.init();\nRX7AIPanel.init();\nRX7Damage.init();\nRX7Tires.init();\n' +
  'window.RX7Auto=RX7Auto;window.RX7AIPanel=RX7AIPanel;window.RX7Trainer=RX7Trainer;\n' +
  '/* 联机对象显式挂到 window：既方便控制台排查「原版连没连上」，也供端到端验证读取 */\n' +
  'window.RX7_CFG=RX7_CFG;window.RX7UI=RX7UI;window.RX7Net=RX7Net;\n' +
  'window.RX7_CORE_SRC=RX7_CORE_SRC;window.RX7_WORKER_SRC=RX7_WORKER_SRC;\n' +
  'window.__rx7track={N:N,LAP:LAP,P:P.map(function(p){return [p.x,p.z,p.tx,p.tz,p.v,p.s];})};\n' +
  '/* 内置后台自学习：打开程序即自动开始，无需任何外部服务 / 联网 */\n' +
  'if(!/[?&]ainolearn=1/.test(location.search)){try{RX7Trainer.start();}catch(e){console.warn("RX7Trainer",e);}}\n' +
  'window.__rx7dbg=function(){var _p=projectTrack(car.x,car.z,car.lastIdx);' +
  'return {x:car.x,z:car.z,speed:car.speed,yaw:car.yaw,' +
  'moveYaw:car.moveYaw,vx:car.vx,vy:car.vy,ax:car.ax,ay:car.ay,yawRate:yawRate,' +
  'thr:ctrl.thr,brk:ctrl.brk,steer:ctrl.steer,steerTarget:ctrl.steerTarget,' +
  'offTrack:offTrack,lastIdx:car.lastIdx,lat:_p.lat,N:N,tpv:P[(car.lastIdx+1)%N].v,' +
  'auto:window.__rx7auto||null,pitch:carPitch.rotation.x,roll:carPitch.rotation.z,' +
  'autoParams:RX7Auto.snapshot(),' +
  'dmg:RX7Damage.damage,health:RX7Damage.health,' +
  'tire:{FL:RX7Tires.integrity.FL,FR:RX7Tires.integrity.FR,RL:RX7Tires.integrity.RL,RR:RX7Tires.integrity.RR},' +
  'blown:{FL:RX7Tires.blown.FL,FR:RX7Tires.blown.FR,RL:RX7Tires.blown.RL,RR:RX7Tires.blown.RR},' +
  'trainer:(typeof RX7Trainer!=="undefined"?RX7Trainer.stats():null),' +
  'train:(function(){var _s=RX7Auto.stats();return {gen:_s.gen,score:_s.score,' +
  'bestScore:_s.bestScore,running:_s.running,improved:_s.improved};})()};};\n' +
  'window.__rx7set=function(o){if(o.idx!==undefined){var _p=P[o.idx%N];car.x=_p.x;car.z=_p.z;' +
  'car.lastIdx=o.idx%N;car.yaw=Math.atan2(_p.tx,_p.tz);car.moveYaw=car.yaw;' +
  'yawRate=0;car.vx=0;car.vy=0;}' +
  'if(o.speed!==undefined){car.vx=o.speed;car.vy=0;car.speed=o.speed;}' +
  'return window.__rx7dbg();};\n' +
  '/* 逐千米对比：把车摆到 idx 并直接瞬移相机到静止追尾位（不靠 lerp），' +
  '   然后冻结物理——这样每张截图都是确定性的、车不会飞。 */\n' +
  'window.__rx7freeze=false;\n' +
  'window.__rx7shot=function(o){var _p=P[o.idx%N];' +
  'car.x=_p.x;car.z=_p.z;car.lastIdx=o.idx%N;' +
  'car.yaw=Math.atan2(_p.tx,_p.tz);car.moveYaw=car.yaw;' +
  'car.vx=0;car.vy=0;car.speed=0;yawRate=0;carPitch.rotation.x=0;carPitch.rotation.z=0;' +
  'var _proj=projectTrack(car.x,car.z,car.lastIdx);' +
  'var _gy=groundY(car.x,car.z,_proj.k,Math.abs(_proj.lat),_proj.h)+0.015;' +
  'carRoot.position.set(car.x,_gy,car.z);' +
  'var lx=Math.sin(car.yaw),lz=Math.cos(car.yaw),back=7.3;' +
  'camera.position.set(car.x-lx*back, _gy+2.42, car.z-lz*back);' +
  'camera.lookAt(car.x+lx*9, _gy+0.85, car.z+lz*9);' +
  'RX7Render.render();window.__rx7freeze=true;' +
  'return window.__rx7dbg();};\n' +
  '/* 训练台 / 外部调试接口：设置参数、传送到赛道段、读取学习状态 */\n' +
  'window.__rx7train={' +
  'get:function(){return RX7Auto.stats();},' +
  'set:function(p){return RX7Auto.set(p);},' +
  'setBest:function(p,s){return RX7Auto.setBest(p,s);},' +
  'reset:function(){return RX7Auto.reset();},' +
  'applyBest:function(){return RX7Auto.applyBest();},' +
  'start:function(){RX7Auto.startTraining();return RX7Auto.stats();},' +
  'stop:function(){RX7Auto.stopTraining();return RX7Auto.stats();},' +
  'teleport:function(i,v){return window.__rx7set({idx:i,speed:v});},' +
  'snapshot:function(){return window.__rx7dbg();},' +
  'autoOn:function(){if(!autoDrive)toggleAuto();return autoDrive;},' +
  'trainer:function(){return RX7Trainer.stats();},' +
  'trainerStart:function(){return RX7Trainer.start();},' +
  'trainerStop:function(){return RX7Trainer.stop();},' +
  'forceFallback:function(){RX7Trainer.forceFallback();return true;},' +
  'cross:function(){var _C=rx7MakeSimContext(P,N);var _r=rx7Evaluate(RX7Auto.get(),true,_C);' +
  'return {fitness:_r.fitness,offSum:_r.offSum,worstLat:_r.worstLat,' +
  'P:P.map(function(p){return [p.x,p.z,p.tx,p.tz,p.v,p.s];}),params:RX7Auto.get()};}' +
  '};\n' +
  'setTime(1);', 'boot init');

/* ---------- 14. 去掉 brewpage 外部脚本（离线运行） ---------- */
const badgeIdx = html.indexOf('<!--__BP_BADGE__-->');
if (badgeIdx >= 0) {
  const bodyEnd = html.indexOf('</body>', badgeIdx);
  if (bodyEnd < 0) throw new Error('badge 清理失败');
  html = html.slice(0, badgeIdx) + html.slice(bodyEnd);
}

/* ---------- 输出 ---------- */
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, html, 'utf8');
console.log('BUILD OK -> ' + OUT);
console.log('SIZE ' + (Buffer.byteLength(html, 'utf8') / 1024 / 1024).toFixed(2) + ' MB');
