// 画像が用意されていないキャラクターを、SVG のデフォルメおじさんとして描く。
// 大きな頭・小さな胴体・シンプルな顔パーツ。表情（emotion）ごとに眉・目・口・ポーズが変わる。
// 水彩っぽいにじみと紙の粒状感は SVG フィルターで付ける。

const LINE = '#5B4A42';
const INK = '#3A2E2A';
const HEX = /^#[0-9a-f]{6}$/i;
let seq = 0;

const color = (value, fallback) => (HEX.test(value ?? '') ? value : fallback);

function shade(hex, amount) {
  const n = parseInt(hex.slice(1), 16);
  const target = amount < 0 ? 0 : 255;
  const p = Math.abs(amount);
  const mix = (c) => Math.round((target - c) * p + c);
  const rgb = (mix(n >> 16) << 16) | (mix((n >> 8) & 255) << 8) | mix(n & 255);
  return `#${(rgb | (1 << 24)).toString(16).slice(1)}`;
}

// 左右対称のパーツは左側だけ描いて反転コピーする
const mirror = (svg) => `${svg}<g transform="translate(240 0) scale(-1 1)">${svg}</g>`;

// 腕の角度 [左, 右]。0 で真下
const POSES = {
  normal: [16, -16],
  happy: [16, -140],
  angry: [135, -135],
  troubled: [16, -155],
  surprised: [62, -62],
  exasperated: [4, -4],
};
const TILT = { troubled: -4, exasperated: 4 };

const EX = 95; // 左目の中心
const EY = 118;
const BY = 100; // 眉の高さ

function brow(emotion, stroke) {
  const d = {
    normal: `M83 ${BY + 1} Q95 ${BY - 5} 106 ${BY - 1}`,
    happy: `M83 ${BY - 2} Q95 ${BY - 9} 106 ${BY - 4}`,
    angry: `M82 ${BY - 6} L107 ${BY + 5}`,
    troubled: `M83 ${BY + 2} Q96 ${BY} 106 ${BY - 7}`,
    surprised: `M83 ${BY - 7} Q95 ${BY - 15} 106 ${BY - 9}`,
    exasperated: `M84 ${BY + 4} L106 ${BY + 4}`,
  }[emotion];
  const width = emotion === 'angry' ? 5.5 : 4.2;
  return `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round"/>`;
}

function eye(emotion) {
  switch (emotion) {
    case 'happy':
      return `<path d="M${EX - 8} ${EY + 2} Q${EX} ${EY - 7} ${EX + 8} ${EY + 2}" fill="none" stroke="${INK}" stroke-width="3.4" stroke-linecap="round"/>`;
    case 'angry':
      return `<path d="M${EX - 8} ${EY - 4} L${EX + 8} ${EY + 1} L${EX + 7} ${EY + 5} Q${EX} ${EY + 8} ${EX - 7} ${EY + 4} Z" fill="#fff" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/><circle cx="${EX}" cy="${EY + 3}" r="2.6" fill="${INK}"/>`;
    case 'troubled':
      return `<circle cx="${EX}" cy="${EY + 1}" r="4" fill="${INK}"/><circle cx="${EX + 1.4}" cy="${EY - 0.6}" r="1.2" fill="#fff"/>`;
    case 'surprised':
      return `<circle cx="${EX}" cy="${EY}" r="7.5" fill="#fff" stroke="${INK}" stroke-width="2.2"/><circle cx="${EX}" cy="${EY}" r="3.4" fill="${INK}"/>`;
    case 'exasperated':
      return `<path d="M${EX - 8} ${EY - 1} L${EX + 8} ${EY - 1}" stroke="${INK}" stroke-width="2.6" stroke-linecap="round"/><path d="M${EX - 6} ${EY - 1} Q${EX} ${EY + 6} ${EX + 6} ${EY - 1} Z" fill="${INK}"/>`;
    default:
      return `<ellipse cx="${EX}" cy="${EY}" rx="4.6" ry="5.6" fill="${INK}"/><circle cx="${EX + 1.6}" cy="${EY - 2}" r="1.5" fill="#fff"/>`;
  }
}

function mouth(emotion, y) {
  switch (emotion) {
    case 'happy':
      return `<path d="M105 ${y - 4} Q120 ${y + 20} 135 ${y - 4} Q120 ${y} 105 ${y - 4} Z" fill="#B44C4C" stroke="${LINE}" stroke-width="2.2" stroke-linejoin="round"/><path d="M112 ${y + 5} Q120 ${y + 1} 128 ${y + 5} Q120 ${y + 10} 112 ${y + 5} Z" fill="#EE8F8A"/>`;
    case 'angry':
      return `<path d="M103 ${y + 6} Q120 ${y - 10} 137 ${y + 6} Q120 ${y + 18} 103 ${y + 6} Z" fill="#8E2F2F" stroke="${LINE}" stroke-width="2.2" stroke-linejoin="round"/><path d="M108 ${y + 2} Q120 ${y - 3} 132 ${y + 2}" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/>`;
    case 'troubled':
      return `<path d="M107 ${y + 2} q3.25 -4 6.5 0 t6.5 0 t6.5 0 t6.5 0" fill="none" stroke="${LINE}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>`;
    case 'surprised':
      return `<ellipse cx="120" cy="${y + 3}" rx="6.5" ry="8.5" fill="#8E2F2F" stroke="${LINE}" stroke-width="2.2"/>`;
    case 'exasperated':
      return `<path d="M110 ${y + 3} L131 ${y + 1}" stroke="${LINE}" stroke-width="2.8" stroke-linecap="round"/>`;
    default:
      return `<path d="M109 ${y} Q120 ${y + 8} 131 ${y}" fill="none" stroke="${LINE}" stroke-width="2.8" stroke-linecap="round"/>`;
  }
}

function hair(style, fill) {
  const edge = shade(fill, -0.28);
  const side = `<path d="M47 96 C44 110 46 126 52 140 C58 134 62 120 62 102 C60 92 52 89 47 96 Z" fill="${fill}" stroke="${edge}" stroke-width="1.6"/>`;
  switch (style) {
    case 'combover':
      return (
        mirror(side) +
        ['M60 70 Q120 38 176 66', 'M56 84 Q120 50 184 82', 'M54 98 Q120 64 186 96']
          .map((d) => `<path d="${d}" fill="none" stroke="${fill}" stroke-width="3.4" stroke-linecap="round"/>`)
          .join('')
      );
    case 'slick':
      return (
        `<path d="M44.5 100 A76 70 0 0 1 195.5 100 Q190 78 166 70 Q120 56 74 70 Q50 78 44.5 100 Z" fill="${fill}" stroke="${edge}" stroke-width="1.8"/>` +
        ['M70 62 Q120 40 170 62', 'M84 51 Q120 37 156 51']
          .map((d) => `<path d="${d}" fill="none" stroke="${shade(fill, 0.3)}" stroke-width="2" stroke-linecap="round" opacity=".8"/>`)
          .join('') +
        mirror(`<path d="M46 100 L58 100 L57 118 L49 116 Z" fill="${fill}"/>`)
      );
    case 'full':
      return `<path d="M44.5 100 A76 70 0 0 1 195.5 100 Q188 90 180 95 Q172 82 160 87 Q150 74 136 81 Q124 70 110 79 Q96 70 86 82 Q72 80 64 91 Q54 89 44.5 100 Z" fill="${fill}" stroke="${edge}" stroke-width="1.8"/>`;
    default:
      return mirror(side);
  }
}

function glasses(style) {
  if (style === 'round') {
    const c = '#7A5A44';
    return (
      mirror(
        `<circle cx="95" cy="118" r="16.5" fill="#fff" fill-opacity=".16" stroke="${c}" stroke-width="2.6"/><path d="M78.5 116 L60 112" stroke="${c}" stroke-width="2.4" stroke-linecap="round"/>`,
      ) + `<path d="M111.5 116 Q120 111 128.5 116" fill="none" stroke="${c}" stroke-width="2.4" stroke-linecap="round"/>`
    );
  }
  if (style === 'square') {
    const c = '#2F2D33';
    return (
      mirror(
        `<rect x="78" y="106" width="34" height="25" rx="7" fill="#fff" fill-opacity=".14" stroke="${c}" stroke-width="3.2"/><path d="M78 113 L60 110" stroke="${c}" stroke-width="2.6" stroke-linecap="round"/>`,
      ) + `<path d="M112 115 L128 115" stroke="${c}" stroke-width="2.8" stroke-linecap="round"/>`
    );
  }
  return '';
}

const vein = (x, y, s = 1) =>
  `<g transform="translate(${x} ${y}) scale(${s})" fill="none" stroke="#D2443C" stroke-width="3" stroke-linecap="round"><path d="M-9 -3 Q-3 -3 -3 -9"/><path d="M3 -9 Q3 -3 9 -3"/><path d="M9 3 Q3 3 3 9"/><path d="M-3 9 Q-3 3 -9 3"/></g>`;

const steam = (x, y) =>
  `<path transform="translate(${x} ${y})" d="M0 0 q-8 -10 2 -16 q4 -10 14 -6 q10 -4 12 6 q8 6 0 13 q-2 8 -12 6 q-8 6 -16 -3 z" fill="#F4F1EE" stroke="#A9A39D" stroke-width="2"/>`;

const escapeAttr = (text) => String(text).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);

export function ojisanSvg(params = {}, { emotion = 'normal', crop = 'full', angerLevel = 1, texture = true, label = '' } = {}) {
  const id = `oj${++seq}`;
  const e = POSES[emotion] ? emotion : 'normal';
  const skin = color(params.skin, '#F5D3B8');
  const hairFill = color(params.hairColor, '#6E6660');
  const browFill = color(params.brow, shade(hairFill, -0.25));
  const suit = color(params.suit, '#4B5E7A');
  const tie = color(params.tie, '#C0504D');
  const pants = shade(suit, -0.2);
  const style = ['side', 'combover', 'slick', 'full'].includes(params.hair) ? params.hair : 'side';
  const bald = style === 'side' || style === 'combover';
  const hasMustache = params.mustache === 'chevron';
  const mouthY = hasMustache ? 159 : 154;
  const [leftArm, rightArm] = POSES[e];
  const tilt = TILT[e] ?? 0;
  const level = Math.min(3, Math.max(1, angerLevel || 1));
  const blush = { happy: 0.55, angry: 0.6, surprised: 0.35, troubled: 0.3, exasperated: 0.2 }[e] ?? 0.38;
  const viewBox = crop === 'face' ? '22 22 196 196' : '0 0 240 300';

  const arm = (x, angle) =>
    `<g transform="translate(${x} 182) rotate(${angle})"><rect x="-10" y="-4" width="20" height="50" rx="10" fill="url(#${id}-suit)" stroke="${LINE}" stroke-width="2.4"/><circle cx="0" cy="50" r="10" fill="${skin}" stroke="${LINE}" stroke-width="2.4"/></g>`;

  const defs = `<defs>
    <radialGradient id="${id}-skin" cx="42%" cy="34%" r="75%">
      <stop offset="0" stop-color="${shade(skin, 0.38)}"/><stop offset=".65" stop-color="${skin}"/><stop offset="1" stop-color="${shade(skin, -0.08)}"/>
    </radialGradient>
    <linearGradient id="${id}-suit" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${shade(suit, 0.14)}"/><stop offset="1" stop-color="${shade(suit, -0.1)}"/>
    </linearGradient>
    <radialGradient id="${id}-anger" cx="50%" cy="32%" r="62%">
      <stop offset="0" stop-color="#E0483C" stop-opacity="${0.2 + 0.13 * level}"/><stop offset="1" stop-color="#E0483C" stop-opacity="0"/>
    </radialGradient>
    ${
      texture
        ? `<filter id="${id}-wc" x="-5%" y="-5%" width="110%" height="110%" color-interpolation-filters="sRGB">
      <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="${seq % 9}" result="warp"/>
      <feDisplacementMap in="SourceGraphic" in2="warp" scale="2.6" xChannelSelector="R" yChannelSelector="G" result="shape"/>
      <feTurbulence type="fractalNoise" baseFrequency="1.1" numOctaves="2" seed="${(seq % 9) + 3}" result="grain"/>
      <feColorMatrix in="grain" type="matrix" values="0 0 0 0 0.36  0 0 0 0 0.26  0 0 0 0 0.18  0.36 0 0 0 -0.15" result="speck"/>
      <feComposite in="speck" in2="shape" operator="in" result="speckIn"/>
      <feMerge><feMergeNode in="shape"/><feMergeNode in="speckIn"/></feMerge>
    </filter>`
        : ''
    }
  </defs>`;

  const body = `
    <ellipse cx="120" cy="289" rx="56" ry="7" fill="#3A2A20" opacity=".08"/>
    <rect x="94" y="238" width="22" height="42" rx="8" fill="${pants}" stroke="${LINE}" stroke-width="2.4"/>
    <rect x="124" y="238" width="22" height="42" rx="8" fill="${pants}" stroke="${LINE}" stroke-width="2.4"/>
    <ellipse cx="103" cy="282" rx="15" ry="7" fill="#3B3330" stroke="${LINE}" stroke-width="2.2"/>
    <ellipse cx="137" cy="282" rx="15" ry="7" fill="#3B3330" stroke="${LINE}" stroke-width="2.2"/>
    <path d="M72 200 Q72 174 98 170 L142 170 Q168 174 168 200 L164 250 Q120 258 76 250 Z" fill="url(#${id}-suit)" stroke="${LINE}" stroke-width="2.6" stroke-linejoin="round"/>
    <path d="M104 170 L120 206 L136 170 Z" fill="#FFFDF8" stroke="${LINE}" stroke-width="2" stroke-linejoin="round"/>
    <path d="M115.5 174 L124.5 174 L122.5 181 L127 200 L120 210 L113 200 L117.5 181 Z" fill="${tie}" stroke="${LINE}" stroke-width="1.8" stroke-linejoin="round"/>
    <path d="M104 170 L113 208 M136 170 L127 208" fill="none" stroke="${LINE}" stroke-width="2" stroke-linecap="round"/>
    <circle cx="120" cy="226" r="2.6" fill="${LINE}" opacity=".7"/><circle cx="120" cy="240" r="2.6" fill="${LINE}" opacity=".7"/>
    ${arm(76, leftArm)}${arm(164, rightArm)}`;

  const extras = [];
  if (e === 'angry') {
    extras.push(vein(162, 70));
    if (level >= 2) extras.push(vein(80, 74, 0.8));
    if (level >= 3) extras.push(steam(16, 70), `<g transform="translate(240 0) scale(-1 1)">${steam(16, 70)}</g>`);
  }
  if (e === 'troubled') {
    extras.push(`<path d="M188 72 C182 83 181 89 188 91 C195 89 194 83 188 72 Z" fill="#A8D4F0" stroke="#5F9CC6" stroke-width="1.8"/>`);
  }
  if (e === 'exasperated') {
    extras.push(
      `<path transform="translate(146 ${mouthY})" d="M0 0 q3 -6 9 -4 q5 -5 10 1 q5 2 2 7 q-2 5 -9 3 q-5 4 -10 -1 q-5 -1 -2 -6z" fill="#EEF2F6" stroke="#9AAEC0" stroke-width="1.6"/>`,
    );
  }

  const head = `
    <g transform="rotate(${tilt} 120 160)">
      ${mirror(`<ellipse cx="46" cy="122" rx="12" ry="15" fill="url(#${id}-skin)" stroke="${LINE}" stroke-width="2.4"/><path d="M44 116 Q40 122 45 128" fill="none" stroke="${LINE}" stroke-width="1.6" opacity=".6"/>`)}
      <ellipse cx="120" cy="108" rx="76" ry="70" fill="url(#${id}-skin)" stroke="${LINE}" stroke-width="2.6"/>
      ${e === 'angry' ? `<ellipse cx="120" cy="98" rx="72" ry="60" fill="url(#${id}-anger)"/>` : ''}
      ${hair(style, hairFill)}
      ${style === 'side' ? `<path d="M101 66 Q120 61 139 66 M105 75 Q120 71 135 75" fill="none" stroke="${LINE}" stroke-width="1.8" stroke-linecap="round" opacity=".3"/>` : ''}
      ${bald ? '<ellipse cx="90" cy="60" rx="16" ry="8" fill="#fff" opacity=".55" transform="rotate(-28 90 60)"/><ellipse cx="112" cy="50" rx="4" ry="3" fill="#fff" opacity=".6"/>' : ''}
      ${mirror(`<ellipse cx="74" cy="140" rx="12" ry="7.5" fill="${e === 'angry' ? '#E8574A' : '#F39B8F'}" opacity="${blush}"/>`)}
      ${mirror(brow(e, browFill))}
      ${mirror(eye(e))}
      <ellipse cx="120" cy="130" rx="6.5" ry="5" fill="${shade(skin, -0.07)}"/>
      <path d="M114 133 Q120 138 126 133" fill="none" stroke="${LINE}" stroke-width="2.2" stroke-linecap="round" opacity=".6"/>
      ${mouth(e, mouthY)}
      ${hasMustache ? `<path d="M120 141 C112 137 101 138 94 146 C99 151 111 151 120 146 C129 151 141 151 146 146 C139 138 128 137 120 141 Z" fill="${hairFill}" stroke="${shade(hairFill, -0.3)}" stroke-width="1.6" stroke-linejoin="round"/>` : ''}
      ${glasses(params.glasses)}
      ${extras.join('')}
    </g>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" role="img" aria-label="${escapeAttr(label)}">${defs}<g${texture ? ` filter="url(#${id}-wc)"` : ''}>${body}${head}</g></svg>`;
}
