// Claude に日本語の添削（mode=feedback）またはスクリプトの音変化解説（mode=notes）を書かせる。
export const runtime = 'nodejs';

const SYSTEM_FEEDBACK = `あなたは日本人向けの英語シャドーイング専門コーチです。
学習者は米国駐在中の日本人エンジニアで、TED Talk でシャドーイングしています。
入力は、お手本スクリプトと、音声評価APIの計測結果（JSON）です。
- missing の [ ] で囲まれた語は「言えなかった語」です。
- weakWords は発音スコアが低かった語（カッコ内は0〜100点）です。
- weakPhonemes は苦手な音素です。
- timing はお手本再生開始からの秒数です（学習者の開始遅れ・最後の語の終了時刻とお手本の長さ）。

次の形式で、日本語で簡潔に書いてください。数値の羅列はしないこと。

【総評】1〜2文
【今日直す3つ】
1. どこ（スクリプトの該当フレーズを英語で）→ 何が起きたか → なぜ（リンキング、弱形、フラップT、脱落などの音変化や、日本人が苦手な音の観点で）
2. …
3. …
【練習メニュー】このあと5分でやること（例：「〇〇」を0.8倍速で5回）
【良かった点】1つ

計測結果に無いことを推測で断定しないでください。`;

const SYSTEM_NOTES = `あなたは日本人向けの英語シャドーイング専門コーチです。
与えられた英文（TED Talk の一節）について、シャドーイング前に知っておくべき音のポイントを日本語で解説してください。
- 音がつながる（リンキング）、消える・弱くなる（脱落・弱形）、変化する（フラップT、同化）箇所を3〜6個
- 各項目は「英語のフレーズ → 実際の聞こえ方（カタカナ可）→ 一言説明」
- 最後に、意味が取りにくい語句があれば1〜3個だけ簡単な和訳
簡潔に。`;

export async function POST(req) {
  const pass = process.env.APP_PASSCODE;
  if (!pass) return new Response('APP_PASSCODE が未設定です（Vercel の環境変数に設定してください）', { status: 500 });
  if (req.headers.get('x-app-passcode') !== pass) {
    return new Response('パスコードが違います', { status: 401 });
  }
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return new Response('ANTHROPIC_API_KEY が未設定です', { status: 500 });

  const body = await req.json();
  const mode = body.mode === 'notes' ? 'notes' : 'feedback';
  const content =
    mode === 'notes'
      ? `英文:\n${String(body.text || '').slice(0, 4000)}`
      : `計測結果:\n${JSON.stringify(body.data).slice(0, 12000)}`;

  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'x-api-key': key,
      'anthropic-version': '2023-06-01',
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model: process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5',
      max_tokens: 1500,
      system: mode === 'notes' ? SYSTEM_NOTES : SYSTEM_FEEDBACK,
      messages: [{ role: 'user', content }],
    }),
  });
  if (!r.ok) return new Response(`Claude API エラー (${r.status}): ${await r.text()}`, { status: 502 });
  const j = await r.json();
  const text = (j.content || [])
    .filter((c) => c.type === 'text')
    .map((c) => c.text)
    .join('\n');
  return Response.json({ text });
}
