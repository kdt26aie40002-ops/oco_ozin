// 小さな DOM ヘルパー。ユーザーや AI の文章は textContent で入れる（innerHTML は使わない）

export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key === 'class') el.className = value;
    else if (key === 'text') el.textContent = value;
    else if (key === 'style' && typeof value === 'object') {
      for (const [prop, v] of Object.entries(value)) el.style.setProperty(prop, v);
    } else if (key.startsWith('on') && typeof value === 'function') {
      el.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (value === true) el.setAttribute(key, '');
    else el.setAttribute(key, value);
  }
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return el;
}

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

// 線のアイコン（24×24）
const ICONS = {
  back: '<path d="M15 5l-7 7 7 7"/>',
  send: '<path d="M3.5 11.2 20 4l-7.2 16.5-2.3-6.9z"/><path d="M10.5 13.6 20 4"/>',
  check: '<path d="M5 12.5l4.2 4.2L19 7"/>',
  bulb: '<path d="M12 3a6 6 0 0 0-3.5 10.9V16h7v-2.1A6 6 0 0 0 12 3z"/><path d="M9.5 19h5M10.5 21.5h3"/>',
  alert: '<path d="M12 3.5 2.8 19.5h18.4z"/><path d="M12 10v4M12 16.8v.2"/>',
  refresh: '<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M19.5 4.5v4.5H15"/>',
  chat: '<path d="M4.5 5.5h15v10h-9l-4.5 4v-4h-1.5z"/>',
  pen: '<path d="M4 20l1-4.5L15.5 5a2.1 2.1 0 0 1 3 3L8 18.5z"/><path d="M13.5 7l3 3"/>',
  flame: '<path d="M12 21c-4 0-7-2.6-7-6.4 0-3.7 2.6-5.3 3.9-8.6 1 2.2 1.3 3.4 3 4.6.7-2 .6-3.6 0-5.6 3.8 1.6 7.1 5.3 7.1 9.6 0 3.8-3 6.4-7 6.4z"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  home: '<path d="M4 11 12 4l8 7"/><path d="M6.5 9.5V20h11V9.5"/>',
  mail: '<rect x="3.5" y="5.5" width="17" height="13" rx="2.5"/><path d="m4.5 7.5 7.5 5.5 7.5-5.5"/>',
  menu: '<path d="M4.5 7h15M4.5 12h15M4.5 17h15"/>',
  users: '<circle cx="9" cy="8.5" r="3.5"/><path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5"/><path d="M16 5.2a3.5 3.5 0 0 1 0 6.6M18 14.8c2 .8 3.2 2.6 3.5 5.2"/>',
  chevron: '<path d="M9.5 5.5 16 12l-6.5 6.5"/>',
  book: '<path d="M3.5 5.5c2.8-1.2 5.6-1 8.5.8 2.9-1.8 5.7-2 8.5-.8v13c-2.8-1.2-5.6-1-8.5.8-2.9-1.8-5.7-2-8.5-.8z"/><path d="M12 6.3v13.5"/>',
  chip: '<rect x="6.5" y="6.5" width="11" height="11" rx="2.5"/><path d="M10 3v3.5M14 3v3.5M10 17.5V21M14 17.5V21M3 10h3.5M3 14h3.5M17.5 10H21M17.5 14H21"/>',
  gear: '<circle cx="12" cy="12" r="6.2"/><circle cx="12" cy="12" r="2.3"/><circle cx="12" cy="12" r="8.2" stroke-width="2.8" stroke-dasharray="2.6 3.84" stroke-linecap="butt"/>',
  trash: '<path d="M4.5 7h15M9.5 7V4.5h5V7"/><path d="M6.5 7l1 13h9l1-13"/>',
};

export function icon(name, className = 'icon') {
  const span = document.createElement('span');
  span.className = className;
  span.setAttribute('aria-hidden', 'true');
  span.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] ?? ''}</svg>`;
  return span;
}

// 評価のバッジ（ラベルはサーバーの GRADES と同じ）
const GRADE_MARKS = { excellent: '◎', good: '○', needs_work: '△' };
const GRADE_LABELS = { excellent: '完璧！', good: '合格', needs_work: '要復習' };

export function gradeBadge(grade, label = GRADE_LABELS[grade]) {
  return h('span', { class: `grade grade--${grade}` }, h('span', { class: 'grade__mark', 'aria-hidden': 'true' }, GRADE_MARKS[grade] ?? ''), label);
}

// キャラクターごとのテーマ色を CSS 変数にする
export function themeStyle(character) {
  return {
    '--accent': character?.theme?.accent ?? '#3F6B52',
    '--accent-soft': character?.theme?.soft ?? '#E4EDE6',
  };
}
