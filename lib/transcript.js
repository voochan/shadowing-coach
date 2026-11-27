// TED の Transcript（コピーしたテキスト）を「段落＝練習単位」に分割する。
// 「0:15」「1:02:03」のような行、または「0:15 本文…」の形式のタイムスタンプに対応。
const TS_LINE = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/;
const TS_INLINE = /^(\d{1,2}):(\d{2})(?::(\d{2}))?\s+(.+)$/;

function toSec(a, b, c) {
  return c !== undefined ? +a * 3600 + +b * 60 + +c : +a * 60 + +b;
}

export function parseTranscript(raw) {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const segs = [];
  let cur = null;
  for (const line of lines) {
    let m = line.match(TS_LINE);
    if (m) {
      cur = { start: toSec(m[1], m[2], m[3]), text: '' };
      segs.push(cur);
      continue;
    }
    m = line.match(TS_INLINE);
    if (m) {
      cur = { start: toSec(m[1], m[2], m[3]), text: m[4] };
      segs.push(cur);
      continue;
    }
    if (!cur) {
      cur = { start: null, text: '' };
      segs.push(cur);
    }
    cur.text += (cur.text ? ' ' : '') + line;
  }

  let out = segs.filter((s) => s.text.trim());
  const timed = out.length > 0 && out.every((s) => s.start !== null);

  if (!timed) {
    // タイムスタンプなし → 約35語ずつに分割。開始/終了は練習画面で手動セット。
    const sentences = out
      .map((s) => s.text)
      .join(' ')
      .split(/(?<=[.!?])\s+/);
    out = [];
    let buf = '';
    for (const s of sentences) {
      const next = buf ? buf + ' ' + s : s;
      if (buf && next.split(/\s+/).length > 35) {
        out.push({ start: null, text: buf });
        buf = s;
      } else buf = next;
    }
    if (buf) out.push({ start: null, text: buf });
  }

  return out.map((s, i) => ({
    index: i,
    text: s.text.replace(/\s+/g, ' ').trim(),
    start: s.start,
    end: timed && i + 1 < out.length ? out[i + 1].start : null,
  }));
}

export function fmtTime(sec) {
  if (sec == null || isNaN(sec)) return '--:--';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}
