/*
 * SK·LAB 数值模型单元测试
 * 运行：node tests/model.test.cjs
 */
'use strict';

const assert = require('assert');
const Model = require('../assets/js/model.js');

let passed = 0;
function check(name, fn) {
  try {
    fn();
    passed += 1;
    console.log('  ok  ' + name);
  } catch (err) {
    console.error('FAIL  ' + name + ' -> ' + err.message);
    process.exitCode = 1;
  }
}
function close(actual, expected, tol, label) {
  const diff = Math.abs(actual - expected);
  assert.ok(diff <= tol, (label || 'value') + ': expected ' + expected + ', got ' + actual + ' (diff ' + diff + ')');
}
function make(K, R, C, A) {
  R = R || 10000;
  C = C || 10e-9;
  A = A === undefined ? 1 : A;
  const f0 = 1 / (2 * Math.PI * R * C);
  return { calc: Model.compute(R, C, K, f0, A), f0: f0 };
}

console.log('SK·LAB model tests');

// 1. 默认参数
check('default f0 = 1.5915 kHz (R=10k, C=10n)', () => {
  const { calc, f0 } = make(1.586);
  close(f0, 1591.5494309189535, 1e-9, 'f0');
  close(calc.design.q, 1 / (3 - 1.586), 1e-12, 'Q');
  close(calc.gainDb, 0.9970754704140894, 1e-10, 'gain at f0');
  close(calc.phaseDeg, -90, 1e-9, 'phase at f0');
  close(calc.outVpp, 2.2432814710042437, 1e-9, 'output Vpp');
  close(calc.relativeDb, -3.00898818921761, 1e-9, 'relative dB');
});

// 2. 巴特沃斯：K = 3 - sqrt(2) 时 f-3dB = f0，Q = 1/sqrt(2)
check('Butterworth K = 3 - sqrt(2): f-3dB = f0, Q = 1/sqrt(2)', () => {
  const K = 3 - Math.SQRT2;
  const d = Model.design(10000, 10e-9, K);
  close(d.q, 1 / Math.SQRT2, 1e-12, 'Q');
  close(d.f3, d.f0, 1e-9, 'f-3dB');
});

// 3. K = 1 临界阻尼
check('K = 1: Q = 0.5 and f-3dB = 0.6436 f0', () => {
  const d = Model.design(10000, 10e-9, 1);
  close(d.q, 0.5, 1e-12, 'Q');
  close(d.f3 / d.f0, Math.sqrt(Math.SQRT2 - 1), 1e-12, 'f-3dB ratio');
  const r = Model.responseAt(d, d.f0, 1);
  close(r.gainDb, -6.020599913279624, 1e-9, 'gain at f0');
  close(r.outVpp, 1, 1e-12, 'output Vpp');
  assert.strictEqual(d.peaking, false);
});

// 4. K = 2.5 高 Q、谐振峰
check('K = 2.5: Q = 2, resonance at 1.48876 kHz, peak x5.16398', () => {
  const { calc, f0 } = make(2.5);
  close(calc.design.q, 2, 1e-12, 'Q');
  assert.strictEqual(calc.design.peaking, true);
  close(calc.design.fr, 1488.7581711534413, 1e-8, 'fr');
  close(calc.design.peakMag, 5.163977794943222, 1e-9, 'peak mag');
  close(calc.design.f3, 2362.6701271636502, 1e-8, 'f-3dB');
  close(calc.gainDb, 13.979400086720377, 1e-9, 'gain at f0');
  close(calc.outVpp, 10, 1e-9, 'output Vpp at f0');
  const atPeak = Model.responseAt(calc.design, calc.design.fr, 2);
  close(atPeak.outPeak, 2 * 5.163977794943222, 1e-9, 'peak output for A=2 Vp');
  assert.ok(atPeak.outPeak < 15, 'worst-case peak must stay inside the +/-15 V rail');
});

// 5. 幅频、相频的极限行为
check('low frequency -> gain K, phase 0; high frequency -> phase -180 and -40 dB/dec', () => {
  const K = 1.586;
  const d = Model.design(10000, 10e-9, K);
  const low = Model.responseAt(d, d.f0 * 1e-4, 1);
  close(low.gainDb, 20 * Math.log10(K), 1e-6, 'low-frequency gain');
  close(low.phaseDeg, 0, 0.2, 'low-frequency phase');
  const high1 = Model.responseAt(d, d.f0 * 100, 1);
  const high2 = Model.responseAt(d, d.f0 * 1000, 1);
  close(high1.gainDb - high2.gainDb, 40, 0.01, '40 dB per decade');
  close(high2.phaseDeg, -180, 0.2, 'high-frequency phase');
});

// 6. 输入幅值只线性缩放输出
check('input amplitude scales output linearly without changing dB or phase', () => {
  const d = Model.design(10000, 10e-9, 2.5);
  const a1 = Model.responseAt(d, d.f0 * 0.5, 1);
  const a2 = Model.responseAt(d, d.f0 * 0.5, 2);
  close(a2.outVpp, a1.outVpp * 2, 1e-12, 'output scaling');
  close(a2.gainDb, a1.gainDb, 1e-12, 'gain independence');
  close(a2.phaseDeg, a1.phaseDeg, 1e-12, 'phase independence');
});

// 7. R、C 只缩放 f0，不改变 Q 与曲线形状
check('doubling R or scaling C shifts f0 but keeps Q and normalized response', () => {
  const base = Model.design(10000, 10e-9, 1.586);
  const r2 = Model.design(20000, 10e-9, 1.586);
  close(r2.f0 * 2, base.f0, 1e-9, 'R doubling halves f0');
  close(r2.q, base.q, 1e-12, 'Q unchanged with R');
  const c2 = Model.design(10000, 22e-9, 1.586);
  close(c2.q, base.q, 1e-12, 'Q unchanged with C');
  const baseAt05 = Model.responseAt(base, base.f0 * 0.5, 1);
  const c2At05 = Model.responseAt(c2, c2.f0 * 0.5, 1);
  close(c2At05.gainDb, baseAt05.gainDb, 1e-9, 'normalized gain unchanged');
  close(c2At05.phaseDeg, baseAt05.phaseDeg, 1e-9, 'normalized phase unchanged');
});

// 8. 元件范围边界
check('range endpoints cover f0 from about 15.9 Hz to 159.2 kHz', () => {
  close(1 / (2 * Math.PI * 100000 * 100e-9), 15.915494309189535, 1e-9, 'f0 min');
  close(1 / (2 * Math.PI * 1000 * 1e-9), 159154.94309189535, 1e-6, 'f0 max');
});

console.log(passed + ' checks passed');
