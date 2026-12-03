/* ============================================================
 * RX7 ULTIMATE - 随机地形
 * 用带种子的相位/频率扰动替换固定正弦地形；
 * 同一 seed 可复现，换 seed 即换一片山地。
 * 构建脚本会把 heightAt 的函数体替换为 rx7HeightAt。
 * ============================================================ */

function rx7Hash(n) {
  var x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

function rx7HeightAt(x, z) {
  var s = RX7_CFG.seed || 1337;
  var f1 = 0.0010 + rx7Hash(s + 1) * 0.0007;
  var g1 = 0.0007 + rx7Hash(s + 2) * 0.0007;
  var p1 = rx7Hash(s + 3) * 6.283185;
  var f2 = 0.0027 + rx7Hash(s + 4) * 0.0009;
  var g2 = 0.0021 + rx7Hash(s + 5) * 0.0009;
  var p2 = rx7Hash(s + 6) * 6.283185;
  var f3 = 0.0064 + rx7Hash(s + 7) * 0.0015;
  var g3 = 0.0048 + rx7Hash(s + 8) * 0.0015;
  var p3 = rx7Hash(s + 9) * 6.283185;
  var f4 = 0.0145 + rx7Hash(s + 10) * 0.0030;
  var g4 = 0.0118 + rx7Hash(s + 11) * 0.0030;
  var p4 = rx7Hash(s + 12) * 6.283185;
  return 1.15 * (
    26 * Math.sin(x * f1 + z * g1 + p1) +
    14 * Math.sin(x * f2 - z * g2 + p2) +
     7 * Math.sin(x * f3 + z * g3 + p3) +
     3 * Math.sin(x * f4 - z * g4 + p4)
  );
}

/* 让森林 / 植被分布也跟着种子走 */
rnd = function rx7SeededRnd(seed) {
  var x = Math.sin((seed + (RX7_CFG.seed || 1337) * 0.013) * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
