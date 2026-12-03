/* RX7 ULTIMATE - 全局配置（构建时内嵌，与单文件一起分发） */
var RX7_CFG = {
  // 版本号：1.1.1R1 起双版同步新增物理碰撞反馈与四轮胎压/爆胎。
  version: '1.1.1R1',
  // 联机信令 / 中继服务器地址。
  // 默认走站主「黄起行」的博客服务器 freewebforlhd.us.ci（Cloudflare Pages）。
  // 需把 server/worker.js（或原版兼容版 worker-compat.js）挂到该域名的 /rx7ws* 路由。
  // 本地双协议网关改 ws://localhost:8080/rx7ws，或用 URL ?ws= / ?signal= 覆盖。
  signalUrl: 'wss://freewebforlhd.us.ci/rx7ws',
  // 房间码按「原版联机」口径：大写字母数字，最多 10 位。
  // 原版页面与 ULTIMATE 经兼容网关会被规范到同一个房间，因此两边填同一个码即可同场。
  room: 'NORDSCHLEI',
  playerName: '',
  // 邀请链接带 ?auto=1 时启动后自动联机（与原版邀请链接行为一致）
  autoJoin: false,
  // P2P 直连失败或 RTT 超过该阈值时自动切换到服务器中继
  relayRttMs: 180,
  stun: [
    'stun:stun.l.google.com:19302',
    'stun:stun1.l.google.com:19302'
  ],
  // 地形种子：URL ?seed=123 可覆盖，游戏内可切换
  seed: 1337,
  // 渲染质量
  bloom: true,
  rain: false,
  shadows: true,
  // 联机同步频率
  netHz: 15
};
try {
  var _q = new URLSearchParams(location.search);
  if (_q.get('seed')) RX7_CFG.seed = parseInt(_q.get('seed'), 10) || 1337;
  /* 房间码口径与原版一致：只留字母数字、转大写、最多 10 位。
     兼容网关的 normRoom() 用的是同一套规则，两端不会因大小写进错房间。 */
  if (_q.get('room')) {
    RX7_CFG.room = _q.get('room').replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 10) || RX7_CFG.room;
  }
  if (_q.get('ws')) RX7_CFG.signalUrl = _q.get('ws');
  /* ?signal= 是原版邀请链接的参数名，这里作为 ?ws= 的同义词接住，
     这样「原版兼容控制台」生成的 ULTIMATE 链接打开就能直接连对网关。 */
  if (_q.get('signal')) RX7_CFG.signalUrl = _q.get('signal');
  if (_q.get('name')) RX7_CFG.playerName = _q.get('name');
  if (_q.get('nick')) RX7_CFG.playerName = _q.get('nick');
  if (_q.get('auto') === '1') RX7_CFG.autoJoin = true;
} catch (e) {}
