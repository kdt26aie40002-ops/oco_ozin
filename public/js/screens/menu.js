import { h, icon, themeStyle } from '../dom.js';
import { createFigure } from '../components/figure.js';
import { aiProblem, alertBox } from '../components/messages.js';
import { confirmDialog, infoDialog } from '../components/modal.js';

// メニュー画面（下のナビの「メニュー」）：上司の変更・あそびかた・学習の記録のリセット・AI の状態

const OKO_STAGES = [
  { key: 'normal', label: 'ふつう' },
  { key: 'angry', level: 1, label: 'おこ' },
  { key: 'angry', level: 2, label: '激おこ' },
  { key: 'angry', level: 3, label: '大噴火' },
];

// 画像のある上司の、怒りの段階を並べた図（あそびかたで使う）
function okoStrip(character) {
  const images = character.visual?.images ?? {};
  const imageOf = (stage) => (stage.level ? images[stage.key]?.[stage.level - 1] : images[stage.key]);
  return h(
    'figure',
    { class: 'oko-strip' },
    h(
      'div',
      { class: 'oko-strip__row' },
      OKO_STAGES.map((stage, i) =>
        h(
          'div',
          { class: `oko-strip__item oko-strip__item--${i}` },
          h('div', { class: 'oko-strip__img' }, h('img', { src: imageOf(stage), alt: `${character.surname}${character.rank}（${stage.label}）` })),
          h('span', { class: 'oko-strip__label' }, stage.label),
        ),
      ),
    ),
    h('figcaption', null, `返事をまちがえるたびに、${character.surname}${character.rank}の怒りがヒートアップ…！？`),
  );
}

function feature(iconName, title, text) {
  return h(
    'li',
    { class: 'feature' },
    h('span', { class: 'feature__icon' }, icon(iconName)),
    h('div', null, h('div', { class: 'feature__title' }, title), h('p', { class: 'feature__text' }, text)),
  );
}

function setting({ lead, label, value, onClick, className = '' }) {
  return h(
    'button',
    { class: `setting ${className}`, type: 'button', onClick },
    h('span', { class: 'setting__lead' }, lead),
    h('span', { class: 'setting__label' }, label),
    value ? h('span', { class: 'setting__value' }, value) : null,
    icon('chevron', 'icon icon--sm setting__chevron'),
  );
}

export function MenuScreen(root, ctx) {
  const character = ctx.currentCharacter();
  if (!character) {
    ctx.go('home', {}, { replace: true });
    return {};
  }

  let destroyed = false;
  const face = createFigure(character, { crop: 'face', texture: false, fx: false }).el;
  const notice = h('div', { class: 'page-notice' });
  const resetDone = h('span', { class: 'setting__done', hidden: true }, icon('check', 'icon icon--sm'), '完了');
  const aiStatus = h('span', { class: 'status' }, h('span', { class: 'status__dot' }), h('span', null, '確認しています…'));

  const el = h(
    'main',
    { class: 'screen menu', style: themeStyle(character) },
    h(
      'div',
      { class: 'container' },
      h('header', { class: 'page-head' }, h('h1', null, 'メニュー')),
      notice,
      h(
        'section',
        { class: 'menu-section', 'aria-labelledby': 'menu-settings' },
        h('div', { class: 'menu-section__head' }, h('h2', { id: 'menu-settings' }, '設定')),
        h(
          'div',
          { class: 'settings' },
          setting({ lead: face, label: '上司を変更', value: character.name, onClick: () => ctx.go('select'), className: 'setting--boss' }),
          setting({ lead: icon('book'), label: 'あそびかた', onClick: showHelp }),
          setting({ lead: icon('trash'), label: '学習の記録をリセット', value: resetDone, onClick: resetRecords, className: 'setting--danger' }),
          h(
            'div',
            { class: 'setting setting--static' },
            h('span', { class: 'setting__lead' }, icon('chip')),
            h('span', { class: 'setting__label' }, 'AIの状態'),
            aiStatus,
          ),
        ),
      ),
      h('p', { class: 'fineprint' }, 'デモ版です。会話は、アプリを起動したPCのAI（Ollama）で処理されます。'),
    ),
  );
  root.append(el);

  loadHealth();

  return {
    destroy() {
      destroyed = true;
    },
  };

  function showHelp() {
    const count = ctx.state.health?.scenariosPerSession ?? 3;
    const oko = ctx.state.characters.find((c) => c.visual?.type === 'image');
    infoDialog({
      title: 'あそびかた',
      content: [
        h(
          'ul',
          { class: 'features' },
          feature('mail', '業務連絡が届く', `下の「メール」を開くと、上司から業務連絡が${count}件届きます。`),
          feature('pen', '自分の言葉で返信', '選択肢はありません。社会人として正しいと思う返事を、自由な文章で送ろう。'),
          feature('check', 'その場で評価と解説', 'AIが返信をチェック。良かった点・直すポイント・お手本がすぐ分かります。'),
          feature('users', '上司はいつでも変更OK', '「メニュー」の「上司を変更」から選び直せます。'),
        ),
        oko ? okoStrip(oko) : null,
      ],
    });
  }

  async function resetRecords() {
    const ok = await confirmDialog({
      title: '学習の記録をリセットしますか？',
      message: 'これまでの評価を消して、業務連絡を最初の教材から受け取り直します。',
      confirmLabel: 'リセット',
      cancelLabel: 'やめる',
    });
    if (!ok || destroyed) return;
    ctx.storage.resetProgress();
    resetDone.hidden = false;
  }

  // ---------- AI の状態 ----------

  async function loadHealth(force = false) {
    setStatus('', '確認しています…');
    let health;
    try {
      health = await ctx.checkHealth({ force });
    } catch (err) {
      if (!destroyed) showProblem(err.message);
      return;
    }
    if (destroyed) return;
    const problem = aiProblem(health);
    if (problem) {
      showProblem(problem);
      return;
    }
    notice.replaceChildren();
    setStatus('ok', `準備OK（${health.model}）`);
  }

  function showProblem(message) {
    setStatus('ng', '接続できません');
    notice.replaceChildren(alertBox({ message, actionLabel: '再確認', onAction: () => loadHealth(true) }));
  }

  function setStatus(kind, text) {
    aiStatus.className = `status${kind ? ` status--${kind}` : ''}`;
    aiStatus.lastChild.textContent = text;
  }
}
