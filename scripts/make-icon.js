// 生成应用图标：深色圆角底 + 极光绿频谱条
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const OUT_SIZE = 512;
const SS = 2; // 超采样倍数，用于边缘抗锯齿
const S = OUT_SIZE * SS;

function hexToRgb(hex) {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

function mix(c1, c2, t) {
  return [
    Math.round(c1[0] + (c2[0] - c1[0]) * t),
    Math.round(c1[1] + (c2[1] - c1[1]) * t),
    Math.round(c1[2] + (c2[2] - c1[2]) * t)
  ];
}

// 判断点是否在圆角矩形内
function inRoundRect(px, py, x, y, w, h, r) {
  if (px < x || px > x + w || py < y || py > y + h) return false;
  const cx = Math.max(x + r, Math.min(px, x + w - r));
  const cy = Math.max(y + r, Math.min(py, y + h - r));
  const dx = px - cx;
  const dy = py - cy;
  return dx * dx + dy * dy <= r * r;
}

// 绘制 1024 分辨率画布（RGBA）
const buf = Buffer.alloc(S * S * 4);

const bgColor = hexToRgb('#0E1116');
const barBottom = hexToRgb('#078A4C');
const barTop = hexToRgb('#32F08C');

const bg = { x: 24 * SS, y: 24 * SS, w: 464 * SS, h: 464 * SS, r: 104 * SS };
const barHeights = [96, 168, 240, 300, 232, 160, 94];
const barWidth = 30 * SS;
const gap = 20 * SS;
const count = barHeights.length;
const totalW = count * barWidth + (count - 1) * gap;
const startX = (S - totalW) / 2;
const bottomY = 392 * SS;

for (let py = 0; py < S; py++) {
  for (let px = 0; px < S; px++) {
    let r = 0, g = 0, b = 0, a = 0;
    if (inRoundRect(px, py, bg.x, bg.y, bg.w, bg.h, bg.r)) {
      r = bgColor[0]; g = bgColor[1]; b = bgColor[2]; a = 255;
    }
    for (let i = 0; i < count; i++) {
      const x = startX + i * (barWidth + gap);
      const h = barHeights[i] * SS;
      const y = bottomY - h;
      const rad = barWidth / 2;
      if (inRoundRect(px, py, x, y, barWidth, h, rad)) {
        const t = Math.min(1, Math.max(0, (bottomY - py) / (300 * SS)));
        const c = mix(barBottom, barTop, t);
        r = c[0]; g = c[1]; b = c[2]; a = 255;
      }
    }
    const o = (py * S + px) * 4;
    buf[o] = r; buf[o + 1] = g; buf[o + 2] = b; buf[o + 3] = a;
  }
}

// 降采样到 512
const out = Buffer.alloc(OUT_SIZE * OUT_SIZE * 4);
for (let y = 0; y < OUT_SIZE; y++) {
  for (let x = 0; x < OUT_SIZE; x++) {
    let r = 0, g = 0, b = 0, a = 0;
    for (let dy = 0; dy < SS; dy++) {
      for (let dx = 0; dx < SS; dx++) {
        const o = ((y * SS + dy) * S + (x * SS + dx)) * 4;
        r += buf[o]; g += buf[o + 1]; b += buf[o + 2]; a += buf[o + 3];
      }
    }
    const n = SS * SS;
    const o = (y * OUT_SIZE + x) * 4;
    out[o] = Math.round(r / n); out[o + 1] = Math.round(g / n);
    out[o + 2] = Math.round(b / n); out[o + 3] = Math.round(a / n);
  }
}

// PNG 编码
const crcTable = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(b) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < b.length; i++) c = crcTable[(c ^ b[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(OUT_SIZE, 0);
ihdr.writeUInt32BE(OUT_SIZE, 4);
ihdr[8] = 8;   // bit depth
ihdr[9] = 6;   // RGBA
ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;

const raw = Buffer.alloc((OUT_SIZE * 4 + 1) * OUT_SIZE);
for (let y = 0; y < OUT_SIZE; y++) {
  raw[y * (OUT_SIZE * 4 + 1)] = 0;
  out.copy(raw, y * (OUT_SIZE * 4 + 1) + 1, y * OUT_SIZE * 4, (y + 1) * OUT_SIZE * 4);
}

const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]),
  chunk('IHDR', ihdr),
  chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
  chunk('IEND', Buffer.alloc(0))
]);

const targets = [
  path.join(__dirname, '..', 'build', 'icon.png'),
  path.join(__dirname, '..', 'src', 'assets', 'icon.png')
];
for (const t of targets) {
  fs.mkdirSync(path.dirname(t), { recursive: true });
  fs.writeFileSync(t, png);
  console.log('icon written:', t);
}
