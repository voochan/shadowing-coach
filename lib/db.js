// iPhone 内（IndexedDB）に教材・録音・履歴を保存する。サーバーには残さない。
import { get, set, del } from 'idb-keyval';

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

export async function listMaterials() {
  return (await get('materials')) || [];
}

export async function saveMaterial(meta, audioBlob) {
  const list = await listMaterials();
  await set(`audio:${meta.id}`, audioBlob);
  await set('materials', [meta, ...list.filter((m) => m.id !== meta.id)]);
}

export async function updateMaterial(meta) {
  const list = await listMaterials();
  await set('materials', list.map((m) => (m.id === meta.id ? meta : m)));
}

export async function deleteMaterial(id) {
  const list = await listMaterials();
  const attempts = await listAttempts(id);
  for (const a of attempts) if (a.wavKey) await del(a.wavKey);
  await del(`audio:${id}`);
  await del(`attempts:${id}`);
  await set('materials', list.filter((m) => m.id !== id));
}

export const getAudio = (id) => get(`audio:${id}`);

export async function listAttempts(materialId) {
  return (await get(`attempts:${materialId}`)) || [];
}

const KEEP_RECORDINGS_PER_SEGMENT = 3;

export async function addAttempt(materialId, attempt, wavBlob) {
  const list = await listAttempts(materialId);
  const wavKey = `wav:${attempt.id}`;
  await set(wavKey, wavBlob);
  const next = [{ ...attempt, wavKey }, ...list];
  // 同じ段落の録音は新しい3件だけ残す（スコア履歴は全部残す）
  let kept = 0;
  for (const a of next) {
    if (a.segIndex !== attempt.segIndex || !a.wavKey) continue;
    kept++;
    if (kept > KEEP_RECORDINGS_PER_SEGMENT) {
      await del(a.wavKey);
      a.wavKey = null;
    }
  }
  await set(`attempts:${materialId}`, next);
  return next;
}

export async function updateAttempt(materialId, id, patch) {
  const list = await listAttempts(materialId);
  const next = list.map((a) => (a.id === id ? { ...a, ...patch } : a));
  await set(`attempts:${materialId}`, next);
  return next;
}

export const getWav = (key) => get(key);

export const getPasscode = () => (typeof window === 'undefined' ? '' : localStorage.getItem('passcode') || '');
export const setPasscode = (v) => localStorage.setItem('passcode', v);
