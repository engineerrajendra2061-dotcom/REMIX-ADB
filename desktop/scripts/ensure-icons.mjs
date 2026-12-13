import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const BUILD_DIR = path.join(ROOT_DIR, 'build');
const PNG_PATH = path.join(BUILD_DIR, 'icon.png');
const ICO_PATH = path.join(BUILD_DIR, 'icon.ico');

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function renderIconRgba(size) {
  const rgba = Buffer.alloc(size * size * 4, 0);
  const half = size / 2;
  const cornerR = size * 0.21;
  const pad = size * 0.04;
  const boxHalf = half - pad;
  const borderW = Math.max(2, size * 0.032);

  // Play triangle vertices in normalized coordinates [-1..1]
  const ax = -0.28;
  const ay = -0.40;
  const bx = -0.28;
  const by = 0.40;
  const cx = 0.44;
  const cy = 0.0;

  function pointInTriangle(px, py) {
    const d1 = (px - bx) * (ay - by) - (ax - bx) * (py - by);
    const d2 = (px - cx) * (by - cy) - (bx - cx) * (py - cy);
    const d3 = (px - ax) * (cy - ay) - (cx - ax) * (py - ay);
    const hasNeg = d1 < 0 || d2 < 0 || d3 < 0;
    const hasPos = d1 > 0 || d2 > 0 || d3 > 0;
    return !(hasNeg && hasPos);
  }

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = Math.abs(x + 0.5 - half) - (boxHalf - cornerR);
      const dy = Math.abs(y + 0.5 - half) - (boxHalf - cornerR);
      const qx = Math.max(dx, 0);
      const qy = Math.max(dy, 0);
      const sdf = Math.hypot(qx, qy) + Math.min(Math.max(dx, dy), 0) - cornerR;

      if (sdf > 0.75) continue;

      const idx = (y * size + x) * 4;
      const alpha = sdf > -0.75 ? Math.round((0.75 - sdf) / 1.5 * 255) : 255;

      const nx = (x + 0.5 - half) / boxHalf;
      const ny = (y + 0.5 - half) / boxHalf;

      // Crimson-obsidian gradient base
      const grad = Math.max(0, Math.min(1, (nx + ny + 2) / 4));
      let r = Math.round(14 + grad * 14);
      let g = Math.round(16 + grad * 10);
      let b = Math.round(24 + grad * 16);

      // Soft crimson glow behind play emblem
      const distCenter = Math.hypot(nx - 0.03, ny);
      if (distCenter < 0.72) {
        const glow = Math.pow(1 - distCenter / 0.72, 2);
        r = Math.min(255, Math.round(r + glow * 195));
        g = Math.min(255, Math.round(g + glow * 14));
        b = Math.min(255, Math.round(b + glow * 26));
      }

      // Outer crimson ring border
      if (sdf > -borderW) {
        r = 229;
        g = 9;
        b = 20;
      }

      // Crisp white play triangle
      if (pointInTriangle(nx, ny)) {
        r = 248;
        g = 250;
        b = 252;
      }

      rgba[idx] = r;
      rgba[idx + 1] = g;
      rgba[idx + 2] = b;
      rgba[idx + 3] = Math.max(0, Math.min(255, alpha));
    }
  }
  return rgba;
}

export function createPngBuffer(size) {
  const rgba = renderIconRgba(size);
  const stride = size * 4 + 1;
  const raw = Buffer.alloc(stride * size);
  for (let y = 0; y < size; y++) {
    raw[y * stride] = 0; // Filter type 0 (None)
    rgba.copy(raw, y * stride + 1, y * size * 4, (y + 1) * size * 4);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const idat = zlib.deflateSync(raw, { level: 6 });
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0))
  ]);
}

function createBmpDibForIco(size) {
  // 32-bit BGRA DIB (bottom-up) + 1-bit AND mask for maximum NSIS/rcedit compatibility
  const rgba = renderIconRgba(size);
  const header = Buffer.alloc(40, 0);
  header.writeUInt32LE(40, 0); // biSize
  header.writeInt32LE(size, 4); // biWidth
  header.writeInt32LE(size * 2, 8); // biHeight (XOR + AND)
  header.writeUInt16LE(1, 12); // biPlanes
  header.writeUInt16LE(32, 14); // biBitCount
  header.writeUInt32LE(0, 16); // biCompression = BI_RGB
  header.writeUInt32LE(0, 20); // biSizeImage = 0 (Win32 spec for BI_RGB DIBs)

  const xorMask = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    const srcY = size - 1 - y;
    for (let x = 0; x < size; x++) {
      const s = (srcY * size + x) * 4;
      const d = (y * size + x) * 4;
      xorMask[d] = rgba[s + 2]; // B
      xorMask[d + 1] = rgba[s + 1]; // G
      xorMask[d + 2] = rgba[s]; // R
      xorMask[d + 3] = rgba[s + 3]; // A
    }
  }

  const andRowBytes = Math.ceil(size / 32) * 4;
  const andMask = Buffer.alloc(andRowBytes * size, 0);
  for (let y = 0; y < size; y++) {
    const srcY = size - 1 - y;
    for (let x = 0; x < size; x++) {
      const alpha = rgba[(srcY * size + x) * 4 + 3];
      if (alpha < 128) {
        andMask[y * andRowBytes + (x >> 3)] |= 1 << (7 - (x & 7));
      }
    }
  }

  return Buffer.concat([header, xorMask, andMask]);
}

export function createIcoBuffer() {
  // Pure uncompressed 32-bit BMP DIB entries (256/64/48/32/16) for universal Windows & NSIS makensis compatibility
  const images = [256, 64, 48, 32, 16].map((size) => ({
    size,
    data: createBmpDibForIco(size)
  }));

  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type = ICO
  header.writeUInt16LE(images.length, 4);

  const dirEntries = [];
  let offset = 6 + images.length * 16;
  for (const img of images) {
    const entry = Buffer.alloc(16);
    entry[0] = img.size >= 256 ? 0 : img.size;
    entry[1] = img.size >= 256 ? 0 : img.size;
    entry[2] = 0; // palette count
    entry[3] = 0; // reserved
    entry.writeUInt16LE(1, 4); // planes
    entry.writeUInt16LE(32, 6); // bpp
    entry.writeUInt32LE(img.data.length, 8);
    entry.writeUInt32LE(offset, 12);
    dirEntries.push(entry);
    offset += img.data.length;
  }

  return Buffer.concat([header, ...dirEntries, ...images.map((i) => i.data)]);
}

function hasValidPng(filePath) {
  try {
    const buf = fs.readFileSync(filePath);
    return buf.length > 64 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  } catch {
    return false;
  }
}

function hasValidIco(filePath) {
  try {
    const buf = fs.readFileSync(filePath);
    if (buf.length < 64 || buf[0] !== 0x00 || buf[1] !== 0x00 || buf[2] !== 0x01 || buf[3] !== 0x00) {
      return false;
    }
    const count = buf.readUInt16LE(4);
    if (count < 1 || buf.length < 6 + count * 16) return false;
    // Ensure first entry is a standard BMP DIB (header size 40), not PNG-compressed
    const firstOffset = buf.readUInt32LE(6 + 12);
    return firstOffset + 4 <= buf.length && buf.readUInt32LE(firstOffset) === 40;
  } catch {
    return false;
  }
}

export function ensureIcons(force = false) {
  fs.mkdirSync(BUILD_DIR, { recursive: true });
  if (force || !hasValidPng(PNG_PATH)) {
    fs.writeFileSync(PNG_PATH, createPngBuffer(512));
    console.log(`[icons] Generated ${PNG_PATH} (512x512 PNG)`);
  }
  if (force || !hasValidIco(ICO_PATH)) {
    fs.writeFileSync(ICO_PATH, createIcoBuffer());
    console.log(`[icons] Generated ${ICO_PATH} (multi-size BMP-DIB Windows ICO)`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  ensureIcons(process.argv.includes('--force'));
}
