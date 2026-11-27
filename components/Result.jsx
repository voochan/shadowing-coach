'use client';

export default function Result({ summary }) {
  const s = summary;
  return (
    <div>
      <div className="scores">
        <div>
          <b>{s.reproduction}%</b>
          <span>再現率</span>
        </div>
        <div>
          <b>{s.accuracy}</b>
          <span>発音</span>
        </div>
        <div>
          <b>{s.fluency}</b>
          <span>流暢さ</span>
        </div>
        <div>
          <b>{s.prosody ?? '-'}</b>
          <span>抑揚</span>
        </div>
      </div>

      <p className="script" style={{ marginTop: 12 }}>
        {s.words.map((w, i) => (
          <span key={i}>
            <span className={w.status === 'missing' ? 'w-missing' : w.status === 'weak' ? 'w-weak' : ''}>{w.text}</span>{' '}
          </span>
        ))}
      </p>
      <div className="legend muted">
        <span className="w-missing">言えなかった</span>
        <span className="w-weak">発音が弱い</span>
        {s.startLag != null && <span>開始の遅れ {s.startLag}秒</span>}
      </div>

      {s.weakPhonemes?.length > 0 && (
        <p className="muted" style={{ marginTop: 8 }}>
          苦手な音：
          {s.weakPhonemes.map((p) => `/${p.phoneme}/（${p.examples.join(', ')}）`).join('　')}
        </p>
      )}
      {s.inserted?.length > 0 && <p className="muted">余分に言った語：{s.inserted.join(', ')}</p>}
    </div>
  );
}
