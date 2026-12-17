/*
 * TTL·LAB | 74LS161 与 74LS194 纯逻辑模型
 *
 * 这里只放无副作用的逻辑函数，供界面层和 Node 单元测试共用。
 * 电平约定：CLR、LOAD 为低电平有效；其余控制、数据与输出均为高电平有效。
 */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.TTLLabModel = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var MASK4 = 0xF;
  var MODE_NAMES = ['保持', '右移', '左移', '并行置数'];

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  /** 把 0..15 的整数拆成四位数组，高位在前：[bit3, bit2, bit1, bit0]。 */
  function toBits(value) {
    var v = value & MASK4;
    return [(v >> 3) & 1, (v >> 2) & 1, (v >> 1) & 1, v & 1];
  }

  /** 把四位数组（高位在前）合成 0..15 的整数。 */
  function fromBits(bits) {
    return ((bits[0] & 1) << 3) | ((bits[1] & 1) << 2) | ((bits[2] & 1) << 1) | (bits[3] & 1);
  }

  function bitsToString(bits) {
    return bits.map(function (b) { return b ? '1' : '0'; }).join('');
  }

  // ---------------------------------------------------------------------------
  // 74LS161：四位同步二进制计数器
  // ---------------------------------------------------------------------------
  function state161(q) {
    return { q: (q === undefined ? 0 : q) & MASK4 };
  }

  /**
   * 上升沿时钟触发后的次态。
   * 优先级：CLR（异步清零）> LOAD（同步置数）> ENP·ENT（计数）> 保持。
   * 本函数只在上升沿调用；CLR=0 的异步效果由 applyAsync161 立即处理。
   */
  function edge161(state, inputs) {
    var q = (state && state.q) & MASK4;
    if (!inputs.clr) { return { q: 0 }; }
    if (!inputs.load) { return { q: (inputs.d || 0) & MASK4 }; }
    if (inputs.enp && inputs.ent) { return { q: (q + 1) & MASK4 }; }
    return { q: q };
  }

  /** 组合逻辑：CLR=0 时计数器立即清零，不等待时钟。 */
  function applyAsync161(state, inputs) {
    if (!inputs.clr) { return { q: 0 }; }
    return { q: (state && state.q) & MASK4 };
  }

  /** 进位输出 RCO = ENT · Q3 · Q2 · Q1 · Q0（与时钟无关的组合输出）。 */
  function rco161(state, inputs) {
    return (inputs.ent && ((state && state.q) === 15)) ? 1 : 0;
  }

  // ---------------------------------------------------------------------------
  // 74LS194：四位双向通用移位寄存器
  // ---------------------------------------------------------------------------
  function state194(bits) {
    var b = bits && bits.length === 4 ? bits : [0, 0, 0, 0];
    return { q: [(b[0] & 1), (b[1] & 1), (b[2] & 1), (b[3] & 1)] };
  }

  /** 返回 0..3 的工作模式：00 保持、01 右移、10 左移、11 并行置数。 */
  function mode194(inputs) {
    return ((inputs.s1 ? 1 : 0) << 1) | (inputs.s0 ? 1 : 0);
  }

  function modeName194(mode) {
    return MODE_NAMES[mode & 3];
  }

  /**
   * 上升沿时钟触发后的次态。
   * S1S0 = 00 保持；01 右移（QA←SR，QD←QC）；10 左移（QD←SL，QA←QB）；
   * 11 并行置数（QA..QD←A..D）。CLR=0 时异步清零优先。
   */
  function edge194(state, inputs) {
    var q = (state && state.q) ? state.q : [0, 0, 0, 0];
    if (!inputs.clr) { return { q: [0, 0, 0, 0] }; }
    var mode = mode194(inputs);
    if (mode === 0) {
      return { q: [q[0] & 1, q[1] & 1, q[2] & 1, q[3] & 1] };
    }
    if (mode === 1) { // 右移：QA ← SR，QB ← QA，QC ← QB，QD ← QC
      return { q: [inputs.sr ? 1 : 0, q[0] & 1, q[1] & 1, q[2] & 1] };
    }
    if (mode === 2) { // 左移：QA ← QB，QB ← QC，QC ← QD，QD ← SL
      return { q: [q[1] & 1, q[2] & 1, q[3] & 1, inputs.sl ? 1 : 0] };
    }
    // 并行置数：QA..QD ← A..D
    return { q: [inputs.a ? 1 : 0, inputs.b ? 1 : 0, inputs.c ? 1 : 0, inputs.d ? 1 : 0] };
  }

  /** 组合逻辑：CLR=0 时移位寄存器立即清零。 */
  function applyAsync194(state, inputs) {
    if (!inputs.clr) { return { q: [0, 0, 0, 0] }; }
    var q = (state && state.q) ? state.q : [0, 0, 0, 0];
    return { q: [q[0] & 1, q[1] & 1, q[2] & 1, q[3] & 1] };
  }

  return {
    MASK4: MASK4,
    MODE_NAMES: MODE_NAMES,
    clamp: clamp,
    toBits: toBits,
    fromBits: fromBits,
    bitsToString: bitsToString,
    state161: state161,
    edge161: edge161,
    applyAsync161: applyAsync161,
    rco161: rco161,
    state194: state194,
    mode194: mode194,
    modeName194: modeName194,
    edge194: edge194,
    applyAsync194: applyAsync194
  };
});
