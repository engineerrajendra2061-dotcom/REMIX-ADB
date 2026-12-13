import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createZipBuffer, inspectZipEntries } from './zipArchive.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DESKTOP_DIR = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(DESKTOP_DIR, '..');
const DIST_DIR = path.join(DESKTOP_DIR, 'dist');
const CLASSIC_WEB_DIR = path.join(REPO_ROOT, 'web');
const RELEASE_DIR = path.join(DESKTOP_DIR, 'release');
const WEB_STAGE_DIR = path.join(RELEASE_DIR, 'web-bundle');

function copyDirRecursive(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const item of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, item.name);
    const destPath = path.join(dest, item.name);
    if (item.isDirectory()) {
      copyDirRecursive(srcPath, destPath);
    } else if (item.isFile()) {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

function collectFilesRecursive(baseDir, rel = '') {
  const out = [];
  for (const item of fs.readdirSync(baseDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const fullPath = path.join(baseDir, item.name);
    const nextRel = rel ? `${rel}/${item.name}` : item.name;
    if (item.isDirectory()) {
      out.push(...collectFilesRecursive(fullPath, nextRel));
    } else if (item.isFile()) {
      const isExec = item.name.endsWith('.sh');
      out.push({
        path: nextRel,
        content: fs.readFileSync(fullPath),
        mode: isExec ? 0o755 : 0o644
      });
    }
  }
  return out;
}

function main() {
  console.log('[web] Building production Vite Web bundle...');
  execSync('npm run build:vite', {
    cwd: DESKTOP_DIR,
    stdio: 'inherit',
    env: { ...process.env }
  });

  if (!fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
    throw new Error('Vite build did not produce desktop/dist/index.html');
  }

  fs.mkdirSync(RELEASE_DIR, { recursive: true });
  fs.rmSync(WEB_STAGE_DIR, { recursive: true, force: true });
  copyDirRecursive(DIST_DIR, WEB_STAGE_DIR);

  // Also include the classic Study Playlist Studio web app under /study-studio
  if (fs.existsSync(CLASSIC_WEB_DIR)) {
    copyDirRecursive(CLASSIC_WEB_DIR, path.join(WEB_STAGE_DIR, 'study-studio'));
  }

  // Add convenient 1-click launchers for offline/local Web use
  const startSh = [
    '#!/usr/bin/env bash',
    'set -euo pipefail',
    'DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"',
    'PORT="${PORT:-4173}"',
    'echo "Starting ADB Video Player Web Edition on http://localhost:${PORT}"',
    'if command -v python3 >/dev/null 2>&1; then',
    '  (sleep 1 && (xdg-open "http://localhost:${PORT}" >/dev/null 2>&1 || open "http://localhost:${PORT}" >/dev/null 2>&1 || true)) &',
    '  exec python3 -m http.server "${PORT}" --directory "${DIR}"',
    'elif command -v npx >/dev/null 2>&1; then',
    '  exec npx --yes serve -l "${PORT}" "${DIR}"',
    'else',
    '  echo "Open ${DIR}/index.html in your browser or install python3/node to run a local server."',
    'fi',
    ''
  ].join('\n');
  fs.writeFileSync(path.join(WEB_STAGE_DIR, 'start-web.sh'), startSh, { mode: 0o755 });

  const startBat = [
    '@echo off',
    'setlocal',
    'set PORT=4173',
    'echo Starting ADB Video Player Web Edition on http://localhost:%PORT%',
    'start "" "http://localhost:%PORT%"',
    'where python >nul 2>nul && (python -m http.server %PORT% --directory "%~dp0" & goto :eof)',
    'where npx >nul 2>nul && (npx --yes serve -l %PORT% "%~dp0" & goto :eof)',
    'start "" "%~dp0index.html"',
    ''
  ].join('\r\n');
  fs.writeFileSync(path.join(WEB_STAGE_DIR, 'start-web.bat'), startBat, 'utf8');

  const entries = collectFilesRecursive(WEB_STAGE_DIR);
  const zipBuf = createZipBuffer(entries);
  const outZipPath = path.join(RELEASE_DIR, 'ADB-Video-Player-Web.zip');
  fs.writeFileSync(outZipPath, zipBuf);

  // Structural verification
  const verified = inspectZipEntries(fs.readFileSync(outZipPath));
  if (!verified.some((e) => e.name === 'index.html')) {
    throw new Error('Built Web ZIP failed verification: missing index.html');
  }

  console.log(`[web] Built & verified ${outZipPath} (${(zipBuf.length / 1024).toFixed(1)} KB, ${verified.length} files)`);
}

main();
