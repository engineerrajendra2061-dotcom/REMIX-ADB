<#
.SYNOPSIS
    ADB Video Player — Automatic Windows Installer (.exe Setup, Portable .exe, or Web .zip)
.EXAMPLE
    irm https://github.com/originaltribalchief2061-alt/ADB-Video-Player-GitHub-Ready/releases/latest/download/install.ps1 | iex
.EXAMPLE
    .\install.ps1 -Portable
.EXAMPLE
    .\install.ps1 -Web
#>
[CmdletBinding()]
param(
    [switch]$Portable,
    [switch]$Silent,
    [switch]$Web,
    [string]$Repo = $(if ($env:ADB_REPO) { $env:ADB_REPO } else { 'originaltribalchief2061-alt/ADB-Video-Player-GitHub-Ready' }),
    [string]$Tag = $(if ($env:ADB_TAG) { $env:ADB_TAG } else { 'latest' }),
    [string]$InstallDir = ''
)

$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 -bor [Net.SecurityProtocolType]::Tls13

if ($Repo -notmatch '^[A-Za-z0-9._-]+/[A-Za-z0-9._-]+$') {
    throw "Invalid repository '$Repo'. Expected format: owner/repo"
}
if ($Tag -notmatch '^[A-Za-z0-9._-]+$') {
    throw "Invalid release tag '$Tag'."
}

if ($Tag -eq 'latest') {
    $BaseUrl = "https://github.com/$Repo/releases/latest/download"
} else {
    $BaseUrl = "https://github.com/$Repo/releases/download/$Tag"
}

function Test-FileHeader {
    param(
        [Parameter(Mandatory = $true)][string]$Path,
        [Parameter(Mandatory = $true)][byte[]]$ExpectedBytes,
        [Parameter(Mandatory = $true)][string]$Label
    )
    $stream = [System.IO.File]::OpenRead($Path)
    try {
        $buf = New-Object byte[] $ExpectedBytes.Length
        $read = $stream.Read($buf, 0, $ExpectedBytes.Length)
    } finally {
        $stream.Close()
    }
    if ($read -ne $ExpectedBytes.Length) {
        throw "Downloaded file is too small to be a valid $Label."
    }
    for ($i = 0; $i -lt $ExpectedBytes.Length; $i++) {
        if ($buf[$i] -ne $ExpectedBytes[$i]) {
            throw "Downloaded file is not a valid $Label. Verify release '$Tag' exists at https://github.com/$Repo/releases"
        }
    }
}

$TempDir = Join-Path ([System.IO.Path]::GetTempPath()) ("adb-video-player-" + [System.Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $TempDir -Force | Out-Null

try {
    if ($Web) {
        $TargetDir = if ($InstallDir) { $InstallDir } else { Join-Path $env:LOCALAPPDATA 'ADB-Video-Player-Web' }
        $ZipPath = Join-Path $TempDir 'ADB-Video-Player-Web.zip'
        $Url = "$BaseUrl/ADB-Video-Player-Web.zip"
        Write-Host "Downloading ADB Video Player Web Edition from $Url ..." -ForegroundColor Cyan
        Invoke-WebRequest -Uri $Url -OutFile $ZipPath -UseBasicParsing
        Test-FileHeader -Path $ZipPath -ExpectedBytes ([byte[]](0x50, 0x4B, 0x03, 0x04)) -Label 'Web ZIP archive'

        New-Item -ItemType Directory -Path $TargetDir -Force | Out-Null
        Expand-Archive -Path $ZipPath -DestinationPath $TargetDir -Force
        Write-Host "ADB Video Player Web Edition installed to: $TargetDir" -ForegroundColor Green
        Write-Host "Launch anytime by running: $TargetDir\start-web.bat" -ForegroundColor Yellow
        if (-not $Silent -and (Test-Path (Join-Path $TargetDir 'start-web.bat'))) {
            Start-Process -FilePath (Join-Path $TargetDir 'start-web.bat') -WorkingDirectory $TargetDir
        }
        return
    }

    if ($Portable) {
        $TargetDir = if ($InstallDir) { $InstallDir } else { Join-Path $env:LOCALAPPDATA 'ADB-Video-Player' }
        New-Item -ItemType Directory -Path $TargetDir -Force | Out-Null
        $ExePath = Join-Path $TargetDir 'ADB-Video-Player-Portable.exe'
        $Url = "$BaseUrl/ADB-Video-Player-Portable.exe"
        Write-Host "Downloading ADB Video Player Portable from $Url ..." -ForegroundColor Cyan
        Invoke-WebRequest -Uri $Url -OutFile $ExePath -UseBasicParsing
        Test-FileHeader -Path $ExePath -ExpectedBytes ([byte[]](0x4D, 0x5A)) -Label 'Windows executable (.exe)'

        try {
            $WshShell = New-Object -ComObject WScript.Shell
            $DesktopPath = [Environment]::GetFolderPath('Desktop')
            $Shortcut = $WshShell.CreateShortcut((Join-Path $DesktopPath 'ADB Video Player.lnk'))
            $Shortcut.TargetPath = $ExePath
            $Shortcut.WorkingDirectory = $TargetDir
            $Shortcut.Save()
        } catch {
            Write-Verbose "Skipped Desktop shortcut creation: $_"
        }

        Write-Host "ADB Video Player Portable installed to: $ExePath" -ForegroundColor Green
        if (-not $Silent) {
            Start-Process -FilePath $ExePath
        }
        return
    }

    $SetupPath = Join-Path $TempDir 'ADB-Video-Player-Setup.exe'
    $Url = "$BaseUrl/ADB-Video-Player-Setup.exe"
    Write-Host "Downloading ADB Video Player Setup from $Url ..." -ForegroundColor Cyan
    Invoke-WebRequest -Uri $Url -OutFile $SetupPath -UseBasicParsing
    Test-FileHeader -Path $SetupPath -ExpectedBytes ([byte[]](0x4D, 0x5A)) -Label 'Windows installer (.exe)'

    if ($Silent) {
        Write-Host "Installing ADB Video Player silently..." -ForegroundColor Cyan
        $proc = Start-Process -FilePath $SetupPath -ArgumentList '/S' -Wait -PassThru
        if ($proc.ExitCode -ne 0) {
            throw "Installer exited with code $($proc.ExitCode)."
        }
        Write-Host "ADB Video Player installed successfully!" -ForegroundColor Green
    } else {
        Write-Host "Launching ADB Video Player installer..." -ForegroundColor Cyan
        Start-Process -FilePath $SetupPath -Wait
        Write-Host "ADB Video Player setup finished!" -ForegroundColor Green
    }
} finally {
    if (Test-Path $TempDir) {
        Remove-Item -Path $TempDir -Recurse -Force -ErrorAction SilentlyContinue
    }
}
