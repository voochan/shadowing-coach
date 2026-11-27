'use client';
import { useEffect, useState } from 'react';
import { listMaterials, getPasscode, setPasscode } from '../lib/db';
import AddMaterial from '../components/AddMaterial';
import Practice from '../components/Practice';

export default function Home() {
  const [view, setView] = useState('list');
  const [materials, setMaterials] = useState([]);
  const [current, setCurrent] = useState(null);
  const [pass, setPass] = useState('');
  const [showSettings, setShowSettings] = useState(false);

  const reload = async () => setMaterials(await listMaterials());

  useEffect(() => {
    reload();
    setPass(getPasscode());
    navigator.storage?.persist?.();
  }, []);

  if (view === 'add')
    return (
      <AddMaterial
        onDone={async () => {
          await reload();
          setView('list');
        }}
      />
    );

  if (view === 'practice' && current)
    return (
      <Practice
        material={current}
        onBack={async () => {
          await reload();
          setView('list');
        }}
      />
    );

  return (
    <div className="wrap">
      <header className="bar">
        <h1>Shadowing Coach</h1>
        <button onClick={() => setShowSettings((v) => !v)}>設定</button>
        <button className="primary" onClick={() => setView('add')}>
          ＋ 教材
        </button>
      </header>

      {(showSettings || !pass) && (
        <div className="card">
          <b>パスコード</b>
          <p className="muted">Vercel に設定した APP_PASSCODE を入力（この iPhone に保存されます）。</p>
          <div className="row">
            <input
              className="grow"
              type="password"
              value={pass}
              onChange={(e) => setPass(e.target.value)}
              placeholder="パスコード"
            />
            <button
              onClick={() => {
                setPasscode(pass);
                setShowSettings(false);
              }}
            >
              保存
            </button>
          </div>
        </div>
      )}

      <div className="card">
        {materials.length === 0 && (
          <p className="muted">
            まだ教材がありません。「＋ 教材」から TED の音声（または動画）と Transcript を登録してください。
          </p>
        )}
        {materials.map((m) => (
          <div
            key={m.id}
            className="list-item"
            onClick={() => {
              setCurrent(m);
              setView('practice');
            }}
          >
            <div className="grow">
              <b>{m.title}</b>
              <div className="muted">
                {m.segments.length} 段落 ・ 仕上げ済み {m.segments.filter((s) => s.best >= 90).length}
              </div>
            </div>
            <span className="muted">›</span>
          </div>
        ))}
      </div>
    </div>
  );
}
