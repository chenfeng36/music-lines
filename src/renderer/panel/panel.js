(() => {
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  let settings = null;

  const ICONS = {
    floating: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="8" width="18" height="8" rx="2.5"/><path d="M7 12.5V11M10 13V10M13 13V9.5M16 12.5V11"/></svg>',
    edge: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="10" rx="2" stroke-dasharray="3 3"/><rect x="3" y="18" width="18" height="2.5" rx="1.25" fill="currentColor" stroke="none"/></svg>',
    spectrum: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M5 19v-7M10 19V5M15 19v-9M20 19v-5"/></svg>',
    geometry: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M12 3.5l7.5 4.3v8.4L12 20.5l-7.5-4.3V7.8L12 3.5z"/><path d="M12 12l7.5-4.2M12 12L4.5 7.8M12 12v8.5"/></svg>'
  };

  function render() {
    $('#modeGrid').innerHTML = ML.MODE_LIST.map((m) => `
      <button class="mode-card" data-mode="${m.id}">
        <span class="mode-icon">${ICONS[m.id] || ''}</span>
        <span class="mode-body">
          <span class="name">${m.name}</span>
          <span class="desc">${m.desc}</span>
        </span>
      </button>
    `).join('');

    $('#styleGrid').innerHTML = ML.STYLE_LIST.map((s) => `
      <button class="style-card" data-style="${s.id}">
        <span class="style-icon">${ICONS[s.id] || ''}</span>
        <span class="name">${s.name}</span>
        <span class="desc">${s.desc}</span>
      </button>
    `).join('');

    $('#themeRow').innerHTML = Object.values(ML.THEMES).map((t) => `
      <button class="theme-item" data-theme="${t.key}">
        <span class="swatch" style="background: linear-gradient(135deg, ${t.bass}, ${t.main} 55%, ${t.high})"></span>
        <span>${t.name}</span>
      </button>
    `).join('');
  }

  function setSwitch(btn, checked) {
    if (!btn) return;
    btn.setAttribute('aria-checked', checked ? 'true' : 'false');
  }

  function setSlider(inputId, labelId, value, fmt) {
    const input = document.getElementById(inputId);
    const label = document.getElementById(labelId);
    if (input && document.activeElement !== input) input.value = value;
    if (label) label.textContent = fmt(value);
  }

  function applySettings(s) {
    if (!s) return;
    settings = s;

    $$('[data-mode]').forEach((el) => el.classList.toggle('selected', el.dataset.mode === s.mode));
    $$('[data-style]').forEach((el) => el.classList.toggle('selected', el.dataset.style === s.style));
    $$('[data-theme]').forEach((el) => el.classList.toggle('selected', el.dataset.theme === s.theme));

    const th = ML.THEMES[s.theme] || ML.THEMES.aurora;
    document.documentElement.style.setProperty('--accent', th.main);
    document.documentElement.style.setProperty('--accent-soft', ML.rgba(th.main, 0.14));

    setSlider('sens', 'sensVal', s.sensitivity, (v) => Number(v).toFixed(2) + 'x');
    setSlider('bgOp', 'bgOpVal', s.bgOpacity, (v) => Math.round(v) + '%');
    setSlider('scale', 'scaleVal', s.scale, (v) => Number(v).toFixed(2) + 'x');

    $$('.seg').forEach((seg) => {
      const key = seg.dataset.key;
      seg.querySelectorAll('button').forEach((btn) => {
        btn.classList.toggle('active', String(s[key]) === btn.dataset.value);
      });
    });

    setSwitch($('#visibleSwitch'), !!s.visible);
    setSwitch($('#autostartSwitch'), !!s.autostart);
  }

  function patch(p) {
    window.ml.setSettings(p).then(applySettings);
  }

  function bindSliders() {
    const rows = [
      { input: 'sens', label: 'sensVal', key: 'sensitivity', fmt: (v) => Number(v).toFixed(2) + 'x' },
      { input: 'bgOp', label: 'bgOpVal', key: 'bgOpacity', fmt: (v) => Math.round(v) + '%' },
      { input: 'scale', label: 'scaleVal', key: 'scale', fmt: (v) => Number(v).toFixed(2) + 'x' }
    ];
    rows.forEach((row) => {
      const input = document.getElementById(row.input);
      const label = document.getElementById(row.label);
      let timer = null;
      input.addEventListener('input', () => {
        const v = Number(input.value);
        label.textContent = row.fmt(v);
        clearTimeout(timer);
        timer = setTimeout(() => {
          window.ml.setSettings({ [row.key]: v }).then(applySettings);
        }, 120);
      });
    });
  }

  function updateStatus(s) {
    if (!s) return;
    const dot = $('#statusDot');
    const text = $('#statusText');
    const bpm = $('#bpmText');
    const bar = $('#errorBar');

    if (s.error) {
      dot.className = 'dot error';
      text.textContent = '音频未连接';
      bpm.textContent = '';
      bar.classList.remove('hidden');
      $('#errorText').textContent = '音频捕获失败：' + s.error;
      return;
    }

    bar.classList.add('hidden');
    if (!s.running) {
      dot.className = 'dot waiting';
      text.textContent = '正在连接音频…';
      bpm.textContent = '';
    } else if (s.active) {
      dot.className = 'dot live';
      text.textContent = '正在分析';
      bpm.textContent = s.bpm ? s.bpm + ' BPM' : '';
    } else {
      dot.className = 'dot idle';
      text.textContent = '静音中';
      bpm.textContent = '';
    }
  }

  document.addEventListener('click', (e) => {
    const t = e.target;

    const modeEl = t.closest('[data-mode]');
    if (modeEl) return patch({ mode: modeEl.dataset.mode });

    const styleEl = t.closest('[data-style]');
    if (styleEl) return patch({ style: styleEl.dataset.style });

    const themeEl = t.closest('[data-theme]');
    if (themeEl) return patch({ theme: themeEl.dataset.theme });

    const segBtn = t.closest('.seg button');
    if (segBtn) {
      const key = segBtn.parentElement.dataset.key;
      const raw = segBtn.dataset.value;
      const value = key === 'bars' ? Number(raw) : raw;
      return patch({ [key]: value });
    }

    if (t.closest('#visibleSwitch')) {
      return patch({ visible: !(settings && settings.visible) });
    }
    if (t.closest('#autostartSwitch')) {
      return patch({ autostart: !(settings && settings.autostart) });
    }
    if (t.closest('#retryBtn')) {
      window.ml.retryAudio();
      $('#statusText').textContent = '正在重新连接音频…';
      $('#statusDot').className = 'dot waiting';
      return;
    }
  });

  window.addEventListener('error', (e) => {
    window.ml.logError(e.message + ' @ ' + (e.filename || '') + ':' + (e.lineno || 0));
  });

  render();
  bindSliders();
  window.ml.getSettings().then(applySettings);
  window.ml.onSettings(applySettings);
  window.ml.getStatus().then(updateStatus);
  window.ml.onStatus(updateStatus);
})();
