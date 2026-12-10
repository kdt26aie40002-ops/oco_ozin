// AI の出力を画面に出す前に整えるための小さな関数たち

// 日本語では使わない簡体字。これが混ざっていたら中国語の文が出たとみなす
const SIMPLIFIED = new Set(
  [
    '们这说吗么呢吧啊哪谁请让给从对时问题谢东车开关门见观现发话认识应该经过进运书长马鸟鱼风飞个为还处务动实别预约资计议设确备报联络电网业产头买卖读习级场员钱银简单样种难举选边达迟错误谈论记讲订',
    '复杂乐气汉语词译试远连适变间闻页顾领张专两严丰临义乡亲亿仅仓仪众优伟传伤伪侧债倾偿儿兴养兽册军农决况冻净凉减击则刚创剂剧劝办劳势华协卫厅历压响启',
  ]
    .join('')
    .split(''),
);

export function hasSimplifiedChinese(text) {
  for (const ch of text ?? '') if (SIMPLIFIED.has(ch)) return true;
  return false;
}

// 乱暴すぎる言い方（指示しても 9B クラスのモデルではときどき出る）
const ROUGH = /じゃね[ーぇえ]|ね[ーぇえ][よぞ]|ねえ[なだ]|やがっ|お前|おまえ|バカヤロ|忘れろ/;

export function hasRoughWords(text) {
  return ROUGH.test(text ?? '');
}

// 小文字の英単語（「forgot」など）が混ざっていないか。ASAP などの大文字の略語と、
// ユーザーの返信に出てきた単語（引用）は許す
export function hasStrayEnglish(text, allowedSource = '') {
  const allowed = String(allowedSource).toLowerCase();
  return (String(text).match(/[a-z]{3,}/g) ?? []).some((word) => !allowed.includes(word));
}

// JSON の断片（{ } や "項目名": ）が文章に混ざっていないか
export function looksBroken(text) {
  return /[{}]|"\s*[:,]\s*"|"(?:message|character_message|explanation|emotion|checks|ng)"\s*:/.test(text ?? '');
}

// ```json ... ``` で囲まれていたり、前後に余計な文字があっても読めるようにする
export function parseJsonLoose(text) {
  if (typeof text !== 'string' || !text.trim()) throw new Error('応答が空です');
  const body = text
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```\s*$/, '');
  try {
    return JSON.parse(body);
  } catch {
    const start = body.indexOf('{');
    const end = body.lastIndexOf('}');
    if (start === -1 || end <= start) throw new Error('JSON が見つかりません');
    return JSON.parse(body.slice(start, end + 1));
  }
}

const QUOTE_PAIRS = [
  ['「', '」'],
  ['『', '』'],
  ['"', '"'],
  ['“', '”'],
];

// 全体が「」などで囲まれていたら外す（「A」と「B」のような文は外さない）
function unwrapQuotes(text) {
  for (const [open, close] of QUOTE_PAIRS) {
    if (text.length > 2 && text.startsWith(open) && text.indexOf(close, 1) === text.length - 1) {
      return text.slice(1, -1).trim();
    }
  }
  return text;
}

// 長すぎる文章を、なるべく文の切れ目で短くする
export function clampText(text, max) {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const end = Math.max(...['。', '！', '？', '!', '?', '♪', '…'].map((p) => cut.lastIndexOf(p)));
  return end >= max * 0.4 ? cut.slice(0, end + 1) : `${cut}…`;
}

export function cleanText(value, { max = 0, speakers = [] } = {}) {
  if (typeof value !== 'string') return '';
  let text = value.replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  text = unwrapQuotes(text);
  // 「鬼瓦：」のような話者名の書き出しを外す
  for (const name of speakers) {
    for (const sep of ['：', ':']) {
      if (name && text.startsWith(name + sep)) text = unwrapQuotes(text.slice(name.length + 1).trim());
    }
  }
  return max ? clampText(text, max) : text;
}
