param(
    [int]$Port = 4173,
    [string]$Root = $PSScriptRoot
)

$ErrorActionPreference = 'Stop'
if ([string]::IsNullOrWhiteSpace($Root)) {
    $Root = Split-Path -Parent $MyInvocation.MyCommand.Path
}
$Root = (Resolve-Path $Root).Path

$mimeTypes = @{
    '.html' = 'text/html; charset=utf-8'
    '.htm'  = 'text/html; charset=utf-8'
    '.css'  = 'text/css; charset=utf-8'
    '.js'   = 'application/javascript; charset=utf-8'
    '.mjs'  = 'application/javascript; charset=utf-8'
    '.json' = 'application/json; charset=utf-8'
    '.svg'  = 'image/svg+xml'
    '.png'  = 'image/png'
    '.jpg'  = 'image/jpeg'
    '.jpeg' = 'image/jpeg'
    '.webp' = 'image/webp'
    '.gif'  = 'image/gif'
    '.ico'  = 'image/x-icon'
    '.mp4'  = 'video/mp4'
    '.webm' = 'video/webm'
    '.ogg'  = 'video/ogg'
    '.mp3'  = 'audio/mpeg'
    '.wav'  = 'audio/wav'
}

$listener = New-Object System.Net.HttpListener
$prefix = "http://localhost:$Port/"
$listener.Prefixes.Add($prefix)
$listener.Start()

Write-Host "StudyStage local server running at $prefix"
Write-Host "Serving files from: $Root"
Write-Host "Press Ctrl+C to stop."

try {
    while ($listener.IsListening) {
        $context = $listener.GetContext()
        $request = $context.Request
        $response = $context.Response

        try {
            $rawPath = $request.Url.AbsolutePath
            $relPath = [Uri]::UnescapeDataString($rawPath).TrimStart('/')
            if ([string]::IsNullOrWhiteSpace($relPath)) {
                $relPath = 'index.html'
            }

            $relPath = $relPath -replace '/', '\'
            $fullPath = [System.IO.Path]::GetFullPath((Join-Path $Root $relPath))

            if (-not $fullPath.StartsWith($Root, [System.StringComparison]::OrdinalIgnoreCase)) {
                $response.StatusCode = 403
                $bytes = [System.Text.Encoding]::UTF8.GetBytes('Forbidden')
                $response.OutputStream.Write($bytes, 0, $bytes.Length)
                continue
            }

            if ((Test-Path $fullPath) -and (Get-Item $fullPath).PSIsContainer) {
                $fullPath = Join-Path $fullPath 'index.html'
            }

            if (-not (Test-Path $fullPath -PathType Leaf)) {
                $response.StatusCode = 404
                $bytes = [System.Text.Encoding]::UTF8.GetBytes('Not Found')
                $response.OutputStream.Write($bytes, 0, $bytes.Length)
                continue
            }

            $ext = [System.IO.Path]::GetExtension($fullPath).ToLowerInvariant()
            $contentType = if ($mimeTypes.ContainsKey($ext)) { $mimeTypes[$ext] } else { 'application/octet-stream' }
            $response.ContentType = $contentType
            $response.Headers['Cache-Control'] = 'no-cache, no-store, must-revalidate'
            $response.Headers['X-Content-Type-Options'] = 'nosniff'

            $fileInfo = Get-Item $fullPath
            $fileLength = $fileInfo.Length
            $rangeHeader = $request.Headers['Range']

            if ($rangeHeader -and $rangeHeader -match '^bytes=(\d*)-(\d*)$') {
                $start = if ($matches[1]) { [int64]$matches[1] } else { 0 }
                $end = if ($matches[2]) { [int64]$matches[2] } else { $fileLength - 1 }
                if ($start -ge $fileLength) { $start = $fileLength - 1 }
                if ($end -ge $fileLength) { $end = $fileLength - 1 }
                if ($end -lt $start) { $end = $start }
                $count = ($end - $start) + 1

                $response.StatusCode = 206
                $response.Headers['Accept-Ranges'] = 'bytes'
                $response.Headers['Content-Range'] = "bytes $start-$end/$fileLength"
                $response.ContentLength64 = $count

                $fs = [System.IO.File]::OpenRead($fullPath)
                try {
                    $fs.Seek($start, [System.IO.SeekOrigin]::Begin) | Out-Null
                    $buffer = New-Object byte[] 65536
                    $remaining = $count
                    while ($remaining -gt 0) {
                        $toRead = [Math]::Min($buffer.Length, $remaining)
                        $read = $fs.Read($buffer, 0, $toRead)
                        if ($read -le 0) { break }
                        $response.OutputStream.Write($buffer, 0, $read)
                        $remaining -= $read
                    }
                } finally {
                    $fs.Dispose()
                }
            } else {
                $response.StatusCode = 200
                $response.Headers['Accept-Ranges'] = 'bytes'
                $response.ContentLength64 = $fileLength
                $fs = [System.IO.File]::OpenRead($fullPath)
                try {
                    $fs.CopyTo($response.OutputStream)
                } finally {
                    $fs.Dispose()
                }
            }
        } catch {
            try {
                $response.StatusCode = 500
            } catch {}
        } finally {
            try {
                $response.OutputStream.Close()
            } catch {}
        }
    }
} finally {
    $listener.Stop()
    $listener.Close()
}
