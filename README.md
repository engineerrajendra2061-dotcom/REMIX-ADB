# ADB Video Player — Complete Multi-Platform Project

One repository that automatically builds and publishes ready-to-install packages for **Windows (`.exe`)**, **Ubuntu/Debian (`.deb`)**, **Android (`.apk`)**, and **Web (`.zip` + live GitHub Pages)** on every push to `main`/`master` or version tag (`v*`).

```text
ADB-Video-Player-GitHub-Ready/
├── .github/workflows/
│   ├── build.yml       # Auto-builds & publishes .exe, .deb, .apk, web.zip to GitHub Releases
│   └── deploy-web.yml  # Auto-deploys the live Web Edition to GitHub Pages
├── scripts/
│   ├── install.sh      # One-command installer for Ubuntu/Debian (.deb), Android (.apk), and Web (.zip)
│   └── install.ps1     # One-command installer for Windows (.exe Setup/Portable) and Web (.zip)
├── desktop/            # Windows, Ubuntu/Debian & Web (Electron + React + TypeScript + SQLite + FFmpeg)
├── android/            # Android 9+ (Kotlin + Jetpack Compose + Media3 ExoPlayer)
└── web/                # Study Playlist Studio (classic HTML/CSS/JS companion app)
```

---

## Automatic Installation (One Command)

Replace `<owner>/<repo>` if you fork the repository (defaults to `originaltribalchief2061-alt/ADB-Video-Player-GitHub-Ready`).

### Ubuntu / Debian (`.deb`)
```bash
curl -fsSL https://github.com/originaltribalchief2061-alt/ADB-Video-Player-GitHub-Ready/releases/latest/download/install.sh | bash
```

### Windows (`.exe`)
Run in **PowerShell**:
```powershell
irm https://github.com/originaltribalchief2061-alt/ADB-Video-Player-GitHub-Ready/releases/latest/download/install.ps1 | iex
```
Or install the **Portable `.exe`** (no installer wizard):
```powershell
& ([scriptblock]::Create((irm https://github.com/originaltribalchief2061-alt/ADB-Video-Player-GitHub-Ready/releases/latest/download/install.ps1))) -Portable
```

### Android (`.apk`)
- **On your phone:** Open [GitHub Releases](../../releases/latest) and tap **`ADB-Video-Player-Android.apk`** to download and install.
- **From a PC via USB (ADB):**
  ```bash
  curl -fsSL https://github.com/originaltribalchief2061-alt/ADB-Video-Player-GitHub-Ready/releases/latest/download/install.sh | bash -s -- --apk
  ```

### Web Edition (Live or Offline `.zip`)
- **Live Web App (GitHub Pages):** Enable **Settings → Pages → Build and deployment → Deploy from a branch → `gh-pages` / `(root)`** once in your GitHub repository. Every push automatically publishes the live Web Edition (with Study Playlist Studio at `/study-studio/`).
- **Offline Web App (Linux / macOS):**
  ```bash
  curl -fsSL https://github.com/originaltribalchief2061-alt/ADB-Video-Player-GitHub-Ready/releases/latest/download/install.sh | bash -s -- --web --launch
  ```
- **Offline Web App (Windows PowerShell):**
  ```powershell
  & ([scriptblock]::Create((irm https://github.com/originaltribalchief2061-alt/ADB-Video-Player-GitHub-Ready/releases/latest/download/install.ps1))) -Web
  ```

---

## Direct Release Downloads

Every push to `main` (or tag like `v1.0.0`) automatically publishes all 4 platforms directly to **GitHub Releases** (without using Actions Artifact storage quota):

| Platform | File | Notes |
| --- | --- | --- |
| Windows Installer | `ADB-Video-Player-Setup.exe` | Full NSIS installer with Start Menu & Desktop shortcuts |
| Windows Portable | `ADB-Video-Player-Portable.exe` | Standalone executable, zero installation required |
| Ubuntu / Debian | `ADB-Video-Player-amd64.deb` | Verified Debian package with FFmpeg & desktop launcher |
| Android 9+ (API 28+) | `ADB-Video-Player-Android.apk` | Tested Kotlin + Jetpack Compose APK |
| Web Offline Bundle | `ADB-Video-Player-Web.zip` | Production Web build + `start-web.sh` / `start-web.bat` |

---

## Local Development & Manual Packaging

### 1. Desktop & Web — [`desktop/`](./desktop)
```bash
cd desktop
npm install
npm run dev        # Start local web dev server on port 3000
npm run test:desktop # Type-check + Electron unit tests
npm run dist:win   # Build Windows Setup & Portable EXEs
npm run dist:deb   # Build Ubuntu/Debian .deb package
npm run dist:web   # Build offline Web Edition .zip bundle
```

### 2. Android — [`android/`](./android)
```bash
cd android
./gradlew testDebugUnitTest assembleDebug
```

### 3. Study Playlist Studio — [`web/`](./web)
Open `web/index.html` in any browser or run `web/start.bat`.
