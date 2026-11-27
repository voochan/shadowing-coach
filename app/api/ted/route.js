// TED のトークURLから「タイトル・Transcript（段落の開始時刻つき）・動画ファイルURL」を取得する。
// TED のページ構造が変わると動かなくなるので、各所を「キー名で深く探す」作りにしている。
export const runtime = 'nodejs';

const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

function deepFind(obj, pred, depth = 0) {
  if (!obj || typeof obj !== 'object' || depth > 12) return undefined;
  if (pred(obj)) return obj;
  for (const v of Object.values(obj)) {
    const r = deepFind(v, pred, depth + 1);
    if (r !== undefined) return r;
  }
  return undefined;
}

function parseMaybeJson(v) {
  if (typeof v !== 'string') return v;
  try {
    return JSON.parse(v);
  } catch {
    return undefined;
  }
}

function paragraphsToSegments(paragraphs) {
  return paragraphs
    .map((p) => {
      const cues = p.cues || [];
      const text = cues
        .map((c) => c.text)
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
      const t = cues[0]?.time;
      return { text, start: t == null ? null : Math.round(t / 100) / 10 }; // ms → 秒（0.1秒単位）
    })
    .filter((s) => s.text && !/^\(.*\)$/.test(s.text)); // (Applause) などだけの段落は除外
}

async function fetchTranscriptGraphQL(slug) {
  const query = `query($id: ID!, $lang: String!) { translation(videoId: $id, language: $lang) { paragraphs { cues { text time } } } }`;
  const r = await fetch('https://www.ted.com/graphql', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'user-agent': UA, 'client-id': 'Zenith production' },
    body: JSON.stringify({ query, variables: { id: slug, lang: 'en' } }),
  });
  if (!r.ok) return null;
  const j = await r.json();
  return j?.data?.translation?.paragraphs || null;
}

export async function POST(req) {
  const pass = process.env.APP_PASSCODE;
  if (!pass) return new Response('APP_PASSCODE が未設定です', { status: 500 });
  if (req.headers.get('x-app-passcode') !== pass) return new Response('パスコードが違います', { status: 401 });

  const { url } = await req.json();
  const m = String(url || '').match(/^https?:\/\/(?:www\.)?ted\.com\/talks\/([A-Za-z0-9_-]+)/);
  if (!m) return new Response('TED のトークURL（https://www.ted.com/talks/...）を入力してください', { status: 400 });
  const slug = m[1];

  const page = await fetch(`https://www.ted.com/talks/${slug}`, {
    headers: { 'user-agent': UA, 'accept-language': 'en-US,en' },
  });
  if (!page.ok) return new Response(`TED のページを開けませんでした (${page.status})`, { status: 502 });
  const html = await page.text();
  const nd = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!nd) return new Response('TED のページ形式が想定と違います（手動登録をご利用ください）', { status: 502 });
  const data = JSON.parse(nd[1]);
  const props = data?.props?.pageProps || data;

  // タイトル
  const videoData = deepFind(props, (o) => typeof o.title === 'string' && ('playerData' in o || 'slug' in o));
  const title = videoData?.title || slug.replace(/_/g, ' ');

  // 動画ファイル（h264 の mp4 のうち一番軽いもの）
  const player = parseMaybeJson(videoData?.playerData) || parseMaybeJson(deepFind(props, (o) => 'playerData' in o)?.playerData);
  const h264 = deepFind(player || props, (o) => Array.isArray(o.h264))?.h264 || [];
  const files = h264.filter((x) => x?.file).sort((a, b) => (a.bitrate || 0) - (b.bitrate || 0));
  const mediaUrl = files[0]?.file || null;

  // Transcript：ページ内 → だめなら GraphQL
  let paragraphs = deepFind(props, (o) => Array.isArray(o.paragraphs) && o.paragraphs[0]?.cues)?.paragraphs;
  if (!paragraphs) paragraphs = await fetchTranscriptGraphQL(slug).catch(() => null);
  const segments = paragraphs ? paragraphsToSegments(paragraphs) : [];

  if (!segments.length && !mediaUrl)
    return new Response('Transcript も動画も取得できませんでした（手動登録をご利用ください）', { status: 502 });

  return Response.json({ slug, title, url: `https://www.ted.com/talks/${slug}`, mediaUrl, segments });
}
