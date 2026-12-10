import { h, icon, gradeBadge, themeStyle } from '../dom.js';
import { createFigure } from '../components/figure.js';
import { aiProblem, alertBox } from '../components/messages.js';

// ホーム画面：上司のひと言・メッセージの入口・学習の記録（設定は下のナビの「メニュー」）

export function HomeScreen(root, ctx) {
  const character = ctx.currentCharacter();
  if (!character) return loadFailed(root, ctx);

  let destroyed = false;
  let inboxView = { state: 'loading' };
  const face = () => createFigure(character, { crop: 'face', texture: false, fx: false }).el;

  const company = h('span', { class: 'home-head__company' }, ctx.state.health?.company ?? '');
  const notice = h('div', { class: 'page-notice' });
  const line = h('p', { class: 'boss__line' });
  const inbox = h('button', { class: 'inbox', type: 'button', onClick: openInbox });
  const recordsMeta = h('span', { class: 'menu-section__meta' });
  const records = h('div', { class: 'records' }, h('div', { class: 'spinner spinner--sm', 'aria-hidden': 'true' }));

  const el = h(
    'main',
    { class: 'screen home', style: themeStyle(character) },
    h(
      'div',
      { class: 'container' },
      h(
        'header',
        { class: 'home-head' },
        h('h1', { class: 'logo logo--sm' }, h('span', { class: 'logo__oko' }, 'おこ'), 'おじん'),
        company,
      ),
      notice,
      h(
        'section',
        { class: 'boss', 'aria-label': 'いまの上司' },
        h('div', { class: 'boss__speech' }, line),
        h('div', { class: 'boss__figure' }, createFigure(character, { crop: 'full' }).el),
        h('div', { class: 'boss__info' }, h('span', { class: 'boss__role' }, character.title), h('span', { class: 'boss__name' }, character.name)),
      ),
      inbox,
      h(
        'section',
        { class: 'menu-section', 'aria-labelledby': 'home-records' },
        h('div', { class: 'menu-section__head' }, h('h2', { id: 'home-records' }, '学習の記録'), recordsMeta),
        records,
      ),
    ),
  );
  root.append(el);

  renderInbox(inboxView);
  loadInbox();
  loadRecords();
  loadHealth();

  return {
    destroy() {
      destroyed = true;
    },
  };

  // ---------- メッセージの入口 ----------

  async function loadInbox() {
    const sessionId = ctx.storage.getSessionId();
    if (!sessionId) return renderInbox({ state: 'new' });
    try {
      const s = await ctx.api.getSession(sessionId);
      if (destroyed) return;
      if (s.character?.id !== character.id) {
        ctx.storage.setSessionId(null);
        return renderInbox({ state: 'new' });
      }
      if (s.finished) return renderInbox({ state: 'finished' });
      const last = [...s.timeline].reverse().find((e) => e.type === 'character');
      renderInbox({
        state: 'waiting',
        preview: s.pending ? `あなた：${s.pending}` : last?.text ?? '',
        pending: Boolean(s.pending),
        unread: s.progress.total - s.progress.done,
      });
    } catch (err) {
      if (destroyed) return;
      // サーバーの再起動などで会話が消えていたら、新しい業務連絡として扱う
      if (err.code === 'SESSION_NOT_FOUND') ctx.storage.setSessionId(null);
      renderInbox({ state: 'new' });
    }
  }

  function renderInbox(view) {
    inboxView = view;
    const count = ctx.state.health?.scenariosPerSession;
    const text = {
      loading: { status: '', preview: '読み込んでいます…', cta: 'メッセージを開く' },
      new: {
        status: '新着',
        preview: count ? `新しい業務連絡が${count}件届いています` : '新しい業務連絡が届いています',
        badge: count ?? 'NEW',
        cta: 'メッセージを開く',
      },
      waiting: { status: view.pending ? '確認中' : '返信待ち', preview: view.preview, badge: view.unread, cta: '続きを返信する' },
      finished: { status: '完了', preview: '本日の業務はここまで！学習結果を確認しよう', cta: '学習結果を見る' },
    }[view.state];

    const lineKey = view.pending ? 'reading' : view.state;
    line.textContent = character.home?.[lineKey] ?? character.home?.new ?? character.tagline;
    inbox.disabled = view.state === 'loading';
    inbox.replaceChildren(
      h(
        'span',
        { class: 'inbox__row' },
        h('span', { class: 'inbox__avatar' }, face()),
        h(
          'span',
          { class: 'inbox__body' },
          h(
            'span',
            { class: 'inbox__top' },
            h('span', { class: 'inbox__name' }, character.name),
            text.status ? h('span', { class: `inbox__status inbox__status--${view.state}` }, text.status) : null,
          ),
          h('span', { class: 'inbox__preview' }, text.preview),
        ),
        text.badge ? h('span', { class: 'badge', 'aria-label': `未読 ${text.badge}` }, String(text.badge)) : null,
      ),
      h('span', { class: 'inbox__cta' }, icon('chat'), text.cta, icon('arrow', 'icon icon--sm')),
    );
  }

  function openInbox() {
    if (inboxView.state === 'finished') ctx.go('result', { sessionId: ctx.storage.getSessionId() });
    else ctx.go('chat');
  }

  // ---------- 学習の記録 ----------

  async function loadRecords() {
    if (!ctx.state.scenarios) {
      try {
        ctx.state.scenarios = (await ctx.api.scenarios()).scenarios;
      } catch {
        if (!destroyed) records.replaceChildren(h('p', { class: 'empty' }, '学習の記録を読み込めませんでした。'));
        return;
      }
    }
    if (!destroyed) renderRecords();
  }

  function renderRecords() {
    const list = ctx.state.scenarios ?? [];
    const saved = ctx.storage.getRecords();
    const learned = list.filter((s) => saved[s.id]).length;
    recordsMeta.textContent = `学習済み ${learned} / ${list.length}`;
    records.replaceChildren(
      h(
        'div',
        {
          class: 'meter',
          role: 'progressbar',
          'aria-label': '学習済みの教材',
          'aria-valuemin': '0',
          'aria-valuemax': String(list.length),
          'aria-valuenow': String(learned),
        },
        h('i', { style: { width: `${list.length ? (learned / list.length) * 100 : 0}%` } }),
      ),
      h(
        'ul',
        { class: 'record-list' },
        list.map((s) =>
          h(
            'li',
            { class: 'record' },
            h('span', { class: 'record__body' }, h('span', { class: 'record__title' }, s.title), h('span', { class: 'record__cat' }, s.category)),
            saved[s.id] ? gradeBadge(saved[s.id].grade) : h('span', { class: 'record__todo' }, '未学習'),
          ),
        ),
      ),
    );
  }

  // ---------- AI の状態 ----------

  async function loadHealth(force = false) {
    let health;
    try {
      health = await ctx.checkHealth({ force });
    } catch (err) {
      if (!destroyed) showProblem(err.message);
      return;
    }
    if (destroyed) return;
    company.textContent = health.company ?? '';
    if (inboxView.state === 'new') renderInbox(inboxView); // 件数を表示する
    const problem = aiProblem(health);
    if (problem) showProblem(problem);
    else notice.replaceChildren();
  }

  function showProblem(message) {
    notice.replaceChildren(alertBox({ message, actionLabel: '再確認', onAction: () => loadHealth(true) }));
  }
}

// キャラクターを読み込めなかったとき（サーバーが止まっている など）
function loadFailed(root, ctx) {
  root.append(
    h(
      'main',
      { class: 'screen center' },
      h(
        'div',
        { class: 'container container--narrow' },
        alertBox({
          message: ctx.state.charactersError?.message ?? 'キャラクターを読み込めませんでした。',
          actionLabel: '再読み込み',
          onAction: async () => {
            await ctx.loadCharacters();
            ctx.go('home', {}, { replace: true });
          },
        }),
      ),
    ),
  );
  return {};
}
