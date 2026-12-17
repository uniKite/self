/*
 * TTL·LAB 逻辑模型单元测试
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
const s161 = (q) => ({ q });
const s194 = (a, b, c, d) => ({ q: [a, b, c, d] });
const inp161 = (over) => Object.assign({ clr: 1, load: 1, enp: 1, ent: 1, d: 0 }, over || {});
const inp194 = (over) => Object.assign({ clr: 1, s1: 0, s0: 0, sr: 0, sl: 0, a: 0, b: 0, c: 0, d: 0 }, over || {});

console.log('TTL·LAB digital model tests');

// -------------------------- 74LS161 -----------------------------------------
check('161: asynchronous CLR=0 forces 0000 and has priority over load/count', () => {
  assert.deepStrictEqual(Model.edge161(s161(13), inp161({ clr: 0, load: 0, d: 10 })), { q: 0 });
  assert.deepStrictEqual(Model.applyAsync161(s161(13), inp161({ clr: 0 })), { q: 0 });
  assert.deepStrictEqual(Model.applyAsync161(s161(13), inp161({ clr: 1 })), { q: 13 });
});

check('161: synchronous LOAD copies D3..D0 at the edge, even when ENP/ENT are low', () => {
  assert.deepStrictEqual(Model.edge161(s161(3), inp161({ load: 0, d: 10, enp: 0, ent: 0 })), { q: 10 });
  assert.deepStrictEqual(Model.edge161(s161(3), inp161({ load: 0, d: 5 })), { q: 5 });
  // Without an edge (pure combinational change of D/LOAD) the state must not change.
  assert.deepStrictEqual(s161(3), { q: 3 });
});

check('161: count increments on rising edge only when ENP=ENT=1 and wraps 15 -> 0', () => {
  assert.deepStrictEqual(Model.edge161(s161(12), inp161()), { q: 13 });
  assert.deepStrictEqual(Model.edge161(s161(15), inp161()), { q: 0 });
  assert.deepStrictEqual(Model.edge161(s161(0), inp161()), { q: 1 });
});

check('161: hold when ENP=0 or ENT=0', () => {
  assert.deepStrictEqual(Model.edge161(s161(7), inp161({ enp: 0 })), { q: 7 });
  assert.deepStrictEqual(Model.edge161(s161(7), inp161({ ent: 0 })), { q: 7 });
  assert.deepStrictEqual(Model.edge161(s161(7), inp161({ enp: 0, ent: 0, load: 1, d: 9 })), { q: 7 });
});

check('161: RCO = ENT · Q3Q2Q1Q0 (combinational, ENT-gated)', () => {
  assert.strictEqual(Model.rco161(s161(15), inp161({ ent: 1 })), 1);
  assert.strictEqual(Model.rco161(s161(15), inp161({ ent: 0 })), 0);
  assert.strictEqual(Model.rco161(s161(14), inp161({ ent: 1 })), 0);
  assert.strictEqual(Model.rco161(s161(0), inp161({ ent: 1, clr: 0 })), 0);
});

check('161: sixteen rising edges traverse 0..15 and return to 0', () => {
  let st = s161(0);
  const seq = [];
  for (let i = 0; i < 16; i++) {
    st = Model.edge161(st, inp161());
    seq.push(st.q);
  }
  assert.deepStrictEqual(seq, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 0]);
});

check('161: helpers convert between 0..15 and bit arrays (MSB first)', () => {
  assert.deepStrictEqual(Model.toBits(10), [1, 0, 1, 0]);
  assert.strictEqual(Model.fromBits([1, 0, 1, 0]), 10);
  assert.strictEqual(Model.bitsToString([1, 0, 1, 0]), '1010');
  for (let v = 0; v < 16; v++) { assert.strictEqual(Model.fromBits(Model.toBits(v)), v); }
});

check('161: functions never mutate the input state', () => {
  const st = s161(9);
  Model.edge161(st, inp161({ clr: 0 }));
  Model.edge161(st, inp161({ load: 0, d: 2 }));
  Model.applyAsync161(st, inp161({ clr: 0 }));
  assert.deepStrictEqual(st, { q: 9 });
});

// -------------------------- 74LS194 -----------------------------------------
check('194: asynchronous CLR=0 clears QA..QD and overrides mode/inputs', () => {
  assert.deepStrictEqual(Model.edge194(s194(1, 0, 1, 1), inp194({ clr: 0, s1: 1, s0: 1, a: 1, b: 1, c: 1, d: 1 })), s194(0, 0, 0, 0));
  assert.deepStrictEqual(Model.applyAsync194(s194(1, 0, 1, 1), inp194({ clr: 0 })), s194(0, 0, 0, 0));
  assert.deepStrictEqual(Model.applyAsync194(s194(1, 0, 1, 1), inp194({ clr: 1 })), s194(1, 0, 1, 1));
});

check('194: mode 00 holds state regardless of SR, SL and parallel inputs', () => {
  assert.deepStrictEqual(Model.edge194(s194(0, 1, 1, 0), inp194({ s1: 0, s0: 0, sr: 1, sl: 1, a: 1, b: 1, c: 1, d: 1 })), s194(0, 1, 1, 0));
  assert.strictEqual(Model.modeName194(0), '保持');
});

check('194: mode 01 shifts right: QA <- SR, QB <- QA, QC <- QB, QD <- QC', () => {
  assert.deepStrictEqual(Model.edge194(s194(1, 0, 1, 1), inp194({ s0: 1, sr: 1 })), s194(1, 1, 0, 1));
  assert.deepStrictEqual(Model.edge194(s194(1, 0, 1, 1), inp194({ s0: 1, sr: 0 })), s194(0, 1, 0, 1));
  assert.strictEqual(Model.modeName194(1), '右移');
});

check('194: mode 10 shifts left: QA <- QB, QB <- QC, QC <- QD, QD <- SL', () => {
  assert.deepStrictEqual(Model.edge194(s194(1, 0, 1, 1), inp194({ s1: 1, s0: 0, sl: 1 })), s194(0, 1, 1, 1));
  assert.deepStrictEqual(Model.edge194(s194(1, 0, 1, 1), inp194({ s1: 1, s0: 0, sl: 0 })), s194(0, 1, 1, 0));
  assert.strictEqual(Model.modeName194(2), '左移');
});

check('194: mode 11 parallel-loads A..D and ignores serial/previous state', () => {
  assert.deepStrictEqual(Model.edge194(s194(1, 1, 1, 1), inp194({ s1: 1, s0: 1, a: 1, b: 0, c: 1, d: 0, sr: 0, sl: 0 })), s194(1, 0, 1, 0));
  assert.strictEqual(Model.modeName194(3), '并行置数');
});

check('194: four-clock right shift injects SR bits in order and empties old data', () => {
  let st = s194(1, 0, 1, 0);
  const ins = inp194({ s0: 1, sr: 1 });
  const seq = [];
  for (let i = 0; i < 4; i++) { st = Model.edge194(st, ins); seq.push(Model.bitsToString(st.q)); }
  assert.deepStrictEqual(seq, ['1101', '1110', '1111', '1111']);
  // old pattern 1010 shifted right without new ones: 0101, 0010, 0001, 0000
  st = s194(1, 0, 1, 0);
  const seq0 = [];
  const ins0 = inp194({ s0: 1, sr: 0 });
  for (let i = 0; i < 4; i++) { st = Model.edge194(st, ins0); seq0.push(Model.bitsToString(st.q)); }
  assert.deepStrictEqual(seq0, ['0101', '0010', '0001', '0000']);
});

check('194: functions never mutate the input state', () => {
  const st = s194(1, 0, 1, 0);
  Model.edge194(st, inp194({ s1: 1, s0: 1, a: 0, b: 1, c: 0, d: 1 }));
  Model.edge194(st, inp194({ s0: 1, sr: 1 }));
  Model.applyAsync194(st, inp194({ clr: 0 }));
  assert.deepStrictEqual(st, s194(1, 0, 1, 0));
});

console.log(passed + ' checks passed');
