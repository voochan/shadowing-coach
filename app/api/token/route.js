// Azure Speech の一時トークン（10分有効）を発行する。キー本体はブラウザに出さない。
export const runtime = 'nodejs';

export async function POST(req) {
  const pass = process.env.APP_PASSCODE;
  if (!pass) return new Response('APP_PASSCODE が未設定です（Vercel の環境変数に設定してください）', { status: 500 });
  if (req.headers.get('x-app-passcode') !== pass) {
    return new Response('パスコードが違います（設定画面で入力してください）', { status: 401 });
  }
  const key = process.env.AZURE_SPEECH_KEY;
  const region = process.env.AZURE_SPEECH_REGION;
  if (!key || !region) return new Response('AZURE_SPEECH_KEY / AZURE_SPEECH_REGION が未設定です', { status: 500 });

  const r = await fetch(`https://${region}.api.cognitive.microsoft.com/sts/v1.0/issueToken`, {
    method: 'POST',
    headers: { 'Ocp-Apim-Subscription-Key': key, 'Content-Length': '0' },
  });
  if (!r.ok) return new Response(`Azure トークン取得失敗 (${r.status})`, { status: 502 });
  return Response.json({ token: await r.text(), region });
}
