import { EMOTIONS, GRADES } from './constants.js';

// 学習の進め方と採点のルール（AI ではなく、ここで決める）

// 未学習の教材から順に出題する。全部終わっていたら、学習済みの教材をシャッフルして出す
export function pickScenarios(all, completedIds = [], count = 3) {
  const done = new Set(completedIds);
  const fresh = all.filter((s) => !done.has(s.id));
  if (fresh.length >= count) return { list: fresh.slice(0, count), resetProgress: false };
  const rest = shuffle(all.filter((s) => done.has(s.id)));
  return { list: [...fresh, ...rest].slice(0, count), resetProgress: true };
}

function shuffle(items) {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// 教材に書いたキーワードで、はっきり判定できる項目を先に決める（AI の見落とし対策）。
//   keywords: どれかが含まれていれば true / keywordsAll: 全部含まれていれば true
//   pattern: 正規表現に合えば true / falseKeywords: どれかが含まれていれば false
const normalize = (text) => String(text ?? '').normalize('NFKC').replace(/\s+/g, '');

export function presetJudgments(scenario, userText) {
  const text = normalize(userText);
  const found = (words) => (words ?? []).find((w) => text.includes(normalize(w)));
  const fixed = { checks: {}, ng: {} };
  const notes = [];

  const judge = (group, item) => {
    const negative = found(item.falseKeywords);
    if (negative) {
      fixed[group][item.id] = false;
      notes.push({ group, id: item.id, value: false, reason: `返信に「${negative}」とある` });
      return;
    }
    const positive =
      found(item.keywords) ??
      (item.keywordsAll?.length && item.keywordsAll.every((w) => text.includes(normalize(w))) ? item.keywordsAll.join('」「') : null) ??
      (item.pattern ? text.match(new RegExp(item.pattern))?.[0] : null);
    if (positive) {
      fixed[group][item.id] = true;
      notes.push({ group, id: item.id, value: true, reason: `返信に「${positive}」とある` });
    }
  };

  scenario.checkpoints.forEach((c) => judge('checks', c));
  scenario.ng.forEach((n) => judge('ng', n));
  return { fixed, notes };
}

// AI が判定したチェック項目から評価を決める。
// 表示する「良かった点」「改善点」は教材データの文言を使うので、AI の言い間違いが混ざらない
export function gradeReply(scenario, checks, ng) {
  const met = scenario.checkpoints.filter((c) => checks[c.id] === true);
  const missed = scenario.checkpoints.filter((c) => checks[c.id] !== true);
  const ngHits = scenario.ng.filter((n) => ng[n.id] === true);

  let grade;
  if (ngHits.length > 0) grade = 'needs_work';
  else if (missed.length === 0) grade = 'excellent';
  else if (met.length * 2 >= scenario.checkpoints.length) grade = 'good';
  else grade = 'needs_work';

  return {
    grade,
    label: GRADES[grade].label,
    goodPoints: met.map((c) => c.good ?? c.criterion),
    improvePoints: [...ngHits.map((n) => n.advice), ...missed.map((c) => c.advice)],
    ngHit: ngHits.length > 0,
  };
}

// 評価と食い違う表情（完璧なのに怒っている等）を、キャラクターに合う表情に直す
export function pickEmotion(character, grade, emotion) {
  const allowed = character.emotions?.[grade];
  if (!allowed?.length) return EMOTIONS.includes(emotion) ? emotion : 'normal';
  return allowed.includes(emotion) ? emotion : allowed[0];
}

// 怒りの段階（1〜3）。NG があると一段上から始まり、続けて間違えるほど上がる
export function angerLevel(streak, ngHit) {
  return Math.min(3, Math.max(1, streak + (ngHit ? 1 : 0)));
}

// AI が言い換えた業務連絡が使えるか（必要な言葉が抜けていないか）
export function isUsableMessage(text, scenario) {
  if (!text || text.length > 200) return false;
  return scenario.mustInclude.every((word) => text.includes(word));
}

// 今回の学習全体の評価
export function overallGrade(records) {
  if (records.length === 0) return 'good';
  const avg = records.reduce((sum, r) => sum + GRADES[r.grade].score, 0) / records.length;
  if (avg >= 1.5) return 'excellent';
  if (avg >= 0.75) return 'good';
  return 'needs_work';
}
