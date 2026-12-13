import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  buildAppArmorProfile,
  buildControlFile,
  buildDesktopEntry,
  buildLinuxLauncherScript,
  buildPostInstScript,
  buildPostRmScript
} from './debConfig.mjs';
import { createDebBuffer, createTarGzBuffer, inspectTarGzEntries, parseDebMembers } from './debArchive.mjs';

test('generated Linux launcher, postinst, and postrm pass bash syntax validation', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'adb-deb-test-'));
  try {
    const launcher = buildLinuxLauncherScript({ executableName: 'adb-video-player' });
    const postinst = buildPostInstScript({ executableName: 'adb-video-player' });
    const postrm = buildPostRmScript({ executableName: 'adb-video-player' });

    const files = [
      ['launch.sh', launcher],
      ['postinst', postinst],
      ['postrm', postrm]
    ];

    for (const [name, content] of files) {
      const fp = path.join(tmpDir, name);
      fs.writeFileSync(fp, content, 'utf8');
      execFileSync('bash', ['-n', fp], { stdio: 'pipe' });
    }

    assert.match(launcher, /--no-sandbox/);
    assert.match(launcher, /--disable-dev-shm-usage/);
    assert.match(launcher, /APP_DIR="\/opt\/adb-video-player"/);
    assert.match(postinst, /chmod 4755 "\$\{SANDBOX_BIN\}"/);
    assert.match(postinst, /\/usr\/sbin/);
    assert.match(postinst, /ln -sf "\$\{LAUNCHER\}" '\/usr\/bin\/adb-video-player'/);
    assert.match(postrm, /apparmor_parser --remove/);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('desktop entry and AppArmor profile use clean space-free /opt/adb-video-player paths', () => {
  const desktop = buildDesktopEntry({
    productName: 'ADB Video Player',
    executableName: 'adb-video-player',
    synopsis: 'Ultimate Desktop Video Player'
  });
  const apparmor = buildAppArmorProfile({ executableName: 'adb-video-player' });
  const control = buildControlFile({
    pkgName: 'adb-video-player',
    version: '1.0.0',
    maintainer: 'ADB Software <support@adbplayer.local>',
    installedSizeKiB: 1024,
    homepage: 'https://github.com/adb-software/adb-video-player',
    synopsis: 'Ultimate Desktop Video Player',
    description: 'Desktop player'
  });

  assert.match(desktop, /^Exec=\/usr\/bin\/adb-video-player %U$/m);
  assert.match(desktop, /^TryExec=\/usr\/bin\/adb-video-player$/m);
  assert.match(desktop, /^StartupWMClass=adb-video-player$/m);
  assert.doesNotMatch(desktop, /\/opt\/ADB Video Player/);

  assert.match(apparmor, /profile adb-video-player \/opt\/adb-video-player\/adb-video-player flags=\(unconfined\)/);
  assert.doesNotMatch(apparmor, /ADB Video Player/);

  // Verify Ubuntu 22.04 & 24.04 (t64) shared library dependencies are declared
  assert.match(control, /libgtk-3-0 \| libgtk-3-0t64/);
  assert.match(control, /libasound2 \| libasound2t64/);
  assert.match(control, /libgbm1/);
  assert.match(control, /libxkbcommon0/);
  assert.match(control, /libatk-bridge2\.0-0 \| libatk-bridge2\.0-0t64/);
  assert.match(control, /libcups2 \| libcups2t64/);
});

test('deb archive preserves 04755 SUID mode on chrome-sandbox and /usr/bin symlink', () => {
  const controlTar = createTarGzBuffer([
    { path: './control', type: 'file', mode: 0o644, content: Buffer.from('Package: adb-video-player\n') },
    { path: './postinst', type: 'file', mode: 0o755, content: Buffer.from('#!/usr/bin/env bash\nexit 0\n') }
  ]);
  const dataTar = createTarGzBuffer([
    { path: './opt', type: 'dir', mode: 0o755 },
    { path: './opt/adb-video-player', type: 'dir', mode: 0o755 },
    { path: './opt/adb-video-player/chrome-sandbox', type: 'file', mode: 0o4755, content: Buffer.from('ELF') },
    { path: './opt/adb-video-player/launch.sh', type: 'file', mode: 0o755, content: Buffer.from('#!/usr/bin/env bash\n') },
    { path: './usr', type: 'dir', mode: 0o755 },
    { path: './usr/bin', type: 'dir', mode: 0o755 },
    { path: './usr/bin/adb-video-player', type: 'symlink', mode: 0o777, linkname: '/opt/adb-video-player/launch.sh' }
  ]);

  const debBuf = createDebBuffer(controlTar, dataTar);
  const members = parseDebMembers(debBuf);
  const dataEntries = inspectTarGzEntries(members['data.tar.gz']);

  const sandbox = dataEntries.find((e) => e.path === './opt/adb-video-player/chrome-sandbox');
  assert.ok(sandbox, 'chrome-sandbox entry must exist');
  assert.equal(sandbox.mode, 0o4755);

  const binLink = dataEntries.find((e) => e.path === './usr/bin/adb-video-player');
  assert.ok(binLink, '/usr/bin/adb-video-player symlink must exist');
  assert.equal(binLink.typeflag, '2');
  assert.equal(binLink.linkname, '/opt/adb-video-player/launch.sh');
});

test('generated launch.sh executes cleanly, applies Linux safety flags, and forwards media arguments', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'adb-launch-test-'));
  try {
    const stubBin = path.join(tmpDir, 'adb-video-player');
    fs.writeFileSync(stubBin, '#!/usr/bin/env bash\nprintf "%s\\n" "$@"\n', { mode: 0o755 });

    const launcher = buildLinuxLauncherScript({ executableName: 'adb-video-player' }).replace(
      'APP_DIR="/opt/adb-video-player"',
      `APP_DIR="${tmpDir}"`
    );
    const launchPath = path.join(tmpDir, 'launch.sh');
    fs.writeFileSync(launchPath, launcher, { mode: 0o755 });

    const out = execFileSync(launchPath, ['/tmp/sample video.mp4'], {
      encoding: 'utf8',
      env: { ...process.env, DISPLAY: ':0', WAYLAND_DISPLAY: '', ADB_VIDEO_PLAYER_NO_SANDBOX: '1' }
    })
      .trim()
      .split('\n');

    assert.ok(out.includes('--no-sandbox'), 'expected --no-sandbox when sandbox fallback is triggered');
    assert.ok(out.includes('--ozone-platform-hint=auto'), 'expected --ozone-platform-hint=auto on X11/hybrid');
    assert.ok(out.includes('--disable-dev-shm-usage'), 'expected --disable-dev-shm-usage on Linux');
    assert.equal(out[out.length - 1], '/tmp/sample video.mp4', 'expected media file argument with spaces preserved');

    const waylandOut = execFileSync(launchPath, [], {
      encoding: 'utf8',
      env: { ...process.env, DISPLAY: '', WAYLAND_DISPLAY: 'wayland-0', ADB_VIDEO_PLAYER_NO_SANDBOX: '1' }
    })
      .trim()
      .split('\n');
    assert.ok(waylandOut.includes('--ozone-platform=wayland'), 'expected --ozone-platform=wayland on pure Wayland');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

