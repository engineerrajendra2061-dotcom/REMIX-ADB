import crypto from 'node:crypto';
import { execFileSync, execSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDebBuffer, createTarGzBuffer, inspectTarGzEntries, parseDebMembers } from './debArchive.mjs';
import {
  buildAppArmorProfile,
  buildControlFile,
  buildDesktopEntry,
  buildLinuxLauncherScript,
  buildPostInstScript,
  buildPostRmScript
} from './debConfig.mjs';
import { ensureIcons } from './ensure-icons.mjs';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const RELEASE_DIR = path.join(ROOT_DIR, 'release');
const LINUX_UNPACKED = path.join(RELEASE_DIR, 'linux-unpacked');
const ELECTRON_BUILDER_CLI = path.join(path.dirname(require.resolve('electron-builder/package.json')), 'cli.js');

function runNode(scriptPath, args = [], extraEnv = {}) {
  execFileSync(process.execPath, [scriptPath, ...args], {
    cwd: ROOT_DIR,
    stdio: 'inherit',
    env: { ...process.env, ...extraEnv }
  });
}

function runNpmBuild() {
  execSync('npm run build:vite && npm run build:electron', {
    cwd: ROOT_DIR,
    stdio: 'inherit',
    env: { ...process.env }
  });
}

function isElfBinary(filePath) {
  try {
    const fd = fs.openSync(filePath, 'r');
    const hdr = Buffer.alloc(4);
    const bytes = fs.readSync(fd, hdr, 0, 4, 0);
    fs.closeSync(fd);
    return bytes === 4 && hdr[0] === 0x7f && hdr[1] === 0x45 && hdr[2] === 0x4c && hdr[3] === 0x46;
  } catch {
    return false;
  }
}

function ensureLinuxFfmpeg() {
  const ffmpegPkgDir = path.dirname(require.resolve('ffmpeg-static/package.json'));
  const ffprobePkgDir = path.dirname(require.resolve('ffprobe-static/package.json'));
  const ffmpegLinux = path.join(ffmpegPkgDir, 'ffmpeg');
  if (!fs.existsSync(ffmpegLinux) || !isElfBinary(ffmpegLinux)) {
    console.log('[deb] Downloading static Linux x64 ffmpeg binary...');
    runNode(path.join(ffmpegPkgDir, 'install.js'), [], {
      npm_config_platform: 'linux',
      npm_config_arch: 'x64'
    });
  }
  const ffprobeLinux = path.join(ffprobePkgDir, 'bin', 'linux', 'x64', 'ffprobe');
  if (!fs.existsSync(ffmpegLinux) || !isElfBinary(ffmpegLinux)) {
    throw new Error('Linux x64 ffmpeg ELF binary is missing or invalid');
  }
  if (!fs.existsSync(ffprobeLinux) || !isElfBinary(ffprobeLinux)) {
    throw new Error('Linux x64 ffprobe ELF binary is missing or invalid');
  }
}

function pruneNonLinuxBinaries() {
  const unpackedModules = path.join(LINUX_UNPACKED, 'resources', 'app.asar.unpacked', 'node_modules');
  const ffmpegDir = path.join(unpackedModules, 'ffmpeg-static');
  for (const name of ['ffmpeg.exe', 'ffmpeg.exe.LICENSE', 'ffmpeg.exe.README']) {
    fs.rmSync(path.join(ffmpegDir, name), { force: true });
  }
  const ffprobeBin = path.join(unpackedModules, 'ffprobe-static', 'bin');
  for (const rel of ['win32', 'darwin', path.join('linux', 'ia32')]) {
    fs.rmSync(path.join(ffprobeBin, rel), { recursive: true, force: true });
  }
}

function collectUnpackedEntries(baseDir, installDirName, executableName) {
  const dirs = new Set([
    './opt',
    `./opt/${installDirName}`,
    './usr',
    './usr/bin',
    './usr/share',
    './usr/share/applications',
    './usr/share/icons',
    './usr/share/icons/hicolor',
    './usr/share/icons/hicolor/512x512',
    './usr/share/icons/hicolor/512x512/apps'
  ]);
  const files = [];
  const execNames = new Set([executableName, 'launch.sh', 'chrome_crashpad_handler', 'ffmpeg', 'ffprobe']);

  function walk(dir, rel) {
    const items = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    for (const item of items) {
      const fullPath = path.join(dir, item.name);
      const nextRel = rel ? `${rel}/${item.name}` : item.name;
      const tarPath = `./opt/${installDirName}/${nextRel}`;
      if (item.isDirectory()) {
        dirs.add(tarPath);
        walk(fullPath, nextRel);
      } else if (item.isSymbolicLink()) {
        const target = fs.readlinkSync(fullPath);
        files.push({ path: tarPath, type: 'symlink', mode: 0o777, linkname: target });
      } else if (item.isFile()) {
        const content = fs.readFileSync(fullPath);
        if (item.name === 'chrome-sandbox') {
          // Package chrome-sandbox with SUID root (4755) right in data.tar.gz
          files.push({ path: tarPath, type: 'file', mode: 0o4755, content });
          continue;
        }
        const elf = content.length >= 4 && content[0] === 0x7f && content[1] === 0x45 && content[2] === 0x4c && content[3] === 0x46;
        const isExec = elf || execNames.has(item.name) || item.name.endsWith('.so') || /\.so\.\d+/.test(item.name) || item.name.endsWith('.sh');
        files.push({ path: tarPath, type: 'file', mode: isExec ? 0o755 : 0o644, content });
      }
    }
  }

  walk(baseDir, '');
  const dirEntries = Array.from(dirs)
    .sort()
    .map((p) => ({ path: p, type: 'dir', mode: 0o755 }));
  return [...dirEntries, ...files];
}

function main() {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf8'));
  const productName = pkg.build?.productName || 'ADB Video Player';
  const executableName = pkg.build?.linux?.executableName || 'adb-video-player';
  // Use clean space-free directory /opt/adb-video-player so AppArmor, .desktop, and shell launchers never break on spaces
  const installDirName = executableName;
  const version = pkg.version || '1.0.0';
  const pkgName = pkg.name || 'adb-video-player';
  const homepage = pkg.homepage || 'https://github.com/adb-software/adb-video-player';
  const maintainer = pkg.build?.linux?.maintainer || 'ADB Software <support@adbplayer.local>';
  const synopsis = pkg.build?.linux?.synopsis || 'Ultimate Desktop Video Player';
  const description = pkg.build?.linux?.description || pkg.description || synopsis;

  ensureIcons();
  ensureLinuxFfmpeg();

  console.log('[deb] Building Vite renderer & Electron main...');
  runNpmBuild();

  console.log('[deb] Packaging Linux x64 Electron directory...');
  fs.rmSync(LINUX_UNPACKED, { recursive: true, force: true });
  runNode(
    ELECTRON_BUILDER_CLI,
    ['--linux', 'dir'],
    { CSC_IDENTITY_AUTO_DISCOVERY: 'false' }
  );

  if (!fs.existsSync(LINUX_UNPACKED)) {
    throw new Error('electron-builder --linux dir did not generate release/linux-unpacked');
  }

  pruneNonLinuxBinaries();

  const exeFullPath = path.join(LINUX_UNPACKED, executableName);
  if (!fs.existsSync(exeFullPath) || !isElfBinary(exeFullPath)) {
    throw new Error(`Expected Linux ELF executable at ${exeFullPath}`);
  }

  // Embed Ubuntu 24+ / Zorin 18+ AppArmor profile targeting space-free /opt/<executable>/<executable>
  const apparmorProfile = buildAppArmorProfile({ executableName });
  fs.writeFileSync(path.join(LINUX_UNPACKED, 'resources', 'apparmor-profile'), apparmorProfile, 'utf8');

  // Embed smart Linux launcher wrapper (/opt/<executable>/launch.sh)
  const launcherScript = buildLinuxLauncherScript({ executableName });
  fs.writeFileSync(path.join(LINUX_UNPACKED, 'launch.sh'), launcherScript, { encoding: 'utf8', mode: 0o755 });

  const dataEntries = collectUnpackedEntries(LINUX_UNPACKED, installDirName, executableName);

  // Add /usr/bin/<executable> symlink pointing to /opt/<executable>/launch.sh
  dataEntries.push({
    path: `./usr/bin/${executableName}`,
    type: 'symlink',
    mode: 0o777,
    linkname: `/opt/${installDirName}/launch.sh`
  });

  // Add PNG application icon (512x512 verified)
  const iconContent = fs.readFileSync(path.join(ROOT_DIR, 'build', 'icon.png'));
  dataEntries.push({
    path: `./usr/share/icons/hicolor/512x512/apps/${executableName}.png`,
    type: 'file',
    mode: 0o644,
    content: iconContent
  });

  // Add FreeDesktop .desktop entry pointing to /usr/bin/<executable>
  const desktopFile = buildDesktopEntry({ productName, executableName, synopsis });
  dataEntries.push({
    path: `./usr/share/applications/${executableName}.desktop`,
    type: 'file',
    mode: 0o644,
    content: Buffer.from(desktopFile, 'utf8')
  });

  // Compute Installed-Size (KiB) & md5sums from regular data files
  let totalBytes = 0;
  const md5Lines = [];
  for (const ent of dataEntries) {
    if (ent.type === 'file' && ent.content) {
      totalBytes += ent.content.length;
      const hash = crypto.createHash('md5').update(ent.content).digest('hex');
      md5Lines.push(`${hash}  ${ent.path.replace(/^\.\//, '')}`);
    }
  }
  const installedSizeKiB = Math.max(1, Math.ceil(totalBytes / 1024));

  const controlText = buildControlFile({
    pkgName,
    version,
    maintainer,
    installedSizeKiB,
    homepage,
    synopsis,
    description
  });

  const postinst = buildPostInstScript({ executableName, legacyProductName: productName });
  const postrm = buildPostRmScript({ executableName });

  console.log('[deb] Compressing control.tar.gz & data.tar.gz...');
  const controlTarGz = createTarGzBuffer([
    { path: './control', type: 'file', mode: 0o644, content: Buffer.from(controlText, 'utf8') },
    { path: './md5sums', type: 'file', mode: 0o644, content: Buffer.from(md5Lines.join('\n') + '\n', 'utf8') },
    { path: './postinst', type: 'file', mode: 0o755, content: Buffer.from(postinst, 'utf8') },
    { path: './postrm', type: 'file', mode: 0o755, content: Buffer.from(postrm, 'utf8') }
  ]);
  const dataTarGz = createTarGzBuffer(dataEntries);

  const outFileName = `ADB-Video-Player-${version}-amd64.deb`;
  const outDebPath = path.join(RELEASE_DIR, outFileName);
  const debBuffer = createDebBuffer(controlTarGz, dataTarGz);
  fs.writeFileSync(outDebPath, debBuffer);

  // Structural verification
  const members = parseDebMembers(fs.readFileSync(outDebPath));
  if (members['debian-binary']?.toString('ascii') !== '2.0\n') {
    throw new Error('Built .deb failed debian-binary check');
  }
  const ctlEntries = inspectTarGzEntries(members['control.tar.gz']);
  const datEntries = inspectTarGzEntries(members['data.tar.gz']);
  const hasBin = datEntries.some((e) => e.path === `./opt/${installDirName}/${executableName}` && e.mode === 0o755);
  const hasLauncher = datEntries.some((e) => e.path === `./opt/${installDirName}/launch.sh` && e.mode === 0o755);
  const hasSandbox = datEntries.some((e) => e.path === `./opt/${installDirName}/chrome-sandbox` && e.mode === 0o4755);
  const hasUsrBin = datEntries.some((e) => e.path === `./usr/bin/${executableName}` && e.typeflag === '2');
  const hasDesktop = datEntries.some((e) => e.path === `./usr/share/applications/${executableName}.desktop`);
  const hasFfmpeg = datEntries.some((e) => e.path.endsWith('/ffmpeg-static/ffmpeg') && e.mode === 0o755);
  const hasFfprobe = datEntries.some((e) => e.path.endsWith('/ffprobe-static/bin/linux/x64/ffprobe') && e.mode === 0o755);
  if (!ctlEntries.some((e) => e.path === './control') || !hasBin || !hasLauncher || !hasSandbox || !hasUsrBin || !hasDesktop || !hasFfmpeg || !hasFfprobe) {
    throw new Error('Built .deb failed internal content verification');
  }

  console.log(`[deb] Built & verified ${outDebPath} (${(debBuffer.length / (1024 * 1024)).toFixed(1)} MB, ${datEntries.length} data entries)`);
}

main();
