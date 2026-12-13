#!/usr/bin/env bash
set -euo pipefail

# ADB Video Player — Automatic Installer (Ubuntu/Debian .deb, Android .apk, Web .zip)
# Usage:
#   Ubuntu/Debian (.deb):  curl -fsSL https://github.com/<owner>/<repo>/releases/latest/download/install.sh | bash
#   Android (.apk via ADB): curl -fsSL https://github.com/<owner>/<repo>/releases/latest/download/install.sh | bash -s -- --apk
#   Offline Web (.zip):     curl -fsSL https://github.com/<owner>/<repo>/releases/latest/download/install.sh | bash -s -- --web

REPO="${ADB_REPO:-originaltribalchief2061-alt/ADB-Video-Player-GitHub-Ready}"
TAG="${ADB_TAG:-latest}"
MODE="deb"
INSTALL_DIR=""
LAUNCH_WEB="false"

usage() {
  cat <<'EOF'
ADB Video Player Automatic Installer

Options:
  --deb               Install Ubuntu/Debian .deb package via apt (default)
  --apk               Download Android .apk and install via adb (if connected)
  --web               Download & extract offline Web Edition (.zip)
  --launch            Launch Web Edition immediately after --web install
  --repo <owner/repo> Override GitHub repository (default: ADB_REPO env or project repo)
  --tag <tag>         Install a specific release tag (default: latest)
  --dir <path>        Target folder for --web or saved --apk
  -h, --help          Show this help message
EOF
}

while [ "$#" -gt 0 ]; do
  case "$1" in
    --deb) MODE="deb"; shift ;;
    --apk) MODE="apk"; shift ;;
    --web) MODE="web"; shift ;;
    --launch) LAUNCH_WEB="true"; shift ;;
    --repo)
      [ "$#" -ge 2 ] || { echo "Error: --repo requires <owner/repo>" >&2; exit 1; }
      REPO="$2"; shift 2 ;;
    --tag)
      [ "$#" -ge 2 ] || { echo "Error: --tag requires a value" >&2; exit 1; }
      TAG="$2"; shift 2 ;;
    --dir)
      [ "$#" -ge 2 ] || { echo "Error: --dir requires a path" >&2; exit 1; }
      INSTALL_DIR="$2"; shift 2 ;;
    -h|--help)
      usage; exit 0 ;;
    *)
      echo "Unknown option: $1" >&2
      usage
      exit 1 ;;
  esac
done

if [[ ! "${REPO}" =~ ^[A-Za-z0-9._-]+/[A-Za-z0-9._-]+$ ]]; then
  echo "Error: Invalid repository '${REPO}'. Expected format: owner/repo" >&2
  exit 1
fi

if [[ ! "${TAG}" =~ ^[A-Za-z0-9._-]+$ ]]; then
  echo "Error: Invalid release tag '${TAG}'." >&2
  exit 1
fi

if [ "${TAG}" = "latest" ]; then
  BASE_URL="https://github.com/${REPO}/releases/latest/download"
else
  BASE_URL="https://github.com/${REPO}/releases/download/${TAG}"
fi

download_file() {
  local url="$1"
  local dest="$2"
  echo "Downloading ${url} ..."
  if command -v curl >/dev/null 2>&1; then
    curl -fL --retry 3 --retry-delay 2 --progress-bar -o "${dest}" "${url}"
  elif command -v wget >/dev/null 2>&1; then
    wget -q --show-progress -O "${dest}" "${url}"
  else
    echo "Error: Neither curl nor wget is installed." >&2
    exit 1
  fi
}

check_magic_prefix() {
  local file="$1"
  local expected_hex="$2"
  local label="$3"
  local actual_hex
  actual_hex="$(od -An -tx1 -N "$(( ${#expected_hex} / 2 ))" "${file}" | tr -d ' \n')"
  if [ "${actual_hex}" != "${expected_hex}" ]; then
    echo "Error: Downloaded file is not a valid ${label} package (got header 0x${actual_hex})." >&2
    echo "Verify that release '${TAG}' exists at https://github.com/${REPO}/releases" >&2
    exit 1
  fi
}

TMP_DIR="$(mktemp -d)"
cleanup() {
  rm -rf "${TMP_DIR}"
}
trap cleanup EXIT

case "${MODE}" in
  deb)
    if ! command -v dpkg >/dev/null 2>&1; then
      echo "Error: dpkg not found. The --deb installer is for Ubuntu/Debian systems." >&2
      echo "Tip: Use --web for the browser bundle or --apk for Android." >&2
      exit 1
    fi
    DEB_PATH="${TMP_DIR}/ADB-Video-Player-amd64.deb"
    download_file "${BASE_URL}/ADB-Video-Player-amd64.deb" "${DEB_PATH}"
    # ar archive magic: "!<arch>\n" = 21 3c 61 72 63 68 3e 0a
    check_magic_prefix "${DEB_PATH}" "213c617263683e0a" "Debian (.deb)"

    SUDO=""
    if [ "$(id -u)" -ne 0 ]; then
      if command -v sudo >/dev/null 2>&1; then
        SUDO="sudo"
      else
        echo "Error: Please run as root or install sudo to install .deb packages." >&2
        exit 1
      fi
    fi

    echo "Installing ADB Video Player (.deb)..."
    if command -v apt-get >/dev/null 2>&1; then
      ${SUDO} apt-get update -qq || true
      ${SUDO} apt-get install -y "${DEB_PATH}"
    else
      ${SUDO} dpkg -i "${DEB_PATH}"
    fi
    echo "ADB Video Player installed successfully! Launch it from your Applications menu or run: adb-video-player"
    ;;

  apk)
    OUT_DIR="${INSTALL_DIR:-${HOME}/Downloads}"
    mkdir -p "${OUT_DIR}"
    APK_PATH="${OUT_DIR}/ADB-Video-Player-Android.apk"
    download_file "${BASE_URL}/ADB-Video-Player-Android.apk" "${APK_PATH}"
    # ZIP/APK magic: "PK\x03\x04" = 50 4b 03 04
    check_magic_prefix "${APK_PATH}" "504b0304" "Android (.apk)"

    if command -v adb >/dev/null 2>&1 && adb devices | awk 'NR>1 && $2=="device" {found=1} END{exit !found}'; then
      echo "Android device detected via ADB. Installing APK..."
      adb install -r "${APK_PATH}"
      echo "ADB Video Player installed onto your connected Android device!"
    else
      echo "Saved Android APK to: ${APK_PATH}"
      echo "Copy it to your Android phone and tap to install, or connect via USB debugging and run:"
      echo "  adb install -r \"${APK_PATH}\""
    fi
    ;;

  web)
    TARGET_DIR="${INSTALL_DIR:-${HOME}/.local/share/adb-video-player-web}"
    ZIP_PATH="${TMP_DIR}/ADB-Video-Player-Web.zip"
    download_file "${BASE_URL}/ADB-Video-Player-Web.zip" "${ZIP_PATH}"
    check_magic_prefix "${ZIP_PATH}" "504b0304" "Web ZIP (.zip)"

    mkdir -p "${TARGET_DIR}"
    if command -v unzip >/dev/null 2>&1; then
      unzip -qo "${ZIP_PATH}" -d "${TARGET_DIR}"
    elif command -v python3 >/dev/null 2>&1; then
      python3 -c 'import sys, zipfile; zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])' "${ZIP_PATH}" "${TARGET_DIR}"
    else
      echo "Error: Install unzip or python3 to extract ADB-Video-Player-Web.zip." >&2
      exit 1
    fi

    chmod +x "${TARGET_DIR}/start-web.sh" 2>/dev/null || true
    echo "ADB Video Player Web Edition installed to: ${TARGET_DIR}"
    echo "Start anytime with: \"${TARGET_DIR}/start-web.sh\""
    if [ "${LAUNCH_WEB}" = "true" ] && [ -x "${TARGET_DIR}/start-web.sh" ]; then
      exec "${TARGET_DIR}/start-web.sh"
    fi
    ;;
esac
