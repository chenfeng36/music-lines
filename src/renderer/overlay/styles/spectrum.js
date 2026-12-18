// 频谱线条风格：细密竖线，批量绘制保证性能
ML.STYLES = ML.STYLES || {};

ML.STYLES.spectrum = {
  draw(ctx, feat, view) {
    const { inner, theme, settings } = view;
    const n = Math.max(8, Math.min(settings.bars || 96, feat.bands.length));
    if (!n) return;

    const pitch = inner.w / n;
    const bw = Math.max(1.2, Math.min(3, pitch * 0.38));
    const grad = ctx.createLinearGradient(inner.x, 0, inner.x + inner.w, 0);
    grad.addColorStop(0, theme.bass);
    grad.addColorStop(0.5, theme.main);
    grad.addColorStop(1, theme.high);

    const pulse = feat.pulse || 0;

    ctx.save();
    ctx.fillStyle = grad;
    ctx.shadowColor = theme.glow;
    ctx.shadowBlur = 7;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const v = Math.min(1, (feat.bands[i] || 0) * (1 + pulse * 0.08));
      const h = Math.max(bw, v * inner.h * 0.92);
      const x = inner.x + i * pitch + (pitch - bw) / 2;
      const y = inner.y + inner.h - h;
      ctx.roundRect(x, y, bw, h, Math.min(bw / 2, 1.5));
    }
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.globalAlpha = 0.22;
    ctx.fillStyle = theme.main;
    ctx.fillRect(inner.x, inner.y + inner.h - 1, inner.w, 1);
    ctx.restore();
  }
};
