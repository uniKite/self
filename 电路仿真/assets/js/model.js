/*
 * SK·LAB | 二阶 Sallen-Key 有源低通滤波器 —— 纯数学模型
 * 仅包含无副作用的计算函数，供界面层与 Node 单元测试共同使用。
 *
 * 拓扑：R1 = R2 = R，C1 = C2 = C，同相放大器增益 K = 1 + Rf / Rg
 * 传递函数：
 *   H(s) = K / [1 + (3 - K)RC·s + (RC·s)^2]
 * 其中 f0 = 1 / (2πRC)，Q = 1 / (3 - K)。
 */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SKLabModel = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var TWO_PI = Math.PI * 2;
  var DEFAULTS = {
    R: 10000,
    C: 10e-9,
    K: 1.586,
    A: 1,
    F_MIN: 1,
    F_MAX: 2e6
  };

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  /**
   * 由 R、C、K 计算滤波器设计量。
   * @param {number} R 电阻，单位 Ω
   * @param {number} C 电容，单位 F
   * @param {number} K 同相放大增益，1 ≤ K < 3
   */
  function design(R, C, K) {
    var f0 = 1 / (TWO_PI * R * C);
    var b = 3 - K;                 // 阻尼项系数，K < 3 时为正
    var q = 1 / b;                 // 品质因数
    var damping = b / 2;           // 阻尼比 ζ

    // 相对通带下降 3 dB 的频率：u^4 + (b^2 - 2)u^2 - 1 = 0
    var bb = b * b;
    var u3sq = (2 - bb + Math.sqrt((bb - 2) * (bb - 2) + 4)) / 2;
    var f3 = f0 * Math.sqrt(u3sq);

    // 谐振峰：u_r^2 = 1 - b^2 / 2。仅当峰值明显高于通带时标记 peaking。
    var fr = null;
    var peakMag = K;
    var peaking = false;
    if (bb < 2) {
      var ur = Math.sqrt(1 - bb / 2);
      var candidate = K / (b * Math.sqrt(1 - bb / 4));
      if (ur > 0.2) {
        fr = f0 * ur;
        peakMag = candidate;
        peaking = true;
      }
    }

    return {
      R: R,
      C: C,
      K: K,
      f0: f0,
      q: q,
      damping: damping,
      f3: f3,
      fr: fr,
      peakMag: peakMag,
      peaking: peaking,
      passbandDb: 20 * Math.log10(K)
    };
  }

  /**
   * 计算某一频率下的正弦稳态响应。
   * @param {object} d design() 的返回值
   * @param {number} f 输入正弦频率，单位 Hz
   * @param {number} A 输入峰值幅度，单位 V
   */
  function responseAt(d, f, A) {
    var a = 3 - d.K;
    var u = f / d.f0;
    var real = 1 - u * u;
    var imag = u * a;
    var denom = Math.sqrt(real * real + imag * imag);
    var mag = d.K / denom;
    var phase = -Math.atan2(imag, real);     // 弧度，范围 (-π, 0)
    var gainDb = 20 * Math.log10(mag);
    var peak = A * mag;

    return {
      u: u,
      mag: mag,
      phase: phase,
      phaseDeg: phase * 180 / Math.PI,
      gainDb: gainDb,
      relativeDb: gainDb - d.passbandDb,
      outPeak: peak,
      outVpp: 2 * peak,
      inVpp: 2 * A
    };
  }

  /** 一步完成设计量 + 当前工作点计算。 */
  function compute(R, C, K, f, A) {
    var d = design(R, C, K);
    var r = responseAt(d, f, A);
    r.design = d;
    r.frequency = f;
    r.amplitude = A;
    return r;
  }

  return {
    DEFAULTS: DEFAULTS,
    clamp: clamp,
    design: design,
    responseAt: responseAt,
    compute: compute
  };
});
