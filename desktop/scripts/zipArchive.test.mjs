import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { crc32, createZipBuffer, inspectZipEntries } from './zipArchive.mjs';

test('createZipBuffer creates valid DEFLATE/STORE zip archives that roundtrip cleanly', () => {
  const html = Buffer.from('<!DOCTYPE html><html><body><h1>ADB Video Player Web</h1>' + 'x'.repeat(2000) + '</body></html>', 'utf8');
  const tiny = Buffer.from('ok', 'utf8');

  const zipBuf = createZipBuffer([
    { path: 'index.html', content: html, mode: 0o644 },
    { path: 'scripts/start-web.sh', content: tiny, mode: 0o755 }
  ]);

  assert.equal(zipBuf.readUInt32LE(0), 0x04034b50);
  const entries = inspectZipEntries(zipBuf);
  assert.equal(entries.length, 2);
  assert.equal(entries[0].name, 'index.html');
  assert.equal(entries[0].uncompressedSize, html.length);
  assert.equal(entries[0].crc, crc32(html));
  assert.equal(entries[0].method, 8); // compressed

  // Verify local file payload decompresses to exact original bytes
  const lh = entries[0].localHeaderOffset;
  const nameLen = zipBuf.readUInt16LE(lh + 26);
  const extraLen = zipBuf.readUInt16LE(lh + 28);
  const dataStart = lh + 30 + nameLen + extraLen;
  const compressedSlice = zipBuf.subarray(dataStart, dataStart + entries[0].compressedSize);
  assert.deepEqual(zlib.inflateRawSync(compressedSlice), html);

  assert.equal(entries[1].name, 'scripts/start-web.sh');
  assert.equal(entries[1].uncompressedSize, tiny.length);
});
