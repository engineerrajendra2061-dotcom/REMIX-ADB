import { SubtitleCue } from '../types/models';

function parseTimestamp(raw: string): number {
  const clean = raw.trim().replace(',', '.');
  const parts = clean.split(':').map((p) => Number(p));
  if (parts.some((n) => Number.isNaN(n))) return 0;
  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  }
  return parts[0] || 0;
}

function cleanCueText(raw: string): string {
  return raw
    .replace(/\{[^}]*\}/g, '') // Strip ASS/SSA style overrides
    .replace(/<[^>]+>/g, '') // Strip inline HTML tags
    .replace(/\\N/g, '\n')
    .replace(/\\n/g, '\n')
    .trim();
}

export function parseSrtOrVtt(content: string): SubtitleCue[] {
  const normalized = content.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!normalized) return [];

  const blocks = normalized.split(/\n{2,}/);
  const cues: SubtitleCue[] = [];

  for (const block of blocks) {
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
    if (!lines.length) continue;
    if (lines[0].startsWith('WEBVTT') || lines[0].startsWith('NOTE')) continue;

    let timeLineIdx = lines.findIndex((l) => l.includes('-->'));
    if (timeLineIdx === -1) continue;

    const timeLine = lines[timeLineIdx];
    const [rawStart, rawEndPart] = timeLine.split('-->');
    if (!rawStart || !rawEndPart) continue;
    const rawEnd = rawEndPart.trim().split(/\s+/)[0];

    const start = parseTimestamp(rawStart);
    const end = parseTimestamp(rawEnd);
    const text = cleanCueText(lines.slice(timeLineIdx + 1).join('\n'));
    if (text && end > start) {
      cues.push({ start, end, text });
    }
  }

  return cues.sort((a, b) => a.start - b.start);
}

export function parseAssOrSsa(content: string): SubtitleCue[] {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const cues: SubtitleCue[] = [];

  for (const line of lines) {
    if (!line.startsWith('Dialogue:')) continue;
    const payload = line.slice('Dialogue:'.length).trim();
    // Standard ASS format has 9 comma-separated header fields before Text
    const parts = payload.split(',');
    if (parts.length < 10) continue;
    const start = parseTimestamp(parts[1]);
    const end = parseTimestamp(parts[2]);
    const text = cleanCueText(parts.slice(9).join(','));
    if (text && end > start) {
      cues.push({ start, end, text });
    }
  }

  return cues.sort((a, b) => a.start - b.start);
}

export function parseSubtitleContent(content: string, extOrHint = ''): SubtitleCue[] {
  const lower = extOrHint.toLowerCase();
  if (lower.endsWith('.ass') || lower.endsWith('.ssa') || content.includes('[Events]')) {
    return parseAssOrSsa(content);
  }
  return parseSrtOrVtt(content);
}

export function findActiveCues(cues: SubtitleCue[], currentTimeSec: number, delaySec: number): SubtitleCue[] {
  if (!cues.length) return [];
  const t = currentTimeSec - delaySec;
  const active: SubtitleCue[] = [];
  for (let i = 0; i < cues.length; i++) {
    const cue = cues[i];
    if (t >= cue.start && t <= cue.end) {
      active.push(cue);
    } else if (cue.start > t && active.length > 0) {
      break;
    }
  }
  return active;
}
