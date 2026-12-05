/* ============================================================
 * RX7 ULTIMATE - 车辆损毁系统
 *
 * ★ 双版同步规格（UE 的 RX7AutoPilot.cpp 必须逐条一致）：
 *   耐久 Health 100 → 0；Damage = 100 - Health（HUD 显示损伤百分比）
 *   撞击强度 impact = min(1, excess / 1.2 + 0.25)   ← excess 单位：米
 *   单次伤害 = impact * (0.35 + min(1, speedMs / 45)) * 6
 *   冷却 0.45s：连续蹭墙不会每帧扣血，但每次独立撞击照常扣
 *   性能衰减：power = 1 - 0.30*d，grip = 1 - 0.15*d，vmax = 1 - 0.20*d
 *             d = Damage / 100
 *   R 键回赛道 / 修复按钮：耐久回满
 *
 * 本模块只依赖基础语法，不碰 DOM / THREE；DOM 绑定在 init() 里做。
 * ============================================================ */
var RX7Damage = {
  health: 100,
  damage: 0,
  cooldown: 0,
  shake: 0,
  /* 部件位掩码：1=前保险杠 2=后保险杠 4=左前翼子板 8=右前翼子板
     16=左后翼子板 32=右后翼子板。与 UE 版 CarDamageParts 同源。 */
  parts: 0,
  _fbTimer: 0,

  reset: function () {
    this.health = 100;
    this.damage = 0;
    this.cooldown = 0;
    this.shake = 0;
    this.parts = 0;
    this._fbTimer = 0;
    this._paint();
    this._hud();
  },

  repair: function () {
    this.reset();
    /* ★ 1.1.1R1：修复车辆时四条胎一起回满，避免只剩车损清零却继续跑偏。 */
    if (typeof RX7Tires !== 'undefined') RX7Tires.repair();
    try {
      if (typeof toast === 'function') toast('车辆已修复 · 耐久 100% · 四胎 100%');
    } catch (e) {}
    return this.health;
  },

  /* 撞击部位推导：正面吃伤多→保险杠+当侧前翼子板；尾部吃伤多→后保险杠+后翼子板；
     侧向剐蹭只记当侧翼子板。UE 的 ApplyDamage 必须用同一张表。 */
  _partBits: function (side, frontBias) {
    var fb = Math.max(0.25, Math.min(0.85, Number(frontBias) || 0.6));
    var left = (side === 'L');
    var bits = 0;
    if (fb >= 0.65) {
      bits |= 1;
      bits |= (left ? 4 : 8);
    } else if (fb <= 0.40) {
      bits |= 2;
      bits |= (left ? 16 : 32);
    } else {
      bits |= (left ? 4 : 8);
    }
    return bits;
  },

  /* 由 physics.js 在护栏碰撞后调用；impact 是 0..1 的撞击强度 */
  onHit: function (impact, speedMs, side, frontBias) {
    if (!(impact > 0) || this.cooldown > 0) return 0;
    var v = Math.max(0, Number(speedMs) || 0);
    var raw = Math.min(1, impact) * (0.35 + Math.min(1, v / 45)) * 6;
    this.health = Math.max(0, this.health - raw);
    this.damage = 100 - this.health;
    this.cooldown = 0.45;
    this.shake = Math.min(1, Math.max(this.shake, raw / 6));
    if (side !== undefined && side !== null) {
      this.parts |= this._partBits(side, frontBias);
    }
    this._paint();
    this._hud();
    try {
      if (typeof toast === 'function') {
        var label = (typeof RX7Feedback !== 'undefined')
          ? RX7Feedback.partText(this.parts, this.damage)
          : ('车身受损 ' + raw.toFixed(0) + '%');
        toast(label + ' · 耐久 ' + Math.round(this.health) + '%');
      }
    } catch (e) {}
    return raw;
  },

  update: function (dt) {
    if (this.cooldown > 0) this.cooldown -= dt;
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 1.4);
    this._fbTimer -= dt;
    if (this._fbTimer <= 0) {
      this._fbTimer = 0.2;
      this._hud();
    }
    this._paint();
  },

  /* 性能系数：auto-core.js 从 st.dmg 读取 Damage 后独立计算，口径必须与这里一致 */
  scale: function () {
    var d = this.damage / 100;
    return { power: 1 - 0.30 * d, grip: 1 - 0.15 * d, vmax: 1 - 0.20 * d };
  },

  /* HUD 耐久条：HTML 与 UE UI 用同一组 DOM id */
  _hud: function () {
    try {
      var fill = document.getElementById('dmgFill');
      if (fill) fill.style.width = Math.min(100, this.damage) + '%';
      var num = document.getElementById('dmgNum');
      if (num) num.textContent = Math.round(this.damage) + '%';
      var wrap = document.getElementById('dmgWrap');
      if (wrap) wrap.classList.toggle('warn', this.damage >= 50);
      if (typeof RX7Feedback === 'undefined') return;
      var t = (typeof RX7Tires !== 'undefined') ? RX7Tires : null;
      var tb = 0;
      var vals = { FL: 100, FR: 100, RL: 100, RR: 100 };
      if (t) {
        tb = (t.blown.FL ? 1 : 0) | (t.blown.FR ? 2 : 0) |
             (t.blown.RL ? 4 : 0) | (t.blown.RR ? 8 : 0);
        vals = { FL: t.integrity.FL, FR: t.integrity.FR, RL: t.integrity.RL, RR: t.integrity.RR };
      }
      var part = document.getElementById('dmgPart');
      if (part) part.textContent = RX7Feedback.partText(this.parts, this.damage);
      var tm = document.getElementById('tireMsg');
      if (tm) tm.textContent = RX7Feedback.tireText(tb, vals);
      var hd = document.getElementById('handling');
      if (hd) hd.textContent = RX7Feedback.handlingText(this.damage, tb, vals);
    } catch (e) {}
  },

  /* 车漆随损伤变暗；paintMat 在换车型时会被 clearCar() 重建，所以每帧重试 */
  _paint: function () {
    try {
      if (typeof paintMat === 'undefined' || !paintMat) return;
      var m = Array.isArray(paintMat) ? paintMat[0] : paintMat;
      if (!m || !m.color) return;
      var d = this.damage / 100;
      m.color.setRGB(1 - 0.42 * d, 1 - 0.50 * d, 1 - 0.55 * d);
    } catch (e) {}
  },

  init: function () {
    if (this._bound) return;
    this._bound = true;
    var b = document.getElementById('bRepair');
    if (b) {
      b.onclick = function () { RX7Damage.repair(); };
    }
    this._paint();
    this._hud();
  }
};
