// TED URL から教材を自動取り込みする（クライアント側）
export async function importFromTed(url, passcode, onProgress = () => {}) {
  onProgress('Transcript を取得中…');
  const r = await fetch('/api/ted', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-app-passcode': passcode },
    body: JSON.stringify({ url }),
  });
  if (!r.ok) throw new Error(await r.text());
  const info = await r.json();

  let blob = null;
  if (info.mediaUrl) {
    const parts = [];
    let start = 0,
      total = Infinity,
      type = 'video/mp4';
    while (start < total) {
      const q = new URLSearchParams({ u: info.mediaUrl, start: String(start) });
      const res = await fetch('/api/ted-media?' + q, { headers: { 'x-app-passcode': passcode } });
      if (!res.ok) throw new Error(await res.text());
      total = parseInt(res.headers.get('x-total-size'), 10);
      type = res.headers.get('x-content-type') || type;
      const buf = await res.arrayBuffer();
      if (!buf.byteLength) break;
      parts.push(buf);
      start += buf.byteLength;
      onProgress(`動画をダウンロード中… ${Math.min(100, Math.round((start / total) * 100))}%（${(total / 1048576).toFixed(0)}MB）`);
    }
    blob = new Blob(parts, { type });
  }
  return { ...info, blob };
}
