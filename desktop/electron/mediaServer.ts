import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { URL } from 'node:url';
import { spawnFfmpegStream } from './ffmpegService';

const MIME_BY_EXT: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.webm': 'video/webm',
  '.ogv': 'video/ogg',
  '.ogg': 'video/ogg',
  '.mov': 'video/quicktime',
  '.mkv': 'video/x-matroska',
  '.avi': 'video/x-msvideo',
  '.wmv': 'video/x-ms-wmv',
  '.flv': 'video/x-flv',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png'
};

export class LocalMediaServer {
  private server: http.Server | null = null;
  private port = 0;
  private token = crypto.randomBytes(16).toString('hex');
  private thumbnailsDir: string;
  private getHardwareConfig: () => { hwAccel: boolean; threads: number };

  constructor(thumbnailsDir: string, getHardwareConfig: () => { hwAccel: boolean; threads: number }) {
    this.thumbnailsDir = thumbnailsDir;
    this.getHardwareConfig = getHardwareConfig;
  }

  async start(): Promise<void> {
    if (this.server) return;
    this.server = http.createServer((req, res) => this.handleRequest(req, res));
    await new Promise<void>((resolve) => {
      this.server!.listen(0, '127.0.0.1', () => {
        const addr = this.server!.address();
        if (addr && typeof addr === 'object') {
          this.port = addr.port;
        }
        resolve();
      });
    });
  }

  stop(): void {
    if (this.server) {
      this.server.close();
      this.server = null;
    }
  }

  buildDirectUrl(filePath: string): string {
    return `http://127.0.0.1:${this.port}/media?token=${this.token}&path=${encodeURIComponent(filePath)}`;
  }

  buildTranscodeUrl(params: {
    input: string;
    videoCodec: string;
    audioCodec: string;
    audioStreamIndex: number;
    startSec: number;
    forceTranscode: boolean;
  }): string {
    const qs = new URLSearchParams({
      token: this.token,
      input: params.input,
      vc: params.videoCodec,
      ac: params.audioCodec,
      aidx: String(params.audioStreamIndex),
      start: String(params.startSec),
      force: params.forceTranscode ? '1' : '0'
    });
    return `http://127.0.0.1:${this.port}/stream?${qs.toString()}`;
  }

  buildThumbnailUrl(thumbPath: string): string {
    return `http://127.0.0.1:${this.port}/thumb?token=${this.token}&path=${encodeURIComponent(thumbPath)}`;
  }

  buildEmbedHostUrl(targetUrl: string): string {
    return `http://127.0.0.1:${this.port}/embed-host?token=${this.token}&src=${encodeURIComponent(targetUrl)}`;
  }

  private handleRequest(req: http.IncomingMessage, res: http.ServerResponse): void {
    const parsed = new URL(req.url || '/', `http://127.0.0.1:${this.port}`);
    if (parsed.searchParams.get('token') !== this.token) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }

    if (parsed.pathname === '/embed-host') {
      const targetSrc = (parsed.searchParams.get('src') || '').trim();
      let validated: URL;
      try {
        validated = new URL(targetSrc);
      } catch {
        res.writeHead(400);
        res.end('Invalid stream URL');
        return;
      }
      if (validated.protocol !== 'http:' && validated.protocol !== 'https:') {
        res.writeHead(400);
        res.end('Unsupported stream protocol');
        return;
      }
      const escapedSrc = validated
        .toString()
        .replace(/&/g, '&amp;')
        .replace(/"/g, '&quot;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
      const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="referrer" content="strict-origin-when-cross-origin" />
<style>html,body,iframe{margin:0;padding:0;width:100%;height:100%;border:0;background:#000;overflow:hidden;display:block;}</style>
</head>
<body>
<iframe src="${escapedSrc}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen" referrerpolicy="strict-origin-when-cross-origin"></iframe>
</body>
</html>`;
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'Referrer-Policy': 'strict-origin-when-cross-origin'
      });
      res.end(html);
      return;
    }

    if (parsed.pathname === '/thumb') {
      const thumbPath = parsed.searchParams.get('path') || '';
      const resolved = path.resolve(thumbPath);
      const resolvedRoot = path.resolve(this.thumbnailsDir);
      if (!resolved.startsWith(resolvedRoot) || !fs.existsSync(resolved)) {
        res.writeHead(404);
        res.end('Not Found');
        return;
      }
      res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=86400' });
      fs.createReadStream(resolved).pipe(res);
      return;
    }

    if (parsed.pathname === '/media') {
      const filePath = parsed.searchParams.get('path') || '';
      if (!filePath || !fs.existsSync(filePath)) {
        res.writeHead(404);
        res.end('Media file not found');
        return;
      }
      const stat = fs.statSync(filePath);
      const ext = path.extname(filePath).toLowerCase();
      const mime = MIME_BY_EXT[ext] || 'application/octet-stream';
      const range = req.headers.range;

      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Access-Control-Allow-Origin', '*');

      if (range) {
        const match = range.match(/^bytes=(\d*)-(\d*)$/);
        if (match) {
          const start = match[1] ? Number(match[1]) : 0;
          const end = match[2] ? Math.min(Number(match[2]), stat.size - 1) : stat.size - 1;
          const chunkSize = end - start + 1;
          res.writeHead(206, {
            'Content-Range': `bytes ${start}-${end}/${stat.size}`,
            'Content-Length': chunkSize,
            'Content-Type': mime
          });
          fs.createReadStream(filePath, { start, end }).pipe(res);
          return;
        }
      }

      res.writeHead(200, {
        'Content-Length': stat.size,
        'Content-Type': mime
      });
      fs.createReadStream(filePath).pipe(res);
      return;
    }

    if (parsed.pathname === '/stream') {
      const input = parsed.searchParams.get('input') || '';
      if (!input) {
        res.writeHead(400);
        res.end('Missing input');
        return;
      }
      const isHttpInput = /^https?:\/\//i.test(input) || /^rtsp:\/\//i.test(input);
      if (!isHttpInput && !fs.existsSync(input)) {
        res.writeHead(404);
        res.end('Media file not found');
        return;
      }

      const hw = this.getHardwareConfig();
      const proc = spawnFfmpegStream({
        input,
        videoCodec: parsed.searchParams.get('vc') || '',
        audioCodec: parsed.searchParams.get('ac') || '',
        audioStreamIndex: Number(parsed.searchParams.get('aidx') || 0),
        startSec: Number(parsed.searchParams.get('start') || 0),
        hwAccel: hw.hwAccel,
        threads: hw.threads,
        forceTranscode: parsed.searchParams.get('force') === '1'
      });

      res.writeHead(200, {
        'Content-Type': 'video/mp4',
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'no-store'
      });

      proc.stdout.pipe(res);

      const cleanup = () => {
        if (!proc.killed) {
          proc.kill('SIGKILL');
        }
      };

      req.on('close', cleanup);
      res.on('close', cleanup);
      proc.on('error', () => {
        if (!res.writableEnded) res.end();
      });
      return;
    }

    res.writeHead(404);
    res.end('Unknown endpoint');
  }
}
