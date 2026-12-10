import { h, icon, gradeBadge, themeStyle } from '../dom.js';
import { createFigure } from '../components/figure.js';
import { alertBox } from '../components/messages.js';

// 学習結果（メッセージ画面で3件の業務連絡を終えたあと）。終わったらホームに戻る

function section(title, ...children) {
  return h('section', { class: 'card result-section' }, h('h2', { class: 'result-section__title' }, title), ...children);
}

function points(items, kind, emptyText) {
  if (!items?.length) return h('p', { class: 'empty' }, emptyText);
  return h(
    'ul',
    { class: `points points--${kind} points--large` },
    items.map((text) => h('li', null, icon(kind === 'good' ? 'check' : 'bulb', 'icon icon--sm'), h('span', null, text))),
  );
}

export function ResultScreen(root, ctx, params) {
  let destroyed = false;
  const sessionId = params.sessionId ?? ctx.storage.getSessionId();
  if (!sessionId) {
    ctx.home();
    return {};
  }

  // このセッションを終わりにしてホームへ（ホームには新しい業務連絡が届く）
  const backToHome = () => {
    if (ctx.storage.getSessionId() === sessionId) ctx.storage.setSessionId(null);
    ctx.home();
  };

  load();

  async function load() {
    root.replaceChildren(
      h(
        'main',
        { class: 'screen center' },
        h('div', { class: 'loading' }, h('div', { class: 'spinner', 'aria-hidden': 'true' }), h('p', { role: 'status' }, '今日の学習をふりかえっています…')),
      ),
    );
    try {
      const result = await ctx.api.getResult(sessionId);
      if (!destroyed) render(result);
    } catch (err) {
      if (destroyed) return;
      root.replaceChildren(
        h(
          'main',
          { class: 'screen center' },
          h(
            'div',
            { class: 'container container--narrow' },
            alertBox({ message: err.message, actionLabel: 'もう一度読み込む', onAction: load }),
            h('button', { class: 'btn btn--ghost btn--block', type: 'button', onClick: () => ctx.home() }, 'ホームに戻る'),
          ),
        ),
      );
    }
  }

  function render(result) {
    const character = result.character;
    const figure = createFigure(character, { crop: 'full', emotion: result.comment.emotion });
    for (const item of result.items) ctx.storage.addRecord(item.scenarioId, item.grade);

    root.replaceChildren(
      h(
        'main',
        { class: 'screen result', style: themeStyle(character) },
        h(
          'div',
          { class: 'container' },
          h('header', { class: 'page-head' }, h('p', { class: 'eyebrow' }, '本日の業務、おつかれさまでした'), h('h1', null, '学習結果')),
          h(
            'section',
            { class: 'card result-hero' },
            h('div', { class: 'result-hero__figure' }, figure.el),
            h(
              'div',
              { class: 'result-hero__overall' },
              h('span', { class: 'result-hero__label' }, '総合評価'),
              gradeBadge(result.overall.grade, result.overall.label),
              h('span', { class: 'result-hero__name' }, `${character.title} ${character.name}`),
            ),
            h(
              'div',
              { class: 'speech' },
              h('div', { class: 'speech__name' }, `${character.surname}${character.rank}からのコメント`),
              h('p', { class: 'speech__text' }, result.comment.text),
            ),
          ),
          section(
            '今回の学習内容',
            h(
              'ul',
              { class: 'learned' },
              result.items.map((item) =>
                h(
                  'li',
                  { class: 'learned__item' },
                  h(
                    'div',
                    { class: 'learned__head' },
                    gradeBadge(item.grade, item.label),
                    h('span', { class: 'learned__title' }, item.title),
                    h('span', { class: 'chip' }, item.category),
                  ),
                  h('p', { class: 'learned__goal' }, item.goal),
                  h(
                    'details',
                    { class: 'learned__detail' },
                    h('summary', null, 'あなたの返信とお手本をくらべる'),
                    h(
                      'dl',
                      null,
                      h('dt', null, 'あなた'),
                      h('dd', null, item.userText),
                      h('dt', null, 'お手本'),
                      h('dd', null, item.modelAnswer),
                    ),
                  ),
                ),
              ),
            ),
          ),
          section('理解できたポイント', points(result.understood, 'good', 'まだ見つかっていません。次は教材のポイントを意識してみよう。')),
          section('改善すべきポイント', points(result.improve, 'improve', '改善点は見つかりませんでした。この調子！')),
          h(
            'div',
            { class: 'actions' },
            h('button', { class: 'btn btn--accent btn--lg btn--block', type: 'button', onClick: backToHome }, icon('home'), 'ホームに戻る'),
          ),
        ),
      ),
    );
    window.scrollTo(0, 0);
  }

  return {
    destroy() {
      destroyed = true;
    },
  };
}
