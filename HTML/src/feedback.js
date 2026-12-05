/* ============================================================
 * RX7 ULTIMATE - 车损 / 爆胎 / 操控中文反馈（HTML 与 UE CEF 共用）
 *
 * 只把数值转成中文提示，不产生物理效果。
 * 双版同步：build.js 会注入本文件；tools/生成UI层.py 也会原样注入 UE CEF。
 * ============================================================ */
var RX7Feedback = (function () {
  var PARTS = [
    { bit: 1, name: '前保险杠' },
    { bit: 2, name: '后保险杠' },
    { bit: 4, name: '左前翼子板' },
    { bit: 8, name: '右前翼子板' },
    { bit: 16, name: '左后翼子板' },
    { bit: 32, name: '右后翼子板' }
  ];
  var TIRE_NAMES = { FL: '左前', FR: '右前', RL: '左后', RR: '右后' };
  var TIRE_ORDER = ['FL', 'FR', 'RL', 'RR'];
  var TIRE_BITS = { FL: 1, FR: 2, RL: 4, RR: 8 };

  function clamp(v, a, b) {
    v = Number(v) || 0;
    return v < a ? a : (v > b ? b : v);
  }

  function partText(dp, dmg) {
    var bits = Number(dp) || 0;
    var d = clamp(dmg, 0, 100);
    if (!bits) return d > 0 ? '车身受损' : '车身完好';
    var severe = d >= 65 ? '脱落' : (d >= 30 ? '开裂变形' : '轻微凹陷');
    var names = [];
    for (var i = 0; i < PARTS.length && names.length < 2; i++) {
      if (bits & PARTS[i].bit) names.push(PARTS[i].name + severe);
    }
    return names.join(' · ');
  }

  function blownNames(tb) {
    var bits = Number(tb) || 0;
    var out = [];
    for (var i = 0; i < TIRE_ORDER.length; i++) {
      var k = TIRE_ORDER[i];
      if (bits & TIRE_BITS[k]) out.push(TIRE_NAMES[k]);
    }
    return out;
  }

  function tireText(tb, integrity) {
    var names = blownNames(tb);
    if (names.length) {
      var dir = names.join('、');
      var pull = '';
      var left = (Number(tb) & 5) ? 1 : 0;
      var right = (Number(tb) & 10) ? 1 : 0;
      if (left > right) pull = ' · 向左跑偏';
      else if (right > left) pull = ' · 向右跑偏';
      return '爆胎：' + dir + '胎失压 · 制动距离变长' + pull;
    }
    var weakest = '';
    var minV = 101;
    for (var i = 0; i < TIRE_ORDER.length; i++) {
      var k = TIRE_ORDER[i];
      var v = clamp(integrity && integrity[k], 0, 100);
      if (v < minV) { minV = v; weakest = TIRE_NAMES[k]; }
    }
    if (minV < 35) return '轮胎磨损：' + weakest + ' ' + Math.round(minV) + '% · 抓地下降';
    return '四胎正常 · 抓地良好';
  }

  function handlingText(dmg, tb, integrity) {
    var d = clamp(dmg, 0, 100) / 100;
    var bits = Number(tb) || 0;
    var blown = 0, left = 0, right = 0, worn = 0;
    for (var i = 0; i < TIRE_ORDER.length; i++) {
      var k = TIRE_ORDER[i];
      var v = clamp(integrity && integrity[k], 0, 100);
      worn += 100 - v;
      if (bits & TIRE_BITS[k]) {
        blown++;
        if (k === 'FL' || k === 'RL') left++; else right++;
      }
    }
    var gripLoss = clamp(15 * d + 18 * blown + 8 * (worn / 400), 0, 65);
    var powerLoss = Math.round(30 * d);
    var vmaxLoss = Math.round(20 * d + 6 * blown);
    var brakeAdd = Math.round((1 / (1 - gripLoss / 100) - 1) * 100);
    var out = [];
    if (powerLoss >= 2) out.push('动力 -' + powerLoss + '%');
    if (gripLoss >= 2) out.push('抓地 -' + Math.round(gripLoss) + '%');
    if (brakeAdd >= 3) out.push('制动距离 +' + brakeAdd + '%');
    if (vmaxLoss >= 2) out.push('极速 -' + vmaxLoss + '%');
    if (left > right) out.push('向左跑偏');
    else if (right > left) out.push('向右跑偏');
    else if (blown > 0) out.push('四轮阻力增大');
    return out.length ? out.join(' · ') : '一切正常';
  }

  return {
    partText: partText,
    tireText: tireText,
    handlingText: handlingText,
    blownNames: blownNames,
    tireNames: TIRE_NAMES,
    tireOrder: TIRE_ORDER
  };
})();
