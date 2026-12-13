import zlib from 'node:zlib';

function writeOctal(buf, offset, length, value) {
  const oct = Math.max(0, Number(value)).toString(8).padStart(length - 1, '0');
  buf.write(oct.slice(-(length - 1)) + '\0', offset, length, 'ascii');
}

function makeTarHeader({ name, prefix = '', mode, size, mtime, typeflag, linkname = '' }) {
  const hdr = Buffer.alloc(512, 0);
  hdr.write(name.slice(0, 100), 0, 100, 'utf8');
  writeOctal(hdr, 100, 8, mode);
  writeOctal(hdr, 108, 8, 0); // uid = root
  writeOctal(hdr, 116, 8, 0); // gid = root
  writeOctal(hdr, 124, 12, size);
  writeOctal(hdr, 136, 12, mtime);
  hdr.fill(0x20, 148, 156); // blank checksum field before sum
  hdr.write(typeflag, 156, 1, 'ascii');
  if (linkname) {
    hdr.write(linkname.slice(0, 100), 157, 100, 'utf8');
  }
  hdr.write('ustar\0', 257, 6, 'ascii');
  hdr.write('00', 263, 2, 'ascii');
  hdr.write('root', 265, 32, 'ascii');
  hdr.write('root', 297, 32, 'ascii');
  if (prefix) {
    hdr.write(prefix.slice(0, 155), 345, 155, 'utf8');
  }

  let sum = 0;
  for (let i = 0; i < 512; i++) sum += hdr[i];
  const sumStr = (sum & 0xffffffff).toString(8).padStart(6, '0') + '\0 ';
  hdr.write(sumStr, 148, 8, 'ascii');
  return hdr;
}

function splitTarPath(tarPath) {
  const bytes = Buffer.byteLength(tarPath, 'utf8');
  if (bytes <= 100) {
    return { name: tarPath, prefix: '', needsLongLink: false };
  }
  let idx = tarPath.lastIndexOf('/');
  while (idx > 0) {
    const prefix = tarPath.slice(0, idx);
    const name = tarPath.slice(idx + 1);
    if (Buffer.byteLength(prefix, 'utf8') <= 155 && Buffer.byteLength(name, 'utf8') <= 100) {
      return { name, prefix, needsLongLink: false };
    }
    idx = tarPath.lastIndexOf('/', idx - 1);
  }
  return { name: tarPath.slice(-99), prefix: '', needsLongLink: true };
}

/**
 * Creates a gzipped POSIX ustar (with GNU LongLink fallback) tarball buffer.
 * @param {Array<{path: string, type: 'file'|'dir'|'symlink', mode: number, mtime?: number, content?: Buffer, linkname?: string}>} entries
 * @returns {Buffer}
 */
export function createTarGzBuffer(entries) {
  const nowSec = Math.floor(Date.now() / 1000);
  const chunks = [];

  for (const entry of entries) {
    const cleanPath = entry.type === 'dir' ? (entry.path.endsWith('/') ? entry.path : `${entry.path}/`) : entry.path;
    const mtime = entry.mtime ?? nowSec;
    const data = entry.type === 'file' ? (entry.content || Buffer.alloc(0)) : Buffer.alloc(0);
    const typeflag = entry.type === 'dir' ? '5' : entry.type === 'symlink' ? '2' : '0';

    if (entry.linkname && Buffer.byteLength(entry.linkname, 'utf8') > 100) {
      const linkBuf = Buffer.from(entry.linkname + '\0', 'utf8');
      chunks.push(
        makeTarHeader({
          name: '././@LongLink',
          mode: 0o644,
          size: linkBuf.length,
          mtime,
          typeflag: 'K'
        })
      );
      chunks.push(linkBuf);
      const pad = (512 - (linkBuf.length % 512)) % 512;
      if (pad) chunks.push(Buffer.alloc(pad, 0));
    }

    const { name, prefix, needsLongLink } = splitTarPath(cleanPath);
    if (needsLongLink) {
      const nameBuf = Buffer.from(cleanPath + '\0', 'utf8');
      chunks.push(
        makeTarHeader({
          name: '././@LongLink',
          mode: 0o644,
          size: nameBuf.length,
          mtime,
          typeflag: 'L'
        })
      );
      chunks.push(nameBuf);
      const pad = (512 - (nameBuf.length % 512)) % 512;
      if (pad) chunks.push(Buffer.alloc(pad, 0));
    }

    chunks.push(
      makeTarHeader({
        name,
        prefix,
        mode: entry.mode,
        size: data.length,
        mtime,
        typeflag,
        linkname: entry.linkname || ''
      })
    );

    if (data.length > 0) {
      chunks.push(data);
      const pad = (512 - (data.length % 512)) % 512;
      if (pad) chunks.push(Buffer.alloc(pad, 0));
    }
  }

  // Two 512-byte zero blocks mark end-of-archive
  chunks.push(Buffer.alloc(1024, 0));
  const tarBuf = Buffer.concat(chunks);
  return zlib.gzipSync(tarBuf, { level: 6 });
}

function makeArMemberHeader(name, size, mtimeSec) {
  const hdr = Buffer.alloc(60, 0x20); // space padded
  hdr.write(name.padEnd(16, ' ').slice(0, 16), 0, 16, 'ascii');
  hdr.write(String(mtimeSec).padEnd(12, ' ').slice(0, 12), 16, 12, 'ascii');
  hdr.write('0'.padEnd(6, ' '), 28, 6, 'ascii');
  hdr.write('0'.padEnd(6, ' '), 34, 6, 'ascii');
  hdr.write('100644'.padEnd(8, ' '), 40, 8, 'ascii');
  hdr.write(String(size).padEnd(10, ' ').slice(0, 10), 48, 10, 'ascii');
  hdr.write('`\n', 58, 2, 'ascii');
  return hdr;
}

/**
 * Builds a Debian .deb binary package (ar archive containing debian-binary, control.tar.gz, data.tar.gz).
 * @param {Buffer} controlTarGz
 * @param {Buffer} dataTarGz
 * @returns {Buffer}
 */
export function createDebBuffer(controlTarGz, dataTarGz) {
  const mtimeSec = Math.floor(Date.now() / 1000);
  const debianBinary = Buffer.from('2.0\n', 'ascii');
  const members = [
    { name: 'debian-binary', data: debianBinary },
    { name: 'control.tar.gz', data: controlTarGz },
    { name: 'data.tar.gz', data: dataTarGz }
  ];

  const chunks = [Buffer.from('!<arch>\n', 'ascii')];
  for (const m of members) {
    chunks.push(makeArMemberHeader(m.name, m.data.length, mtimeSec));
    chunks.push(m.data);
    if (m.data.length % 2 === 1) {
      chunks.push(Buffer.from('\n', 'ascii'));
    }
  }
  return Buffer.concat(chunks);
}

/**
 * Reads members back from a .deb archive for structural verification.
 * @param {Buffer} debBuffer
 */
export function parseDebMembers(debBuffer) {
  if (debBuffer.subarray(0, 8).toString('ascii') !== '!<arch>\n') {
    throw new Error('Invalid ar magic header in .deb file');
  }
  let pos = 8;
  const members = {};
  while (pos < debBuffer.length) {
    const hdr = debBuffer.subarray(pos, pos + 60);
    if (hdr.length < 60 || hdr.subarray(58, 60).toString('ascii') !== '`\n') {
      throw new Error(`Corrupt ar member header at offset ${pos}`);
    }
    const rawName = hdr.subarray(0, 16).toString('ascii').trim().replace(/\/$/, '');
    const size = parseInt(hdr.subarray(48, 58).toString('ascii').trim(), 10);
    pos += 60;
    const payload = debBuffer.subarray(pos, pos + size);
    members[rawName] = payload;
    pos += size + (size % 2);
  }
  return members;
}

/**
 * Lists tar entries from a gzipped tar buffer for verification.
 * @param {Buffer} tarGzBuf
 */
export function inspectTarGzEntries(tarGzBuf) {
  const tarBuf = zlib.gunzipSync(tarGzBuf);
  let pos = 0;
  let pendingLongName = null;
  let pendingLongLink = null;
  const entries = [];

  while (pos + 512 <= tarBuf.length) {
    const hdr = tarBuf.subarray(pos, pos + 512);
    if (hdr.every((b) => b === 0)) break;

    const storedSum = parseInt(hdr.subarray(148, 156).toString('ascii').replace(/\0.*$/, '').trim(), 8);
    let calcSum = 0;
    for (let i = 0; i < 512; i++) {
      calcSum += i >= 148 && i < 156 ? 0x20 : hdr[i];
    }
    if (calcSum !== storedSum) {
      throw new Error(`Tar header checksum mismatch at offset ${pos}`);
    }

    const rawName = hdr.subarray(0, 100).toString('utf8').replace(/\0.*$/, '');
    const prefix = hdr.subarray(345, 500).toString('utf8').replace(/\0.*$/, '');
    const mode = parseInt(hdr.subarray(100, 108).toString('ascii').replace(/\0.*$/, '').trim(), 8);
    const size = parseInt(hdr.subarray(124, 136).toString('ascii').replace(/\0.*$/, '').trim(), 8);
    const typeflag = hdr.subarray(156, 157).toString('ascii');
    const linkname = hdr.subarray(157, 257).toString('utf8').replace(/\0.*$/, '');
    pos += 512;

    const payload = tarBuf.subarray(pos, pos + size);
    pos += size + ((512 - (size % 512)) % 512);

    if (typeflag === 'L') {
      pendingLongName = payload.toString('utf8').replace(/\0+$/, '');
      continue;
    }
    if (typeflag === 'K') {
      pendingLongLink = payload.toString('utf8').replace(/\0+$/, '');
      continue;
    }

    const fullPath = pendingLongName || (prefix ? `${prefix}/${rawName}` : rawName);
    const resolvedLink = pendingLongLink || linkname;
    pendingLongName = null;
    pendingLongLink = null;

    entries.push({
      path: fullPath,
      mode,
      size,
      typeflag,
      linkname: resolvedLink,
      content: typeflag === '0' || typeflag === '\0' ? payload : Buffer.alloc(0)
    });
  }

  return entries;
}
