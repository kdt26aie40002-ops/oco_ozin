// ブラウザ内の小さな保存領域。使えない環境（プライベートブラウズ等）でも動くように try/catch で包む

const KEYS = {
  character: 'ocoOzin.characterId',
  completed: 'ocoOzin.completedScenarios',
  records: 'ocoOzin.records',
  session: 'ocoOzin.sessionId',
};

const GRADE_RANK = { needs_work: 1, good: 2, excellent: 3 };

function safe(fn, fallback) {
  try {
    return fn();
  } catch {
    return fallback;
  }
}

const read = (key) => safe(() => localStorage.getItem(key), null);
const write = (key, value) =>
  safe(() => (value === null || value === undefined ? localStorage.removeItem(key) : localStorage.setItem(key, value)));

export const storage = {
  // いまの上司（最初に選び、あとはメニュー画面の「上司を変更」で変える）
  getCharacterId() {
    return read(KEYS.character);
  },
  setCharacterId(id) {
    write(KEYS.character, id);
  },

  // 出題済みの教材（次の学習で、まだ解いていない教材から出すため）
  getCompleted() {
    const value = safe(() => JSON.parse(read(KEYS.completed) ?? '[]'), []);
    return Array.isArray(value) ? value.filter((id) => typeof id === 'string') : [];
  },
  setCompleted(ids) {
    write(KEYS.completed, JSON.stringify([...new Set(ids)]));
  },
  addCompleted(ids) {
    this.setCompleted([...this.getCompleted(), ...ids]);
  },

  // 教材ごとのいちばん良かった評価（ホーム画面の「学習の記録」）
  getRecords() {
    const value = safe(() => JSON.parse(read(KEYS.records) ?? '{}'), {});
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  },
  addRecord(scenarioId, grade) {
    if (!scenarioId || !GRADE_RANK[grade]) return;
    const records = this.getRecords();
    const best = records[scenarioId]?.grade;
    if (GRADE_RANK[best] >= GRADE_RANK[grade]) return;
    records[scenarioId] = { grade };
    write(KEYS.records, JSON.stringify(records));
  },
  resetProgress() {
    write(KEYS.completed, null);
    write(KEYS.records, null);
  },

  // 進行中のメッセージ（ブラウザを閉じても、サーバーが動いている間は続きから再開できる）
  getSessionId() {
    return read(KEYS.session);
  },
  setSessionId(id) {
    write(KEYS.session, id || null);
  },
};
