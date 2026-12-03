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

  reset: function () {
    this.health = 100;
    this.damage = 0;
    this.cooldown = 0;
    this.shake = 0;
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

  /* 由 physics.js 在护栏碰撞后调用；impact 是 0..1 的撞击强度 */
  onHit: function (impact, speedMs) {
    if (!(impact > 0) || this.cooldown > 0) return 0;
    var v = Math.max(0, Number(speedMs) || 0);
    var raw = Math.min(1, impact) * (0.35 + Math.min(1, v / 45)) * 6;
    this.health = Math.max(0, this.health - raw);
    this.damage = 100 - this.health;
    this.cooldown = 0.45;
    this.shake = Math.min(1, Math.max(this.shake, raw / 6));
    this._paint();
    this._hud();
    try {
      if (typeof toast === 'function') toast('车辆受损 ' + raw.toFixed(0) + '% · 耐久 ' + Math.round(this.health) + '%');
    } catch (e) {}
    return raw;
  },

  update: function (dt) {
    if (this.cooldown > 0) this.cooldown -= dt;
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 1.4);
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
