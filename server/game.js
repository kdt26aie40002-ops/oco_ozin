import { config } from './config.js';
import { AppError } from './errors.js';
import { GRADES } from './constants.js';
import { scenarios, getCharacter, getScenario, publicCharacter, resolveScenario } from './data.js';
import * as ai from './ai.js';
import * as learning from './learning.js';
import * as store from './sessions.js';

// 基本モードの進行。画面に出す内容は「タイムライン」の項目として返す
//   scenario   … 業務連絡の見出し（場面説明）
//   character  … キャラクターのセリフ（kind: message = 業務連絡 / reaction = 返信へのリアクション）
//   user       … ユーザーの返信
//   evaluation … 評価と解説
//   finish     … 学習終了

function scenarioEntry(scenario, index, total) {
  return {
    type: 'scenario',
    index,
    total,
    id: scenario.id,
    title: scenario.title,
    category: scenario.category,
    situation: scenario.situation,
  };
}

// 次のシナリオの業務連絡を、ユーザーが返信を考えている間に先に作っておく
function prefetchNextOpening(session, character) {
  const nextId = session.scenarioIds[session.index + 1];
  if (!nextId) {
    session.nextOpening = null;
    return;
  }
  const scenario = resolveScenario(getScenario(nextId), character);
  session.nextOpening = ai.generateOpening(character, scenario).catch((err) => {
    console.warn(`[opening] ${scenario.id}: 教材の文をそのまま使います（${err.code ?? err.message}）`);
    return { text: scenario.opening, fallback: true };
  });
}

function mustGetSession(id) {
  const session = store.getSession(id);
  if (!session) {
    throw new AppError('SESSION_NOT_FOUND', '学習データが見つかりませんでした。お手数ですが、最初からやり直してください。', 404);
  }
  return session;
}

function view(session) {
  return {
    sessionId: session.id,
    character: publicCharacter(getCharacter(session.characterId)),
    scenarioIds: session.scenarioIds,
    progress: { done: session.index, total: session.scenarioIds.length },
    finished: session.finished,
    stage: session.stage,
    timeline: session.timeline,
    // 返信を AI が処理中なら、その文章（処理中にほかの画面へ移って、また開いたときに使う）
    pending: session.busy ? session.pendingText : null,
  };
}

export async function startSession({ characterId, completedScenarioIds = [] }) {
  const character = getCharacter(characterId);
  if (!character) throw new AppError('CHARACTER_NOT_FOUND', 'キャラクターが見つかりません。', 404);

  const { list, resetProgress } = learning.pickScenarios(
    scenarios,
    completedScenarioIds,
    config.learning.scenariosPerSession,
  );
  const first = resolveScenario(list[0], character);
  const opening = await ai.generateOpening(character, first, { isFirst: true });

  const session = store.createSession({
    characterId,
    scenarioIds: list.map((s) => s.id),
    index: 0,
    currentMessage: opening.text,
    angerStreak: 0,
    stage: { emotion: 'normal', angerLevel: 0 },
    records: [],
    timeline: [
      scenarioEntry(first, 0, list.length),
      { type: 'character', kind: 'message', text: opening.text, emotion: 'normal' },
    ],
    finished: false,
    result: null,
  });
  prefetchNextOpening(session, character);
  store.saveSessionLog(session);
  return { ...view(session), resetProgress };
}

export function getSessionView(id) {
  return view(mustGetSession(id));
}

export async function reply(id, rawText) {
  const session = mustGetSession(id);
  const max = config.learning.maxInputLength;
  const text = typeof rawText === 'string' ? rawText.trim() : '';
  if (session.finished) throw new AppError('SESSION_FINISHED', 'この学習はもう終わっています。結果画面に進んでください。', 409);
  if (!text) throw new AppError('BAD_REQUEST', 'メッセージを入力してください。', 400);
  if (text.length > max) throw new AppError('BAD_REQUEST', `メッセージは${max}文字以内で入力してください。`, 400);
  if (session.busy) throw new AppError('BUSY', '前のメッセージに返事をしているところです。少し待ってください。', 409);

  session.busy = true;
  session.pendingText = text;
  try {
    const character = getCharacter(session.characterId);
    const total = session.scenarioIds.length;
    const scenario = resolveScenario(getScenario(session.scenarioIds[session.index]), character);
    const nextId = session.scenarioIds[session.index + 1];
    const nextScenario = nextId ? resolveScenario(getScenario(nextId), character) : null;

    const out = await ai.evaluateReply(character, scenario, {
      bossMessage: session.currentMessage,
      userText: text,
      preset: learning.presetJudgments(scenario, text),
    });

    // 評価は AI の判定をもとにここで決める（表情もそれに合わせて補正する）
    const evaluation = learning.gradeReply(scenario, out.checks, out.ng);
    const emotion = learning.pickEmotion(character, evaluation.grade, out.emotion);
    const angerStreak = evaluation.grade === 'needs_work' ? session.angerStreak + 1 : 0;
    const angerLevel = emotion === 'angry' ? learning.angerLevel(angerStreak, evaluation.ngHit) : 0;

    // 次の業務連絡（先読みしておいたもの）。最後のシナリオなら締めのひと言
    let nextMessage;
    if (nextScenario) {
      const opening = (await session.nextOpening) ?? { text: nextScenario.opening };
      nextMessage = learning.isUsableMessage(opening.text, nextScenario) ? opening.text : nextScenario.opening;
    } else {
      nextMessage = character.fallback?.closing ?? '今日の業務はここまで。おつかれさま！';
    }

    // 指示書で定めた AI の出力形式
    const replyJson = {
      character_message: out.character_message,
      emotion,
      evaluation: {
        grade: evaluation.grade,
        label: evaluation.label,
        good_points: evaluation.goodPoints,
        improve_points: evaluation.improvePoints,
      },
      explanation: out.explanation,
      next_message: nextMessage,
    };

    const entries = [
      { type: 'character', kind: 'reaction', text: out.character_message, emotion, angerLevel },
      {
        type: 'evaluation',
        scenarioId: scenario.id,
        title: scenario.title,
        grade: evaluation.grade,
        label: evaluation.label,
        goodPoints: evaluation.goodPoints,
        improvePoints: evaluation.improvePoints,
        explanation: out.explanation,
        modelAnswer: scenario.modelAnswer,
        knowledge: scenario.knowledge,
      },
    ];

    session.records.push({
      scenarioId: scenario.id,
      title: scenario.title,
      category: scenario.category,
      goal: scenario.goal,
      userText: text,
      grade: evaluation.grade,
      goodPoints: evaluation.goodPoints,
      improvePoints: evaluation.improvePoints,
      modelAnswer: scenario.modelAnswer,
      ai: { checks: out.checks, ng: out.ng, rawEmotion: out.emotion, reply: replyJson },
    });
    session.index += 1;
    session.angerStreak = angerStreak;
    session.stage = { emotion, angerLevel };

    if (nextScenario) {
      entries.push(scenarioEntry(nextScenario, session.index, total), {
        type: 'character',
        kind: 'message',
        text: nextMessage,
        emotion: 'normal',
      });
      session.currentMessage = nextMessage;
      prefetchNextOpening(session, character);
    } else {
      entries.push({ type: 'character', kind: 'message', text: nextMessage, emotion: 'normal' }, { type: 'finish' });
      session.finished = true;
    }
    session.timeline.push({ type: 'user', text }, ...entries);
    store.saveSessionLog(session);

    return {
      reply: replyJson,
      entries,
      progress: { done: session.index, total },
      finished: session.finished,
      stage: session.stage,
    };
  } finally {
    session.busy = false;
    session.pendingText = null;
  }
}

export async function getResult(id) {
  const session = mustGetSession(id);
  if (!session.finished) throw new AppError('SESSION_NOT_FINISHED', 'まだ学習の途中です。', 409);
  if (session.result) return session.result;
  session.resultPromise ??= buildResult(session).finally(() => {
    session.resultPromise = null;
  });
  return session.resultPromise;
}

async function buildResult(session) {
  const character = getCharacter(session.characterId);
  const { records } = session;
  const overall = learning.overallGrade(records);

  // コメントが作れなくても結果画面は出す
  let comment;
  try {
    const generated = await ai.generateSummary(character, records);
    comment = { text: generated.text, emotion: learning.pickEmotion(character, overall, generated.emotion), fallback: false };
  } catch (err) {
    console.warn(`[result] コメントを作れなかったため定型文を使います: ${err.message}`);
    comment = { text: character.fallback?.closing ?? 'おつかれさま！', emotion: 'normal', fallback: true };
  }

  const unique = (items) => [...new Set(items)];
  session.result = {
    character: publicCharacter(character),
    overall: { grade: overall, label: GRADES[overall].label },
    items: records.map((r) => ({
      scenarioId: r.scenarioId,
      title: r.title,
      category: r.category,
      goal: r.goal,
      grade: r.grade,
      label: GRADES[r.grade].label,
      userText: r.userText,
      modelAnswer: r.modelAnswer,
    })),
    understood: unique(records.flatMap((r) => r.goodPoints)).slice(0, 6),
    improve: unique(records.flatMap((r) => r.improvePoints)).slice(0, 6),
    comment,
  };
  store.saveSessionLog(session);
  return session.result;
}
