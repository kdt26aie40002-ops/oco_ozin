import { h, icon, themeStyle } from '../dom.js';
import { createFigure } from '../components/figure.js';
import { alertBox } from '../components/messages.js';
import { confirmDialog } from '../components/modal.js';

// 上司選び。はじめて開いたときに選び、そのあとは下のナビの「メニュー」から変更する

function strictness(level = 1) {
  return h(
    'div',
    { class: 'strictness', 'aria-label': `きびしさ ${level} / 3` },
    h('span', { class: 'strictness__label' }, 'きびしさ'),
    h(
      'span',
      { class: 'strictness__meter', 'aria-hidden': 'true' },
      [1, 2, 3].map((n) => icon('flame', `icon icon--sm strictness__flame${n <= level ? ' is-on' : ''}`)),
    ),
  );
}

export function SelectScreen(root, ctx) {
  let destroyed = false;
  const current = ctx.currentCharacter();
  const firstTime = !current;
  const list = h('div', { class: 'char-list' });

  const welcomeLead = h('p', { class: 'welcome__lead' });
  const setWelcome = (company) => {
    welcomeLead.textContent = `あなたは今日から${company ? `「${company}」の` : ''}新入社員。まずは、教育係になる上司を選んでください。上司はあとから「メニュー」の「上司を変更」で変更できます。`;
  };

  const head = firstTime
    ? h(
        'header',
        { class: 'welcome' },
        h('p', { class: 'eyebrow' }, 'AI上司と学ぶ、社会人のキホン'),
        h('h1', { class: 'logo' }, h('span', { class: 'logo__oko' }, 'おこ'), 'おじん'),
        h('p', { class: 'welcome__title' }, 'ようこそ！あなたの上司を選んでください'),
        welcomeLead,
      )
    : [
        h(
          'div',
          { class: 'topbar' },
          h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'メニューに戻る', onClick: () => ctx.back() }, icon('back')),
        ),
        h(
          'header',
          { class: 'page-head' },
          h('p', { class: 'eyebrow' }, '設定'),
          h('h1', null, '上司を変更'),
          h('p', { class: 'page-head__lead' }, '選んだ上司から業務連絡が届きます。性格も口ぐせも、怒り方もそれぞれ。'),
        ),
      ];

  root.append(h('main', { class: 'screen select' }, h('div', { class: 'container' }, head, list)));
  render();

  if (firstTime) {
    setWelcome(ctx.state.health?.company);
    ctx
      .checkHealth()
      .then((health) => !destroyed && setWelcome(health.company))
      .catch(() => {});
  }
  const sessionInProgress = firstTime ? Promise.resolve(false) : checkSession();

  return {
    destroy() {
      destroyed = true;
    },
  };

  // 途中のメッセージがあるか（あれば、上司を変える前に確認する）
  async function checkSession() {
    const sessionId = ctx.storage.getSessionId();
    if (!sessionId) return false;
    try {
      return !(await ctx.api.getSession(sessionId)).finished;
    } catch {
      return false;
    }
  }

  function render() {
    const characters = ctx.state.characters;
    if (!characters.length) {
      list.replaceChildren(
        alertBox({
          message: ctx.state.charactersError?.message ?? 'キャラクターを読み込めませんでした。',
          actionLabel: '再読み込み',
          onAction: async () => {
            await ctx.loadCharacters();
            if (!destroyed) render();
          },
        }),
      );
      return;
    }
    list.replaceChildren(...characters.map(card));
  }

  async function choose(character) {
    if (firstTime) {
      ctx.storage.setCharacterId(character.id);
      ctx.go('home', {}, { replace: true });
      return;
    }
    if (await sessionInProgress) {
      const ok = await confirmDialog({
        title: `${character.surname}${character.rank}に変更しますか？`,
        message: `${current.surname}${current.rank}との途中のメッセージは終了します。`,
        confirmLabel: '変更する',
        cancelLabel: 'やめる',
      });
      if (!ok || destroyed) return;
    }
    ctx.storage.setSessionId(null);
    ctx.storage.setCharacterId(character.id);
    ctx.back();
  }

  function card(character) {
    const isCurrent = character.id === current?.id;
    return h(
      'article',
      { class: `char-card${isCurrent ? ' is-current' : ''}`, style: themeStyle(character) },
      h('div', { class: 'char-card__figure' }, createFigure(character, { crop: 'full' }).el),
      h(
        'div',
        { class: 'char-card__body' },
        h('div', { class: 'char-card__role' }, `${character.title}・${character.age}歳`),
        h('h2', { class: 'char-card__name' }, character.name, h('span', { class: 'char-card__kana' }, character.kana)),
        h('p', { class: 'char-card__tagline' }, character.tagline),
        h('p', { class: 'char-card__desc' }, character.description),
        strictness(character.strictness),
      ),
      isCurrent
        ? h('div', { class: 'char-card__current' }, icon('check', 'icon icon--sm'), 'いまの上司です')
        : h(
            'button',
            {
              class: 'btn btn--accent btn--block char-card__button',
              type: 'button',
              onClick: () => choose(character),
              'aria-label': `${character.name}を上司にする`,
            },
            firstTime ? 'この上司にする' : 'この上司に変更',
          ),
    );
  }
}
