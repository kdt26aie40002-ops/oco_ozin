import { ollamaChat } from './ollama.js';
import { AppError } from './errors.js';
import { EMOTIONS } from './constants.js';
import * as prompts from './prompts.js';
import { cleanText, hasRoughWords, hasSimplifiedChinese, hasStrayEnglish, looksBroken, parseJsonLoose } from './text.js';

const RETRY_NOTE =
  '\n\n（注意：前回の出力は形式が正しくありませんでした。指定の JSON 形式で、すべての項目を自然な日本語で書いてください。）';

// JSON で答えさせ、壊れていたら1回だけやり直す
async function requestJson({ label, system, user, schema, validate }) {
  let lastError;
  for (let attempt = 1; attempt <= 2; attempt++) {
    const strict = attempt === 1;
    const content = await ollamaChat({
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: strict ? user : user + RETRY_NOTE },
      ],
      format: schema,
      options: strict ? {} : { temperature: 0.4 },
    });
    try {
      const data = parseJsonLoose(content);
      if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('JSON オブジェクトではありません');
      return validate(data, { strict });
    } catch (err) {
      lastError = err;
      console.warn(`[ai] ${label}: 応答を使えませんでした（${attempt}回目）: ${err.message}`);
    }
  }
  throw new AppError(
    'AI_BAD_RESPONSE',
    'AIの返事をうまく読み取れませんでした。もう一度送信してください。',
    502,
    lastError?.message,
  );
}

const speech = (value, character, max) =>
  cleanText(value, { max, speakers: [character.name, character.surname, `${character.surname}${character.rank}`] });

function required(text, field) {
  if (!text) throw new Error(`${field} が空です`);
  if (looksBroken(text)) throw new Error(`${field} に JSON の断片が混ざっています`);
  return text;
}

// 1回目は中国語・英単語・乱暴な言い方が混ざっていたらやり直す。
// 2回目は多少の混入より会話が止まらないことを優先する
function checkJapanese(texts, strict, allowedSource = '') {
  if (!strict) return;
  if (texts.some(hasSimplifiedChinese)) throw new Error('中国語の文字が含まれています');
  if (texts.some((t) => hasStrayEnglish(t, allowedSource))) throw new Error('英単語が含まれています');
  if (texts.some(hasRoughWords)) throw new Error('乱暴な言い方が含まれています');
}

function readBooleans(source, items, field) {
  const result = {};
  for (const item of items) {
    let value = source?.[item.id];
    if (value === 'true') value = true;
    if (value === 'false') value = false;
    if (typeof value !== 'boolean') throw new Error(`${field}.${item.id} が true / false ではありません`);
    result[item.id] = value;
  }
  return result;
}

// ---------- 公開する関数 ----------

// シナリオ最初の業務連絡を、キャラクターの口調で言い換える。
// うまくいかなければ教材に書いた文をそのまま使う（Ollama に繋がらない場合はエラーにする）
export async function generateOpening(character, scenario, { isFirst = false } = {}) {
  try {
    return await requestJson({
      label: `opening:${scenario.id}`,
      system: prompts.systemPrompt(character),
      user: prompts.openingPrompt(character, scenario, { isFirst }),
      schema: prompts.OPENING_SCHEMA,
      validate: (data, { strict }) => {
        const text = required(speech(data.message, character, 160), 'message');
        checkJapanese([text], strict);
        const missing = scenario.mustInclude.filter((word) => !text.includes(word));
        if (missing.length) throw new Error(`「${missing.join('」「')}」が含まれていません`);
        return { text, fallback: false };
      },
    });
  } catch (err) {
    if (err.code === 'AI_BAD_RESPONSE') return { text: scenario.opening, fallback: true };
    throw err;
  }
}

// ユーザーの返信を判定し、キャラクターのリアクションと解説を作る。
// キーワードで確定できる判定（preset）はプロンプトで AI に伝え、最終的にもその値を優先する
export function evaluateReply(character, scenario, { bossMessage, userText, preset }) {
  const fixed = preset?.fixed ?? { checks: {}, ng: {} };
  return requestJson({
    label: `turn:${scenario.id}`,
    system: prompts.systemPrompt(character),
    user: prompts.turnPrompt(character, scenario, { bossMessage, userText, notes: preset?.notes ?? [] }),
    schema: prompts.turnSchema(scenario),
    validate: (data, { strict }) => {
      const checks = { ...readBooleans(data.checks, scenario.checkpoints, 'checks'), ...fixed.checks };
      const ng = { ...readBooleans(data.ng, scenario.ng, 'ng'), ...fixed.ng };
      const characterMessage = required(speech(data.character_message, character, 160), 'character_message');
      const explanation = required(cleanText(data.explanation, { max: 200 }), 'explanation');
      checkJapanese([characterMessage, explanation], strict, userText);
      return {
        checks,
        ng,
        character_message: characterMessage,
        emotion: EMOTIONS.includes(data.emotion) ? data.emotion : 'normal',
        explanation,
      };
    },
  });
}

// 学習結果画面の、キャラクターからのコメント
export function generateSummary(character, records) {
  return requestJson({
    label: 'summary',
    system: prompts.systemPrompt(character),
    user: prompts.summaryPrompt(character, records),
    schema: prompts.SUMMARY_SCHEMA,
    validate: (data, { strict }) => {
      const text = required(speech(data.comment, character, 220), 'comment');
      checkJapanese([text], strict);
      return { text, emotion: EMOTIONS.includes(data.emotion) ? data.emotion : 'normal' };
    },
  });
}
