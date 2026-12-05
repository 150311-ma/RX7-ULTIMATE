/* ============================================================
 * RX7 ULTIMATE - 1.1.1R1 四轮胎压 / 爆胎系统
 *
 * ★ 双版同步规格（UE 的 RX7AutoPilot.h/.cpp 必须逐条一致）：
 *   四条轮胎 FL/FR/RL/RR 独立 integrity 100→0；integrity<=0 即 blown。
 *   撞击时只有靠护栏一侧的两条胎受损，前后分配 by frontBias：
 *     wear = min(1,impact) * (0.35 + min(1, speedMs/30)) * 90
 *     前轮权重 frontBias，后轮权重 1-frontBias。
 *   效果：每条爆胎 grip -18%、滚阻 +920N、vmax -6%；
 *         左右爆胎数量差产生 0.10 rad/s 跑偏（HTML 向爆胎侧）。
 *   视觉：爆胎轮毂 Pivot 压扁到 0.66，轻微磨耗按胎压线性压扁。
 *   碰撞回复：法向恢复系数 0.22 + 0.18*responseImpact，反弹上限 4.5m/s；
 *             切向速度 * (1 - 0.10*impact)；横摆冲量向赛道内侧。
 *   R / 修复按钮：车损与四条胎同时回满。
 *
 * 本模块只依赖基础语法；DOM / THREE 访问都在 init() / _visual() 内做保护。
 * ============================================================ */
var RX7Tires = {
  ORDER: ['FL', 'FR', 'RL', 'RR'],
  integrity: { FL: 100, FR: 100, RL: 100, RR: 100 },
  blown: { FL: false, FR: false, RL: false, RR: false },

  /* 供物理核心读取的当前效果 */
  grip: 1,
  dragN: 0,
  vmaxScale: 1,
  pull: 0,
  _fbTimer: 0,

  reset: function () {
    for (var i = 0; i < this.ORDER.length; i++) {
      var k = this.ORDER[i];
      this.integrity[k] = 100;
      this.blown[k] = false;
    }
    this.grip = 1;
    this.dragN = 0;
    this.vmaxScale = 1;
    this.pull = 0;
    this._visual();
    this._hud();
  },

  repair: function () {
    this.reset();
    return true;
  },

  /* 由 physics.js 在护栏撞击后调用。
   * side: 'L'/'R'（HTML 世界 +X 是屏幕左，lat>0 对应右侧护栏）
   * frontBias: 0.25..0.85，转向越朝墙、前轮吃伤越多。 */
  onHit: function (impact, speedMs, side, frontBias) {
    if (!(impact > 0)) return 0;
    var v = Math.max(0, Number(speedMs) || 0);
    var fb = Math.max(0.25, Math.min(0.85, Number(frontBias) || 0.6));
    var wear = Math.min(1, impact) * (0.35 + Math.min(1, v / 30)) * 90;
    var pair = (side === 'L') ? ['FL', 'RL'] : ['FR', 'RR'];
    var changed = 0;
    for (var i = 0; i < pair.length; i++) {
      var k = pair[i];
      if (this.blown[k]) continue;
      var bias = (k.charAt(0) === 'F') ? fb : (1 - fb);
      var before = this.integrity[k];
      this.integrity[k] = Math.max(0, before - wear * bias);
      changed += before - this.integrity[k];
      if (this.integrity[k] <= 0) {
        this.blown[k] = true;
        try {
          if (typeof toast === 'function') {
            var name = (typeof RX7Feedback !== 'undefined' && RX7Feedback.tireNames[k])
              ? RX7Feedback.tireNames[k] : k;
            toast(name + '胎爆胎！抓地 -18% · 制动距离变长 · 极速 -6%');
          }
        } catch (e) {}
      }
    }
    if (changed > 0) {
      this._visual();
      this._hud();
    }
    return changed;
  },

  /* 每帧推进：刷新物理系数与视觉；steer 目前只留给将来做胎温扩展。 */
  update: function (dt, speedMs, steer) {
    var blownCount = 0, left = 0, right = 0, worn = 0;
    for (var i = 0; i < this.ORDER.length; i++) {
      var k = this.ORDER[i];
      worn += 100 - this.integrity[k];
      if (!this.blown[k]) continue;
      blownCount++;
      if (k.charAt(0) === 'L') left++; else right++;
    }
    /* HTML 坐标：yaw 正 = 向 +X（屏幕左），右胎爆胎应向屏幕右跑偏 => 负 yaw。 */
    this.pull = (left - right) * 0.10;
    this.grip = Math.max(0.35, 1 - 0.18 * blownCount - 0.08 * (worn / 400));
    this.dragN = 920 * blownCount;
    this.vmaxScale = Math.max(0.6, 1 - 0.06 * blownCount);
    this._visual();
    this._fbTimer -= dt;
    if (this._fbTimer <= 0) {
      this._fbTimer = 0.2;
      this._hud();
      if (typeof RX7Damage !== 'undefined' && RX7Damage._hud) RX7Damage._hud();
    }
  },

  /* 给 auto-core.js 用的纯数值出口 */
  scale: function () {
    return {
      grip: this.grip,
      dragN: this.dragN,
      vmaxScale: this.vmaxScale,
      pull: this.pull
    };
  },

  /* 爆胎压扁 + 轻微磨耗压扁；wheelGroups 由 rx7_source.html::assembleWheels 填充。 */
  _visual: function () {
    try {
      if (typeof wheelGroups === 'undefined' || !wheelGroups) return;
      for (var i = 0; i < this.ORDER.length; i++) {
        var k = this.ORDER[i];
        var rec = wheelGroups[k];
        if (!rec || !rec.pivot) continue;
        var w = Math.max(0, Math.min(100, this.integrity[k])) / 100;
        var flat = this.blown[k] ? 0.66 : (1 - 0.06 * (1 - w));
        rec.pivot.scale.set(this.blown[k] ? 1.08 : 1, flat, flat);
      }
    } catch (e) {}
  },

  _hud: function () {
    try {
      for (var i = 0; i < this.ORDER.length; i++) {
        var k = this.ORDER[i];
        var el = document.getElementById('t' + k);
        if (!el) continue;
        var v = Math.round(this.integrity[k]);
        var name = (typeof RX7Feedback !== 'undefined' && RX7Feedback.tireNames[k])
          ? RX7Feedback.tireNames[k] : k;
        el.textContent = this.blown[k] ? (name + '爆') : (name + ' ' + v + '%');
        el.title = name + '轮胎完整度 ' + v + '%' + (this.blown[k] ? '（已爆胎）' : '');
        el.className = 'tp' + (this.blown[k] ? ' blown' : (v < 35 ? ' warn' : ''));
      }
    } catch (e) {}
  },

  init: function () {
    if (this._bound) return;
    this._bound = true;
    this._visual();
    this._hud();
  }
};
