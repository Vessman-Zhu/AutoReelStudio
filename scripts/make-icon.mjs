import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

// 纯 Node.js 生成 256x256 高质感金红电影胶片播放图标（标准 Windows PNG-in-ICO 格式）
const size = 256;
const pixels = Buffer.alloc(size * size * 4);

for (let y = 0; y < size; y++) {
  for (let x = 0; x < size; x++) {
    const idx = (y * size + x) * 4;
    const dx = x - 128;
    const dy = y - 128;
    const rad = Math.sqrt(dx * dx + dy * dy);

    // 圆角矩形底板 (r=48)
    const rx = Math.max(Math.abs(dx) - 80, 0);
    const ry = Math.max(Math.abs(dy) - 80, 0);
    const cornerDist = Math.sqrt(rx * rx + ry * ry);

    if (cornerDist > 42) {
      pixels[idx + 3] = 0;
      continue;
    }

    const t = (x + y) / (size * 2);
    // 深邃影院暗黑底 + 金红边缘光晕
    let r = Math.round(18 + t * 22);
    let g = Math.round(16 + t * 14);
    let b = Math.round(28 + t * 24);
    let a = cornerDist > 40 ? Math.round((42 - cornerDist) * 127) : 255;

    // 外发光金红边框
    if (cornerDist > 34 && cornerDist <= 41) {
      r = Math.round(245 - t * 35);
      g = Math.round(158 - t * 80);
      b = Math.round(11 + t * 65);
    }

    // 中心金色发光圆环
    if (rad > 66 && rad < 76) {
      r = 251;
      g = 191;
      b = 36;
    }

    // 中心锐利白色/流金电影播放三角
    const px = x - 102;
    const py = Math.abs(y - 128);
    if (px >= 0 && px <= 70 && py <= (70 - px) * 0.62) {
      r = 255;
      g = Math.round(245 - px * 0.7);
      b = Math.round(215 - px * 1.8);
    }

    pixels[idx] = r;
    pixels[idx + 1] = g;
    pixels[idx + 2] = b;
    pixels[idx + 3] = Math.max(0, Math.min(255, a));
  }
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const name = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([name, data])), 0);
  return Buffer.concat([len, name, data, crc]);
}

const rawRows = Buffer.alloc((size * 4 + 1) * size);
for (let y = 0; y < size; y++) {
  rawRows[y * (size * 4 + 1)] = 0;
  pixels.copy(rawRows, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
}

const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(size, 0);
ihdr.writeUInt32BE(size, 4);
ihdr[8] = 8;
ihdr[9] = 6;

const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk('IHDR', ihdr),
  chunk('IDAT', zlib.deflateSync(rawRows)),
  chunk('IEND', Buffer.alloc(0)),
]);

// 封装为标准 Windows ICO 文件头 (6 bytes header + 16 bytes entry + PNG payload)
const icoHeader = Buffer.alloc(22);
icoHeader.writeUInt16LE(0, 0);
icoHeader.writeUInt16LE(1, 2);
icoHeader.writeUInt16LE(1, 4);
icoHeader[6] = 0; // 0 表示 256px
icoHeader[7] = 0;
icoHeader[8] = 0;
icoHeader[9] = 0;
icoHeader.writeUInt16LE(1, 10);
icoHeader.writeUInt16LE(32, 12);
icoHeader.writeUInt32LE(png.length, 14);
icoHeader.writeUInt32LE(22, 18);

const outDir = path.resolve('build');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'icon.png'), png);
fs.writeFileSync(path.join(outDir, 'icon.ico'), Buffer.concat([icoHeader, png]));
console.log('[make-icon] Generated build/icon.ico & build/icon.png');
