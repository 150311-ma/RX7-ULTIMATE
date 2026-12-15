/* ============================================================
 * RX7 ULTIMATE · 巡航控制 + 车辆动力学「纯函数核心」
 *
 * ★ 这是自学习模型的根基：游戏（tools/build.js 注入）与离线仿真器
 *   （tools/sim.js 用 vm 加载本文件）调用的是同一份源码，不存在两份
 *   实现漂移的风险。改这里 = 同时改了游戏和训练台。
 *
 * 约定：本文件内所有函数只依赖参数，不引用 IIFE 里的 car/ctrl/yawRate/
 * offTrack 等局部变量，也不依赖 DOM / THREE。工具函数通过 C 传入。
 *   C = { P, N, wrap, clamp, approach, projectTrack }
 *   st = { yawRate, offTrack, autoDrive }   —— 会被原地修改
 * ============================================================ */

var RX7_VEH = {
  mass: 1240, g: 9.81, lf: 1.30, lr: 1.32, hcg: 0.46, Iz: 1950,
  engine: 13200, brake: 9800, dragK: 0.42, roll: 150, maxSpeed: 78
};

function rx7TireForce(alpha, load, mu, clamp) {
  var B = 8.6, C = 1.42, cap = mu * load;
  return clamp(cap * Math.sin(C * Math.atan(B * alpha)), -cap, cap);
}

/* ------------------------------------------------------------
 * 自动巡航控制器
 * 前瞻用赛道切线（而非指向前瞻点）+ 累积转角上限 → 避免发卡弯选到对面
 * 速度用刹车距离模型反推 → 提前减速，不靠滑行
 * ESC 失稳只切油刹车，绝不夺转向权反打
 * 掉头保护仅在车头严重偏离切线时温和介入
 * ------------------------------------------------------------ */
function rx7AutoControl(car, ctrl, st, k, dt, AP, C) {
  var P = C.P, N = C.N, wrap = C.wrap, clamp = C.clamp;
  var proj0 = C.projectTrack(car.x, car.z, k);
  var spd0 = car.speed, lat0 = proj0.lat;

  var lookDist = clamp(AP.lookBase + spd0 * AP.lookScale, AP.lookMin, AP.lookMax);
  var ti = k, walked = 0, turned = 0;
  for (var w = 0; w < 60 && walked < lookDist && turned < AP.turnLimit; w++) {
    var na = ti % N, nb = (ti + 1) % N;
    var ta = Math.atan2(P[na].tx, P[na].tz), tb = Math.atan2(P[nb].tx, P[nb].tz);
    turned += Math.abs(wrap(tb - ta));
    walked += Math.hypot(P[nb].x - P[na].x, P[nb].z - P[na].z);
    ti++;
  }
  ti %= N;
  var tp = P[ti], tq = P[(ti + (AP.tanMix | 0)) % N];
  var want = Math.atan2(tp.tx + tq.tx, tp.tz + tq.tz);
  var headErr = wrap(want - car.yaw);

  /* v² = v弯² + 2·a·d，扫描前方所有弯道取最严约束。
     BRK 故意低估可用减速度，放大触发距离，避免只靠滑行减速。 */
  var VMAX = AP.VMAX, BRK = AP.BRK, allowed = VMAX, dist = 0;
  for (var q = 0; q < (AP.scanPoints | 0) && dist < AP.scanDist; q++) {
    var qa = (k + q) % N;
    if (q > 0) {
      var pa = P[(qa - 1 + N) % N], pb = P[qa];
      dist += Math.hypot(pb.x - pa.x, pb.z - pa.z);
    }
    var cornerV = P[qa].v * AP.cornerScale;
    var vHere = Math.sqrt(cornerV * cornerV + 2 * BRK * dist);
    if (vHere < allowed) allowed = vHere;
  }
  var target = Math.max(AP.targetMin, Math.min(VMAX, allowed));

  /* 静止时 moveYaw 噪声大，必须按速度门限跳过甩尾判定，否则起点原地停车 */
  var slip = 0, unstable = false;
  if (spd0 > AP.slipSpeedGate) {
    slip = wrap(car.yaw - car.moveYaw);
    unstable = Math.abs(slip) > AP.slipThreshold;
  }
  var targetBrk = spd0 > target + AP.brkHyst ? 1 : 0;
  var targetThr = spd0 < target - AP.thrHyst ? 1 : 0;
  if (unstable) { targetBrk = 1; targetThr = 0; }

  var sg = clamp(AP.sgNum / Math.max(spd0, 10), AP.sgMin, AP.sgMax);
  var kLat = clamp(AP.kLatBase + spd0 * AP.kLatScale, AP.kLatMin, AP.kLatMax);
  ctrl.steerTarget = clamp(-headErr * sg - lat0 * kLat, -1, 1);
  ctrl.thrTarget = targetThr;
  ctrl.brkTarget = targetBrk;
  ctrl.handbrake = 0;

  var tanYaw = Math.atan2(P[k].tx, P[k].tz), yawGap = wrap(tanYaw - car.yaw);
  if (Math.abs(yawGap) > AP.yawGapThreshold) {
    car.yaw += yawGap * Math.min(1, AP.yawGapGain * dt);
    st.yawRate *= AP.yawGapDamp;
  }
  return {
    lat: lat0, target: target, spd0: spd0, steerTarget: ctrl.steerTarget,
    allowed: allowed, unstable: unstable, slip: slip,
    sg: sg, look: lookDist, tpV: tp.v
  };
}

/* ------------------------------------------------------------
 * 车辆动力学：动态自行车模型 + Pacejka 简化轮胎 + 载荷转移
 * 巡航时启用侧滑自适应横摆阻尼，压住甩尾正反馈（系数来自自学习模型）
 * ------------------------------------------------------------ */
function rx7PhysicsStep(car, ctrl, st, dt, AP, C) {
  var clamp = C.clamp, wrap = C.wrap, approach = C.approach;
  var V = RX7_VEH, spd = car.speed;
  /* 动力、抓地、极速、跑偏永远保持满值，
     离线训练与游戏内手感使用同一条纯物理曲线，不再受碰撞状态污染。 */
  var _powerScale = 1;
  var _gripScale = 1;
  var _vmax = V.maxSpeed;

  /* ★ 转向手感分两套：手动要有方向盘的重量感/阻尼感，打入慢、回正柔；
     自动驾驶要跟手，用快速率。两者分开，避免调手动手感时影响自学习评分。
     用户反馈"太轻"→ 手动打入 0.95、回正 1.6+spd*0.02，方向盘明显更沉。
     不要退回老参数 1.25/5.0（打不动却自己弹回）。 */
  var sRate;
  if (st.autoDrive) {
    sRate = Math.abs(ctrl.steerTarget) > Math.abs(ctrl.steer)
      ? 2.2 : (2.8 + Math.min(1.5, spd * 0.032));
  } else {
    sRate = Math.abs(ctrl.steerTarget) > Math.abs(ctrl.steer)
      ? 0.95 : (1.6 + Math.min(1.0, spd * 0.02));
  }
  ctrl.steer = approach(ctrl.steer, ctrl.steerTarget, sRate, dt);
  ctrl.thr = approach(ctrl.thr, ctrl.thrTarget, ctrl.thrTarget > ctrl.thr ? 3.2 : 5.5, dt);
  ctrl.brk = approach(ctrl.brk, ctrl.brkTarget, ctrl.brkTarget > ctrl.brk ? 6.0 : 8.0, dt);
  var maxWheel = 0.38 / (1 + spd * 0.022);
  var wheelAng = -ctrl.steer * maxWheel;

  if (car.vx === undefined) { car.vx = spd; car.vy = 0; car.ax = 0; car.ay = 0; }
  var vx = Math.max(0, car.vx), vy = car.vy || 0;
  var sub = dt > 0.03 ? 2 : 1, h = dt / sub;
  var adb = AP.yawDampBase, ath = AP.slipDampThreshold;
  var adg = AP.yawDampGain, alim = AP.yawRateLimit;

  for (var it = 0; it < sub; it++) {
    var m = V.mass, g = V.g, lf = V.lf, lr = V.lr;
    var baseMu = st.offTrack ? 0.52 : (ctrl.handbrake ? 0.88 : 1.12);
    var totalN = m * g + V.dragK * 0.28 * vx * vx;
    var Wf = totalN * lr / (lf + lr), Wr = totalN * lf / (lf + lr);
    var dWlong = clamp(m * car.ax * V.hcg / (lf + lr), -0.42 * m * g, 0.42 * m * g);
    Wf = clamp(Wf - dWlong, 700, m * g * 1.6);
    Wr = clamp(Wr + dWlong, 700, m * g * 1.6);
    var latLoad = clamp(Math.abs(car.ay) / g, 0, 1.25);
    var mu = baseMu * (1 - 0.09 * latLoad) * _gripScale;
    if (ctrl.handbrake) mu *= 0.66;

    var safeV = Math.max(vx, 2.4);
    /* 侧偏角符号反了会变成正反馈：越转越猛直到打转 */
    var alphaF = wheelAng - Math.atan2(vy + lf * st.yawRate, safeV);
    var alphaR = -Math.atan2(vy - lr * st.yawRate, safeV);
    var FyF = rx7TireForce(alphaF, Wf, mu, clamp);
    var FyR = rx7TireForce(alphaR, Wr, mu * (ctrl.handbrake ? 0.55 : 1), clamp);

    var FxF = ctrl.thr * V.engine * _powerScale * (1 - Math.pow(clamp(vx / _vmax, 0, 1), 1.7));
    var FxR = vx > 0.3 ? -ctrl.brk * V.brake : 0;
    if (ctrl.handbrake) FxR -= 2400;
    var cornerDrag = Math.min(2600, Math.abs(st.yawRate) * vx * 62);
    var Fx = FxF + FxR - V.dragK * vx * vx - V.roll - cornerDrag - (st.offTrack ? 1800 : 0);

    var ax = Fx / m + vy * st.yawRate;
    var ay = (FyF + FyR) / m - vx * st.yawRate;
    vx = clamp(vx + ax * h, 0, _vmax);
    vy += ay * h;
    car.ax = ax; car.ay = ay;

    st.yawRate += (lf * FyF - lr * FyR) / V.Iz * h;
    var slipMag = Math.abs(wrap(car.yaw - car.moveYaw));
    if (st.autoDrive) {
      var yawDamp = slipMag > ath ? adb + (slipMag - ath) * adg : adb;
      st.yawRate -= st.yawRate * yawDamp * h;
      st.yawRate = clamp(st.yawRate, -alim, alim);
    } else {
      /* ★ 手动驾驶必须保留稳定辅助。此前只有自动驾驶走阻尼，手动时
         侧滑角一出现就正反馈放大：横摆率瞬间顶满 ±2.9 rad/s、侧滑 90°，
         车变成陀螺 —— 这是"手感像老车/打转"的根因。
         手动阻尼更轻，保留可控甩尾，但随侧滑增大迅速增强，杜绝失控打转。 */
      var handDamp = 1.8 + slipMag * 7.5 + Math.abs(st.yawRate) * 0.5;
      st.yawRate -= st.yawRate * handDamp * h;
    }
    st.yawRate = clamp(st.yawRate, st.autoDrive ? -2.9 : -1.75, st.autoDrive ? 2.9 : 1.75);
  }
  car.yaw += st.yawRate * dt;
  car.vx = vx; car.vy = vy;
  var wvx = Math.sin(car.yaw) * vx + Math.cos(car.yaw) * vy;
  var wvz = Math.cos(car.yaw) * vx - Math.sin(car.yaw) * vy;
  var s = Math.hypot(wvx, wvz);
  car.moveYaw = Math.atan2(wvx, wvz);
  car.x += wvx * dt;
  car.z += wvz * dt;
  car.speed = s;
  return wheelAng;
}

/* ============================================================
 * 仿真评估核心 —— exe 内置后台自学习器与 Node 训练台共用
 *
 * ★ 可步进设计：rx7SimCreate / rx7SimAdvance / rx7SimResult 把一次试跑
 *   拆成任意多的小片段。浏览器里按「每帧时间预算」推进，绝不卡住渲染；
 *   Node 训练台则一次性跑完。两者调用的是同一份控制/物理/评分源码。
 *
 * ★ 本段只依赖 Math 与基础语法（不碰 DOM/THREE/vm），因此在 Worker、
 *   主线程、Node vm context 三种环境里都能直接加载。
 * ============================================================ */

var RX7_SCENARIOS = [
  { name: '起点起步',   idx: 0,    speed: 0,  seconds: 70, weight: 1.0 },
  { name: 'idx160 高速', idx: 160, speed: 28, seconds: 12, weight: 0.8 },
  { name: 'idx320 高速', idx: 320, speed: 28, seconds: 12, weight: 0.8 },
  { name: 'idx480 高速', idx: 480, speed: 28, seconds: 12, weight: 1.1 },
  { name: 'idx640 高速', idx: 640, speed: 28, seconds: 12, weight: 0.8 },
  { name: 'idx720 高速', idx: 720, speed: 28, seconds: 12, weight: 1.0 },
  { name: 'idx880 发卡', idx: 880, speed: 28, seconds: 14, weight: 1.5 },
  { name: 'idx980 急弯', idx: 980, speed: 26, seconds: 14, weight: 1.5 },
  { name: 'idx1100 高速', idx: 1100, speed: 30, seconds: 12, weight: 1.0 },
  { name: 'idx1280 高速', idx: 1280, speed: 28, seconds: 14, weight: 1.3 },
  { name: 'idx140 低速', idx: 140, speed: 12, seconds: 10, weight: 0.5 }
];

function rx7Wrap(a) { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; }
function rx7Clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
function rx7Approach(cur, target, rate, dt) {
  var d = target - cur, step = rate * dt;
  return Math.abs(d) <= step ? target : cur + (d > 0 ? step : -step);
}
function rx7ProjectTrack(x, z, k, P, N) {
  var bestD = 1e18, bestLat = 0, bestK = k, bestT = 0;
  for (var d = -2; d <= 1; d++) {
    var a = (k + d + N) % N, b = (a + 1) % N, pa = P[a], pb = P[b];
    var dx = pb.x - pa.x, dz = pb.z - pa.z, seg2 = dx * dx + dz * dz;
    if (seg2 < 1e-6) continue;
    var seg = Math.sqrt(seg2), t = rx7Clamp(((x - pa.x) * dx + (z - pa.z) * dz) / seg2, 0, 1);
    var px = pa.x + dx * t, pz = pa.z + dz * t, ex = x - px, ez = z - pz, dd = ex * ex + ez * ez;
    if (dd < bestD) {
      bestD = dd;
      bestLat = (x - px) * (-dz / seg) + (z - pz) * (dx / seg);
      bestK = a; bestT = t;
    }
  }
  return { lat: bestLat, k: bestK, t: bestT };
}
function rx7FindNearest(x, z, guess, P, N) {
  var best = guess, bd = 1e18;
  for (var d = -55; d <= 90; d++) {
    var k = (guess + d + N * 2) % N, dx = P[k].x - x, dz = P[k].z - z, dd = dx * dx + dz * dz;
    if (dd < bd) { bd = dd; best = k; }
  }
  if (bd > 200000) {
    for (var j = 0; j < N; j++) {
      var ax = P[j].x - x, az = P[j].z - z, ad = ax * ax + az * az;
      if (ad < bd) { bd = ad; best = j; }
    }
  }
  return best;
}
/* 构造仿真上下文：C 同时满足 rx7AutoControl / rx7PhysicsStep 的调用约定 */
function rx7MakeSimContext(P, N) {
  return {
    P: P, N: N, wrap: rx7Wrap, clamp: rx7Clamp, approach: rx7Approach,
    projectTrack: function (x, z, k) { return rx7ProjectTrack(x, z, k, P, N); },
    findNearest: function (x, z, g) { return rx7FindNearest(x, z, g, P, N); }
  };
}

function rx7SimCreate(AP, opt, C) {
  opt = opt || {};
  var idx = ((opt.idx || 0) % C.N + C.N) % C.N, p0 = C.P[idx];
  var yaw0 = Math.atan2(p0.tx, p0.tz), dt = opt.dt || 1 / 60;
  return {
    AP: AP, C: C, dt: dt,
    car: { x: p0.x, z: p0.z, yaw: yaw0, moveYaw: yaw0, speed: opt.speed || 0,
      lastIdx: idx, vx: opt.speed || 0, vy: 0, ax: 0, ay: 0 },
    ctrl: { steerTarget: 0, steer: 0, thrTarget: 0, thr: 0, brkTarget: 0, brk: 0, handbrake: 0 },
    st: { yawRate: 0, offTrack: false, autoDrive: true },
    total: Math.floor((opt.seconds || 60) / dt), i: 0,
    reward: 0, maxLat: 0, offFrames: 0, speedSum: 0, steps: 0,
    earlyExit: false, trace: [],
    traceEvery: opt.trace ? Math.max(1, Math.round(0.2 / dt)) : 0
  };
}

/* 推进最多 budgetSteps 个物理步；返回该工况是否已结束 */
function rx7SimAdvance(s, budgetSteps) {
  var C = s.C, n = Math.min(budgetSteps, s.total - s.i), done = false;
  for (var q = 0; q < n; q++) {
    var k = s.car.lastIdx;
    rx7AutoControl(s.car, s.ctrl, s.st, k, s.dt, s.AP, C);
    rx7PhysicsStep(s.car, s.ctrl, s.st, s.dt, s.AP, C);
    s.car.lastIdx = C.findNearest(s.car.x, s.car.z, k);
    var lat = C.projectTrack(s.car.x, s.car.z, s.car.lastIdx).lat;
    s.st.offTrack = Math.abs(lat) > 6.6;
    /* 固定权重：不读 AP.w*，否则模型会靠调高自己的奖励作弊 */
    var latN = Math.abs(lat) / 6.6;
    s.reward += (0.55 * Math.min(s.car.speed / 30, 1.2)
      - 1.0 * Math.min(latN * latN, 2.56)
      - 3.0 * (s.st.offTrack ? 1 : 0)
      - 0.06 * Math.abs(s.ctrl.steerTarget)) * s.dt;
    s.speedSum += s.car.speed; s.i++; s.steps++;
    if (Math.abs(lat) > s.maxLat) s.maxLat = Math.abs(lat);
    if (s.st.offTrack) s.offFrames++;
    if (s.traceEvery && s.i % s.traceEvery === 0)
      s.trace.push([+s.car.x.toFixed(1), +s.car.z.toFixed(1), +lat.toFixed(2)]);
    /* 严重出界：提前终止并重罚，别把算力浪费在飞出去的轨迹上 */
    if (Math.abs(lat) > 35) { s.reward -= 40; s.earlyExit = true; done = true; break; }
  }
  if (s.i >= s.total) done = true;
  return done;
}
function rx7SimResult(s) {
  return { score: s.reward / (s.steps * s.dt + 1e-9), total: s.reward,
    maxLat: +s.maxLat.toFixed(2), offFrames: s.offFrames, offRatio: s.offFrames / s.steps,
    avgSpeed: +(s.speedSum / s.steps).toFixed(2), steps: s.steps,
    earlyExit: s.earlyExit, trace: s.trace };
}
function rx7RunEpisode(AP, opt, C) {
  var s = rx7SimCreate(AP, opt, C);
  rx7SimAdvance(s, s.total + 1);
  return rx7SimResult(s);
}

/* 适应度聚合：速度与贴中线给正分，脱轨/大偏差/提前终止重罚 */
function rx7Aggregate(rows) {
  var fitness = 0, penalty = 0, totalOff = 0, worstLat = 0;
  for (var i = 0; i < rows.length; i++) {
    var r = rows[i], sc = RX7_SCENARIOS[i];
    fitness += sc.weight * r.score;
    penalty += 60 * Math.max(0, r.offRatio - 0.04);
    penalty += 8 * Math.max(0, r.maxLat - 8);
    if (r.earlyExit) penalty += 25;
    totalOff += r.offRatio;
    if (r.maxLat > worstLat) worstLat = r.maxLat;
  }
  return { fitness: +(fitness - penalty).toFixed(4), raw: +fitness.toFixed(4),
    penalty: +penalty.toFixed(3), offSum: +totalOff.toFixed(3),
    worstLat: +worstLat.toFixed(2), rows: rows };
}
function rx7Evaluate(AP, detail, C) {
  var rows = [], i, r;
  for (i = 0; i < RX7_SCENARIOS.length; i++) {
    r = rx7RunEpisode(AP, RX7_SCENARIOS[i], C);
    rows.push({ name: RX7_SCENARIOS[i].name, score: +r.score.toFixed(3),
      maxLat: r.maxLat, offRatio: +r.offRatio.toFixed(3),
      avgSpeed: r.avgSpeed, earlyExit: r.earlyExit });
  }
  var a = rx7Aggregate(rows);
  return detail ? a : a.fitness;
}
