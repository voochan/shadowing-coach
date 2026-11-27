// TED の動画ファイルを 3.5MB ずつ中継する（Vercel の応答サイズ上限 4.5MB を超えないため）。
// 中継先は TED のドメインに限定し、汎用プロキシとして悪用されないようにしている。
export const runtime = 'nodejs';

const CHUNK = 3.5 * 1024 * 1024;
const ALLOWED = /(^|\.)(ted\.com|tedcdn\.com)$/;

export async function GET(req) {
  const pass = process.env.APP_PASSCODE;
  if (!pass) return new Response('APP_PASSCODE が未設定です', { status: 500 });
  if (req.headers.get('x-app-passcode') !== pass) return new Response('パスコードが違います', { status: 401 });

  const sp = new URL(req.url).searchParams;
  let target;
  try {
    target = new URL(sp.get('u'));
  } catch {
    return new Response('URL が不正です', { status: 400 });
  }
  if (target.protocol !== 'https:' || !ALLOWED.test(target.hostname))
    return new Response('TED 以外のURLは中継しません', { status: 400 });

  const start = Math.max(0, parseInt(sp.get('start') || '0', 10));
  const end = start + CHUNK - 1;
  const r = await fetch(target, { headers: { Range: `bytes=${start}-${end}` }, redirect: 'follow' });
  if (!r.ok && r.status !== 206) return new Response(`動画の取得に失敗 (${r.status})`, { status: 502 });

  // Range 非対応サーバーが全体を返してきた場合は中継しない（サイズ超過になるため）
  const range = r.headers.get('content-range'); // 例: bytes 0-3670015/41234567
  if (r.status !== 206 || !range) return new Response('動画サーバーが分割取得に対応していません', { status: 502 });
  const total = parseInt(range.split('/')[1], 10);

  return new Response(r.body, {
    status: 200,
    headers: {
      'content-type': 'application/octet-stream',
      'x-total-size': String(total),
      'x-content-type': r.headers.get('content-type') || 'video/mp4',
    },
  });
}
