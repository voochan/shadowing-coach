'use client';
import { useMemo, useState } from 'react';
import { parseTranscript, fmtTime } from '../lib/transcript';
import { saveMaterial, uid, getPasscode } from '../lib/db';
import { importFromTed } from '../lib/ted';

export default function AddMaterial({ onDone }) {
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [file, setFile] = useState(null);
  const [raw, setRaw] = useState('');
  const [saving, setSaving] = useState(false);
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState('');
  const [importErr, setImportErr] = useState('');

  const autoImport = async () => {
    setImporting(true);
    setImportErr('');
    try {
      const info = await importFromTed(url.trim(), getPasscode(), setProgress);
      setTitle(info.title);
      setUrl(info.url);
      const mmss = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
      setRaw(info.segments.map((s) => (s.start != null ? `${mmss(s.start)}\n${s.text}` : s.text)).join('\n'));
      if (info.blob) setFile(info.blob);
      setProgress(
        info.blob
          ? `取り込み完了：${info.segments.length} 段落・動画 ${(info.blob.size / 1048576).toFixed(0)}MB`
          : `Transcript だけ取り込みました（このトークは動画を自動取得できません。下でファイルを選んでください）`
      );
    } catch (e) {
      setImportErr(e.message + '\n→ 下の手動登録をご利用ください');
      setProgress('');
    } finally {
      setImporting(false);
    }
  };

  const segments = useMemo(() => (raw.trim() ? parseTranscript(raw) : []), [raw]);
  const timed = segments.length > 0 && segments.every((s) => s.start != null);

  const save = async () => {
    setSaving(true);
    const id = uid();
    await saveMaterial(
      {
        id,
        title: title || file?.name || 'TED Talk',
        // TED から取得した Blob は name を持たないので、そのまま保存できる
        url,
        createdAt: Date.now(),
        segments: segments.map((s) => ({ ...s, best: 0 })),
      },
      file
    );
    onDone();
  };

  return (
    <div className="wrap">
      <header className="bar">
        <button onClick={onDone}>‹ 戻る</button>
        <h1>教材を追加</h1>
      </header>

      <div className="card">
        <b>TED から自動取り込み</b>
        <p className="muted">トークの URL を貼るだけで、Transcript と動画を取り込みます。</p>
        <div className="row">
          <input className="grow" type="text" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://www.ted.com/talks/..." />
          <button className="primary" onClick={autoImport} disabled={importing || !/ted\.com\/talks\//.test(url)}>
            {importing ? '取り込み中…' : '取り込む'}
          </button>
        </div>
        {progress && <p className="muted">{progress}</p>}
        {importErr && <p className="err">{importErr}</p>}
      </div>

      <details className="card">
        <summary>手動で登録・内容を確認</summary>
        <label>タイトル</label>
        <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="例：How great leaders inspire action" />

        <label>音声または動画ファイル（mp3 / m4a / mp4）</label>
        <input type="file" accept="audio/*,video/mp4,video/quicktime" onChange={(e) => setFile(e.target.files?.[0] || null)} />
        {file && <p className="muted">選択中：{file.name || 'TED から取得した動画'}（{(file.size / 1048576).toFixed(0)}MB）</p>}

        <label>Transcript（TED の「Transcript」タブを全部コピーして貼り付け）</label>
        <textarea value={raw} onChange={(e) => setRaw(e.target.value)} placeholder={'0:11\nHow do you explain when things don\'t go as we assume?...'} />
        {segments.length > 0 && (
          <p className="muted">
            {segments.length} 段落に分割
            {timed ? '（タイムスタンプ付き）' : '（タイムスタンプなし：練習画面で開始・終了位置をセット）'}
          </p>
        )}
      </details>

      {segments.length > 0 && (
        <div className="card">
          <b>プレビュー</b>
          {segments.slice(0, 3).map((s) => (
            <p key={s.index} className="muted">
              {fmtTime(s.start)} {s.text.slice(0, 90)}…
            </p>
          ))}
        </div>
      )}

      <button className="primary" style={{ width: '100%' }} disabled={!file || !segments.length || saving || importing} onClick={save}>
        {saving ? '保存中…' : '保存'}
      </button>
    </div>
  );
}
