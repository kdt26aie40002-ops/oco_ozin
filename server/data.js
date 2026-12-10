import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { ROOT_DIR, config } from './config.js';

// キャラクターと教材は data/ 以下の JSON ファイルから読み込む。
// ファイルを追加すれば、コードを変えずにキャラクターや教材を増やせる。

const DATA_DIR = path.join(ROOT_DIR, 'data');
const ID_PATTERN = /^[a-z][a-z0-9_-]*$/;

function loadDir(name, validate) {
  const dir = path.join(DATA_DIR, name);
  const items = readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => {
      const label = `data/${name}/${f}`;
      let item;
      try {
        item = JSON.parse(readFileSync(path.join(dir, f), 'utf8'));
      } catch (err) {
        throw new Error(`${label} を読み込めません: ${err.message}`);
      }
      validate(item, label);
      return item;
    })
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

  const seen = new Set();
  for (const item of items) {
    if (seen.has(item.id)) throw new Error(`data/${name}: id「${item.id}」が重複しています`);
    seen.add(item.id);
  }
  return items;
}

function requireFields(item, label, fields) {
  for (const field of fields) {
    if (item?.[field] === undefined || item[field] === null || item[field] === '') {
      throw new Error(`${label}: 「${field}」がありません`);
    }
  }
}

function validateCharacter(c, label) {
  requireFields(c, label, ['id', 'name', 'surname', 'rank', 'title', 'persona', 'visual']);
  requireFields(c.persona, `${label} の persona`, ['personality', 'firstPerson', 'callUser', 'speech']);
  if (!ID_PATTERN.test(c.id)) throw new Error(`${label}: id は英小文字で書いてください`);
}

function validateScenario(s, label) {
  requireFields(s, label, ['id', 'title', 'category', 'goal', 'situation', 'opening', 'checkpoints', 'knowledge', 'modelAnswer']);
  if (!ID_PATTERN.test(s.id)) throw new Error(`${label}: id は英小文字で書いてください`);
  if (!Array.isArray(s.checkpoints) || s.checkpoints.length === 0) throw new Error(`${label}: checkpoints が空です`);
  s.ng ??= [];
  s.mustInclude ??= [];
  for (const item of [...s.checkpoints, ...s.ng]) {
    if (!/^[a-z][a-z0-9_]*$/.test(item.id ?? '')) {
      throw new Error(`${label}: 項目の id「${item.id}」は英小文字・数字・_ で書いてください`);
    }
    requireFields(item, `${label} の ${item.id}`, ['criterion', 'advice']);
    for (const key of ['keywords', 'keywordsAll', 'falseKeywords']) {
      if (item[key] !== undefined && !(Array.isArray(item[key]) && item[key].every((w) => typeof w === 'string' && w))) {
        throw new Error(`${label} の ${item.id}: ${key} は文字列の配列で書いてください`);
      }
    }
    if (item.pattern !== undefined) {
      try {
        new RegExp(item.pattern);
      } catch {
        throw new Error(`${label} の ${item.id}: pattern が正しい正規表現ではありません`);
      }
    }
  }
}

export const characters = loadDir('characters', validateCharacter);
export const scenarios = loadDir('scenarios', validateScenario);

export const getCharacter = (id) => characters.find((c) => c.id === id);
export const getScenario = (id) => scenarios.find((s) => s.id === id);

// ブラウザに渡すキャラクター情報（AI用の人格設定は含めない）
export function publicCharacter(c) {
  const { persona, emotions, fallback, ...rest } = c;
  return rest;
}

// 教材の {{surname}} {{rank}} などを、選んだキャラクターに合わせて埋める
export function resolveScenario(scenario, character) {
  const vars = {
    surname: character.surname,
    rank: character.rank,
    name: character.name,
    company: config.company,
  };
  const fill = (value) => {
    if (typeof value === 'string') return value.replace(/\{\{(\w+)\}\}/g, (m, key) => vars[key] ?? m);
    if (Array.isArray(value)) return value.map(fill);
    if (value && typeof value === 'object') {
      return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, fill(v)]));
    }
    return value;
  };
  return fill(scenario);
}
