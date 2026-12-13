import { ChildProcessWithoutNullStreams, execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import ffmpegStatic from 'ffmpeg-static';
import ffprobeStatic from 'ffprobe-static';
import { AudioTrackInfo, SubtitleCue, SubtitleTrackInfo } from '../src/types/models';
import { parseSubtitleContent } from '../src/utils/subtitles';

const execFileAsync = promisify(execFile);

function unpackAsarPath(binPath: string | null | undefined): string {
  if (!binPath) return '';
  if (binPath.includes('app.asar') && !binPath.includes('app.asar.unpacked')) {
    const unpacked = binPath.replace('app.asar', 'app.asar.unpacked');
    if (fs.existsSync(unpacked)) return unpacked;
  }
  return binPath;
}

export const FFMPEG_BIN = unpackAsarPath(ffmpegStatic);
export const FFPROBE_BIN = unpackAsarPath(ffprobeStatic.path);

export interface ProbeResult {
  durationSec: number;
  width: number;
  height: number;
  fps: number;
  videoCodec: string;
  audioCodec: string;
  bitrate: number;
  audioTracks: AudioTrackInfo[];
  subtitleTracks: SubtitleTrackInfo[];
}

function parseFrameRate(raw: string | undefined): number {
  if (!raw || !raw.includes('/')) return Number(raw || 0) || 0;
  const [num, den] = raw.split('/').map(Number);
  if (!den || Number.isNaN(num) || Number.isNaN(den)) return 0;
  return Math.round((num / den) * 100) / 100;
}

export async function probeMediaFile(filePath: string): Promise<ProbeResult> {
  if (!FFPROBE_BIN || !fs.existsSync(filePath)) {
    return {
      durationSec: 0,
      width: 0,
      height: 0,
      fps: 0,
      videoCodec: '',
      audioCodec: '',
      bitrate: 0,
      audioTracks: [],
      subtitleTracks: []
    };
  }

  try {
    const { stdout } = await execFileAsync(
      FFPROBE_BIN,
      ['-v', 'quiet', '-print_format', 'json', '-show_format', '-show_streams', filePath],
      { maxBuffer: 8 * 1024 * 1024, timeout: 15000 }
    );
    const data = JSON.parse(stdout || '{}');
    const streams = Array.isArray(data.streams) ? data.streams : [];
    const format = data.format || {};

    const videoStream = streams.find((s: Record<string, unknown>) => s.codec_type === 'video');
    const audioStreams = streams.filter((s: Record<string, unknown>) => s.codec_type === 'audio');
    const subStreams = streams.filter((s: Record<string, unknown>) => s.codec_type === 'subtitle');

    const audioTracks: AudioTrackInfo[] = audioStreams.map((s: Record<string, unknown>, idx: number) => {
      const tags = (s.tags || {}) as Record<string, string>;
      return {
        index: idx,
        streamIndex: Number(s.index ?? idx),
        language: tags.language || 'und',
        title: tags.title || `Track ${idx + 1}`,
        codec: String(s.codec_name || ''),
        channels: Number(s.channels || 2)
      };
    });

    const subtitleTracks: SubtitleTrackInfo[] = subStreams.map((s: Record<string, unknown>, idx: number) => {
      const tags = (s.tags || {}) as Record<string, string>;
      return {
        id: `emb_${s.index ?? idx}`,
        kind: 'embedded',
        streamIndex: Number(s.index ?? idx),
        language: tags.language || 'und',
        title: tags.title || `Subtitle ${idx + 1}`,
        codec: String(s.codec_name || '')
      };
    });

    return {
      durationSec: Number(format.duration || videoStream?.duration || 0) || 0,
      width: Number(videoStream?.width || 0) || 0,
      height: Number(videoStream?.height || 0) || 0,
      fps: parseFrameRate(String(videoStream?.avg_frame_rate || videoStream?.r_frame_rate || '')),
      videoCodec: String(videoStream?.codec_name || ''),
      audioCodec: String(audioStreams[0]?.codec_name || ''),
      bitrate: Number(format.bit_rate || 0) || 0,
      audioTracks,
      subtitleTracks
    };
  } catch {
    return {
      durationSec: 0,
      width: 0,
      height: 0,
      fps: 0,
      videoCodec: '',
      audioCodec: '',
      bitrate: 0,
      audioTracks: [],
      subtitleTracks: []
    };
  }
}

export async function generateVideoThumbnail(filePath: string, outPath: string, durationSec: number): Promise<boolean> {
  if (!FFMPEG_BIN || !fs.existsSync(filePath)) return false;
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const seekSec = durationSec > 6 ? Math.min(30, Math.max(2, Math.floor(durationSec * 0.12))) : 0;

  try {
    await execFileAsync(
      FFMPEG_BIN,
      [
        '-y',
        '-ss',
        String(seekSec),
        '-i',
        filePath,
        '-vframes',
        '1',
        '-vf',
        'scale=480:-2',
        '-q:v',
        '5',
        outPath
      ],
      { timeout: 15000 }
    );
    return fs.existsSync(outPath);
  } catch {
    return false;
  }
}

export async function extractEmbeddedSubtitles(videoPath: string, streamIndex: number): Promise<SubtitleCue[]> {
  if (!FFMPEG_BIN || !fs.existsSync(videoPath)) return [];
  try {
    const { stdout } = await execFileAsync(
      FFMPEG_BIN,
      ['-v', 'error', '-i', videoPath, '-map', `0:${streamIndex}`, '-f', 'webvtt', 'pipe:1'],
      { maxBuffer: 12 * 1024 * 1024, timeout: 20000 }
    );
    return parseSubtitleContent(stdout, '.vtt');
  } catch {
    return [];
  }
}

export function canChromiumDirectPlay(
  filePath: string,
  videoCodec: string,
  audioCodec: string,
  audioStreamIndex: number
): boolean {
  if (audioStreamIndex > 0) return false; // Need FFmpeg stream mapping for secondary audio tracks
  const ext = path.extname(filePath).toLowerCase();
  const directContainers = ['.mp4', '.m4v', '.webm', '.ogv', '.ogg', '.mkv'];
  if (!directContainers.includes(ext)) return false;

  const v = videoCodec.toLowerCase();
  const a = audioCodec.toLowerCase();
  const okVideo = !v || ['h264', 'avc1', 'vp8', 'vp9', 'av1'].includes(v);
  const okAudio = !a || ['aac', 'mp3', 'opus', 'vorbis', 'flac'].includes(a);
  return okVideo && okAudio;
}

export function spawnFfmpegStream(options: {
  input: string;
  videoCodec: string;
  audioCodec: string;
  audioStreamIndex: number;
  startSec: number;
  hwAccel: boolean;
  threads: number;
  forceTranscode: boolean;
}): ChildProcessWithoutNullStreams {
  const args: string[] = ['-v', 'error'];

  if (options.hwAccel) {
    args.push('-hwaccel', 'auto');
  }
  if (options.startSec > 0.25) {
    args.push('-ss', String(options.startSec));
  }
  args.push('-fflags', '+genpts', '-i', options.input);

  args.push('-map', '0:v:0?');
  args.push('-map', `0:a:${Math.max(0, options.audioStreamIndex)}?`);

  const v = options.videoCodec.toLowerCase();
  // Only copy H.264/AVC into fragmented MP4; codecs like VP9/WMV/MPEG4 transcode cleanly to H.264 for reliable seeking
  const copyVideo = !options.forceTranscode && ['h264', 'avc1'].includes(v);
  if (copyVideo) {
    args.push('-c:v', 'copy');
  } else {
    args.push('-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p');
    if (options.threads > 0) {
      args.push('-threads', String(options.threads));
    }
  }

  const a = options.audioCodec.toLowerCase();
  if (a === 'aac' && !options.forceTranscode) {
    args.push('-c:a', 'copy');
  } else {
    args.push('-c:a', 'aac', '-b:a', '192k', '-ac', '2');
  }

  args.push(
    '-avoid_negative_ts',
    'make_zero',
    '-movflags',
    'frag_keyframe+empty_moov+default_base_moof',
    '-f',
    'mp4',
    'pipe:1'
  );

  return spawn(FFMPEG_BIN, args, { windowsHide: true });
}

export function findVlcExecutable(): string | null {
  const candidates =
    process.platform === 'win32'
      ? [
          path.join(process.env['ProgramFiles'] || 'C:\\Program Files', 'VideoLAN', 'VLC', 'vlc.exe'),
          path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'VideoLAN', 'VLC', 'vlc.exe')
        ]
      : ['/usr/bin/vlc', '/snap/bin/vlc', '/usr/local/bin/vlc'];
  return candidates.find((p) => fs.existsSync(p)) || null;
}

export function findYtDlpExecutable(): string | null {
  const binName = process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp';
  const pathDirs = (process.env.PATH || '').split(path.delimiter).filter(Boolean);
  const candidates = [
    ...pathDirs.map((dir) => path.join(dir, binName)),
    ...(process.platform === 'win32'
      ? [
          path.join(process.env['LOCALAPPDATA'] || '', 'Microsoft', 'WinGet', 'Links', 'yt-dlp.exe'),
          path.join(process.env['ProgramFiles'] || 'C:\\Program Files', 'yt-dlp', 'yt-dlp.exe')
        ]
      : ['/usr/local/bin/yt-dlp', '/usr/bin/yt-dlp', '/snap/bin/yt-dlp', path.join(process.env.HOME || '', '.local', 'bin', 'yt-dlp')])
  ];
  return candidates.find((p) => p && fs.existsSync(p)) || null;
}

/**
 * If yt-dlp is installed on the host machine, resolves a direct progressive MP4/WebM
 * stream URL so the video plays inside ADB Video Player's native <video> engine with
 * full equalizer, color grading, A-B loop, and zero webpage UI.
 */
export async function resolveDirectStreamWithYtDlp(targetUrl: string): Promise<string | null> {
  const ytDlp = findYtDlpExecutable();
  if (!ytDlp) return null;
  if (!/^https?:\/\//i.test(targetUrl)) return null;

  try {
    const { stdout } = await execFileAsync(
      ytDlp,
      [
        '--no-playlist',
        '--no-warnings',
        '-g',
        '-f',
        'best[ext=mp4][vcodec!=none][acodec!=none]/best[vcodec!=none][acodec!=none]',
        targetUrl
      ],
      { maxBuffer: 1024 * 1024, timeout: 6000, windowsHide: true }
    );
    const firstUrl = stdout
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find((line) => /^https?:\/\//i.test(line));
    return firstUrl || null;
  } catch {
    return null;
  }
}
