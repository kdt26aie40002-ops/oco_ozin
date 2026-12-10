import { h } from '../dom.js';
import { ojisanSvg } from './ojisan.js';

// キャラクターの見た目（表情つき）を表示する部品。
// visual.type が "image" なら画像を、"svg" ならイラストを描く。
// 画像は data/characters/*.json の visual.images を書き換えれば差し替えられる。
//   crop: "full" … 全身 / "face" … 顔のアップ（アイコン用）

const FX = {
  happy:
    '<svg class="fx__item fx__item--a" viewBox="0 0 24 24"><path d="M9 17.5V5.5l10-2v11" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><ellipse cx="6.8" cy="17.6" rx="2.8" ry="2.2" fill="currentColor"/><ellipse cx="16.8" cy="15.6" rx="2.8" ry="2.2" fill="currentColor"/></svg>' +
    '<svg class="fx__item fx__item--b" viewBox="0 0 24 24"><path d="M10 18V5l7 2.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><ellipse cx="7.6" cy="18" rx="3" ry="2.4" fill="currentColor"/></svg>',
  surprised:
    '<svg class="fx__item fx__item--a" viewBox="0 0 24 24"><path d="M8 3.5 7.2 15M16.5 3.5 15.7 15" stroke="currentColor" stroke-width="3.2" stroke-linecap="round"/><circle cx="7" cy="20" r="1.9" fill="currentColor"/><circle cx="15.5" cy="20" r="1.9" fill="currentColor"/></svg>',
  troubled:
    '<svg class="fx__item fx__item--a" viewBox="0 0 24 24"><path d="M12 2.5C8.5 8.6 7 11.6 7 14.4a5 5 0 0 0 10 0c0-2.8-1.5-5.8-5-11.9z" fill="#BFE0F5" stroke="#5F9CC6" stroke-width="1.6"/></svg>',
  exasperated:
    '<svg class="fx__item fx__item--a" viewBox="0 0 24 24"><circle cx="5" cy="13" r="1.8" fill="currentColor"/><circle cx="12" cy="13" r="1.8" fill="currentColor"/><circle cx="19" cy="13" r="1.8" fill="currentColor"/></svg>',
  angry:
    '<svg class="fx__item fx__item--a" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M3 9.5q6 0 6-6.5M15 3q0 6.5 6 6.5M21 14.5q-6 0-6 6.5M9 21q0-6.5-6-6.5"/></g></svg>',
};

const PLACEHOLDER =
  '<svg viewBox="0 0 240 300" role="img" aria-label="画像を読み込めませんでした"><ellipse cx="120" cy="108" rx="76" ry="70" fill="#E9E2D8"/><path d="M72 200 Q72 174 98 170 L142 170 Q168 174 168 200 L164 250 Q120 258 76 250 Z" fill="#E9E2D8"/></svg>';

const preloaded = new Set();

function imageFor(images = {}, emotion, level) {
  const value = images[emotion];
  if (Array.isArray(value) && value.length) return value[Math.min(value.length, Math.max(1, level || 1)) - 1];
  if (typeof value === 'string' && value) return value;
  return images.normal;
}

// その表情専用の画像があるか（なければ記号のエフェクトで表情を補う）
function hasOwnImage(images = {}, emotion) {
  const value = images[emotion];
  if (Array.isArray(value)) return value.length > 0;
  return typeof value === 'string' && value !== images.normal;
}

function preload(images = {}) {
  for (const value of Object.values(images)) {
    for (const src of [value].flat()) {
      if (typeof src === 'string' && !preloaded.has(src)) {
        preloaded.add(src);
        const img = new Image();
        img.decoding = 'async';
        img.src = src;
      }
    }
  }
}

export function createFigure(character, options = {}) {
  const { crop = 'full', emotion = 'normal', angerLevel = 0 } = options;
  const texture = options.texture ?? crop === 'full';
  const showFx = options.fx ?? crop === 'full';
  const visual = character?.visual ?? {};
  const isImage = visual.type === 'image';

  const art = h('div', { class: 'figure__art' });
  const fx = h('div', { class: 'fx', 'aria-hidden': 'true' });
  const el = h('div', { class: `figure figure--${crop} figure--${isImage ? 'image' : 'svg'}` }, art, fx);

  if (isImage && visual.avatar) {
    el.style.setProperty('--fig-pos', visual.avatar.position ?? '50% 0%');
    el.style.setProperty('--fig-scale', String(visual.avatar.scale ?? 1.6));
    el.style.setProperty('--fig-origin', visual.avatar.origin ?? '50% 40%');
  }
  if (isImage) preload(visual.images);

  let img = null;

  function render(nextEmotion, level, animate) {
    if (isImage) {
      const src = imageFor(visual.images, nextEmotion, level);
      if (!img) {
        img = h('img', { class: 'figure__img', alt: character?.name ?? '', draggable: 'false', decoding: 'async' });
        img.addEventListener('error', () => {
          const fallback = visual.images?.normal;
          if (fallback && !img.src.endsWith(fallback)) img.src = fallback;
          else art.innerHTML = PLACEHOLDER;
        });
        art.append(img);
      }
      if (img.getAttribute('src') !== src) img.setAttribute('src', src);
    } else {
      art.innerHTML = ojisanSvg(visual.svg, { emotion: nextEmotion, crop, angerLevel: level, texture, label: character?.name ?? '' });
    }

    const wantsFx = isImage
      ? nextEmotion !== 'normal' && !hasOwnImage(visual.images, nextEmotion)
      : nextEmotion === 'happy' || nextEmotion === 'surprised';
    fx.innerHTML = showFx && wantsFx ? FX[nextEmotion] ?? '' : '';
    el.dataset.emotion = nextEmotion;

    if (animate) {
      el.classList.remove('is-animating');
      void el.offsetWidth; // アニメーションをやり直すため
      el.classList.add('is-animating');
    }
  }

  render(emotion, angerLevel, false);

  return {
    el,
    set(nextEmotion = 'normal', level = 0) {
      render(nextEmotion, level, true);
    },
  };
}
