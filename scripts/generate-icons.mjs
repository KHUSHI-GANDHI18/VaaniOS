import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const OUT_DIR = path.resolve(process.cwd(), 'public');
fs.mkdirSync(OUT_DIR, { recursive: true });

// Minimal pure-Node PNG encoder using built-in zlib (no native dependencies)
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  const crc = crc32(Buffer.concat([typeBuf, data]));
  crcBuf.writeUInt32BE(crc, 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    raw[y * stride] = 0; // filter type 0
    rgba.copy(raw, y * stride + 1, y * width * 4, (y + 1) * width * 4);
  }

  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const l2 = dx * dx + dy * dy;
  if (l2 === 0) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / l2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function blendPixel(buf, idx, r, g, b, alpha) {
  const a = Math.max(0, Math.min(1, alpha));
  const inv = 1 - a;
  buf[idx] = Math.round(buf[idx] * inv + r * a);
  buf[idx + 1] = Math.round(buf[idx + 1] * inv + g * a);
  buf[idx + 2] = Math.round(buf[idx + 2] * inv + b * a);
  buf[idx + 3] = 255;
}

function renderVaaniIcon(size, maskable = false) {
  const rgba = Buffer.alloc(size * size * 4);
  // Base midnight navy background (#070B14 -> subtle radial glow #0F172A)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x - size / 2) / (size / 2);
      const dy = (y - size / 2) / (size / 2);
      const dist = Math.min(1, Math.hypot(dx, dy));
      const t = 1 - dist;
      const r = Math.round(7 + t * 10);
      const g = Math.round(11 + t * 15);
      const b = Math.round(20 + t * 24);
      const idx = (y * size + x) * 4;
      rgba[idx] = r;
      rgba[idx + 1] = g;
      rgba[idx + 2] = b;
      rgba[idx + 3] = 255;
    }
  }

  // Safe zone scaling: maskable icons keep artwork inside central ~68% so 15%+ margin is clean
  const scale = maskable ? 0.66 : 0.84;
  const mapCoord = (v) => size * 0.5 + (v - 0.5) * size * scale;

  const leftTop = [mapCoord(0.28), mapCoord(0.30)];
  const bottomTip = [mapCoord(0.50), mapCoord(0.73)];
  const rightTop = [mapCoord(0.72), mapCoord(0.30)];

  const innerLeft = [mapCoord(0.38), mapCoord(0.30)];
  const innerTip = [mapCoord(0.50), mapCoord(0.53)];
  const innerRight = [mapCoord(0.62), mapCoord(0.30)];

  const dotCenter = [mapCoord(0.50), mapCoord(0.22)];
  const outerStroke = size * scale * 0.068;
  const innerStroke = size * scale * 0.04;
  const dotRadius = size * scale * 0.042;
  const ringRadius = size * scale * 0.46;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;

      // Subtle gold circular hairline ring for non-maskable icons
      if (!maskable) {
        const ringDist = Math.abs(Math.hypot(x - size / 2, y - size / 2) - ringRadius);
        if (ringDist < 1.8) {
          const aa = Math.max(0, 1 - ringDist / 1.8) * 0.28;
          blendPixel(rgba, idx, 212, 175, 55, aa);
        }
      }

      // Outer gold V
      const dOuter = Math.min(
        distToSegment(x, y, leftTop[0], leftTop[1], bottomTip[0], bottomTip[1]),
        distToSegment(x, y, bottomTip[0], bottomTip[1], rightTop[0], rightTop[1])
      );
      if (dOuter < outerStroke / 2 + 1.2) {
        const aa = Math.min(1, Math.max(0, outerStroke / 2 + 0.8 - dOuter));
        blendPixel(rgba, idx, 212, 175, 55, aa);
      }

      // Inner champagne pearl V
      const dInner = Math.min(
        distToSegment(x, y, innerLeft[0], innerLeft[1], innerTip[0], innerTip[1]),
        distToSegment(x, y, innerTip[0], innerTip[1], innerRight[0], innerRight[1])
      );
      if (dInner < innerStroke / 2 + 1.2) {
        const aa = Math.min(1, Math.max(0, innerStroke / 2 + 0.8 - dInner));
        blendPixel(rgba, idx, 244, 246, 250, aa * 0.92);
      }

      // Top voice pulse dot
      const dDot = Math.hypot(x - dotCenter[0], y - dotCenter[1]);
      if (dDot < dotRadius + 1.2) {
        const aa = Math.min(1, Math.max(0, dotRadius + 0.8 - dDot));
        blendPixel(rgba, idx, 232, 204, 117, aa);
      }
    }
  }

  return encodePng(size, size, rgba);
}

const targets = [
  { file: 'pwa-192x192.png', size: 192, maskable: false },
  { file: 'pwa-512x512.png', size: 512, maskable: false },
  { file: 'pwa-maskable-512x512.png', size: 512, maskable: true },
  { file: 'apple-touch-icon.png', size: 180, maskable: false },
];

for (const target of targets) {
  const png = renderVaaniIcon(target.size, target.maskable);
  fs.writeFileSync(path.join(OUT_DIR, target.file), png);
}
console.log('Generated PWA PNG icons in public/');
