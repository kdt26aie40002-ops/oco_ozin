import test from 'node:test';
import assert from 'node:assert/strict';
import { characters, scenarios, getCharacter, getScenario, resolveScenario } from '../server/data.js';
import {
  angerLevel,
  gradeReply,
  isUsableMessage,
  overallGrade,
  pickEmotion,
  pickScenarios,
  presetJudgments,
} from '../server/learning.js';

const oni = getCharacter('onigawara');
const scenario = (id) => resolveScenario(getScenario(id), oni);

test('データファイルが読み込める', () => {
  assert.ok(characters.length >= 3);
  assert.ok(scenarios.length >= 9);
  for (const s of scenarios) assert.ok(s.checkpoints.length > 0, s.id);
});

test('教材のテンプレートがキャラクター名で埋まる', () => {
  const phone = scenario('phone');
  assert.match(phone.modelAnswer, /あいにく鬼瓦は外出/);
  assert.ok(!JSON.stringify(phone).includes('{{'));
});

test('チェック項目の結果から評価を決める', () => {
  const s = scenario('naruhaya');
  assert.equal(gradeReply(s, { polite_accept: true, confirm_deadline: true }, { casual: false }).grade, 'excellent');
  assert.equal(gradeReply(s, { polite_accept: true, confirm_deadline: false }, { casual: false }).grade, 'good');
  assert.equal(gradeReply(s, { polite_accept: false, confirm_deadline: false }, { casual: false }).grade, 'needs_work');
  // NG に当てはまれば、チェックが全部できていても要復習
  const ng = gradeReply(s, { polite_accept: true, confirm_deadline: true }, { casual: true });
  assert.equal(ng.grade, 'needs_work');
  assert.equal(ng.ngHit, true);
  assert.equal(ng.improvePoints[0], s.ng[0].advice);
});

test('キーワードで判定を先に確定する', () => {
  const naruhaya = scenario('naruhaya');
  const good = presetJudgments(naruhaya, '承知しました。本日17時までに提出いたします。');
  assert.equal(good.fixed.checks.polite_accept, true);
  assert.equal(good.fixed.checks.confirm_deadline, true);
  assert.equal(good.fixed.ng.casual, undefined);

  // 全角数字や空白があっても判定できる
  assert.equal(presetJudgments(naruhaya, '承知しました。１７ 時までに').fixed.checks.confirm_deadline, true);
  assert.equal(presetJudgments(naruhaya, '了解です！').fixed.ng.casual, true);

  // 社外への電話で上司に敬称をつけたら NG、呼び方のチェックは false
  const phone = scenario('phone');
  const titled = presetJudgments(phone, '鬼瓦部長は外出されています。');
  assert.equal(titled.fixed.ng.honor_insider, true);
  assert.equal(titled.fixed.checks.no_title, false);

  // 遅刻連絡：始業時刻だけでは到着見込みにならない
  const delay = scenario('delay');
  assert.equal(presetJudgments(delay, '9時に間に合いません。申し訳ございません。').fixed.checks.eta, undefined);
  assert.equal(presetJudgments(delay, '9時20分ごろ到着の見込みです').fixed.checks.eta, true);

  // keywordsAll は全部そろったときだけ
  const report = scenario('report');
  assert.equal(presetJudgments(report, '1割の値下げのご要望です').fixed.checks.facts, undefined);
  assert.equal(presetJudgments(report, '1割の値下げで、来週金曜までに回答が必要です').fixed.checks.facts, true);
});

test('評価と食い違う表情はキャラクターに合う表情に直す', () => {
  assert.equal(pickEmotion(oni, 'excellent', 'angry'), 'happy');
  assert.equal(pickEmotion(oni, 'needs_work', 'happy'), 'angry');
  assert.equal(pickEmotion(oni, 'good', 'normal'), 'normal');
});

test('怒りの段階は NG と連続ミスで上がり、3 で止まる', () => {
  assert.equal(angerLevel(1, false), 1);
  assert.equal(angerLevel(1, true), 2);
  assert.equal(angerLevel(2, true), 3);
  assert.equal(angerLevel(5, true), 3);
});

test('未学習の教材から順に出題し、全部終わったら最初から', () => {
  const first = pickScenarios(scenarios, [], 3);
  assert.deepEqual(first.list.map((s) => s.id), ['naruhaya', 'otsukare', 'delay']);
  assert.equal(first.resetProgress, false);

  const second = pickScenarios(scenarios, ['naruhaya', 'otsukare', 'delay'], 3);
  assert.deepEqual(second.list.map((s) => s.id), ['reschedule', 'phone', 'agenda']);

  const all = pickScenarios(scenarios, scenarios.map((s) => s.id), 3);
  assert.equal(all.list.length, 3);
  assert.equal(all.resetProgress, true);
});

test('言い換えた業務連絡に必要な言葉が残っているか確かめる', () => {
  const s = scenario('naruhaya');
  assert.equal(isUsableMessage('おい新人！資料をなるはやで頼むぞ！', s), true);
  assert.equal(isUsableMessage('おい新人！資料を急いで頼むぞ！', s), false);
  assert.equal(isUsableMessage('', s), false);
});

test('全体の評価', () => {
  assert.equal(overallGrade([{ grade: 'excellent' }, { grade: 'excellent' }, { grade: 'good' }]), 'excellent');
  assert.equal(overallGrade([{ grade: 'needs_work' }, { grade: 'excellent' }, { grade: 'good' }]), 'good');
  assert.equal(overallGrade([{ grade: 'needs_work' }, { grade: 'needs_work' }, { grade: 'good' }]), 'needs_work');
});
