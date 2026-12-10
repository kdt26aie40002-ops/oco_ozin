import { h, icon, gradeBadge } from '../dom.js';
import { createFigure } from './figure.js';

// チャット画面に並べる部品（吹き出し・業務連絡の見出し・評価カードなど）

export function characterMessage(character, { text, emotion = 'normal', angerLevel = 0 }) {
  const avatar = createFigure(character, { crop: 'face', emotion, angerLevel, texture: false, fx: false });
  return h(
    'div',
    { class: 'msg msg--character' },
    h('div', { class: 'msg__avatar' }, avatar.el),
    h('div', { class: 'msg__body' }, h('div', { class: 'msg__name' }, character.name), h('div', { class: 'bubble' }, text)),
  );
}

export function userMessage(text) {
  return h('div', { class: 'msg msg--user' }, h('div', { class: 'msg__body' }, h('div', { class: 'bubble' }, text)));
}

export function typingMessage(character) {
  const avatar = createFigure(character, { crop: 'face', texture: false, fx: false });
  return h(
    'div',
    { class: 'msg msg--character msg--typing', 'aria-label': `${character.name}が入力中` },
    h('div', { class: 'msg__avatar' }, avatar.el),
    h(
      'div',
      { class: 'msg__body' },
      h('div', { class: 'bubble bubble--typing' }, h('span', { class: 'dot' }), h('span', { class: 'dot' }), h('span', { class: 'dot' })),
    ),
  );
}

export function scenarioNote(entry) {
  return h(
    'div',
    { class: 'note' },
    h(
      'div',
      { class: 'note__chip' },
      icon('chat', 'icon icon--sm'),
      `業務連絡 ${entry.index + 1} / ${entry.total}`,
      h('span', { class: 'note__cat' }, entry.category),
    ),
    h('div', { class: 'note__title' }, entry.title),
    h('p', { class: 'note__text' }, entry.situation),
  );
}

function pointList(items, kind, limit = 3) {
  if (!items?.length) return null;
  return h(
    'ul',
    { class: `points points--${kind}` },
    items.slice(0, limit).map((text) => h('li', null, icon(kind === 'good' ? 'check' : 'bulb', 'icon icon--sm'), h('span', null, text))),
  );
}

export function evaluationCard(entry) {
  return h(
    'section',
    { class: `eval eval--${entry.grade}`, 'aria-label': `評価：${entry.label}` },
    h('div', { class: 'eval__head' }, gradeBadge(entry.grade, entry.label), h('span', { class: 'eval__title' }, entry.title)),
    h('p', { class: 'eval__text' }, entry.explanation),
    pointList(entry.goodPoints, 'good'),
    pointList(entry.improvePoints, 'improve'),
    h(
      'details',
      { class: 'eval__more' },
      h('summary', null, 'お手本と解説を見る'),
      h('div', { class: 'eval__label' }, '模範解答の例'),
      h('p', { class: 'eval__model' }, entry.modelAnswer),
      h('div', { class: 'eval__label' }, 'ポイント'),
      h('p', { class: 'eval__knowledge' }, entry.knowledge),
    ),
  );
}

// AI（Ollama）を使えないときの案内文（ホームとメニューで出す）。使えるときは null
export function aiProblem(health) {
  if (!health.ollama) return 'AI（Ollama）に接続できません。PCでOllamaアプリを起動してから「再確認」を押してください。';
  if (!health.modelAvailable) {
    return `AIモデル「${health.model}」が見つかりません。PCのターミナルで「ollama pull ${health.model}」を実行してから「再確認」を押してください。`;
  }
  return null;
}

export function alertBox({ message, actionLabel, onAction }) {
  return h(
    'div',
    { class: 'alert', role: 'alert' },
    icon('alert', 'icon alert__icon'),
    h(
      'div',
      { class: 'alert__body' },
      h('p', { class: 'alert__text' }, message),
      actionLabel ? h('button', { class: 'alert__action', type: 'button', onClick: onAction }, icon('refresh', 'icon icon--sm'), actionLabel) : null,
    ),
  );
}
