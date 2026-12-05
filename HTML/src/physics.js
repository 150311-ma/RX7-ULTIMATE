/* ============================================================
 * RX7 ULTIMATE - 车辆动力学（游戏侧薄封装）
 *
 * 真正的物理方程在 src/auto-core.js 的 rx7PhysicsStep()，与离线仿真器
 * tools/sim.js 共用同一份源码。本文件只负责把游戏主作用域的局部变量
 * （car / ctrl / yawRate / offTrack / autoDrive）包装成 st 传进去，
 * 再把 yawRate 同步回来。改物理请改 auto-core.js，不要在这里改。
 *
 * ★ 1.1.1R1：护栏碰撞从「只钳位」升级为「钳位 + 法向恢复 + 切向刮擦 +
 *   横摆冲量」，并把撞击侧的前/后轮交给 src/tires.js 扣胎压。
 *   车辆耐久公式仍保持 1.1.0 规格不变，避免旧存档/测试口径漂移。
 * ============================================================ */

/* 护栏硬碰撞：HTML 原版护栏画在横向 ±7.6 m，物理车心限位 ±6.85 m。
   与 UE 版 RX7AutoPilot::ClampToGuardRail 同口径。 */
var RX7_RAIL_CENTER_LIMIT = 6.85;
/* 最近一次护栏撞击的副产物：stepVehiclePhysics 用来做横摆冲量 / 轮胎定位 */
var RX7RailHitInfo = { impact: 0, side: 'R', frontBias: 0.6, yawImpulse: 0, normalSpeed: 0 };

function rx7CollideGuardRail() {
  RX7RailHitInfo.impact = 0;
  RX7RailHitInfo.yawImpulse = 0;
  RX7RailHitInfo.normalSpeed = 0;
  if (typeof P === 'undefined' || typeof N === 'undefined' || N < 2) return 0;
  var proj = projectTrack(car.x, car.z, car.lastIdx || 0);
  var lat = proj.lat;
  var excess = Math.abs(lat) - RX7_RAIL_CENTER_LIMIT;
  if (excess <= 0) return 0;

  var a = proj.k % N, b = (a + 1) % N;
  var dx = P[b].x - P[a].x, dz = P[b].z - P[a].z;
  var seg = Math.hypot(dx, dz) || 1;
  var nx = -dz / seg, nz = dx / seg;      /* 轨道法线（指向 lat 正侧） */
  var tx = dx / seg, tz = dz / seg;       /* 轨道切线 */
  var sign = lat > 0 ? 1 : -1;

  /* 把车心钳回护栏内 */
  car.x -= nx * excess * sign;
  car.z -= nz * excess * sign;

  /* 原版耐久 impact 口径不变：excess 单位 m */
  var impact = Math.min(1, excess / 1.2 + 0.25);

  /* 车体系 vx/vy -> 世界系：auto-core.js 里是 wvx=s*vx+c*vy, wvz=c*vx-s*vy，
     该矩阵自逆，所以反变换写法相同。 */
  var sn = Math.sin(car.yaw), cs = Math.cos(car.yaw);
  var vx0 = (typeof car.vx === 'number') ? car.vx : (car.speed || 0);
  var vy0 = (typeof car.vy === 'number') ? car.vy : 0;
  var wvx = sn * vx0 + cs * vy0;
  var wvz = cs * vx0 - sn * vy0;

  var vn = wvx * nx + wvz * nz;
  var approaching = vn * sign > 0;
  var normalSpeed = approaching ? Math.abs(vn) : 0;
  var responseImpact = Math.min(1, impact + normalSpeed * 0.02);

  if (approaching) {
    /* 法向恢复：反弹方向永远朝赛道内侧，速度上限防止瞬移/弹飞。 */
    var bounce = Math.min(4.5, normalSpeed * (0.22 + 0.18 * responseImpact));
    var vnAfter = -sign * bounce;
    wvx += nx * (vnAfter - vn);
    wvz += nz * (vnAfter - vn);
  }
  /* 切向刮擦：只吃掉一小部分，保留沿墙滑行手感 */
  var vt = wvx * tx + wvz * tz;
  var vtAfter = vt * (1 - 0.10 * responseImpact);
  wvx += tx * (vtAfter - vt);
  wvz += tz * (vtAfter - vt);

  car.vx = sn * wvx + cs * wvz;
  car.vy = cs * wvx - sn * wvz;
  car.speed = Math.hypot(car.vx, car.vy);

  /* 横摆冲量：HTML 坐标 yaw 正 = 向 +X（屏幕左）。lat>0 是右墙，
     所以 sign>0 时要正 yaw 把车头拉回左侧，方向为 +sign。 */
  var yawImpulse = sign * Math.min(0.55,
    (0.12 + 0.32 * responseImpact) * Math.min(1, normalSpeed / 5));

  var drift = Math.min(1, Math.abs(car.vy || 0) / 4);
  var frontBias = Math.max(0.25, Math.min(0.85,
    0.55 + 0.25 * Math.abs(ctrl.steer || 0) + 0.10 * drift));

  RX7RailHitInfo.impact = impact;
  RX7RailHitInfo.side = sign > 0 ? 'R' : 'L';
  RX7RailHitInfo.frontBias = frontBias;
  RX7RailHitInfo.yawImpulse = yawImpulse;
  RX7RailHitInfo.normalSpeed = normalSpeed;
  return impact;
}

function stepVehiclePhysics(dt, spd) {
  var AP = (typeof RX7Auto !== 'undefined') ? RX7Auto.get() : null;
  if (!AP) AP = RX7_AUTO_DEFAULTS;
  var TS = (typeof RX7Tires !== 'undefined') ? RX7Tires.scale() :
    { grip: 1, dragN: 0, vmaxScale: 1, pull: 0 };
  var st = {
    yawRate: yawRate,
    offTrack: offTrack,
    autoDrive: (typeof autoDrive !== 'undefined' && autoDrive),
    /* 车辆损毁：性能系数由 rx7PhysicsStep 从 st.dmg 读取，与 UE 同规格 */
    dmg: (typeof RX7Damage !== 'undefined') ? RX7Damage.damage : 0,
    /* 1.1.1R1 爆胎效果：与 UE 版同一组四个数 */
    tireGrip: TS.grip,
    tireDragN: TS.dragN,
    tireVmaxScale: TS.vmaxScale,
    tirePull: TS.pull
  };
  var C = { clamp: clamp, wrap: wrap, approach: approach };
  var wheelAng = rx7PhysicsStep(car, ctrl, st, dt, AP, C);
  yawRate = st.yawRate;

  var railHit = rx7CollideGuardRail();
  if (railHit > 0) {
    yawRate += RX7RailHitInfo.yawImpulse;
    /* 撞护栏扣耐久：impact 与 UE 版 ClampToGuardRail 同口径，冷却在 RX7Damage 内部 */
    if (typeof RX7Damage !== 'undefined') {
      RX7Damage.onHit(railHit, car.speed, RX7RailHitInfo.side, RX7RailHitInfo.frontBias);
    }
    if (typeof RX7Tires !== 'undefined') {
      RX7Tires.onHit(railHit, car.speed, RX7RailHitInfo.side, RX7RailHitInfo.frontBias);
    }
  }
  if (typeof RX7Tires !== 'undefined') RX7Tires.update(dt, car.speed, ctrl.steer);

  var slip = Math.max(Math.abs(car.vy || 0), Math.abs(yawRate * RX7_VEH.lr));
  var gripF = clamp(1 - slip / 5.5, 0, 1);
  var diff = wrap(car.yaw - car.moveYaw);
  spd = car.speed;
  return { speed: spd, a: car.ax, gripF: gripF, diff: diff,
           slip: slip, wheelAng: wheelAng, railHit: railHit,
           dmg: (typeof RX7Damage !== 'undefined') ? RX7Damage.damage : 0,
           tire: (typeof RX7Tires !== 'undefined') ? RX7Tires.integrity : null,
           blown: (typeof RX7Tires !== 'undefined') ? RX7Tires.blown : null };
}

/* 漂移量（供轮胎痕迹 / 音效使用） */
function vehicleSlip() {
  return Math.abs(car.vy || 0) + Math.abs(yawRate * RX7_VEH.lr);
}
