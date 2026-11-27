// Azure 発音評価（参照テキスト付き・連続認識）を実行し、
// お手本スクリプトとの単語アラインメントで「言えなかった語」を自前で判定する。

export const norm = (w) =>
  w
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[^a-z0-9']/g, '');

export function refWords(text) {
  return text
    .split(/\s+/)
    .map((raw) => ({ raw, n: norm(raw) }))
    .filter((w) => w.n);
}

export async function getToken(passcode) {
  const r = await fetch('/api/token', { method: 'POST', headers: { 'x-app-passcode': passcode || '' } });
  if (!r.ok) throw new Error((await r.text()) || 'トークン取得に失敗しました');
  return r.json();
}

export async function runAssessment({ samples, referenceText, passcode }) {
  const sdk = await import('microsoft-cognitiveservices-speech-sdk');
  const { token, region } = await getToken(passcode);

  const format = sdk.AudioStreamFormat.getWaveFormatPCM(16000, 16, 1);
  const push = sdk.AudioInputStream.createPushStream(format);
  push.write(samples.buffer.slice(samples.byteOffset, samples.byteOffset + samples.byteLength));
  push.close();

  const speechConfig = sdk.SpeechConfig.fromAuthorizationToken(token, region);
  speechConfig.speechRecognitionLanguage = 'en-US';
  const audioConfig = sdk.AudioConfig.fromStreamInput(push);
  const pa = new sdk.PronunciationAssessmentConfig(
    referenceText,
    sdk.PronunciationAssessmentGradingSystem.HundredMark,
    sdk.PronunciationAssessmentGranularity.Phoneme,
    true
  );
  pa.enableProsodyAssessment = true;
  const rec = new sdk.SpeechRecognizer(speechConfig, audioConfig);
  pa.applyTo(rec);

  const results = [];
  await new Promise((resolve, reject) => {
    let done = false;
    const finish = (err) => {
      if (done) return;
      done = true;
      rec.stopContinuousRecognitionAsync(
        () => {
          rec.close();
          err ? reject(err) : resolve();
        },
        () => {
          rec.close();
          err ? reject(err) : resolve();
        }
      );
    };
    rec.recognized = (_s, e) => {
      if (e.result.reason === sdk.ResultReason.RecognizedSpeech) {
        const json = e.result.properties.getProperty(sdk.PropertyId.SpeechServiceResponse_JsonResult);
        try {
          results.push(JSON.parse(json));
        } catch {}
      }
    };
    rec.canceled = (_s, e) => {
      if (e.reason === sdk.CancellationReason.Error) finish(new Error('Azure: ' + e.errorDetails));
      else finish();
    };
    rec.sessionStopped = () => finish();
    rec.startContinuousRecognitionAsync(undefined, (err) => finish(new Error(String(err))));
  });

  return summarize(results, referenceText);
}

// LCS で参照語と発話語を対応付ける
function align(ref, spoken) {
  const n = ref.length,
    m = spoken.length;
  const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      dp[i][j] = ref[i].n === spoken[j].n ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const pairs = [];
  const inserted = [];
  let i = 0,
    j = 0;
  while (i < n && j < m) {
    if (ref[i].n === spoken[j].n) {
      pairs.push([i, j]);
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      pairs.push([i, null]);
      i++;
    } else {
      inserted.push(j);
      j++;
    }
  }
  while (i < n) pairs.push([i++, null]);
  while (j < m) inserted.push(j++);
  return { pairs, inserted };
}

export function summarize(results, referenceText) {
  const ref = refWords(referenceText);
  const spoken = [];
  let accW = 0,
    flu = 0,
    pros = 0,
    proN = 0;

  for (const r of results) {
    const best = r.NBest?.[0];
    if (!best) continue;
    const words = (best.Words || []).filter((w) => w.PronunciationAssessment?.ErrorType !== 'Omission');
    const segScore = best.PronunciationAssessment || {};
    if (words.length) {
      accW += words.length;
      flu += (segScore.FluencyScore ?? 0) * words.length;
      if (segScore.ProsodyScore != null) {
        pros += segScore.ProsodyScore * words.length;
        proN += words.length;
      }
    }
    for (const w of words) {
      spoken.push({
        n: norm(w.Word),
        word: w.Word,
        acc: w.PronunciationAssessment?.AccuracyScore ?? null,
        offset: w.Offset / 1e7,
        end: (w.Offset + w.Duration) / 1e7,
        phonemes: (w.Phonemes || []).map((p) => ({
          p: p.Phoneme,
          acc: p.PronunciationAssessment?.AccuracyScore ?? null,
        })),
      });
    }
  }

  const { pairs, inserted } = align(ref, spoken);
  const words = pairs.map(([i, j]) => {
    const r = ref[i];
    if (j == null) return { text: r.raw, status: 'missing' };
    const s = spoken[j];
    return { text: r.raw, status: s.acc != null && s.acc < 70 ? 'weak' : 'ok', acc: s.acc, phonemes: s.phonemes };
  });

  const matched = words.filter((w) => w.status !== 'missing');
  const reproduction = ref.length ? Math.round((matched.length / ref.length) * 100) : 0;
  const accuracy = matched.length
    ? Math.round(matched.reduce((a, w) => a + (w.acc ?? 0), 0) / matched.length)
    : 0;

  // 苦手な音素（60点未満）を集計
  const ph = {};
  for (const w of matched)
    for (const p of w.phonemes || [])
      if (p.acc != null && p.acc < 60) {
        ph[p.p] ??= { phoneme: p.p, count: 0, examples: new Set() };
        ph[p.p].count++;
        ph[p.p].examples.add(norm(w.text));
      }
  const weakPhonemes = Object.values(ph)
    .sort((a, b) => b.count - a.count)
    .slice(0, 5)
    .map((x) => ({ phoneme: x.phoneme, count: x.count, examples: [...x.examples].slice(0, 4) }));

  return {
    reproduction,
    accuracy,
    fluency: accW ? Math.round(flu / accW) : 0,
    prosody: proN ? Math.round(pros / proN) : null,
    startLag: spoken.length ? +spoken[0].offset.toFixed(2) : null,
    lastEnd: spoken.length ? +spoken[spoken.length - 1].end.toFixed(2) : null,
    refCount: ref.length,
    words: words.map(({ phonemes, ...w }) => w),
    inserted: inserted.map((j) => spoken[j].word),
    weakPhonemes,
  };
}

// LLM に渡す要約（トークン節約のため必要な情報だけ）
export function compactForLLM(summary, referenceText, segSeconds) {
  const missing = [];
  summary.words.forEach((w, i) => {
    if (w.status === 'missing') missing.push(i);
  });
  // 連続する脱落をまとめ、前後の語を文脈として付ける
  const groups = [];
  for (const i of missing) {
    const g = groups[groups.length - 1];
    if (g && i === g.to + 1) g.to = i;
    else groups.push({ from: i, to: i });
  }
  const ctx = (g) => {
    const a = Math.max(0, g.from - 2),
      b = Math.min(summary.words.length - 1, g.to + 2);
    return summary.words
      .slice(a, b + 1)
      .map((w, k) => (a + k >= g.from && a + k <= g.to ? `[${w.text}]` : w.text))
      .join(' ');
  };
  return {
    script: referenceText,
    scores: {
      reproduction: summary.reproduction,
      accuracy: summary.accuracy,
      fluency: summary.fluency,
      prosody: summary.prosody,
    },
    timing: { startLagSec: summary.startLag, lastWordEndSec: summary.lastEnd, modelDurationSec: segSeconds },
    missing: groups.slice(0, 12).map(ctx),
    weakWords: summary.words
      .filter((w) => w.status === 'weak')
      .slice(0, 12)
      .map((w) => `${w.text}(${Math.round(w.acc)})`),
    inserted: summary.inserted.slice(0, 10),
    weakPhonemes: summary.weakPhonemes,
  };
}
