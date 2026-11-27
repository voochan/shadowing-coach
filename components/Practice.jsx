'use client';
import { useEffect, useRef, useState } from 'react';
import { Mic } from '../lib/recorder';
import { runAssessment, compactForLLM } from '../lib/assess';
import { fmtTime } from '../lib/transcript';
import {
  getAudio,
  listAttempts,
  addAttempt,
  updateAttempt,
  updateMaterial,
  deleteMaterial,
  getWav,
  getPasscode,
  uid,
} from '../lib/db';
import Result from './Result';

const RATES = [0.7, 0.8, 0.9, 1.0, 1.1];
const TAIL_MS = 1500; // お手本終了後も少し録音を続ける（シャドーイングは遅れて終わるため）

export default function Practice({ material: initial, onBack }) {
  const [material, setMaterial] = useState(initial);
  const [audioUrl, setAudioUrl] = useState(null);
  const [duration, setDuration] = useState(null);
  const [segIdx, setSegIdx] = useState(0);
  const [rate, setRate] = useState(1.0);
  const [showScript, setShowScript] = useState(true);
  const [loop, setLoop] = useState(false);
  const [phase, setPhase] = useState('idle'); // idle | playing | recording | assessing | feedback
  const [micReady, setMicReady] = useState(false);
  const [attempts, setAttempts] = useState([]);
  const [result, setResult] = useState(null); // { summary, feedback, wavUrl, at, rate }
  const [notesBusy, setNotesBusy] = useState(false);
  const [err, setErr] = useState('');

  const audioRef = useRef(null);
  const micRef = useRef(new Mic());
  const recordingRef = useRef(false);
  const stopTimer = useRef(null);
  const segRef = useRef(null);

  const segs = material.segments;
  const seg = segs[segIdx];
  const start = seg.start ?? 0;
  const end = seg.end ?? segs[segIdx + 1]?.start ?? duration ?? null;
  segRef.current = { start, end, loop };

  useEffect(() => {
    let url;
    getAudio(material.id).then((blob) => {
      if (blob) {
        url = URL.createObjectURL(blob);
        setAudioUrl(url);
      }
    });
    listAttempts(material.id).then(setAttempts);
    const mic = micRef.current;
    return () => {
      url && URL.revokeObjectURL(url);
      mic.close();
    };
  }, [material.id]);

  useEffect(() => {
    if (audioRef.current) audioRef.current.playbackRate = rate;
  }, [rate]);

  const persist = async (m) => {
    setMaterial(m);
    await updateMaterial(m);
  };

  const onTimeUpdate = () => {
    const a = audioRef.current;
    const { start, end, loop } = segRef.current;
    if (end == null || a.currentTime < end) return;
    if (recordingRef.current) {
      a.pause();
      if (!stopTimer.current) stopTimer.current = setTimeout(finishRecording, TAIL_MS);
    } else if (loop) {
      a.currentTime = start;
    } else {
      a.pause();
      setPhase('idle');
    }
  };

  const play = () => {
    const a = audioRef.current;
    setErr('');
    a.currentTime = start;
    a.playbackRate = rate;
    a.play();
    setPhase('playing');
  };

  const stopPlay = () => {
    audioRef.current.pause();
    setPhase('idle');
  };

  const enableMic = async () => {
    setErr('');
    try {
      await micRef.current.init();
      setMicReady(true);
    } catch (e) {
      setErr('マイクを使えませんでした：' + e.message);
    }
  };

  const record = () => {
    setErr('');
    setResult(null);
    if (end == null) return setErr('この段落の終了位置が未設定です。下の「位置調整」でセットしてください。');
    const a = audioRef.current;
    a.currentTime = start;
    a.playbackRate = rate;
    a.play(); // iOS ではタップ直後に呼ぶ必要がある
    micRef.current.start();
    recordingRef.current = true;
    stopTimer.current = null;
    setShowScript(false);
    setPhase('recording');
  };

  async function finishRecording() {
    if (!recordingRef.current) return;
    recordingRef.current = false;
    clearTimeout(stopTimer.current);
    stopTimer.current = null;
    audioRef.current.pause();
    const { samples, wav, seconds } = micRef.current.stop();
    if (seconds < 1) {
      setPhase('idle');
      return setErr('録音が短すぎます。');
    }
    setPhase('assessing');
    const passcode = getPasscode();
    const wavUrl = URL.createObjectURL(wav);
    try {
      const summary = await runAssessment({ samples, referenceText: seg.text, passcode });
      const attempt = { id: uid(), segIndex: segIdx, at: Date.now(), rate, summary, feedback: '' };
      setAttempts(await addAttempt(material.id, attempt, wav));
      setResult({ ...attempt, wavUrl });
      setShowScript(true);
      if (summary.reproduction > (seg.best || 0)) {
        const next = { ...material, segments: segs.map((s, i) => (i === segIdx ? { ...s, best: summary.reproduction } : s)) };
        await persist(next);
      }

      setPhase('feedback');
      const segSeconds = +((end - start) / rate).toFixed(1);
      const r = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-app-passcode': passcode },
        body: JSON.stringify({ mode: 'feedback', data: compactForLLM(summary, seg.text, segSeconds) }),
      });
      if (!r.ok) throw new Error(await r.text());
      const { text } = await r.json();
      setResult((prev) => ({ ...prev, feedback: text }));
      setAttempts(await updateAttempt(material.id, attempt.id, { feedback: text }));
    } catch (e) {
      setErr(e.message || String(e));
    } finally {
      setPhase('idle');
    }
  }

  const getNotes = async () => {
    setNotesBusy(true);
    setErr('');
    try {
      const r = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-app-passcode': getPasscode() },
        body: JSON.stringify({ mode: 'notes', text: seg.text }),
      });
      if (!r.ok) throw new Error(await r.text());
      const { text } = await r.json();
      await persist({ ...material, segments: segs.map((s, i) => (i === segIdx ? { ...s, notes: text } : s)) });
    } catch (e) {
      setErr(e.message);
    } finally {
      setNotesBusy(false);
    }
  };

  const setBound = (key, value) => {
    const v = Math.max(0, +value.toFixed(1));
    persist({ ...material, segments: segs.map((s, i) => (i === segIdx ? { ...s, [key]: v } : s)) });
  };

  const openAttempt = async (a) => {
    const wav = a.wavKey ? await getWav(a.wavKey) : null;
    setResult({ ...a, wavUrl: wav ? URL.createObjectURL(wav) : null });
    setShowScript(true);
  };

  const changeSeg = (i) => {
    if (phase === 'recording' || phase === 'assessing') return;
    audioRef.current?.pause();
    setPhase('idle');
    setSegIdx(i);
    setResult(null);
    setErr('');
    setShowScript(true);
  };

  const segAttempts = attempts.filter((a) => a.segIndex === segIdx);
  const busy = phase === 'recording' || phase === 'assessing' || phase === 'feedback';

  return (
    <div className="wrap">
      <header className="bar">
        <button onClick={onBack} disabled={busy}>
          ‹ 一覧
        </button>
        <h1 style={{ fontSize: 16 }}>{material.title}</h1>
      </header>

      {audioUrl && (
        <audio
          ref={audioRef}
          src={audioUrl}
          playsInline
          preload="auto"
          onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
          onTimeUpdate={onTimeUpdate}
        />
      )}

      <div className="seg-tabs">
        {segs.map((s, i) => (
          <button key={i} className={i === segIdx ? 'active' : ''} onClick={() => changeSeg(i)}>
            {i + 1}
            {s.best >= 90 ? ' ✓' : s.best ? ` ${s.best}` : ''}
          </button>
        ))}
      </div>

      <div className="card">
        <div className="row" style={{ marginBottom: 8 }}>
          <span className="muted grow">
            段落 {segIdx + 1}/{segs.length} ・ {fmtTime(start)}–{fmtTime(end)}
          </span>
          <button onClick={() => setShowScript((v) => !v)}>{showScript ? '隠す' : '表示'}</button>
        </div>
        {result && showScript ? (
          <Result summary={result.summary} />
        ) : (
          <div className={'script' + (showScript ? '' : ' hidden')}>{seg.text}</div>
        )}
      </div>

      <div className="card">
        <div className="row">
          <select value={rate} onChange={(e) => setRate(+e.target.value)} style={{ width: 90 }} disabled={busy}>
            {RATES.map((r) => (
              <option key={r} value={r}>
                {r.toFixed(1)}x
              </option>
            ))}
          </select>
          {phase === 'playing' ? (
            <button onClick={stopPlay}>■ 停止</button>
          ) : (
            <button onClick={play} disabled={busy || !audioUrl}>
              ▶ 聴く
            </button>
          )}
          <button onClick={() => setLoop((v) => !v)} disabled={busy}>
            {loop ? '🔁 ループ中' : '🔁 ループ'}
          </button>
        </div>
        <div className="row" style={{ marginTop: 10 }}>
          {!micReady ? (
            <button className="primary grow" onClick={enableMic}>
              🎙 マイクをオン（イヤホン推奨）
            </button>
          ) : phase === 'recording' ? (
            <button className="rec grow" onClick={finishRecording}>
              ● 録音中… タップで終了して提出
            </button>
          ) : (
            <button className="rec grow" onClick={record} disabled={busy || !audioUrl}>
              ● シャドーイング録音
            </button>
          )}
        </div>
        {phase === 'assessing' && <p className="muted">発音を評価しています…</p>}
        {phase === 'feedback' && <p className="muted">AI が添削を書いています…</p>}
        {err && <p className="err">{err}</p>}
      </div>

      {result && (
        <div className="card">
          <b>AI 添削</b>
          {result.wavUrl && <audio src={result.wavUrl} controls playsInline style={{ marginTop: 8 }} />}
          <div className="feedback">{result.feedback || (phase === 'feedback' ? '…' : '（添削なし）')}</div>
        </div>
      )}

      <div className="card">
        <div className="row">
          <b className="grow">音のポイント</b>
          <button onClick={getNotes} disabled={notesBusy}>
            {notesBusy ? '作成中…' : seg.notes ? '作り直す' : 'AIに解説させる'}
          </button>
        </div>
        {seg.notes && <div className="feedback" style={{ marginTop: 8 }}>{seg.notes}</div>}
      </div>

      {segAttempts.length > 0 && (
        <div className="card">
          <b>この段落の履歴</b>
          {segAttempts.map((a) => (
            <div key={a.id} className="list-item" onClick={() => openAttempt(a)}>
              <span className="grow">
                {new Date(a.at).toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                <span className="muted"> ・ {a.rate}x</span>
              </span>
              <span>再現 {a.summary.reproduction}%</span>
              <span className="muted">発音 {a.summary.accuracy}</span>
            </div>
          ))}
        </div>
      )}

      <details className="card">
        <summary>位置調整・教材の管理</summary>
        {['start', 'end'].map((k) => (
          <div key={k} className="row" style={{ marginTop: 10 }}>
            <span style={{ width: 40 }}>{k === 'start' ? '開始' : '終了'}</span>
            <span className="grow">{fmtTime(k === 'start' ? start : end)}</span>
            <button onClick={() => setBound(k, audioRef.current.currentTime)}>現在位置</button>
            <button onClick={() => setBound(k, (k === 'start' ? start : end ?? 0) - 0.5)}>-0.5</button>
            <button onClick={() => setBound(k, (k === 'start' ? start : end ?? 0) + 0.5)}>+0.5</button>
          </div>
        ))}
        <p className="muted">「現在位置」は ▶ 聴く で再生・停止した位置を使います。</p>
        <button
          className="danger"
          style={{ marginTop: 10 }}
          onClick={async () => {
            if (confirm('この教材と録音をすべて削除しますか？（元に戻せません）')) {
              await deleteMaterial(material.id);
              onBack();
            }
          }}
        >
          教材を削除
        </button>
      </details>
    </div>
  );
}
