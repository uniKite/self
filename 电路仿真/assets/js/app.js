/*
 * TTL·LAB | 74LS161 & 74LS194 交互界面层
 * 原生 JavaScript，无第三方依赖。
 */
(function () {
  'use strict';

  var Model = window.TTLLabModel;
  if (!Model) { return; }

  var WINDOW = 10;
  var FREQ_MIN = 0.5;
  var FREQ_MAX = 10;
  var CHIP_NAME = { '161': '74LS161', '194': '74LS194' };
  var SIG_DESC = {
    clr: { name: 'CLR', text: '异步清零，低有效', activeLabel: '清零', inactiveLabel: '释放', lowActive: true },
    load: { name: 'LOAD', text: '同步置数，低有效', activeLabel: '置数', inactiveLabel: '释放', lowActive: true },
    enp: { name: 'ENP', text: '计数使能，高有效', activeLabel: '使能', inactiveLabel: '禁止', lowActive: false },
    ent: { name: 'ENT', text: '计数使能，高有效', activeLabel: '使能', inactiveLabel: '禁止', lowActive: false }
  };
  var BIT_INDEX_161 = { d0: 0, d1: 1, d2: 2, d3: 3 };
  var BIT_LABEL = { d3: 'D3', d2: 'D2', d1: 'D1', d0: 'D0', a: 'A', b: 'B', c: 'C', d: 'D', sr: 'SR', sl: 'SL' };
  var SEG_MAP = {
    '0': 'abcdef', '1': 'bc', '2': 'abged', '3': 'abgcd', '4': 'fgbc',
    '5': 'afgcd', '6': 'afgecd', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg',
    'A': 'abcefg', 'B': 'cdefg', 'C': 'adef', 'D': 'bcdeg', 'E': 'adefg', 'F': 'aefg'
  };

  var state = { activeChip: '161', chips: { '161': null, '194': null } };
  var els = {};
  var scopeCanvas = null;
  var scopeCtx = null;
  var prefersReduced = false;
  var lastFrameTs = 0;
  var resizeScheduled = false;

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

  if (!isAllowedDomain() || window.__TTLLAB_DOMAIN_OK__ !== true) {
    showDomainDenied(window.__TTLLAB_DOMAIN_REASON__ || (window.__TTLLAB_DOMAIN_OK__ === true ? 'frame' : 'host'));
    return;
  }
  /* DOMAIN_GUARD_END */

  /* ============================================================
   *  基础工具
   * ============================================================ */
  function $(id) { return document.getElementById(id); }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
  function hexOf(value) { return (value & 0xF).toString(16).toUpperCase(); }
  function bitsOfQ161(m) { return Model.toBits(m.q); }
  function bitsOfD161(m) { return Model.toBits(m.inputs.d); }
  function setText(el, text) { if (el) { el.textContent = text; } }
  function setPressed(btn, on) {
    if (!btn) { return; }
    btn.classList.toggle('is-active', !!on);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  }
  function forEachNode(list, fn) { Array.prototype.forEach.call(list, fn); }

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
    try { document.title = '访问受限 · TTL·LAB 数字电路实验台'; } catch (err2) {}
    var app = $('app');
    if (app) { app.setAttribute('hidden', 'hidden'); }
    var gate = $('domainGate');
    if (gate) { gate.removeAttribute('hidden'); }
    var link = $('gateOfficial');
    if (link) { link.href = 'https://pangxu.net/'; }
  }

  /* ============================================================
   *  模块状态与历史
   * ============================================================ */
  function snapshotFor(m) {
    if (m.id === '161') {
      return { q: m.q, rco: Model.rco161({ q: m.q }, m.inputs) };
    }
    return { q: m.q.slice() };
  }

  function fillHistory(m) {
    m.history = [];
    for (var i = 0; i < WINDOW; i++) { m.history.push(snapshotFor(m)); }
  }

  function pushHistory(m) {
    m.history.push(snapshotFor(m));
    while (m.history.length > WINDOW) { m.history.shift(); }
  }

  function refreshLastSnapshot(m) {
    if (!m.history.length) { return; }
    m.history[m.history.length - 1] = snapshotFor(m);
  }

  function make161() {
    var m = {
      id: '161',
      q: 0,
      inputs: { clr: 1, load: 1, enp: 1, ent: 1, d: 0 },
      clock: { mode: 'auto', running: true, freq: 2, phase: 0 },
      history: []
    };
    fillHistory(m);
    return m;
  }

  function make194() {
    var m = {
      id: '194',
      q: [0, 0, 0, 0],
      inputs: { clr: 1, s1: 0, s0: 0, a: 0, b: 0, c: 0, d: 0, sr: 0, sl: 0 },
      clock: { mode: 'manual', running: false, freq: 2, phase: 0 },
      history: []
    };
    fillHistory(m);
    return m;
  }

  function resetChip(chip) {
    state.chips[chip] = chip === '161' ? make161() : make194();
  }

  function triggerEdge(m) {
    if (m.id === '161') {
      m.q = Model.edge161({ q: m.q }, m.inputs).q;
    } else {
      m.q = Model.edge194({ q: m.q }, m.inputs).q;
    }
    pushHistory(m);
  }

  /** 输入改变后立即处理异步清零，并刷新组合输出 RCO。 */
  function applyAsyncEffects(m) {
    if (m.id === '161') {
      if (!m.inputs.clr && m.q !== 0) {
        m.q = 0;
        pushHistory(m);
      } else {
        refreshLastSnapshot(m);
      }
    } else if (!m.inputs.clr) {
      var nonzero = m.q[0] || m.q[1] || m.q[2] || m.q[3];
      if (nonzero) {
        m.q = [0, 0, 0, 0];
        pushHistory(m);
      }
    }
  }

  function modeOf194(inputs) { return Model.mode194(inputs); }

  /* ============================================================
   *  下一动作说明
   * ============================================================ */
  function nextAction161(m) {
    if (!m.inputs.clr) {
      return 'CLR=0：输出已立即清零（异步），不等待时钟。';
    }
    if (!m.inputs.load) {
      return '下一上升沿：并行置数，Q ← D3…D0 = ' + Model.bitsToString(bitsOfD161(m)) + '（0x' + hexOf(m.inputs.d) + '）。';
    }
    if (m.inputs.enp && m.inputs.ent) {
      var next = (m.q + 1) & 0xF;
      return '下一上升沿：加 1 计数，Q 将由 ' + Model.bitsToString(bitsOfQ161(m)) + ' 变为 ' + Model.bitsToString(Model.toBits(next)) + '。';
    }
    var missing = !m.inputs.enp && !m.inputs.ent ? 'ENP 与 ENT' : (!m.inputs.enp ? 'ENP' : 'ENT');
    return '使能无效（' + missing + '=0）：下一上升沿保持 Q = ' + Model.bitsToString(bitsOfQ161(m)) + '。';
  }

  function nextAction194(m) {
    if (!m.inputs.clr) {
      return 'CLR=0：QA…QD 已立即清零（异步），不等待时钟。';
    }
    var mode = modeOf194(m.inputs);
    if (mode === 0) {
      return '模式 00（保持）：时钟沿不改变 QA…QD。';
    }
    if (mode === 1) {
      return '下一上升沿右移：QA ← SR = ' + (m.inputs.sr ? '1' : '0') + '，QB ← QA，QC ← QB，QD ← QC。';
    }
    if (mode === 2) {
      return '下一上升沿左移：QD ← SL = ' + (m.inputs.sl ? '1' : '0') + '，QC ← QD，QB ← QC，QA ← QB。';
    }
    return '下一上升沿并行置数：QA…QD ← A B C D = ' +
      (m.inputs.a ? '1' : '0') + (m.inputs.b ? '1' : '0') + (m.inputs.c ? '1' : '0') + (m.inputs.d ? '1' : '0') + '。';
  }

  function clockText(m) {
    if (m.clock.mode === 'auto') {
      return m.clock.running ? '自动 · ' + m.clock.freq.toFixed(1) + ' Hz' : '自动 · 已暂停';
    }
    return '手动单步';
  }

  /* ============================================================
   *  控件同步
   * ============================================================ */
  function updateSignalButton(btn, key, value) {
    var meta = SIG_DESC[key];
    if (!btn || !meta) { return; }
    var level = value ? 1 : 0;
    var asserted = meta.lowActive ? !value : !!value;
    var label = asserted ? meta.activeLabel : meta.inactiveLabel;
    var levelEl = btn.querySelector('[data-bind="level"]');
    var stateEl = btn.querySelector('[data-bind="state"]');
    if (levelEl) { levelEl.textContent = String(level); }
    if (stateEl) { stateEl.textContent = label; }
    btn.classList.toggle('is-asserted', asserted);
    btn.setAttribute('aria-pressed', asserted ? 'true' : 'false');
    btn.setAttribute('aria-label', meta.name + '，' + meta.text + '，当前电平 ' + level + '，' + label);
  }

  function updateBitButton(btn, key, value) {
    if (!btn) { return; }
    var level = value ? 1 : 0;
    var strong = btn.querySelector('strong');
    if (strong) { strong.textContent = String(level); }
    btn.classList.toggle('is-high', !!level);
    btn.setAttribute('aria-pressed', level ? 'true' : 'false');
    btn.setAttribute('aria-label', (BIT_LABEL[key] || key) + '，当前 ' + level);
  }

  function syncClockUi(panel, m) {
    var chip = m.id;
    var modeButtons = panel.querySelectorAll('[data-clock-mode]');
    forEachNode(modeButtons, function (btn) {
      var on = btn.getAttribute('data-clock-mode') === m.clock.mode;
      setPressed(btn, on);
    });
    var autoBox = panel.querySelector('[data-auto-only]');
    if (autoBox) { autoBox.hidden = m.clock.mode !== 'auto'; }
    var slider = panel.querySelector('[data-clock-freq]');
    if (slider) {
      slider.value = String(m.clock.freq);
      var pct = (m.clock.freq - FREQ_MIN) / (FREQ_MAX - FREQ_MIN) * 100;
      slider.style.setProperty('--fill', pct.toFixed(2) + '%');
      slider.setAttribute('aria-valuetext', m.clock.freq.toFixed(1) + ' 赫兹');
    }
    var freqOut = panel.querySelector('[data-bind="freq"]');
    if (freqOut) { freqOut.textContent = m.clock.freq.toFixed(1) + ' Hz'; }
    var runLabel = panel.querySelector('[data-bind="runLabel"]');
    if (runLabel) { runLabel.textContent = m.clock.running ? '暂停时钟' : '继续时钟'; }
    var runBtn = panel.querySelector('[data-action="run"]');
    if (runBtn) { runBtn.setAttribute('aria-label', (m.clock.running ? '暂停 ' : '继续 ') + CHIP_NAME[chip] + ' 自动时钟'); }
    var hint = panel.querySelector('[data-bind="clockHint"]');
    if (hint) {
      var period = 1 / m.clock.freq;
      if (m.clock.mode === 'manual') {
        hint.textContent = '手动模式：点击“单步时钟”产生一个上升沿。';
      } else if (m.clock.running) {
        hint.textContent = '自动时钟运行中：每 ' + period.toFixed(2) + ' s 产生一个上升沿。';
      } else {
        hint.textContent = '自动时钟已暂停：点击“继续时钟”恢复，或用“单步时钟”逐拍观察。';
      }
    }
  }

  function updateSvgBit(panel, key, value) {
    var g = panel.querySelector('[data-sch-bit="' + key + '"]');
    if (!g) { return; }
    var level = value ? 1 : 0;
    g.classList.toggle('is-high', !!level);
    var valEl = g.querySelector('[data-sch-val]');
    if (valEl) { valEl.textContent = String(level); }
  }

  function updateSvgSignal(panel, key, value) {
    var g = panel.querySelector('[data-sch-signal="' + key + '"]');
    var meta = SIG_DESC[key];
    if (!g || !meta) { return; }
    var asserted = meta.lowActive ? !value : !!value;
    g.classList.toggle('is-asserted', asserted);
    var valEl = g.querySelector('[data-sch-val]');
    if (valEl) { valEl.textContent = value ? '1' : '0'; }
  }

  function updateSvgLed(panel, key, value) {
    var led = panel.querySelector('[data-sch-led="' + key + '"]');
    if (led) { led.classList.toggle('is-high', !!value); }
  }

  function renderPanel161(panel, m) {
    syncClockUi(panel, m);

    forEachNode(panel.querySelectorAll('[data-signal]'), function (btn) {
      var key = btn.getAttribute('data-signal');
      var value = m.inputs[key];
      updateSignalButton(btn, key, value);
      updateSvgSignal(panel, key, value);
    });

    forEachNode(panel.querySelectorAll('[data-bit]'), function (btn) {
      var key = btn.getAttribute('data-bit');
      var value = (m.inputs.d >> BIT_INDEX_161[key]) & 1;
      updateBitButton(btn, key, value);
      updateSvgBit(panel, key, value);
    });

    var clockVal = panel.querySelector('[data-sch-clock-val]');
    if (clockVal) { clockVal.textContent = m.clock.mode === 'auto' ? '自动' : '手动'; }

    var qBits = bitsOfQ161(m);
    updateSvgLed(panel, 'q3', qBits[0]);
    updateSvgLed(panel, 'q2', qBits[1]);
    updateSvgLed(panel, 'q1', qBits[2]);
    updateSvgLed(panel, 'q0', qBits[3]);
    var rco = Model.rco161({ q: m.q }, m.inputs);
    updateSvgLed(panel, 'rco', rco);

    var desc = panel.querySelector('#sch161Desc');
    if (desc) {
      desc.textContent = '74LS161 功能测试电路。当前 CLR=' + m.inputs.clr +
        '，LOAD=' + m.inputs.load + '，ENP=' + m.inputs.enp + '，ENT=' + m.inputs.ent +
        '，D3..D0=' + Model.bitsToString(bitsOfD161(m)) +
        '，Q3..Q0=' + Model.bitsToString(qBits) + '，RCO=' + rco + '。';
    }
  }

  function renderPanel194(panel, m) {
    syncClockUi(panel, m);

    var clrBtn = panel.querySelector('[data-signal="clr"]');
    if (clrBtn) {
      updateSignalButton(clrBtn, 'clr', m.inputs.clr);
      updateSvgSignal(panel, 'clr', m.inputs.clr);
    }

    var mode = modeOf194(m.inputs);
    forEachNode(panel.querySelectorAll('[data-mode]'), function (btn) {
      var on = parseInt(btn.getAttribute('data-mode'), 10) === mode;
      setPressed(btn, on);
    });

    ['a', 'b', 'c', 'd', 'sr', 'sl'].forEach(function (key) {
      var btn = panel.querySelector('[data-bit="' + key + '"]');
      if (btn) { updateBitButton(btn, key, m.inputs[key]); }
      updateSvgBit(panel, key, m.inputs[key]);
    });

    var clockVal = panel.querySelector('[data-sch-clock-val]');
    if (clockVal) { clockVal.textContent = m.clock.mode === 'auto' ? '自动' : '手动'; }

    var modeCode = panel.querySelector('[data-sch-mode-code]');
    var modeName = panel.querySelector('[data-sch-mode-name]');
    if (modeCode) { modeCode.textContent = String(m.inputs.s1) + String(m.inputs.s0); }
    if (modeName) { modeName.textContent = Model.modeName194(mode); }

    updateSvgLed(panel, 'qa', m.q[0]);
    updateSvgLed(panel, 'qb', m.q[1]);
    updateSvgLed(panel, 'qc', m.q[2]);
    updateSvgLed(panel, 'qd', m.q[3]);

    var desc = panel.querySelector('#sch194Desc');
    if (desc) {
      desc.textContent = '74LS194 功能测试电路。当前 CLR=' + m.inputs.clr +
        '，S1 S0=' + String(m.inputs.s1) + String(m.inputs.s0) + '（' + Model.modeName194(mode) + '）' +
        '，QA..QD=' + Model.bitsToString(m.q) + '。';
    }
  }

  /* ============================================================
   *  首屏与观测台
   * ============================================================ */
  function renderHero() {
    var chip = state.activeChip;
    var m = state.chips[chip];
    var chipName = CHIP_NAME[chip];

    setText(els.heroChipTag, chipName);
    setText(els.heroClock, clockText(m));

    if (chip === '161') {
      var bits = bitsOfQ161(m);
      var rco = Model.rco161({ q: m.q }, m.inputs);
      els.heroValueLabel.textContent = 'Q3…Q0 输出';
      els.heroValue.textContent = Model.bitsToString(bits);
      els.heroValueSub.textContent = 'DEC ' + m.q + ' · HEX 0x' + hexOf(m.q);
      els.heroAuxLabel.textContent = 'RCO 进位';
      els.heroAuxValue.textContent = String(rco);
      els.heroAuxValue.classList.remove('is-text');
      els.heroNext.textContent = nextAction161(m);
    } else {
      var mode = modeOf194(m.inputs);
      els.heroValueLabel.textContent = 'QA QB QC QD 输出';
      els.heroValue.textContent = Model.bitsToString(m.q);
      els.heroValueSub.textContent = 'HEX 0x' + hexOf(Model.fromBits(m.q)) + ' · S1 S0 = ' + String(m.inputs.s1) + String(m.inputs.s0);
      els.heroAuxLabel.textContent = '工作模式';
      els.heroAuxValue.textContent = Model.modeName194(mode);
      els.heroAuxValue.classList.add('is-text');
      els.heroNext.textContent = nextAction194(m);
    }
  }

  function renderObservation() {
    var chip = state.activeChip;
    var m = state.chips[chip];
    var chipName = CHIP_NAME[chip];
    var bits = chip === '161' ? bitsOfQ161(m) : m.q;
    var labels = chip === '161' ? ['Q3', 'Q2', 'Q1', 'Q0'] : ['QA', 'QB', 'QC', 'QD'];

    setText(els.obsChipBadge, chipName);

    forEachNode(document.querySelectorAll('[data-obs-bit]'), function (el) {
      var idx = parseInt(el.getAttribute('data-obs-bit'), 10);
      var strong = el.querySelector('strong');
      var small = el.querySelector('small');
      if (strong) { strong.textContent = String(bits[idx]); }
      if (small) { small.textContent = labels[idx]; }
      el.classList.toggle('is-high', !!bits[idx]);
    });

    els.obsExtra161.hidden = chip !== '161';
    els.obsExtra194.hidden = chip !== '194';

    if (chip === '161') {
      var rco = Model.rco161({ q: m.q }, m.inputs);
      setText(els.obsValueBig, '0x' + hexOf(m.q));
      setText(els.obsValueSub, 'DEC ' + m.q);
      setText(els.obsAuxLabel, 'RCO 进位');
      setText(els.obsAuxValue, String(rco));
      els.obsAuxValue.classList.remove('is-text');
      els.obsAuxLamp.hidden = false;
      els.obsAuxLamp.classList.toggle('is-on', !!rco);
      els.obsNextText.textContent = nextAction161(m);
      setText(els.scopeSub, 'CLK · Q0–Q3 · RCO');
      updateSevenSeg(hexOf(m.q));
    } else {
      var mode = modeOf194(m.inputs);
      var nextQ = Model.edge194({ q: m.q }, m.inputs).q;
      setText(els.obsValueBig, '0x' + hexOf(Model.fromBits(m.q)));
      setText(els.obsValueSub, 'BIN ' + Model.bitsToString(m.q));
      setText(els.obsAuxLabel, '下一状态');
      setText(els.obsAuxValue, Model.bitsToString(nextQ));
      els.obsAuxValue.classList.remove('is-text');
      els.obsAuxLamp.hidden = true;
      setText(els.obsModeLabel, Model.modeName194(mode));
      setText(els.obsModeCode, 'S1 S0 = ' + String(m.inputs.s1) + String(m.inputs.s0));
      els.obsNextText.textContent = nextAction194(m);
      setText(els.scopeSub, 'CLK · QA–QD');
    }

    setText(els.scopeMode, clockText(m));
    if (els.scopeCanvas) {
      els.scopeCanvas.setAttribute('aria-label', chipName + ' 的时序波形：CLK 与 ' +
        (chip === '161' ? 'Q0 到 Q3 及 RCO' : 'QA 到 QD') + '，最近 10 个时钟周期。当前状态 ' + Model.bitsToString(bits) + '。');
    }
  }

  function updateSevenSeg(hexChar) {
    var on = SEG_MAP[hexChar] || '';
    forEachNode(document.querySelectorAll('.seg-group line[data-seg]'), function (line) {
      var seg = line.getAttribute('data-seg');
      line.classList.toggle('is-on', on.indexOf(seg) >= 0);
    });
  }

  /* ============================================================
   *  功能表、状态条与测试状态
   * ============================================================ */
  function buildStateStrip() {
    var strip = $('stateStrip161');
    if (!strip) { return; }
    var html = '';
    for (var i = 0; i < 16; i++) {
      html += '<span class="state-cell" data-state="' + i + '">' + hexOf(i) + '</span>';
    }
    strip.innerHTML = html;
  }

  function activeFn161(inputs) {
    if (!inputs.clr) { return 'clear'; }
    if (!inputs.load) { return 'load'; }
    if (inputs.enp && inputs.ent) { return 'count'; }
    if (!inputs.enp) { return 'hold-enp'; }
    return 'hold-ent';
  }

  function activeFn194(inputs) {
    if (!inputs.clr) { return 'clear'; }
    return ['hold', 'right', 'left', 'load'][modeOf194(inputs)];
  }

  function renderFunctionTables() {
    var m161 = state.chips['161'];
    var m194 = state.chips['194'];

    var fn161 = activeFn161(m161.inputs);
    forEachNode(document.querySelectorAll('[data-fn161]'), function (row) {
      row.classList.toggle('is-active', row.getAttribute('data-fn161') === fn161);
    });

    var fn194 = activeFn194(m194.inputs);
    forEachNode(document.querySelectorAll('[data-fn194]'), function (row) {
      row.classList.toggle('is-active', row.getAttribute('data-fn194') === fn194);
    });

    forEachNode(document.querySelectorAll('#stateStrip161 .state-cell'), function (cell) {
      var value = parseInt(cell.getAttribute('data-state'), 10);
      cell.classList.toggle('is-current', value === m161.q);
    });

    setText(els.stateStrip161Now, '当前：0x' + hexOf(m161.q));
    setText(els.stateStrip161Note, '当前 Q = 0x' + hexOf(m161.q) + '（' + Model.bitsToString(bitsOfQ161(m161)) +
      '），下一状态 0x' + hexOf((m161.q + 1) & 0xF) + '（' + Model.bitsToString(Model.toBits((m161.q + 1) & 0xF)) + '）。');

    if (els.fn194Status) {
      var mode = modeOf194(m194.inputs);
      var strong = els.fn194Status.querySelector('strong');
      var small = els.fn194Status.querySelector('small');
      if (strong) { strong.textContent = Model.modeName194(mode); }
      if (small) { small.textContent = 'S1 S0 = ' + String(m194.inputs.s1) + String(m194.inputs.s0) + ' · QA…QD = ' + Model.bitsToString(m194.q); }
    }
  }

  /* ============================================================
   *  时序波形（Canvas 2D）
   * ============================================================ */
  function setupScope() {
    scopeCanvas = $('scopeCanvas');
    scopeCtx = scopeCanvas ? scopeCanvas.getContext('2d') : null;
  }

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

  function scopeRows(chip) {
    if (chip === '161') {
      return [
        { kind: 'clk', label: 'CLK', color: '#ffb454' },
        { kind: 'qbit', bit: 0, label: 'Q0', color: '#5fe0c3' },
        { kind: 'qbit', bit: 1, label: 'Q1', color: '#5fe0c3' },
        { kind: 'qbit', bit: 2, label: 'Q2', color: '#5fe0c3' },
        { kind: 'qbit', bit: 3, label: 'Q3', color: '#5fe0c3' },
        { kind: 'rco', label: 'RCO', color: '#ff9f6b' }
      ];
    }
    return [
      { kind: 'clk', label: 'CLK', color: '#ffb454' },
      { kind: 'qbit', index: 0, label: 'QA', color: '#5fe0c3' },
      { kind: 'qbit', index: 1, label: 'QB', color: '#6aa9ff' },
      { kind: 'qbit', index: 2, label: 'QC', color: '#b8e986' },
      { kind: 'qbit', index: 3, label: 'QD', color: '#ffd166' }
    ];
  }

  function scopeValue(row, snap, chip) {
    if (chip === '161') {
      if (row.kind === 'qbit') { return (snap.q >> row.bit) & 1; }
      if (row.kind === 'rco') { return snap.rco ? 1 : 0; }
    } else {
      return snap.q[row.index] ? 1 : 0;
    }
    return 0;
  }

  function drawScope() {
    if (!scopeCanvas || !scopeCtx) { return; }
    var chip = state.activeChip;
    var m = state.chips[chip];
    if (!m) { return; }
    var fit = fitCanvas(scopeCanvas, scopeCtx);
    if (!fit) { return; }
    var w = fit.w;
    var h = fit.h;
    var ctx = scopeCtx;

    ctx.clearRect(0, 0, w, h);
    var bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#071624');
    bg.addColorStop(1, '#040c16');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    var padL = w < 560 ? 46 : 58;
    var padR = 14;
    var padT = 14;
    var padB = 27;
    var plotW = w - padL - padR;
    var plotH = h - padT - padB;
    if (plotW < 40 || plotH < 40) { return; }

    var cellW = plotW / WINDOW;
    var rows = scopeRows(chip);
    var rowH = plotH / rows.length;

    // 最新周期高亮
    ctx.fillStyle = 'rgba(255, 180, 84, 0.045)';
    ctx.fillRect(padL + plotW - cellW, padT, cellW, plotH);

    // 网格
    var i;
    for (i = 0; i <= WINDOW; i++) {
      var gx = Math.round(padL + i * cellW) + 0.5;
      ctx.strokeStyle = 'rgba(158, 190, 220, 0.07)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(gx, padT);
      ctx.lineTo(gx, padT + plotH);
      ctx.stroke();
    }
    for (i = 0; i <= rows.length; i++) {
      var gy = Math.round(padT + i * rowH) + 0.5;
      ctx.strokeStyle = 'rgba(158, 190, 220, 0.06)';
      ctx.beginPath();
      ctx.moveTo(padL, gy);
      ctx.lineTo(padL + plotW, gy);
      ctx.stroke();
    }

    // 最新周期标记
    var markerX = padL + plotW - cellW / 2;
    ctx.fillStyle = 'rgba(255, 180, 84, 0.75)';
    ctx.beginPath();
    ctx.moveTo(markerX - 4, padT);
    ctx.lineTo(markerX + 4, padT);
    ctx.lineTo(markerX, padT + 5);
    ctx.closePath();
    ctx.fill();

    // 周期刻度
    ctx.font = '9px "DejaVu Sans Mono", "Consolas", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    for (i = 0; i < WINDOW; i++) {
      var label = i === WINDOW - 1 ? '当前' : ('T-' + (WINDOW - 1 - i));
      ctx.fillStyle = i === WINDOW - 1 ? 'rgba(255, 190, 110, 0.85)' : 'rgba(111, 139, 162, 0.9)';
      ctx.fillText(label, padL + i * cellW + cellW / 2, h - 8);
    }

    // 行波形
    for (var r = 0; r < rows.length; r++) {
      var row = rows[r];
      var centerY = padT + rowH * (r + 0.5);
      var yHigh = centerY - rowH * 0.25;
      var yLow = centerY + rowH * 0.25;

      // 行标签
      ctx.font = '10.5px "DejaVu Sans Mono", "Consolas", monospace';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = row.color;
      ctx.fillText(row.label, padL - 9, centerY);

      ctx.save();
      ctx.strokeStyle = row.color;
      ctx.lineWidth = 2;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.shadowColor = 'rgba(79, 224, 160, 0.14)';
      ctx.shadowBlur = 4;

      if (row.kind === 'clk') {
        ctx.beginPath();
        ctx.moveTo(padL, yLow);
        ctx.lineTo(padL, yHigh);
        for (i = 0; i < WINDOW; i++) {
          var cx0 = padL + i * cellW;
          var cx1 = cx0 + cellW;
          var hi = cx0 + cellW * 0.45;
          ctx.lineTo(hi, yHigh);
          ctx.lineTo(hi, yLow);
          ctx.lineTo(cx1, yLow);
          if (i < WINDOW - 1) { ctx.lineTo(cx1, yHigh); }
        }
        ctx.stroke();
      } else {
        ctx.beginPath();
        for (i = 0; i < WINDOW; i++) {
          var x0 = padL + i * cellW;
          var x1 = x0 + cellW;
          var value = scopeValue(row, m.history[i], chip);
          var y = value ? yHigh : yLow;
          if (i === 0) { ctx.moveTo(x0, y); } else { ctx.lineTo(x0, y); }
          ctx.lineTo(x1, y);
        }
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  function scheduleDraw() {
    if (resizeScheduled) { return; }
    resizeScheduled = true;
    window.requestAnimationFrame(function () {
      resizeScheduled = false;
      drawScope();
    });
  }

  /* ============================================================
   *  输出与全局刷新
   * ============================================================ */
  function refresh() {
    renderPanel161(els.panel161, state.chips['161']);
    renderPanel194(els.panel194, state.chips['194']);
    renderHero();
    renderObservation();
    renderFunctionTables();
    drawScope();
  }

  /* ============================================================
   *  用户操作
   * ============================================================ */
  function switchChip(chip) {
    if (!state.chips[chip]) { return; }
    state.activeChip = chip;
    forEachNode(document.querySelectorAll('[data-chip-tab]'), function (btn) {
      var active = btn.getAttribute('data-chip-tab') === chip;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
      btn.setAttribute('tabindex', active ? '0' : '-1');
    });
    forEachNode(document.querySelectorAll('[data-chip-panel]'), function (panel) {
      var active = panel.getAttribute('data-chip-panel') === chip;
      panel.hidden = !active;
      panel.classList.toggle('is-active', active);
    });
    refresh();
  }

  function setClockMode(m, mode) {
    if (m.clock.mode === mode) { return; }
    m.clock.mode = mode;
    if (mode === 'auto') {
      m.clock.running = true;
      m.clock.phase = 0;
    } else {
      m.clock.running = false;
    }
  }

  function applyPreset(m, name) {
    var clk = m.clock;
    clk.mode = 'manual';
    clk.running = false;
    clk.phase = 0;
    if (m.id === '161') {
      if (name === 'clear') {
        m.inputs.clr = 0;
        m.inputs.load = 1;
        m.inputs.enp = 1;
        m.inputs.ent = 1;
      } else if (name === 'load1010') {
        m.inputs.clr = 1;
        m.inputs.load = 0;
        m.inputs.enp = 1;
        m.inputs.ent = 1;
        m.inputs.d = 10;
      } else if (name === 'count') {
        m.inputs.clr = 1;
        m.inputs.load = 1;
        m.inputs.enp = 1;
        m.inputs.ent = 1;
        clk.mode = 'auto';
        clk.running = true;
      } else if (name === 'hold') {
        m.inputs.clr = 1;
        m.inputs.load = 1;
        m.inputs.enp = 0;
        m.inputs.ent = 1;
      }
      applyAsyncEffects(m);
    } else {
      if (name === 'clear') {
        m.inputs.clr = 0;
        m.inputs.s1 = 0;
        m.inputs.s0 = 0;
      } else if (name === 'load1010') {
        m.inputs.clr = 1;
        m.inputs.s1 = 1;
        m.inputs.s0 = 1;
        m.inputs.a = 1;
        m.inputs.b = 0;
        m.inputs.c = 1;
        m.inputs.d = 0;
      } else if (name === 'right') {
        m.inputs.clr = 1;
        m.inputs.s1 = 0;
        m.inputs.s0 = 1;
        m.inputs.sr = 1;
        m.inputs.sl = 0;
      } else if (name === 'left') {
        m.inputs.clr = 1;
        m.inputs.s1 = 1;
        m.inputs.s0 = 0;
        m.inputs.sl = 1;
        m.inputs.sr = 0;
      } else if (name === 'hold') {
        m.inputs.clr = 1;
        m.inputs.s1 = 0;
        m.inputs.s0 = 0;
      }
      applyAsyncEffects(m);
    }
  }

  function handlePanelClick(panel, target) {
    var chip = panel.getAttribute('data-chip-panel');
    var m = state.chips[chip];
    if (!m) { return; }

    var presetEl = target.closest('button[data-preset]');
    if (presetEl) {
      applyPreset(m, presetEl.getAttribute('data-preset'));
      refresh();
      return;
    }

    var actionEl = target.closest('button[data-action]');
    if (actionEl) {
      var action = actionEl.getAttribute('data-action');
      if (action === 'reset') {
        resetChip(chip);
      } else if (action === 'step') {
        triggerEdge(m);
        if (m.clock.mode === 'auto') { m.clock.phase = 0; }
      } else if (action === 'run') {
        m.clock.running = !m.clock.running;
        if (m.clock.running) { m.clock.phase = 0; }
      }
      refresh();
      return;
    }

    var clockModeEl = target.closest('button[data-clock-mode]');
    if (clockModeEl) {
      setClockMode(m, clockModeEl.getAttribute('data-clock-mode'));
      refresh();
      return;
    }

    var signalEl = target.closest('button[data-signal]');
    if (signalEl) {
      var sig = signalEl.getAttribute('data-signal');
      if (sig === 'clr' || (m.id === '161' && (sig === 'load' || sig === 'enp' || sig === 'ent'))) {
        m.inputs[sig] = m.inputs[sig] ? 0 : 1;
        applyAsyncEffects(m);
      }
      refresh();
      return;
    }

    var bitEl = target.closest('button[data-bit]');
    if (bitEl) {
      var key = bitEl.getAttribute('data-bit');
      if (m.id === '161' && Object.prototype.hasOwnProperty.call(BIT_INDEX_161, key)) {
        m.inputs.d ^= (1 << BIT_INDEX_161[key]);
      } else if (m.id === '194' && (key === 'a' || key === 'b' || key === 'c' || key === 'd' || key === 'sr' || key === 'sl')) {
        m.inputs[key] = m.inputs[key] ? 0 : 1;
      }
      refresh();
      return;
    }

    var modeEl = target.closest('button[data-mode]');
    if (modeEl && m.id === '194') {
      var mode = parseInt(modeEl.getAttribute('data-mode'), 10);
      m.inputs.s1 = (mode >> 1) & 1;
      m.inputs.s0 = mode & 1;
      refresh();
    }
  }

  /* ============================================================
   *  自动时钟
   * ============================================================ */
  function tick(now) {
    var m = state.chips[state.activeChip];
    if (m && m.clock.mode === 'auto' && m.clock.running) {
      var dt = lastFrameTs ? Math.min(0.1, Math.max(0, (now - lastFrameTs) / 1000)) : 0;
      m.clock.phase += dt;
      var period = 1 / m.clock.freq;
      var changed = false;
      while (m.clock.phase >= period) {
        m.clock.phase -= period;
        triggerEdge(m);
        changed = true;
      }
      if (changed) { refresh(); }
    }
    lastFrameTs = now;
    window.requestAnimationFrame(tick);
  }

  /* ============================================================
   *  页签（实验档案）
   * ============================================================ */
  function selectReportTab(name, focus, ensureVisible) {
    var buttons = els.reportTabs;
    if (!buttons) { return; }
    forEachNode(buttons, function (btn) {
      var active = btn.getAttribute('data-report-tab') === name;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
      btn.setAttribute('tabindex', active ? '0' : '-1');
      if (active && focus) { btn.focus(); }
    });
    forEachNode(document.querySelectorAll('[data-report-panel]'), function (panel) {
      panel.hidden = panel.getAttribute('data-report-panel') !== name;
    });
    if (ensureVisible) {
      var selected = null;
      for (var i = 0; i < buttons.length; i++) {
        if (buttons[i].getAttribute('data-report-tab') === name) { selected = buttons[i]; break; }
      }
      if (selected) {
        var box = els.reportTabBox.getBoundingClientRect();
        var item = selected.getBoundingClientRect();
        if (item.left < box.left || item.right > box.right) {
          var delta = (item.left - box.left) - (box.width - item.width) / 2;
          try {
            els.reportTabBox.scrollTo({ left: els.reportTabBox.scrollLeft + delta, behavior: prefersReduced ? 'auto' : 'smooth' });
          } catch (err) {
            els.reportTabBox.scrollLeft += delta;
          }
        }
      }
    }
  }

  function initReportTabs() {
    els.reportTabs = Array.prototype.slice.call(document.querySelectorAll('[data-report-tab]'));
    els.reportTabBox = $('reportTabs');
    if (!els.reportTabs.length) { return; }
    els.reportTabs.forEach(function (btn) {
      btn.addEventListener('click', function () {
        selectReportTab(btn.getAttribute('data-report-tab'), false, true);
      });
      btn.addEventListener('keydown', function (event) {
        var idx = els.reportTabs.indexOf(btn);
        var next = null;
        if (event.key === 'ArrowRight') { next = (idx + 1) % els.reportTabs.length; }
        else if (event.key === 'ArrowLeft') { next = (idx - 1 + els.reportTabs.length) % els.reportTabs.length; }
        else if (event.key === 'Home') { next = 0; }
        else if (event.key === 'End') { next = els.reportTabs.length - 1; }
        if (next !== null) {
          event.preventDefault();
          selectReportTab(els.reportTabs[next].getAttribute('data-report-tab'), true, true);
        }
      });
    });
    var initial = 'tools';
    if (window.location.hash && /^#report-/.test(window.location.hash)) {
      initial = window.location.hash.replace('#report-', '');
    }
    if (els.reportTabs.some(function (b) { return b.getAttribute('data-report-tab') === initial; })) {
      selectReportTab(initial, false, false);
    } else {
      selectReportTab('tools', false, false);
    }
  }

  /* ============================================================
   *  初始化与事件绑定
   * ============================================================ */
  function initChipTabs() {
    var tabs = Array.prototype.slice.call(document.querySelectorAll('[data-chip-tab]'));
    tabs.forEach(function (btn, idx) {
      btn.addEventListener('click', function () {
        switchChip(btn.getAttribute('data-chip-tab'));
      });
      btn.addEventListener('keydown', function (event) {
        var next = null;
        if (event.key === 'ArrowRight') { next = (idx + 1) % tabs.length; }
        else if (event.key === 'ArrowLeft') { next = (idx - 1 + tabs.length) % tabs.length; }
        else if (event.key === 'Home') { next = 0; }
        else if (event.key === 'End') { next = tabs.length - 1; }
        if (next !== null) {
          event.preventDefault();
          switchChip(tabs[next].getAttribute('data-chip-tab'));
          tabs[next].focus();
        }
      });
    });
  }

  function initResize() {
    window.addEventListener('resize', scheduleDraw);
    if (typeof ResizeObserver !== 'undefined') {
      var wrap = scopeCanvas ? scopeCanvas.parentElement : null;
      if (wrap) {
        var ro = new ResizeObserver(scheduleDraw);
        ro.observe(wrap);
      }
    }
  }

  function init() {
    els.panel161 = $('panel161');
    els.panel194 = $('panel194');
    els.heroChipTag = $('heroChipTag');
    els.heroClock = $('heroClock');
    els.heroValueLabel = $('heroValueLabel');
    els.heroValue = $('heroValue');
    els.heroValueSub = $('heroValueSub');
    els.heroAuxLabel = $('heroAuxLabel');
    els.heroAuxValue = $('heroAuxValue');
    els.heroNext = $('heroNext');
    els.obsChipBadge = $('obsChipBadge');
    els.obsExtra161 = $('obsExtra161');
    els.obsExtra194 = $('obsExtra194');
    els.obsValueBig = $('obsValueBig');
    els.obsValueSub = $('obsValueSub');
    els.obsAuxLabel = $('obsAuxLabel');
    els.obsAuxValue = $('obsAuxValue');
    els.obsAuxLamp = $('obsAuxLamp');
    els.obsNextText = $('obsNextText');
    els.obsModeLabel = $('obsModeLabel');
    els.obsModeCode = $('obsModeCode');
    els.scopeSub = $('scopeSub');
    els.scopeMode = $('scopeMode');
    els.scopeFoot = $('scopeFoot');
    els.scopeCanvas = $('scopeCanvas');
    els.stateStrip161Now = $('stateStrip161Now');
    els.stateStrip161Note = $('stateStrip161Note');
    els.fn194Status = $('fn194Status');

    prefersReduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

    state.chips['161'] = make161();
    state.chips['194'] = make194();
    buildStateStrip();
    setupScope();
    initChipTabs();
    initReportTabs();
    initResize();

    document.addEventListener('click', function (event) {
      var target = event.target;
      if (!(target instanceof Element)) { return; }
      var panel = target.closest('[data-chip-panel]');
      if (!panel) { return; }
      handlePanelClick(panel, target);
    });

    document.addEventListener('input', function (event) {
      var target = event.target;
      if (!(target instanceof Element) || !target.matches('[data-clock-freq]')) { return; }
      var panel = target.closest('[data-chip-panel]');
      if (!panel) { return; }
      var m = state.chips[panel.getAttribute('data-chip-panel')];
      if (!m) { return; }
      var value = parseFloat(target.value);
      if (!isFinite(value)) { return; }
      m.clock.freq = clamp(value, FREQ_MIN, FREQ_MAX);
      m.clock.phase = 0;
      refresh();
    });

    refresh();
    window.requestAnimationFrame(tick);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();
