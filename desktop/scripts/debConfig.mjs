/**
 * Pure builders for the Linux .deb package metadata, AppArmor profile,
 * smart launcher wrapper, desktop entry, and Debian maintainer scripts.
 *
 * Designed specifically for Ubuntu 20.04/22.04/24.04+ and Zorin OS 16/17/18+:
 * - Installs to space-free /opt/<executableName> (eliminates AppArmor & launcher quoting bugs)
 * - Ships a smart launch.sh wrapper that auto-detects unprivileged userns / SUID sandbox /
 *   NoNewPrivs restrictions and falls back to --no-sandbox only when required so the app
 *   never silently aborts with Chromium's SIGTRAP sandbox crash
 * - Sets chrome-sandbox to root:root 4755 and installs the Ubuntu 24+ AppArmor profile with
 *   /usr/sbin explicitly in PATH
 */

export const LINUX_DEB_DEPENDS = [
  'libgtk-3-0 | libgtk-3-0t64',
  'libnotify4',
  'libnss3',
  'libxss1',
  'libxtst6',
  'xdg-utils',
  'libatspi2.0-0 | libatspi2.0-0t64',
  'libuuid1',
  'libsecret-1-0',
  'libasound2 | libasound2t64',
  'libgbm1',
  'libxkbcommon0',
  'libatk-bridge2.0-0 | libatk-bridge2.0-0t64',
  'libcups2 | libcups2t64',
  'libnspr4',
  'libdbus-1-3',
  'libxcomposite1',
  'libxdamage1',
  'libxfixes3',
  'libxrandr2'
].join(', ');

/**
 * Generates the POSIX/bash launcher script placed at /opt/<executable>/launch.sh
 * and symlinked to /usr/bin/<executable>.
 */
export function buildLinuxLauncherScript({ executableName }) {
  const appDir = `/opt/${executableName}`;
  return `#!/usr/bin/env bash
set -euo pipefail

APP_DIR="${appDir}"
APP_BIN="\${APP_DIR}/${executableName}"
SANDBOX_BIN="\${APP_DIR}/chrome-sandbox"

EXTRA_ARGS=()

has_usable_suid_sandbox() {
  # SUID bit is ignored if the kernel enforces NoNewPrivs or the filesystem is mounted nosuid
  if [ -r /proc/self/status ] && grep -Eq '^NoNewPrivs:[[:space:]]*1$' /proc/self/status 2>/dev/null; then
    return 1
  fi
  if command -v findmnt >/dev/null 2>&1; then
    local mount_opts
    mount_opts="$(findmnt -no OPTIONS -T "\${SANDBOX_BIN}" 2>/dev/null || true)"
    case ",\${mount_opts}," in
      *,nosuid,*) return 1 ;;
    esac
  fi
  [ -u "\${SANDBOX_BIN}" ] && [ "$(stat -c '%u' "\${SANDBOX_BIN}" 2>/dev/null || echo 1)" = "0" ]
}

can_create_userns() {
  if [ "$(id -u)" -eq 0 ]; then
    return 1
  fi
  if command -v unshare >/dev/null 2>&1 && unshare --user true >/dev/null 2>&1; then
    return 0
  fi
  return 1
}

userns_restricted_by_apparmor() {
  [ -r /proc/sys/kernel/apparmor_restrict_unprivileged_userns ] && \
    [ "$(cat /proc/sys/kernel/apparmor_restrict_unprivileged_userns 2>/dev/null || echo 0)" = "1" ]
}

# Only add --no-sandbox if not already supplied by caller
has_arg() {
  local needle="$1"
  shift
  for a in "$@"; do
    if [ "$a" = "$needle" ]; then
      return 0
    fi
  done
  return 1
}

if ! has_arg "--no-sandbox" "$@"; then
  if [ "$(id -u)" -eq 0 ] || [ "\${ADB_VIDEO_PLAYER_NO_SANDBOX:-0}" = "1" ]; then
    EXTRA_ARGS+=(--no-sandbox)
  elif ! can_create_userns; then
    # On Ubuntu 24.04+ / Zorin OS 18+, userns is blocked for unprivileged processes unless
    # an AppArmor profile is active OR chrome-sandbox has usable SUID root.
    if ! has_usable_suid_sandbox; then
      EXTRA_ARGS+=(--no-sandbox)
    elif userns_restricted_by_apparmor && [ ! -f "/etc/apparmor.d/${executableName}" ]; then
      # If AppArmor restricts userns and no profile was installed, fall back cleanly if SUID is also blocked
      EXTRA_ARGS+=(--no-sandbox)
    fi
  fi
fi

# Support pure Wayland sessions as well as standard X11 / XWayland desktops (Ubuntu / Zorin OS)
if ! has_arg "--ozone-platform" "$@" && ! has_arg "--ozone-platform-hint" "$@"; then
  if [ -n "\${WAYLAND_DISPLAY:-}" ] && [ -z "\${DISPLAY:-}" ]; then
    EXTRA_ARGS+=(--ozone-platform=wayland)
  else
    EXTRA_ARGS+=(--ozone-platform-hint=auto)
  fi
fi

# Avoid /dev/shm exhaustion crashes on constrained Linux systems
if ! has_arg "--disable-dev-shm-usage" "$@"; then
  EXTRA_ARGS+=(--disable-dev-shm-usage)
fi

exec "\${APP_BIN}" "\${EXTRA_ARGS[@]}" "$@"
`;
}

/**
 * Generates the AppArmor 4.0 profile for Ubuntu 24.04+ / Zorin OS 18+.
 * Uses the clean space-free binary path /opt/<executable>/<executable>.
 */
export function buildAppArmorProfile({ executableName }) {
  return `abi <abi/4.0>,
include <tunables/global>

profile ${executableName} /opt/${executableName}/${executableName} flags=(unconfined) {
  userns,

  # Site-specific additions and overrides. See local/README for details.
  include if exists <local/${executableName}>
}
`;
}

/**
 * Generates the FreeDesktop .desktop launcher pointing to /usr/bin/<executable>.
 */
export function buildDesktopEntry({ productName, executableName, synopsis }) {
  return [
    '[Desktop Entry]',
    `Name=${productName}`,
    'GenericName=Video Player',
    `Comment=${synopsis}`,
    `Exec=/usr/bin/${executableName} %U`,
    `TryExec=/usr/bin/${executableName}`,
    'Terminal=false',
    'Type=Application',
    `Icon=${executableName}`,
    'StartupNotify=true',
    `StartupWMClass=${executableName}`,
    'Categories=AudioVideo;Video;Player;',
    'MimeType=video/mp4;video/x-matroska;video/webm;video/quicktime;video/x-msvideo;video/x-ms-wmv;video/x-flv;',
    ''
  ].join('\n');
}

/**
 * Generates the Debian control file contents.
 */
export function buildControlFile({
  pkgName,
  version,
  maintainer,
  installedSizeKiB,
  homepage,
  synopsis,
  description
}) {
  return [
    `Package: ${pkgName}`,
    `Version: ${version}`,
    'Architecture: amd64',
    `Maintainer: ${maintainer}`,
    `Installed-Size: ${installedSizeKiB}`,
    `Depends: ${LINUX_DEB_DEPENDS}`,
    'Recommends: libappindicator3-1 | libayatana-appindicator3-1',
    'Section: video',
    'Priority: optional',
    `Homepage: ${homepage}`,
    `Description: ${synopsis}`,
    ` ${description.replace(/\r?\n/g, ' ')}`,
    ''
  ].join('\n');
}

/**
 * Generates the Debian postinst maintainer script.
 */
export function buildPostInstScript({ executableName, legacyProductName = 'ADB Video Player' }) {
  const appDir = `/opt/${executableName}`;
  const legacyDir = `/opt/${legacyProductName}`;
  return `#!/usr/bin/env bash
set -e

export PATH="/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin:\${PATH:-}"

APP_DIR="${appDir}"
LAUNCHER="\${APP_DIR}/launch.sh"
APP_BIN="\${APP_DIR}/${executableName}"
SANDBOX_BIN="\${APP_DIR}/chrome-sandbox"
LEGACY_DIR="${legacyDir}"

# Clean up any legacy alternatives entries left by older space-path installs
if command -v update-alternatives >/dev/null 2>&1; then
  update-alternatives --remove '${executableName}' "\${LEGACY_DIR}/${executableName}" >/dev/null 2>&1 || true
  update-alternatives --remove '${executableName}' '/usr/bin/${executableName}' >/dev/null 2>&1 || true
fi

# Ensure launcher and main binary are executable
chmod 0755 "\${LAUNCHER}" "\${APP_BIN}" 2>/dev/null || true

# Ensure /usr/bin/${executableName} links directly to the smart launcher
ln -sf "\${LAUNCHER}" '/usr/bin/${executableName}'

# Configure SUID root on chrome-sandbox so Electron works reliably when
# unprivileged user namespaces are restricted (Ubuntu 24.04+, Zorin OS, hardened kernels)
if [ -f "\${SANDBOX_BIN}" ]; then
  chown root:root "\${SANDBOX_BIN}" 2>/dev/null || true
  chmod 4755 "\${SANDBOX_BIN}" 2>/dev/null || true
fi

# Install AppArmor profile on Ubuntu 24.04+ / Zorin OS 18+ (where abi/4.0 is supported)
if command -v apparmor_status >/dev/null 2>&1 && apparmor_status --enabled >/dev/null 2>&1; then
  APPARMOR_PROFILE_SOURCE="\${APP_DIR}/resources/apparmor-profile"
  APPARMOR_PROFILE_TARGET="/etc/apparmor.d/${executableName}"
  if [ -f "\${APPARMOR_PROFILE_SOURCE}" ] && command -v apparmor_parser >/dev/null 2>&1; then
    if apparmor_parser --skip-kernel-load "\${APPARMOR_PROFILE_SOURCE}" >/dev/null 2>&1; then
      cp -f "\${APPARMOR_PROFILE_SOURCE}" "\${APPARMOR_PROFILE_TARGET}"
      if ! { [ -x '/usr/bin/ischroot' ] && /usr/bin/ischroot; }; then
        apparmor_parser --replace --write-cache --skip-read-cache "\${APPARMOR_PROFILE_TARGET}" >/dev/null 2>&1 || true
      fi
    fi
  fi
fi

# Refresh desktop, MIME, and icon caches so the app appears immediately in menus
if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database -q /usr/share/applications 2>/dev/null || true
fi
if command -v update-mime-database >/dev/null 2>&1; then
  update-mime-database /usr/share/mime 2>/dev/null || true
fi
if command -v gtk-update-icon-cache >/dev/null 2>&1; then
  gtk-update-icon-cache -q -t -f /usr/share/icons/hicolor 2>/dev/null || true
fi

exit 0
`;
}

/**
 * Generates the Debian postrm maintainer script.
 */
export function buildPostRmScript({ executableName }) {
  return `#!/usr/bin/env bash
set -e

export PATH="/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin:\${PATH:-}"

if [ "\${1:-}" = "remove" ] || [ "\${1:-}" = "purge" ]; then
  if [ -L '/usr/bin/${executableName}' ]; then
    rm -f '/usr/bin/${executableName}' || true
  fi

  APPARMOR_PROFILE_DEST='/etc/apparmor.d/${executableName}'
  if [ -f "\${APPARMOR_PROFILE_DEST}" ]; then
    if command -v apparmor_parser >/dev/null 2>&1; then
      apparmor_parser --remove "\${APPARMOR_PROFILE_DEST}" >/dev/null 2>&1 || true
    fi
    rm -f "\${APPARMOR_PROFILE_DEST}" || true
  fi

  if command -v update-desktop-database >/dev/null 2>&1; then
    update-desktop-database -q /usr/share/applications 2>/dev/null || true
  fi
  if command -v gtk-update-icon-cache >/dev/null 2>&1; then
    gtk-update-icon-cache -q -t -f /usr/share/icons/hicolor 2>/dev/null || true
  fi
fi

exit 0
`;
}
