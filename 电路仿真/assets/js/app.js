/*
 * SK·LAB | 二阶 Sallen-Key 有源低通滤波器 —— 交互界面层
 * 原生 JavaScript，无第三方依赖。
 */
(function () {
  'use strict';

  var Model = window.SKLabModel;
  if (!Model) { return; }

  /* ============================================================
   *  常量与元件序列
   * ============================================================ */
  var F_MIN = 1;
  var F_MAX = 2e6;
  var LOG_F_MIN = Math.log(F_MIN);
  var LOG_F_MAX = Math.log(F_MAX);
  var RF = 10000;
  var TEST_POINTS = [0.1, 0.25, 0.5, 1, 2, 5, 10];
  var SVG_NS = 'http://www.w3.org/2000/svg';

  var E24 = [1.0, 1.1, 1.2, 1.3, 1.5, 1.6, 1.8, 2.0, 2.2, 2.4, 2.7, 3.0,
    3.3, 3.6, 3.9, 4.3, 4.7, 5.1, 5.6, 6.2, 6.8, 7.5, 8.2, 9.1];
  var E12 = [1.0, 1.2, 1.5, 1.8, 2.2, 2.7, 3.3, 3.9, 4.7, 5.6, 6.8, 8.2];
  var R_VALUES = E24.map(function (m) { return m * 1000; })
    .concat(E24.map(function (m) { return m * 10000; }))
    .concat([100000]);
  var C_VALUES = E12.map(function (m) { return m * 1e-9; })
    .concat(E12.map(function (m) { return m * 10e-9; }))
    .concat([100e-9]);

  var COLORS = {
    scopeBgTop: '#071624',
    scopeBgBottom: '#040c16',
    panelGrid: 'rgba(158, 190, 220, 0.10)',
    panelGridStrong: 'rgba(158, 190, 220, 0.19)',
    axisText: '#8fa8be',
    axisTextDim: '#5f7991',
    input: '#6aa9ff',
    output: '#ffb454',
    phase: '#5fe0d3',
    white: '#eef6ff',
    marker: 'rgba(238, 246, 255, 0.34)',
    current: '#7cb7ff',
    hover: '#ffe2b8'
  };

  var DEFAULT_STATE = { R: 10000, C: 10e-9, K: 1.586, A: 1, f: null };
  var state = { R: DEFAULT_STATE.R, C: DEFAULT_STATE.C, K: DEFAULT_STATE.K, A: DEFAULT_STATE.A, f: null };
  var stateF = null;          // 当前保持的输入频率
  var current = null;         // 当前模型计算结果
  var els = {};               // DOM 缓存
  var scopeCanvas = null;
  var scopeCtx = null;
  var bodeCanvas = null;
  var bodeCtx = null;
  var running = true;
  var cursorPos = 0.22;
  var lastFrameTs = 0;
  var resizeScheduled = false;
  var bodeHover = null;
  var bodeGeometryCache = null;
  var prefersReduced = false;

  /* ============================================================
   *  通用工具与格式化
   * ============================================================ */
  function $(id) { return document.getElementById(id); }

  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

  function sig(v, digits) {
    if (typeof v !== 'number' || !isFinite(v)) { return '∞'; }
    if (v === 0) { return '0'; }
    return String(Number(v.toPrecision(digits || 4)));
  }

  function fmtFreqParts(hz) {
    if (!isFinite(hz)) { return { n: '∞', u: 'Hz' }; }
    if (hz >= 1e6) { return { n: sig(hz / 1e6, 4), u: 'MHz' }; }
    if (hz >= 1e3) { return { n: sig(hz / 1e3, 4), u: 'kHz' }; }
    return { n: sig(hz, 4), u: 'Hz' };
  }

  function fmtFreq(hz) {
    var p = fmtFreqParts(hz);
    return p.n + ' ' + p.u;
  }

  function fmtResistance(ohm) {
    if (!isFinite(ohm)) { return '∞'; }
    if (ohm >= 1e6) { return sig(ohm / 1e6, 4) + ' MΩ'; }
    if (ohm >= 1e3) { return sig(ohm / 1e3, 4) + ' kΩ'; }
    return sig(ohm, 4) + ' Ω';
  }

  function fmtCapacitance(farad) {
    if (farad >= 1e-6) { return sig(farad / 1e-6, 4) + ' µF'; }
    if (farad >= 1e-9) { return sig(farad / 1e-9, 4) + ' nF'; }
    return sig(farad / 1e-12, 4) + ' pF';
  }

  function fmtVolt(v) {
    var a = Math.abs(v);
    if (a === 0) { return '0.000 V'; }
    if (a >= 1) { return fixedSig(v, 4) + ' V'; }
    if (a >= 1e-3) { return fixedSig(v * 1e3, 4) + ' mV'; }
    return fixedSig(v * 1e6, 4) + ' µV';
  }

  function fixedSig(v, digits) {
    if (!isFinite(v)) { return '∞'; }
    return v.toPrecision(digits || 4);
  }

  function fmtDb(v, digits) {
    var d = typeof digits === 'number' ? digits : 2;
    var eps = 0.5 * Math.pow(10, -d);
    if (Math.abs(v) < eps) { return (0).toFixed(d) + ' dB'; }
    return (v > 0 ? '+' : '−') + Math.abs(v).toFixed(d) + ' dB';
  }

  function fmtDbNum(v, digits) {
    var d = typeof digits === 'number' ? digits : 2;
    var eps = 0.5 * Math.pow(10, -d);
    if (Math.abs(v) < eps) { return (0).toFixed(d); }
    return (v > 0 ? '+' : '−') + Math.abs(v).toFixed(d);
  }

  function fmtPhase(v, digits) {
    var d = typeof digits === 'number' ? digits : 1;
    var eps = 0.5 * Math.pow(10, -d);
    if (Math.abs(v) < eps) { return (0).toFixed(d) + '°'; }
    return '−' + Math.abs(v).toFixed(d) + '°';
  }

  function fmtTime(sec) {
    if (sec >= 1) { return sig(sec, 4) + ' s'; }
    if (sec >= 1e-3) { return sig(sec * 1e3, 4) + ' ms'; }
    if (sec >= 1e-6) { return sig(sec * 1e6, 4) + ' µs'; }
    return sig(sec * 1e9, 4) + ' ns';
  }

  function fmtTick(v) {
    if (Math.abs(v) < 1e-12) { return '0'; }
    var s = v.toFixed(3);
    if (s.indexOf('.') >= 0) {
      s = s.replace(/0+$/, '').replace(/\.$/, '');
    }
    return s;
  }

  function fmtPercent(v) { return (v * 100).toFixed(1) + '%'; }

  function setText(id, text) {
    var el = els[id] || $(id);
    if (el) { el.textContent = text; }
  }

  function setHTML(id, html) {
    var el = els[id] || $(id);
    if (el) { el.innerHTML = html; }
  }

  function freqToSlider(f) {
    return clamp(1000 * (Math.log(f) - LOG_F_MIN) / (LOG_F_MAX - LOG_F_MIN), 0, 1000);
  }

  function sliderToFreq(v) {
    return Math.exp(LOG_F_MIN + (v / 1000) * (LOG_F_MAX - LOG_F_MIN));
  }

  function nearestIndex(values, value) {
    var best = 0;
    var bestDiff = Infinity;
    for (var i = 0; i < values.length; i++) {
      var diff = Math.abs(values[i] - value);
      if (diff < bestDiff) { bestDiff = diff; best = i; }
    }
    return best;
  }

  function setFill(input, pct) {
    if (!input) { return; }
    input.style.setProperty('--fill', clamp(pct, 0, 100).toFixed(2) + '%');
  }

  function niceCeil(v) {
    if (!(v > 0)) { return 1; }
    var exp = Math.floor(Math.log10(v));
    var step = Math.pow(10, exp - 1);
    return Math.ceil(v / step - 1e-9) * step;
  }

  function regionFor(u) {
    if (Math.abs(u - 1) < 0.01) {
      return { key: 'f0', label: '特征频率 f₀', short: 'f₀ 点' };
    }
    if (u < Math.SQRT1_2) { return { key: 'pass', label: '通带', short: '通带' }; }
    if (u <= 2) { return { key: 'transition', label: '过渡带', short: '过渡带' }; }
    return { key: 'stop', label: '阻带', short: '阻带' };
  }

  function countValue(id) {
    var el = els[id] || $(id);
    return el ? el.textContent : '';
  }

  /* ============================================================
   *  域名守卫（公开部署版）
   * ============================================================ */
  /* DOMAIN_GUARD_START */
  function isAllowedDomain() {
    var host = '';
    var topOk = true;
    try {
      host = (window.location.hostname || '').toLowerCase().replace(/\.$/, '');
      topOk = window.top === window.self;
    } catch (err) {
      topOk = false;
    }
    return host === 'pangxu.net' && topOk;
  }

  if (!isAllowedDomain() || window.__SKLAB_DOMAIN_OK__ !== true) {
    showDomainDenied(window.__SKLAB_DOMAIN_REASON__ || (window.__SKLAB_DOMAIN_OK__ === true ? 'frame' : 'host'));
    return;
  }
  /* DOMAIN_GUARD_END */

  /* ============================================================
   *  初始状态
   * ============================================================ */
  function computeF0(R, C) {
    return 1 / (2 * Math.PI * R * C);
  }

  function resetState() {
    state.R = DEFAULT_STATE.R;
    state.C = DEFAULT_STATE.C;
    state.K = DEFAULT_STATE.K;
    state.A = DEFAULT_STATE.A;
    state.f = computeF0(state.R, state.C);
    stateF = state.f;
  }

  /* ============================================================
   *  拒绝访问界面
   * ============================================================ */
  function showDomainDenied(reason) {
    var root = document.documentElement;
    root.classList.add('domain-denied');
    var host = '';
    try { host = window.location.hostname || 'file://'; } catch (err) { host = 'unknown'; }
    var hostEl = $('gateHost');
    if (hostEl) { hostEl.textContent = host; }
    var descEl = $('gateDesc');
    if (descEl) {
      descEl.textContent = reason === 'frame' && host === 'pangxu.net'
        ? '检测到页面被嵌入其他站点运行。为防止内容被复制或盗链，实验台已停止加载。'
        : '当前访问域名不在授权范围内，电路仿真与交互脚本已停止运行。请通过官方域名访问。';
    }
    try { document.title = '访问受限 · SK·LAB 交互实验台'; } catch (err2) {}
    var app = $('app');
    if (app) { app.setAttribute('hidden', 'hidden'); }
    var gate = $('domainGate');
    if (gate) { gate.removeAttribute('hidden'); }
    var link = $('gateOfficial');
    if (link) { link.href = 'https://pangxu.net/'; }
  }

  /* ============================================================
   *  缓存 DOM
   * ============================================================ */
  function cacheDom() {
    var ids = [
      'app', 'domainGate', 'gateHost', 'gateDesc', 'gateOfficial',
      'heroGainDb', 'heroGainSub', 'heroF0', 'heroF3', 'heroQ', 'heroK',
      'schR1', 'schR2', 'schC1', 'schC2', 'schRf', 'schRg', 'schVin', 'schK', 'schDesc',
      'ctrlF', 'ctrlA', 'ctrlR', 'ctrlC', 'ctrlK',
      'valF', 'valA', 'valR', 'valC', 'valK', 'hintK',
      'btnReset', 'scopeCanvas', 'scopeState', 'scopeTimebase', 'btnRun', 'btnRunLabel',
      'scopeU', 'scopeVinPp', 'scopeVoutPp', 'scopeGain', 'scopeGainLin', 'scopePhase', 'scopeNote',
      'phaseMarker', 'scopeScreen',
      'bodeCanvas', 'bodeU', 'bodeGain', 'bodePhase',
      'insightRegion', 'insightText', 'insightU', 'insightZeta', 'insightDelta', 'insightResonance',
      'testTableBody', 'testTableFoot', 'testSummary', 'btnExportCsv',
      'reportTabs'
    ];
    ids.forEach(function (id) { els[id] = $(id); });
    // 同名 id 但页面可能出现多次的，不要重复缓存；以下为集合型引用
    els.presetBtns = Array.prototype.slice.call(document.querySelectorAll('[data-preset]'));
    els.freqJumpBtns = Array.prototype.slice.call(document.querySelectorAll('[data-freq-mode]'));
    els.tabButtons = Array.prototype.slice.call(document.querySelectorAll('[data-report-tab]'));
    els.tabPanels = Array.prototype.slice.call(document.querySelectorAll('[data-report-panel]'));
    els.sliders = [els.ctrlF, els.ctrlA, els.ctrlR, els.ctrlC, els.ctrlK].filter(Boolean);
  }

  /* ============================================================
   *  控件同步与读数刷新
   * ============================================================ */
  function syncControls() {
    var f = stateF;
    if (els.ctrlF) { els.ctrlF.value = String(clamp(freqToSlider(f), 0, 1000)); }
    if (els.ctrlA) { els.ctrlA.value = String(state.A); }
    if (els.ctrlR) { els.ctrlR.value = String(nearestIndex(R_VALUES, state.R)); }
    if (els.ctrlC) { els.ctrlC.value = String(nearestIndex(C_VALUES, state.C)); }
    if (els.ctrlK) { els.ctrlK.value = String(state.K); }

    setFill(els.ctrlF, (Number(els.ctrlF.value) / 1000) * 100);
    setFill(els.ctrlA, ((state.A - 0.1) / (2 - 0.1)) * 100);
    setFill(els.ctrlR, (nearestIndex(R_VALUES, state.R) / (R_VALUES.length - 1)) * 100);
    setFill(els.ctrlC, (nearestIndex(C_VALUES, state.C) / (C_VALUES.length - 1)) * 100);
    setFill(els.ctrlK, ((state.K - 1) / (2.5 - 1)) * 100);

    setText('valF', fmtFreq(f));
    setText('valA', state.A.toFixed(2) + ' Vp');
    setText('valR', fmtResistance(state.R));
    setText('valC', fmtCapacitance(state.C));
    setText('valK', state.K.toFixed(3));

    var rgText = fmtResistance(state.K <= 1.0000001 ? Infinity : RF / (state.K - 1));
    setText('hintK', 'Q = ' + (1 / (3 - state.K)).toFixed(3) + ' · Rg = ' + rgText);

    if (els.ctrlF) { els.ctrlF.setAttribute('aria-valuetext', fmtFreq(f)); }
    if (els.ctrlA) { els.ctrlA.setAttribute('aria-valuetext', state.A.toFixed(2) + ' 伏峰值'); }
    if (els.ctrlR) { els.ctrlR.setAttribute('aria-valuetext', fmtResistance(state.R)); }
    if (els.ctrlC) { els.ctrlC.setAttribute('aria-valuetext', fmtCapacitance(state.C)); }
    if (els.ctrlK) { els.ctrlK.setAttribute('aria-valuetext', state.K.toFixed(3) + '，Q 等于 ' + (1 / (3 - state.K)).toFixed(3)); }

    els.presetBtns.forEach(function (btn) {
      var k = parseFloat(btn.getAttribute('data-preset'));
      var active = Math.abs(state.K - k) < 0.0006;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  }

  function setSplit(id, parts) {
    var el = els[id] || $(id);
    if (!el) { return; }
    el.innerHTML = '<span class="num">' + parts.n + '</span><span class="unit">' + parts.u + '</span>';
  }

  function updateHero() {
    var d = current.design;
    var r = current.response;
    setHTML('heroGainDb', '<span class="num">' + fmtDbNum(r.gainDb, 3) + '</span><span class="unit">dB</span>');
    setText('heroGainSub', '×' + sig(r.mag, 4) + ' · φ ' + fmtPhase(r.phaseDeg, 1) + ' · f/f₀ ' + r.u.toFixed(3));
    setSplit('heroF0', fmtFreqParts(d.f0));
    setSplit('heroF3', fmtFreqParts(d.f3));
    setHTML('heroQ', '<span class="num">' + d.q.toFixed(3) + '</span>');
    setHTML('heroK', '<span class="num">' + d.K.toFixed(3) + '</span>');
  }

  function updateSchematic() {
    var d = current.design;
    var r = current.response;
    var rTxt = fmtResistance(state.R);
    var cTxt = fmtCapacitance(state.C);
    var rgTxt = state.K <= 1.0000001 ? '∞ (开路)' : fmtResistance(RF / (state.K - 1));
    setText('schR1', rTxt);
    setText('schR2', rTxt);
    setText('schC1', cTxt);
    setText('schC2', cTxt);
    setText('schRf', fmtResistance(RF));
    setText('schRg', rgTxt);
    setText('schVin', state.A.toFixed(2) + ' Vp · ' + fmtFreq(stateF));
    setText('schK', 'K = ' + d.K.toFixed(3));
    setText('schDesc', 'Sallen-Key 二阶有源低通滤波器原理图。R1 = R2 = ' + rTxt +
      '，C1 = C2 = ' + cTxt + '，Rf = 10 kΩ，Rg = ' + rgTxt +
      '，同相放大倍数 K = ' + d.K.toFixed(3) + '；输入 f = ' + fmtFreq(stateF) +
      '，特征频率 f0 = ' + fmtFreq(d.f0) + '。');
    if (els.scopeCanvas) {
      els.scopeCanvas.setAttribute('aria-label', '示波器：输入正弦峰值 ' + state.A.toFixed(2) +
        ' 伏，输出峰值 ' + r.outPeak.toFixed(3) + ' 伏，相移 ' + fmtPhase(r.phaseDeg, 1) +
        '，显示两个周期。');
    }
  }

  function updateScopeReadouts() {
    var d = current.design;
    var r = current.response;
    setText('scopeU', 'f / f₀ = ' + r.u.toFixed(3));
    setText('scopeVinPp', fmtVolt(r.inVpp));
    setText('scopeVoutPp', fmtVolt(r.outVpp));
    setText('scopeGain', fmtDb(r.gainDb, 3));
    setText('scopeGainLin', '×' + sig(r.mag, 4));
    setText('scopePhase', fmtPhase(r.phaseDeg, 1));
    setText('scopeTimebase', 'T = ' + fmtTime(1 / stateF) + ' · 窗口 2T = ' + fmtTime(2 / stateF));
    if (els.phaseMarker) {
      els.phaseMarker.style.left = clamp(-r.phaseDeg / 180 * 100, 0, 100).toFixed(2) + '%';
    }
    var note = '';
    if (Math.abs(r.u - 1) < 0.01) {
      note = '特征频率点：输出滞后输入 90°';
    } else if (r.u < 1) {
      note = 'f < f₀：输出滞后 ' + fmtPhase(r.phaseDeg, 1).replace('−', '') + '，尚未到 90°';
    } else {
      note = 'f > f₀：相位继续滞后，趋近 −180°';
    }
    setText('scopeNote', note);
    if (els.phaseMarker) { els.phaseMarker.setAttribute('aria-hidden', 'true'); }
  }

  function updateBodeReadouts() {
    var r = current.response;
    setText('bodeU', r.u.toFixed(3));
    setText('bodeGain', fmtDb(r.gainDb, 3));
    setText('bodePhase', fmtPhase(r.phaseDeg, 1));
    if (els.bodeCanvas) {
      els.bodeCanvas.setAttribute('aria-label', '幅频与相频特性曲线，对数频率范围 1 Hz 到 2 MHz；当前频率 ' +
        fmtFreq(stateF) + '，增益 ' + fmtDb(r.gainDb, 2) + '，相移 ' + fmtPhase(r.phaseDeg, 1) + '。');
    }
  }

  function regionClass(key) { return 'region region-' + key; }

  function updateInsight() {
    var d = current.design;
    var r = current.response;
    var region = regionFor(r.u);
    var k = region.key;
    setText('insightRegion', region.label);
    els.insightRegion.className = 'region-badge ' + regionClass(k).replace('region ', 'region-');
    setText('insightU', r.u.toFixed(3));
    setText('insightZeta', d.damping.toFixed(3));
    setText('insightDelta', fmtDb(r.relativeDb, 2));

    var magPlain = sig(r.mag, 4) + ' 倍（' + fmtDb(r.gainDb, 2) + '）';
    var relAbs = Math.abs(r.relativeDb).toFixed(2);
    var relWord = r.relativeDb >= 0 ? '高' : '低';
    var text = '';
    if (k === 'f0') {
      text = '当前频率落在特征频率附近，u = ' + r.u.toFixed(3) + '。输出相移约 ' +
        fmtPhase(r.phaseDeg, 1) + '；幅值 |H| = K/(3−K) = KQ = ' + sig(r.mag, 4) +
        '（' + fmtDb(r.gainDb, 2) + '）' +
        '，较通带增益' + relWord + ' ' + relAbs + ' dB。' +
        (Math.abs(state.K - 1.586) < 0.01
          ? 'K ≈ 1.586 时 Q ≈ 0.707、f₋₃dB ≈ f₀，这就是巴特沃斯最大平坦响应。'
          : (d.q > 1.05
            ? 'K 越接近 3，Q 越大，f₀ 附近的振幅隆起越明显。'
            : '当前 Q 较小，转折更平缓，没有谐振隆起。'));
    } else if (k === 'pass') {
      text = '当前位于通带，u = ' + r.u.toFixed(3) + '。频率低于 f₀ 时容抗较大，' +
        '输出约为输入的 K 倍（' + fmtDb(d.passbandDb, 2) + '），当前为 ' + magPlain +
        '，相移 ' + fmtPhase(r.phaseDeg, 1) + '。' +
        (d.q > 1.05
          ? 'Q 较大，靠近 f₀ 的频段已经提前出现隆起。'
          : 'Q 不大于 1，通带内没有明显的谐振隆起。');
    } else if (k === 'transition') {
      text = '当前位于过渡带，u = ' + r.u.toFixed(3) + '。幅值已从通带水平变化为输入的 ' + magPlain +
        '，相移 ' + fmtPhase(r.phaseDeg, 1) + '。' +
        (d.q < 0.69
          ? 'Q < 0.707，转折平缓，没有谐振峰。'
          : d.q < 1.05
            ? 'Q 接近 0.7–1.0，转折平滑，适合最大平坦或临界阻尼设计。'
            : 'Q 较大，f₀ 附近出现明显谐振隆起，过渡带也更陡。');
    } else {
      text = '当前进入阻带，u = ' + r.u.toFixed(3) + '。二阶系统以约 −40 dB/十倍频滚降；' +
        '输出幅度已降到输入的 ' + magPlain + '，相移 ' + fmtPhase(r.phaseDeg, 1) +
        '，继续升高频率时相位趋近 −180°。';
    }
    setText('insightText', text);

    var resEl = els.insightResonance;
    if (resEl) {
      if (d.peaking) {
        resEl.className = 'resonance-note is-peaking';
        resEl.innerHTML = '<span class="note-dot"></span>存在谐振峰：fr = ' + fmtFreq(d.fr) +
          '，峰值增益 ×' + sig(d.peakMag, 4) + '（' + fmtDb(20 * Math.log10(d.peakMag), 2) + '）。';
      } else {
        resEl.className = 'resonance-note';
        resEl.innerHTML = '<span class="note-dot"></span>当前 K 下无明显谐振峰，幅频曲线单调下降。';
      }
    }
  }

  function updateTestTable() {
    var d = current.design;
    var rows = TEST_POINTS.map(function (m) {
      var f = d.f0 * m;
      var r = Model.responseAt(d, f, state.A);
      var region = regionFor(r.u);
      var active = Math.abs(stateF - f) / f < 0.0015;
      return '<tr class="test-row' + (active ? ' is-active' : '') + '" data-freq="' + f + '" tabindex="0" role="button" aria-label="载入 ' +
        fmtFreq(f) + '，增益 ' + fmtDb(r.gainDb, 2) + '">' +
        '<td class="mono">' + m.toFixed(2) + '×</td>' +
        '<td class="mono">' + fmtFreq(f) + '</td>' +
        '<td class="mono">' + fmtDb(r.gainDb, 2) + '</td>' +
        '<td class="mono">' + fmtDb(r.relativeDb, 2) + '</td>' +
        '<td class="mono">' + fmtPhase(r.phaseDeg, 1) + '</td>' +
        '<td class="mono">' + fmtVolt(r.outVpp) + '</td>' +
        '<td><span class="' + regionClass(region.key) + '">' + region.short + '</span></td>' +
        '</tr>';
    }).join('');
    if (els.testTableBody) { els.testTableBody.innerHTML = rows; }
    setText('testTableFoot', '输入幅值 A = ' + state.A.toFixed(2) + ' Vp（恒定）· 点击任意行载入该频率 · 数值由同一传递函数实时计算');
    updateTestSummary();
  }

  function updateTestSummary() {
    var d = current.design;
    var r01 = Model.responseAt(d, d.f0 * 0.1, state.A);
    var r1 = Model.responseAt(d, d.f0, state.A);
    var r10 = Model.responseAt(d, d.f0 * 10, state.A);
    var html = '<p class="summary-params">R = ' + fmtResistance(state.R) + ' · C = ' + fmtCapacitance(state.C) +
      ' · K = ' + state.K.toFixed(3) + ' → f₀ = ' + fmtFreq(d.f0) + ' · Q = ' + d.q.toFixed(3) +
      ' · f₋₃dB = ' + fmtFreq(d.f3) + '</p>' +
      '<ul class="summary-list">' +
      '<li><span>0.1 f₀</span><strong>' + fmtDb(r01.gainDb, 2) + '</strong><em>较通带 ' + fmtDb(r01.relativeDb, 2) + '</em></li>' +
      '<li><span>f₀</span><strong>' + fmtDb(r1.gainDb, 2) + '</strong><em>' + fmtPhase(r1.phaseDeg, 1) + ' · 较通带 ' + fmtDb(r1.relativeDb, 2) + '</em></li>' +
      '<li><span>10 f₀</span><strong>' + fmtDb(r10.gainDb, 2) + '</strong><em>' + fmtPhase(r10.phaseDeg, 1) + '</em></li>' +
      '</ul>';
    if (els.testSummary) { els.testSummary.innerHTML = html; }
  }

  /* ============================================================
   *  主刷新入口
   * ============================================================ */
  function updateAll() {
    stateF = stateF === null ? computeF0(state.R, state.C) : clamp(stateF, F_MIN, F_MAX);
    state.f = stateF;
    var design = Model.design(state.R, state.C, state.K);
    var response = Model.responseAt(design, state.f, state.A);
    current = { design: design, response: response, R: state.R, C: state.C, K: state.K, A: state.A, f: state.f };
    syncControls();
    updateHero();
    updateSchematic();
    updateScopeReadouts();
    updateBodeReadouts();
    updateInsight();
    updateTestTable();
    drawScope();
    drawBode();
  }

  function setFrequency(f) {
    stateF = clamp(f, F_MIN, F_MAX);
    updateAll();
  }

  function setGain(k) {
    state.K = k;
    updateAll();
  }

  /* ============================================================
   *  示波器绘制
   * ============================================================ */
  function fitCanvas(canvas, ctx) {
    if (!canvas || !ctx) { return null; }
    var rect = canvas.getBoundingClientRect();
    var w = Math.max(1, Math.round(rect.width));
    var h = Math.max(1, Math.round(rect.height));
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var bw = Math.round(w * dpr);
    var bh = Math.round(h * dpr);
    if (canvas.width !== bw || canvas.height !== bh) {
      canvas.width = bw;
      canvas.height = bh;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { w: w, h: h, dpr: dpr };
  }

  function roundedRect(ctx, x, y, w, h, r) {
    var rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function drawScope() {
    if (!scopeCanvas || !scopeCtx || !current) { return; }
    var fit = fitCanvas(scopeCanvas, scopeCtx);
    if (!fit) { return; }
    var w = fit.w, h = fit.h, ctx = scopeCtx;
    ctx.clearRect(0, 0, w, h);

    var bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, COLORS.scopeBgTop);
    bg.addColorStop(1, COLORS.scopeBgBottom);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    var padL = w < 520 ? 42 : 54;
    var padR = 16;
    var padT = 16;
    var padB = 28;
    var plotW = w - padL - padR;
    var plotH = h - padT - padB;
    if (plotW < 40 || plotH < 40) { return; }

    var A = state.A;
    var phase = current.response.phase;
    var outPeak = current.response.outPeak;
    var yMax = niceCeil(Math.max(A, outPeak, 0.001) * 1.14);
    var zeroY = padT + plotH / 2;
    var halfH = plotH / 2;

    function yMap(v) { return zeroY - (v / yMax) * halfH; }

    // 背景网格：纵向 8 等分，横向 4 等分 + 零线
    ctx.lineWidth = 1;
    var i;
    for (i = 0; i <= 8; i++) {
      var gx = Math.round(padL + (plotW * i / 8)) + 0.5;
      ctx.strokeStyle = (i % 4 === 0) ? COLORS.panelGridStrong : COLORS.panelGrid;
      ctx.beginPath();
      ctx.moveTo(gx, padT);
      ctx.lineTo(gx, padT + plotH);
      ctx.stroke();
    }
    for (i = 0; i <= 4; i++) {
      var gy = Math.round(padT + (plotH * i / 4)) + 0.5;
      ctx.strokeStyle = (i === 2) ? 'rgba(170, 200, 228, 0.26)' : (i % 2 === 0 ? COLORS.panelGridStrong : COLORS.panelGrid);
      ctx.beginPath();
      ctx.moveTo(padL, gy);
      ctx.lineTo(padL + plotW, gy);
      ctx.stroke();
    }

    // 坐标刻度
    ctx.font = '10px "DejaVu Sans Mono", "Consolas", monospace';
    ctx.fillStyle = COLORS.axisTextDim;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(fmtTick(yMax) + ' V', padL - 8, padT + 1);
    ctx.fillText(fmtTick(yMax / 2), padL - 8, padT + plotH / 4);
    ctx.fillText('0', padL - 8, zeroY);
    ctx.fillText('-' + fmtTick(yMax / 2), padL - 8, padT + plotH * 3 / 4);
    ctx.fillText('-' + fmtTick(yMax), padL - 8, padT + plotH - 1);
    var xLabels = w < 520 ? ['0', 'T', '2T'] : ['0', 'T/2', 'T', '3T/2', '2T'];
    var xIdx = w < 520 ? [0, 4, 8] : [0, 2, 4, 6, 8];
    ctx.textBaseline = 'top';
    for (i = 0; i < xIdx.length; i++) {
      var labelX = padL + plotW * xIdx[i] / 8;
      if (xIdx[i] === 0) { ctx.textAlign = 'left'; }
      else if (xIdx[i] === 8) { ctx.textAlign = 'right'; }
      else { ctx.textAlign = 'center'; }
      ctx.fillStyle = COLORS.axisTextDim;
      ctx.fillText(xLabels[i], labelX, padT + plotH + 9);
    }

    // 曲线采样：2 个周期，s ∈ [0, 1]
    var SAMPLE_COUNT = 420;
    function sampleAt(s) {
      var ang = 2 * Math.PI * 2 * s;
      return {
        input: A * Math.cos(ang),
        output: outPeak * Math.cos(ang + phase)
      };
    }
    function tracePath(getter) {
      ctx.beginPath();
      for (var j = 0; j <= SAMPLE_COUNT; j++) {
        var s = j / SAMPLE_COUNT;
        var x = padL + plotW * s;
        var y = yMap(getter(sampleAt(s)));
        if (j === 0) { ctx.moveTo(x, y); } else { ctx.lineTo(x, y); }
      }
    }

    // 输出曲线下方淡淡填充
    ctx.save();
    ctx.beginPath();
    for (i = 0; i <= SAMPLE_COUNT; i++) {
      var s0 = i / SAMPLE_COUNT;
      var x0 = padL + plotW * s0;
      var yy0 = yMap(sampleAt(s0).output);
      if (i === 0) { ctx.moveTo(x0, yy0); } else { ctx.lineTo(x0, yy0); }
    }
    ctx.lineTo(padL + plotW, zeroY);
    ctx.lineTo(padL, zeroY);
    ctx.closePath();
    var fillGrad = ctx.createLinearGradient(0, padT, 0, padT + plotH);
    fillGrad.addColorStop(0, 'rgba(255, 180, 84, 0.10)');
    fillGrad.addColorStop(1, 'rgba(255, 180, 84, 0.01)');
    ctx.fillStyle = fillGrad;
    ctx.fill();
    ctx.restore();

    // 输入曲线
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = COLORS.input;
    ctx.lineWidth = 2;
    ctx.shadowColor = 'rgba(106, 169, 255, 0.45)';
    ctx.shadowBlur = 8;
    tracePath(function (v) { return v.input; });
    ctx.stroke();
    ctx.restore();

    // 输出曲线
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = COLORS.output;
    ctx.lineWidth = 2.2;
    ctx.shadowColor = 'rgba(255, 180, 84, 0.55)';
    ctx.shadowBlur = 10;
    tracePath(function (v) { return v.output; });
    ctx.stroke();
    ctx.restore();

    // 扫描光标
    var cx = padL + plotW * cursorPos;
    var cur = sampleAt(cursorPos);
    ctx.save();
    ctx.strokeStyle = 'rgba(238, 246, 255, 0.26)';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(cx, padT);
    ctx.lineTo(cx, padT + plotH);
    ctx.stroke();
    ctx.setLineDash([]);
    // 光标顶部的小三角
    ctx.fillStyle = 'rgba(238, 246, 255, 0.70)';
    ctx.beginPath();
    ctx.moveTo(cx - 3.5, padT - 1);
    ctx.lineTo(cx + 3.5, padT - 1);
    ctx.lineTo(cx, padT + 4);
    ctx.closePath();
    ctx.fill();
    // 两个通道上的当前点
    [{ v: cur.input, c: COLORS.input }, { v: cur.output, c: COLORS.output }].forEach(function (dot) {
      var dy = yMap(dot.v);
      ctx.beginPath();
      ctx.arc(cx, dy, 5, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(4, 12, 22, 0.92)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx, dy, 3.2, 0, Math.PI * 2);
      ctx.fillStyle = dot.c;
      ctx.fill();
    });
    ctx.restore();

  }

  /* ============================================================
   *  Bode 图绘制
   * ============================================================ */
  function bodeGeometry(w, h) {
    var padL = w < 520 ? 44 : 56;
    var padR = 16;
    var padT = 14;
    var padB = 28;
    var innerH = h - padT - padB;
    var magH = Math.max(80, Math.round((innerH - 56) * 0.58));
    var magTop = padT + 20;
    var phaseTop = magTop + magH + 34;
    var phaseBottom = h - padB;
    var phaseH = phaseBottom - phaseTop;
    return {
      padL: padL, padR: padR, padT: padT, padB: padB,
      w: w, h: h, plotW: w - padL - padR,
      magTop: magTop, magH: magH, magBottom: magTop + magH,
      phaseTop: phaseTop, phaseH: phaseH, phaseBottom: phaseBottom,
      magTitleY: padT + 11, phaseTitleY: phaseTop - 12,
      logLo: 0, logHi: Math.log10(F_MAX)
    };
  }

  function xOfFreq(f, g) {
    return g.padL + (Math.log(f) / Math.LN10) / g.logHi * g.plotW;
  }

  function freqOfX(x, g) {
    var t = (x - g.padL) / g.plotW;
    return Math.pow(10, t * g.logHi);
  }

  function yOfDb(db, g) {
    return g.magTop + (20 - clamp(db, -60, 20)) / 80 * g.magH;
  }

  function yOfPhase(deg, g) {
    return g.phaseTop + (0 - clamp(deg, -180, 0)) / 180 * g.phaseH;
  }

  function drawBode() {
    if (!bodeCanvas || !bodeCtx || !current) { return; }
    var fit = fitCanvas(bodeCanvas, bodeCtx);
    if (!fit) { return; }
    var w = fit.w, h = fit.h, ctx = bodeCtx;
    var g = bodeGeometry(w, h);
    bodeGeometryCache = g;
    ctx.clearRect(0, 0, w, h);

    var bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, COLORS.scopeBgTop);
    bg.addColorStop(1, COLORS.scopeBgBottom);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    var d = current.design;
    var r = current.response;

    // 小标题
    ctx.font = '10px "DejaVu Sans Mono", "Consolas", monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = COLORS.axisText;
    ctx.fillText('|H|  / dB', g.padL, g.magTitleY);
    ctx.fillText('φ  / °', g.padL, g.phaseTitleY);

    // 幅频网格与刻度
    var magTicks = [20, 0, -20, -40, -60];
    var j;
    for (j = 0; j < magTicks.length; j++) {
      var yy = Math.round(yOfDb(magTicks[j], g)) + 0.5;
      ctx.strokeStyle = magTicks[j] === 0 ? COLORS.panelGridStrong : COLORS.panelGrid;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(g.padL, yy);
      ctx.lineTo(g.padL + g.plotW, yy);
      ctx.stroke();
      ctx.fillStyle = COLORS.axisTextDim;
      ctx.font = '10px "DejaVu Sans Mono", "Consolas", monospace';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(magTicks[j] === 0 ? '0' : (magTicks[j] > 0 ? '+' + magTicks[j] : String(magTicks[j]).replace('-', '−')), g.padL - 8, yy);
    }

    // 相频网格与刻度
    var phaseTicks = [0, -45, -90, -135, -180];
    for (j = 0; j < phaseTicks.length; j++) {
      var py = Math.round(yOfPhase(phaseTicks[j], g)) + 0.5;
      ctx.strokeStyle = phaseTicks[j] === -90 ? COLORS.panelGridStrong : COLORS.panelGrid;
      ctx.beginPath();
      ctx.moveTo(g.padL, py);
      ctx.lineTo(g.padL + g.plotW, py);
      ctx.stroke();
      ctx.fillStyle = COLORS.axisTextDim;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(phaseTicks[j]).replace('-', '−') + '°', g.padL - 8, py);
    }

    // 对数频率网格
    var decades = [1, 10, 100, 1e3, 1e4, 1e5, 1e6];
    var decadeLabels = ['1', '10', '100', '1k', '10k', '100k', '1M'];
    ctx.textBaseline = 'top';
    for (j = 0; j < decades.length; j++) {
      var dx = Math.round(xOfFreq(decades[j], g)) + 0.5;
      ctx.strokeStyle = COLORS.panelGrid;
      ctx.beginPath();
      ctx.moveTo(dx, g.magTop);
      ctx.lineTo(dx, g.phaseBottom);
      ctx.stroke();
      ctx.fillStyle = COLORS.axisTextDim;
      ctx.textAlign = j === 0 ? 'left' : 'center';
      ctx.fillText(decadeLabels[j], dx, g.phaseBottom + 9);
      // 2..9 的次刻度短线
      for (var sub = 2; sub <= 9; sub++) {
        var sx = xOfFreq(sub * decades[j], g);
        if (sx < g.padL + g.plotW - 1) {
          ctx.beginPath();
          ctx.strokeStyle = 'rgba(158, 190, 220, 0.22)';
          ctx.moveTo(Math.round(sx) + 0.5, g.phaseBottom - 4);
          ctx.lineTo(Math.round(sx) + 0.5, g.phaseBottom);
          ctx.stroke();
        }
      }
    }
    // 采样 Bode 曲线
    var POINTS = 520;
    var magPts = [];
    var phasePts = [];
    var k;
    for (k = 0; k <= POINTS; k++) {
      var f = Math.pow(10, (g.logHi * k) / POINTS);
      var rr = Model.responseAt(d, f, state.A);
      var px = g.padL + g.plotW * k / POINTS;
      magPts.push({ x: px, db: rr.gainDb, rawDb: rr.gainDb });
      phasePts.push({ x: px, deg: rr.phaseDeg });
    }

    // 幅频曲线下面积
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(magPts[0].x, g.magBottom);
    for (k = 0; k < magPts.length; k++) { ctx.lineTo(magPts[k].x, yOfDb(magPts[k].db, g)); }
    ctx.lineTo(magPts[magPts.length - 1].x, g.magBottom);
    ctx.closePath();
    var magFill = ctx.createLinearGradient(0, g.magTop, 0, g.magBottom);
    magFill.addColorStop(0, 'rgba(255, 180, 84, 0.20)');
    magFill.addColorStop(1, 'rgba(255, 180, 84, 0.01)');
    ctx.fillStyle = magFill;
    ctx.fill();
    ctx.restore();

    // 当前频率竖线与 f0 标记
    var x0 = xOfFreq(d.f0, g);
    if (x0 >= g.padL && x0 <= g.padL + g.plotW) {
      ctx.save();
      ctx.strokeStyle = 'rgba(238, 246, 255, 0.34)';
      ctx.setLineDash([3, 4]);
      ctx.beginPath();
      ctx.moveTo(x0, g.magTop);
      ctx.lineTo(x0, g.phaseBottom);
      ctx.stroke();
      ctx.restore();
      // f0 标签
      ctx.save();
      ctx.font = '10px "DejaVu Sans Mono", "Consolas", monospace';
      ctx.fillStyle = 'rgba(238, 246, 255, 0.72)';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      var f0LabelX = clamp(x0, g.padL + 14, g.padL + g.plotW - 14);
      ctx.fillText('f₀', f0LabelX, g.magTop - 3);
      ctx.restore();
    }
    var xf = xOfFreq(stateF, g);
    ctx.save();
    ctx.strokeStyle = 'rgba(124, 183, 255, 0.56)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(xf, g.magTop);
    ctx.lineTo(xf, g.phaseBottom);
    ctx.stroke();
    ctx.restore();

    // 幅频曲线
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = COLORS.output;
    ctx.lineWidth = 2.3;
    ctx.shadowColor = 'rgba(255, 180, 84, 0.45)';
    ctx.shadowBlur = 9;
    ctx.beginPath();
    for (k = 0; k < magPts.length; k++) {
      var mx = magPts[k].x;
      var my = yOfDb(magPts[k].db, g);
      if (k === 0) { ctx.moveTo(mx, my); } else { ctx.lineTo(mx, my); }
    }
    ctx.stroke();
    ctx.restore();

    // 相频曲线
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = COLORS.phase;
    ctx.lineWidth = 2;
    ctx.shadowColor = 'rgba(95, 224, 211, 0.35)';
    ctx.shadowBlur = 7;
    ctx.beginPath();
    for (k = 0; k < phasePts.length; k++) {
      var qx = phasePts[k].x;
      var qy = yOfPhase(phasePts[k].deg, g);
      if (k === 0) { ctx.moveTo(qx, qy); } else { ctx.lineTo(qx, qy); }
    }
    ctx.stroke();
    ctx.restore();

    // 当前工作点
    drawBodeMarker(ctx, g, xf, r.gainDb, r.phaseDeg, COLORS.current);

    // 悬停游标与提示
    if (bodeHover) {
      var hx = xOfFreq(bodeHover.f, g);
      var hr = Model.responseAt(d, bodeHover.f, state.A);
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 226, 184, 0.7)';
      ctx.setLineDash([2, 3]);
      ctx.beginPath();
      ctx.moveTo(hx, g.magTop);
      ctx.lineTo(hx, g.phaseBottom);
      ctx.stroke();
      ctx.setLineDash([]);
      drawBodeMarker(ctx, g, hx, hr.gainDb, hr.phaseDeg, COLORS.hover);
      drawBodeTooltip(ctx, g, hx, bodeHover, hr);
      ctx.restore();
    }
  }

  function drawBodeMarker(ctx, g, x, gainDb, phaseDeg, color) {
    var my = yOfDb(gainDb, g);
    var py = yOfPhase(phaseDeg, g);
    [my, py].forEach(function (y) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, 6, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(5, 14, 25, 0.92)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x, y, 3.6, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.restore();
    });
  }

  function drawBodeTooltip(ctx, g, x, hover, hr) {
    var lines = [
      'f = ' + fmtFreq(hover.f),
      '|H| = ' + fmtDb(hr.gainDb, 2) + '  ×' + sig(hr.mag, 4),
      'φ = ' + fmtPhase(hr.phaseDeg, 1)
    ];
    ctx.save();
    ctx.font = '11px "DejaVu Sans Mono", "Consolas", monospace';
    var boxW = 0;
    lines.forEach(function (line) { boxW = Math.max(boxW, ctx.measureText(line).width); });
    boxW += 20;
    var boxH = lines.length * 17 + 14;
    var bx = x + 14;
    if (bx + boxW > g.padL + g.plotW - 4) { bx = x - boxW - 14; }
    bx = clamp(bx, g.padL + 4, g.padL + g.plotW - boxW - 4);
    var by = g.magTop + 10;
    roundedRect(ctx, bx, by, boxW, boxH, 8);
    ctx.fillStyle = 'rgba(5, 14, 25, 0.94)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 226, 184, 0.34)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    for (var i = 0; i < lines.length; i++) {
      ctx.fillStyle = i === 0 ? COLORS.hover : COLORS.white;
      ctx.fillText(lines[i], bx + 10, by + 9 + i * 17);
    }
    ctx.restore();
  }

  /* ============================================================
   *  CSV 导出
   * ============================================================ */
  function csvCell(v) {
    var s = String(v);
    return '"' + s.replace(/"/g, '""') + '"';
  }

  function exportCsv() {
    var d = current.design;
    var stamp = new Date();
    function pad2(n) { return n < 10 ? '0' + n : String(n); }
    var stampText = stamp.getFullYear() + pad2(stamp.getMonth() + 1) + pad2(stamp.getDate()) + '_' +
      pad2(stamp.getHours()) + pad2(stamp.getMinutes()) + pad2(stamp.getSeconds());
    var lines = [];
    lines.push([csvCell('SK·LAB 调参测试记录'), csvCell('Sallen-Key 二阶有源低通滤波器')].join(','));
    lines.push([csvCell('生成时间'), csvCell(stamp.toLocaleString('zh-CN'))].join(','));
    lines.push([csvCell('R (Ω)'), csvCell('C (F)'), csvCell('K'), csvCell('A (Vp)'), csvCell('f0 (Hz)'), csvCell('f-3dB (Hz)'), csvCell('Q')].join(','));
    lines.push([d.R, d.C, d.K, state.A, d.f0, d.f3, d.q].join(','));
    lines.push('');
    lines.push(['f/f0', 'f (Hz)', 'Input Vpp (V)', 'Output Vpp (V)', 'Gain (dB)', 'Gain relative to passband (dB)', 'Phase (deg)', 'Region'].map(csvCell).join(','));
    TEST_POINTS.forEach(function (m) {
      var f = d.f0 * m;
      var r = Model.responseAt(d, f, state.A);
      lines.push([m, f.toFixed(6), r.inVpp.toFixed(8), r.outVpp.toFixed(8), r.gainDb.toFixed(6), r.relativeDb.toFixed(6), r.phaseDeg.toFixed(6), regionFor(r.u).label].map(csvCell).join(','));
    });
    var csv = '\uFEFF' + lines.join('\r\n');
    var blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'SK-LAB_调参测试_' + stampText + '.csv';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    window.setTimeout(function () {
      try { document.body.removeChild(a); } catch (e) {}
      URL.revokeObjectURL(url);
    }, 800);
    var btn = els.btnExportCsv;
    if (btn) {
      var label = btn.querySelector('.btn-label');
      if (label) {
        var old = label.textContent;
        label.textContent = '已导出 CSV';
        window.setTimeout(function () { label.textContent = old; }, 1800);
      }
    }
  }

  /* ============================================================
   *  Tabs（实验档案）
   * ============================================================ */
  function selectTab(tabName, focus, ensureVisible) {
    els.tabButtons.forEach(function (btn) {
      var active = btn.getAttribute('data-report-tab') === tabName;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
      btn.setAttribute('tabindex', active ? '0' : '-1');
      if (active && focus) { btn.focus(); }
    });
    els.tabPanels.forEach(function (panel) {
      var active = panel.getAttribute('data-report-panel') === tabName;
      panel.hidden = !active;
    });
    if (ensureVisible && els.reportTabs) {
      var selected = els.tabButtons.filter(function (btn) {
        return btn.getAttribute('data-report-tab') === tabName;
      })[0];
      if (selected) {
        var box = els.reportTabs.getBoundingClientRect();
        var item = selected.getBoundingClientRect();
        if (item.left < box.left || item.right > box.right) {
          var delta = (item.left - box.left) - (box.width - item.width) / 2;
          try {
            els.reportTabs.scrollTo({ left: els.reportTabs.scrollLeft + delta, behavior: prefersReduced ? 'auto' : 'smooth' });
          } catch (err) {
            els.reportTabs.scrollLeft += delta;
          }
        }
      }
    }
  }

  function initTabs() {
    if (!els.tabButtons.length) { return; }
    els.tabButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        selectTab(btn.getAttribute('data-report-tab'), false, true);
      });
      btn.addEventListener('keydown', function (event) {
        var index = els.tabButtons.indexOf(btn);
        var next = null;
        if (event.key === 'ArrowRight') { next = (index + 1) % els.tabButtons.length; }
        else if (event.key === 'ArrowLeft') { next = (index - 1 + els.tabButtons.length) % els.tabButtons.length; }
        else if (event.key === 'Home') { next = 0; }
        else if (event.key === 'End') { next = els.tabButtons.length - 1; }
        if (next !== null) {
          event.preventDefault();
          selectTab(els.tabButtons[next].getAttribute('data-report-tab'), true, true);
        }
      });
    });
    var initial = 'tools';
    if (window.location.hash && /^#report-/.test(window.location.hash)) {
      initial = window.location.hash.replace('#report-', '');
    }
    if (els.tabButtons.some(function (b) { return b.getAttribute('data-report-tab') === initial; })) {
      selectTab(initial, false);
    } else {
      selectTab('tools', false);
    }
  }

  /* ============================================================
   *  运行 / 暂停
   * ============================================================ */
  function syncRunUi() {
    if (els.scopeState) { els.scopeState.textContent = running ? 'RUN' : 'HOLD'; }
    if (els.scopeScreen) { els.scopeScreen.classList.toggle('is-paused', !running); }
    if (els.btnRun) {
      els.btnRun.classList.toggle('is-paused', !running);
      els.btnRun.setAttribute('aria-label', running ? '暂停波形扫描' : '继续波形扫描');
    }
    if (els.btnRunLabel) { els.btnRunLabel.textContent = running ? '暂停扫描' : '继续扫描'; }
  }

  function tick(ts) {
    if (running) {
      if (!lastFrameTs) { lastFrameTs = ts; }
      var dt = Math.min(0.1, Math.max(0, (ts - lastFrameTs) / 1000));
      cursorPos = (cursorPos + dt * 0.23) % 1;
      drawScope();
    }
    lastFrameTs = ts;
    window.requestAnimationFrame(tick);
  }

  /* ============================================================
   *  事件绑定与尺寸响应
   * ============================================================ */
  function bindSliders() {
    if (els.ctrlF) {
      els.ctrlF.addEventListener('input', function () {
        stateF = sliderToFreq(Number(els.ctrlF.value));
        updateAll();
      });
    }
    if (els.ctrlA) {
      els.ctrlA.addEventListener('input', function () {
        state.A = Number(els.ctrlA.value);
        updateAll();
      });
    }
    if (els.ctrlR) {
      els.ctrlR.addEventListener('input', function () {
        state.R = R_VALUES[clamp(parseInt(els.ctrlR.value, 10) || 0, 0, R_VALUES.length - 1)];
        updateAll();
      });
    }
    if (els.ctrlC) {
      els.ctrlC.addEventListener('input', function () {
        state.C = C_VALUES[clamp(parseInt(els.ctrlC.value, 10) || 0, 0, C_VALUES.length - 1)];
        updateAll();
      });
    }
    if (els.ctrlK) {
      els.ctrlK.addEventListener('input', function () {
        state.K = Number(els.ctrlK.value);
        updateAll();
      });
    }
  }

  function bindButtons() {
    if (els.btnReset) {
      els.btnReset.addEventListener('click', function () {
        resetState();
        updateAll();
      });
    }
    els.presetBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        setGain(parseFloat(btn.getAttribute('data-preset')));
      });
    });
    els.freqJumpBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var mode = btn.getAttribute('data-freq-mode');
        var design = current.design;
        if (mode === '0.1f0') { setFrequency(design.f0 * 0.1); }
        else if (mode === 'f0') { setFrequency(design.f0); }
        else if (mode === 'f3') { setFrequency(design.f3); }
        else if (mode === '10f0') { setFrequency(design.f0 * 10); }
      });
    });
    if (els.btnRun) {
      els.btnRun.addEventListener('click', function () {
        running = !running;
        lastFrameTs = 0;
        syncRunUi();
        drawScope();
      });
    }
    if (els.btnExportCsv) {
      els.btnExportCsv.addEventListener('click', exportCsv);
    }
    if (els.testTableBody) {
      var activateRow = function (row) {
        if (!row || !row.getAttribute) { return; }
        var f = parseFloat(row.getAttribute('data-freq'));
        if (isFinite(f)) { setFrequency(f); }
      };
      els.testTableBody.addEventListener('click', function (event) {
        var row = event.target.closest ? event.target.closest('tr.test-row') : null;
        activateRow(row);
      });
      els.testTableBody.addEventListener('keydown', function (event) {
        if (event.key !== 'Enter' && event.key !== ' ') { return; }
        var row = event.target.closest ? event.target.closest('tr.test-row') : null;
        if (row) {
          event.preventDefault();
          activateRow(row);
        }
      });
    }
  }

  function bindBodeHover() {
    if (!bodeCanvas) { return; }
    function updateHover(event) {
      var rect = bodeCanvas.getBoundingClientRect();
      var x = event.clientX - rect.left;
      var y = event.clientY - rect.top;
      var g = bodeGeometryCache || bodeGeometry(rect.width, rect.height);
      if (x < g.padL || x > g.padL + g.plotW || y < g.magTop || y > g.phaseBottom) {
        if (bodeHover) { bodeHover = null; drawBode(); }
        return;
      }
      bodeHover = { f: clamp(freqOfX(x, g), F_MIN, F_MAX), x: x, y: y };
      drawBode();
    }
    bodeCanvas.addEventListener('pointermove', updateHover);
    bodeCanvas.addEventListener('pointerdown', function (event) {
      updateHover(event);
    });
    bodeCanvas.addEventListener('pointerleave', function () {
      if (bodeHover) { bodeHover = null; drawBode(); }
    });
    bodeCanvas.addEventListener('pointercancel', function () {
      if (bodeHover) { bodeHover = null; drawBode(); }
    });
  }

  function scheduleRedraw() {
    if (resizeScheduled) { return; }
    resizeScheduled = true;
    window.requestAnimationFrame(function () {
      resizeScheduled = false;
      drawScope();
      drawBode();
    });
  }

  function setupResize() {
    window.addEventListener('resize', scheduleRedraw);
    if (typeof ResizeObserver !== 'undefined') {
      var ro = new ResizeObserver(scheduleRedraw);
      var scopeWrap = scopeCanvas ? scopeCanvas.parentElement : null;
      var bodeWrap = bodeCanvas ? bodeCanvas.parentElement : null;
      if (scopeWrap) { ro.observe(scopeWrap); }
      if (bodeWrap) { ro.observe(bodeWrap); }
    }
  }

  /* ============================================================
   *  初始化
   * ============================================================ */
  function init() {
    cacheDom();
    scopeCanvas = els.scopeCanvas;
    bodeCanvas = els.bodeCanvas;
    scopeCtx = scopeCanvas ? scopeCanvas.getContext('2d') : null;
    bodeCtx = bodeCanvas ? bodeCanvas.getContext('2d') : null;

    // 滑块范围同步（确保与数据表一致）
    if (els.ctrlR) { els.ctrlR.min = '0'; els.ctrlR.max = String(R_VALUES.length - 1); els.ctrlR.step = '1'; }
    if (els.ctrlC) { els.ctrlC.min = '0'; els.ctrlC.max = String(C_VALUES.length - 1); els.ctrlC.step = '1'; }

    prefersReduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    running = !prefersReduced;

    resetState();
    bindSliders();
    bindButtons();
    initTabs();
    bindBodeHover();
    setupResize();
    syncRunUi();
    updateAll();

    window.requestAnimationFrame(tick);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();
