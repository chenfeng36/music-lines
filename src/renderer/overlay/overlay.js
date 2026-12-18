(() => {
  const canvas = document.getElementById('stage');
  const ctx = canvas.getContext('2d');
  const engine = new MLEngine();

  let settings = {
    mode: 'floating',
    style: 'spectrum',
    theme: 'aurora',
    sensitivity: 1.2,
    release: 'medium',
    bars: 40,
    bgOpacity: 35,
    scale: 1,
    idleBehavior: 'breathe',
    edgePosition: 'bottom'
  };
  let currentStyle = '';
  let fade = 0;
  let idleReported = null;
  let W = 0;
  let H = 0;
  let lastTs = performance.now();
  let lastStatusAt = 0;
  let framesSinceStatus = 0;

  function resize() {
    const baseDpr = window.devicePixelRatio || 1;
    // 边缘四边模式覆盖整屏，适当降低分辨率以减轻合成负担
    const dpr = settings.mode === 'edge' ? Math.min(baseDpr, 1.5) : baseDpr;
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.max(1, Math.round(W * dpr));
    canvas.height = Math.max(1, Math.round(H * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener('resize', resize);
  resize();

  function currentTheme() {
    return ML.THEMES[settings.theme] || ML.THEMES.aurora;
  }

  function applySettings(s) {
    if (!s) return;
    const prevMode = settings.mode;
    const prevStyle = settings.style;
    settings = s;
    document.body.className = s.mode;
    if (s.mode !== prevMode) {
      resize();
    }
    if (s.style !== prevStyle || s.style !== currentStyle) {
      const old = ML.STYLES[currentStyle];
      if (old && old.reset) old.reset();
      currentStyle = s.style;
    }
  }

  function computeInner(mode) {
    if (mode === 'floating') {
      return { x: 14, y: 12, w: Math.max(10, W - 28), h: Math.max(10, H - 24) };
    }
    return { x: 0, y: 0, w: W, h: H };
  }

  function drawBackdrop(view) {
    ctx.clearRect(0, 0, W, H);
    if (view.mode === 'floating') {
      const a = (settings.bgOpacity ?? 35) / 100;
      if (a > 0.01) {
        ctx.save();
        ctx.fillStyle = ML.rgba(view.theme.bg, a * 0.95);
        ctx.beginPath();
        ctx.roundRect(1, 1, W - 2, H - 2, Math.min(16, H / 4));
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.07)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  function drawIdle(view, alpha) {
    const { inner, theme } = view;
    const breathe = settings.idleBehavior !== 'static';
    const pulse = breathe ? 0.5 + 0.5 * Math.sin(view.time * 2.0) : 1;
    ctx.save();
    ctx.globalAlpha = alpha * (0.2 + 0.2 * pulse);
    const grad = ctx.createLinearGradient(inner.x, 0, inner.x + inner.w, 0);
    grad.addColorStop(0, 'rgba(255, 255, 255, 0)');
    grad.addColorStop(0.5, theme.main);
    grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = grad;
    const h = Math.max(2, inner.h * 0.035);
    ctx.beginPath();
    ctx.roundRect(inner.x, inner.y + inner.h / 2 - h / 2, inner.w, h, h / 2);
    ctx.fill();
    ctx.restore();
  }

  // 边缘细条：贴边的细密频谱柱，批量绘制
  function drawEdgeSide(side, view) {
    const { feat, theme } = view;
    const horizontal = side === 'top' || side === 'bottom';
    const length = horizontal ? W : H;
    const depth = Math.max(24, Math.min(64, horizontal ? H : W));
    const n = Math.max(48, Math.min(200, Math.round(length / 7)));
    const step = length / n;
    const thick = Math.max(1.5, Math.min(3, step * 0.3));
    const pulse = feat.pulse || 0;
    const bands = feat.bands;

    const grad = horizontal
      ? ctx.createLinearGradient(0, 0, W, 0)
      : ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, theme.bass);
    grad.addColorStop(0.5, theme.main);
    grad.addColorStop(1, theme.high);

    ctx.save();
    ctx.shadowColor = theme.glow;
    ctx.shadowBlur = 8;
    ctx.fillStyle = grad;
    ctx.beginPath();

    for (let i = 0; i < n; i++) {
      const v = bands.length
        ? bands[Math.min(bands.length - 1, Math.floor((i / n) * bands.length))]
        : 0;
      const len = 3 + Math.min(1, v * (1 + pulse * 0.1)) * (depth - 10);
      const off = i * step + (step - thick) / 2;
      const r = Math.min(thick / 2, 1.5);
      if (side === 'bottom') {
        ctx.roundRect(off, H - len, thick, len, r);
      } else if (side === 'top') {
        ctx.roundRect(off, 0, thick, len, r);
      } else if (side === 'left') {
        ctx.roundRect(0, off, len, thick, r);
      } else {
        ctx.roundRect(W - len, off, len, thick, r);
      }
    }

    ctx.fill();
    ctx.restore();
  }

  function drawEdgeBars(view) {
    const pos = settings.edgePosition;
    const sides = pos === 'all' ? ['top', 'bottom', 'left', 'right'] : [pos];
    for (const side of sides) drawEdgeSide(side, view);
  }

  function drawEdgeIdle(view, alpha) {
    const pos = settings.edgePosition;
    const sides = pos === 'all' ? ['top', 'bottom', 'left', 'right'] : [pos];
    const breathe = settings.idleBehavior !== 'static';
    const k = breathe ? 0.5 + 0.5 * Math.sin(view.time * 2) : 1;
    const t = 2;
    ctx.save();
    ctx.globalAlpha = alpha * (0.16 + 0.16 * k);
    ctx.fillStyle = view.theme.main;
    for (const side of sides) {
      if (side === 'top') ctx.fillRect(0, 0, W, t);
      else if (side === 'bottom') ctx.fillRect(0, H - t, W, t);
      else if (side === 'left') ctx.fillRect(0, 0, t, H);
      else ctx.fillRect(W - t, 0, t, H);
    }
    ctx.restore();
  }

  function loop(ts) {
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;

    const feat = engine.update(dt, settings);
    const mode = settings.mode;
    const view = {
      W,
      H,
      inner: computeInner(mode),
      mode,
      theme: currentTheme(),
      settings,
      time: ts / 1000,
      dt,
      feat
    };

    const targetFade = feat.active ? 1 : 0;
    fade += (targetFade - fade) * Math.min(1, dt * 5);

    drawBackdrop(view);

    if (mode === 'edge') {
      if (fade > 0.01) {
        ctx.save();
        ctx.globalAlpha = fade;
        drawEdgeBars(view);
        ctx.restore();
      }
      if (fade < 0.99 && settings.idleBehavior !== 'hide') {
        drawEdgeIdle(view, 1 - fade);
      }
    } else {
      if (fade > 0.01) {
        const style = ML.STYLES[settings.style] || ML.STYLES.spectrum;
        ctx.save();
        ctx.globalAlpha = fade;
        style.draw(ctx, feat, view);
        ctx.restore();
      }
      if (fade < 0.99 && settings.idleBehavior !== 'hide') {
        drawIdle(view, 1 - fade);
      }
    }

    const shouldIgnore =
      mode === 'floating' &&
      settings.idleBehavior === 'hide' &&
      !feat.active &&
      fade < 0.05;
    if (shouldIgnore !== idleReported) {
      idleReported = shouldIgnore;
      window.ml.setIdle(shouldIgnore);
    }

    if (ts - lastStatusAt > 250) {
      const fps = Math.round((framesSinceStatus * 1000) / Math.max(1, ts - lastStatusAt));
      lastStatusAt = ts;
      framesSinceStatus = 0;
      window.ml.reportStatus({
        active: !!feat.active,
        level: Math.round(feat.level * 100) / 100,
        bpm: feat.bpm,
        mode,
        fps,
        running: !!feat.running,
        error: feat.error || null
      });
    } else {
      framesSinceStatus++;
    }

    requestAnimationFrame(loop);
  }

  window.addEventListener('error', (e) => {
    window.ml.logError(e.message + ' @ ' + (e.filename || '') + ':' + (e.lineno || 0));
  });
  window.addEventListener('unhandledrejection', (e) => {
    const reason = e.reason && e.reason.message ? e.reason.message : e.reason;
    window.ml.logError('unhandled rejection: ' + reason);
  });

  window.ml.getSettings().then(applySettings);
  window.ml.onSettings(applySettings);
  window.ml.onAudioRetry(() => { engine.start(); });

  engine.start();
  requestAnimationFrame(loop);
})();
