// 3D 几何风格：一排随节奏旋转缩放的立方体
ML.STYLES = ML.STYLES || {};

ML.STYLES.geometry = (() => {
  function square(cx, cy, size, angle) {
    const pts = [];
    for (let i = 0; i < 4; i++) {
      const a = angle + (i * Math.PI) / 2 + Math.PI / 4;
      pts.push([cx + Math.cos(a) * size * 0.5, cy + Math.sin(a) * size * 0.5]);
    }
    return pts;
  }

  function strokePoly(ctx, pts) {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
    ctx.stroke();
  }

  function drawCube(ctx, cx, cy, size, angle, color, alpha) {
    const front = square(cx, cy, size, angle);
    const off = size * 0.24;
    const back = square(cx + off, cy - off, size * 0.82, angle);

    ctx.strokeStyle = color;

    ctx.globalAlpha = Math.max(0.03, alpha * 0.4);
    ctx.lineWidth = 1;
    strokePoly(ctx, front);

    ctx.globalAlpha = Math.max(0.05, alpha);
    ctx.lineWidth = 1.6;
    strokePoly(ctx, back);

    ctx.globalAlpha = Math.max(0.03, alpha * 0.55);
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i < 4; i++) {
      ctx.moveTo(front[i][0], front[i][1]);
      ctx.lineTo(back[i][0], back[i][1]);
    }
    ctx.stroke();
  }

  return {
    draw(ctx, feat, view) {
      const { inner, theme, time } = view;
      const pulse = feat.pulse || 0;

      ctx.save();
      ctx.shadowColor = theme.glow;
      ctx.shadowBlur = 8;

      const n = 7;
      const bands = feat.bands;
      for (let i = 0; i < n; i++) {
        const band = bands.length
          ? bands[Math.min(bands.length - 1, Math.floor((i / n) * bands.length))]
          : 0;
        const size = Math.max(6, inner.h * 0.54 * (0.55 + band * 0.85) * (1 + pulse * 0.06));
        const cx = inner.x + (i + 0.5) * (inner.w / n);
        const cy = inner.y + inner.h / 2;
        const color = ML.mixHex(theme.main, theme.high, i / (n - 1));
        drawCube(ctx, cx, cy, size, time * 0.9 + i * 0.5, color, 0.5 + band * 0.5);
      }

      ctx.restore();
    }
  };
})();
