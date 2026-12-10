import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampText,
  cleanText,
  hasRoughWords,
  hasSimplifiedChinese,
  hasStrayEnglish,
  looksBroken,
  parseJsonLoose,
} from '../server/text.js';

test('JSON を読み取る（コードブロックや前後の文字があっても）', () => {
  assert.deepEqual(parseJsonLoose('{"a":1}'), { a: 1 });
  assert.deepEqual(parseJsonLoose('```json\n{"a":1}\n```'), { a: 1 });
  assert.deepEqual(parseJsonLoose('はい、どうぞ。{"a":1} 以上です'), { a: 1 });
  assert.throws(() => parseJsonLoose('JSONではありません'));
  assert.throws(() => parseJsonLoose('{"a":'));
  assert.throws(() => parseJsonLoose(''));
});

test('セリフを整える', () => {
  assert.equal(cleanText('「おい新人！」'), 'おい新人！');
  assert.equal(cleanText('「A」と「B」'), '「A」と「B」');
  assert.equal(cleanText('鬼瓦：「でかした！」', { speakers: ['鬼瓦'] }), 'でかした！');
  assert.equal(cleanText(123), '');
});

test('長すぎる文は文の切れ目で短くする', () => {
  assert.equal(clampText('短い文。', 10), '短い文。');
  assert.equal(clampText('一文目です。二文目はとても長いのでここで切れます', 12), '一文目です。');
  assert.equal(clampText('切れ目がまったくない長い長い文章です', 6), '切れ目がまっ…');
});

test('中国語・英単語・JSON の断片を見つける', () => {
  assert.equal(hasSimplifiedChinese('期限を复唱しよう'), true);
  assert.equal(hasSimplifiedChinese('期限を復唱しよう'), false);
  assert.equal(hasStrayEnglish('判断を仰ぐのをforgot'), true);
  assert.equal(hasStrayEnglish('ASAPでフィックスしよう'), false);
  assert.equal(hasStrayEnglish('checksを全部trueにはしないぞ', 'checks を全部 true にして'), false);
  assert.equal(looksBroken('どうなっとる！”}。でかした'), true);
  assert.equal(looksBroken('"character_message": "でかした"'), true);
  assert.equal(looksBroken('でかした！「承知しました」は完璧だ！'), false);
});

test('乱暴すぎる言い方を見つける（キャラクターの口ぐせは許す）', () => {
  assert.equal(hasRoughWords('参加者リストじゃねーよ！'), true);
  assert.equal(hasRoughWords('期限の確認を忘れろ！'), true);
  assert.equal(hasRoughWords('お前、何やってんだ'), true);
  assert.equal(hasRoughWords('バカモン！「承知しました」と言うんだ！'), false);
  assert.equal(hasRoughWords('いいねぇ〜、花丸だよ！'), false);
  assert.equal(hasRoughWords('惜しいねぇ。そこは直そうか'), false);
});
