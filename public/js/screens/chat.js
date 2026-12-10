import { h, icon, sleep, reducedMotion, themeStyle } from '../dom.js';
import { createFigure } from '../components/figure.js';
import { alertBox, characterMessage, evaluationCard, scenarioNote, typingMessage, userMessage } from '../components/messages.js';

// メッセージ画面（基本モードのチャット。下のナビの「メール」）。ほかの画面に移っても会話は残り、また開くと続きから表示する

const MOODS = {
  normal: 'ふつう',
  happy: 'ごきげん',
  troubled: 'こまり顔',
  surprised: 'びっくり',
  exasperated: 'あきれ顔',
};
const ANGER = ['おこ', '激おこ', '大噴火'];
const moodLabel = (emotion, level) => (emotion === 'angry' ? ANGER[Math.min(3, Math.max(1, level || 1)) - 1] : MOODS[emotion] ?? MOODS.normal);

export function ChatScreen(root, ctx) {
  const character = ctx.currentCharacter();
  if (!character) {
    ctx.go('home', {}, { replace: true });
    return {};
  }

  const maxLength = ctx.state.health?.maxInputLength ?? 200;
  const finePointer = window.matchMedia?.('(pointer: fine)').matches ?? true;
  const cleanups = [];
  let destroyed = false;
  let busy = false;
  let session = null; // { sessionId, scenarioIds, progress, finished }
  let errorEl = null;

  const headFigure = createFigure(character, { crop: 'face', texture: false });
  const mood = h('span', { class: 'mood', 'data-emotion': 'normal' }, MOODS.normal);
  const progress = h('div', { class: 'progress' });
  const log = h('div', { class: 'chat-log', role: 'log', 'aria-live': 'polite', 'aria-label': '会話' });
  const input = h('textarea', {
    class: 'composer__input',
    rows: '1',
    maxlength: String(maxLength),
    placeholder: `${character.surname}${character.rank}に返信する…`,
    'aria-label': '返信を入力',
    enterkeyhint: finePointer ? 'send' : 'enter',
  });
  const sendButton = h('button', { class: 'composer__send', type: 'button', 'aria-label': '送信', disabled: true, onClick: send }, icon('send'));
  const counter = h('span', { class: 'composer__count' }, `0 / ${maxLength}`);
  const composer = h(
    'div',
    { class: 'composer' },
    h('div', { class: 'composer__row' }, input, sendButton),
    h('div', { class: 'composer__meta' }, h('span', null, finePointer ? 'Enterで送信・Shift+Enterで改行' : ''), counter),
  );

  const el = h(
    'div',
    { class: 'chat', style: themeStyle(character) },
    h(
      'section',
      { class: 'chat-main' },
      h(
        'header',
        { class: 'chat-header' },
        h('div', { class: 'chat-header__avatar' }, headFigure.el),
        h(
          'div',
          { class: 'chat-header__info' },
          h('div', { class: 'chat-header__name' }, character.name),
          h('div', { class: 'chat-header__sub' }, h('span', null, character.title), mood),
        ),
        progress,
      ),
      log,
      composer,
    ),
  );
  root.append(el);

  input.addEventListener('input', updateComposer);
  input.addEventListener('keydown', onKeyDown);
  bindViewport();

  const savedId = ctx.storage.getSessionId();
  if (savedId) resume(savedId);
  else startNew();

  return {
    destroy() {
      destroyed = true;
      cleanups.forEach((fn) => fn());
    },
  };

  // ---------- セッション ----------

  async function startNew() {
    const typing = showTyping();
    try {
      const res = await ctx.api.createSession(character.id, ctx.storage.getCompleted());
      if (destroyed) return;
      typing.remove();
      if (res.resetProgress) ctx.storage.setCompleted([]);
      applySession(res);
      ctx.storage.setSessionId(res.sessionId);
      await play(res.timeline, { animate: true, typing: false });
      updateComposer();
      if (finePointer) input.focus();
    } catch (err) {
      if (destroyed) return;
      typing.remove();
      showError(err, 'もう一度ためす', () => {
        clearError();
        startNew();
      });
    }
  }

  async function resume(sessionId) {
    const loading = h('div', { class: 'chat-loading' }, h('div', { class: 'spinner spinner--sm', role: 'status', 'aria-label': '読み込み中' }));
    log.append(loading);
    let res;
    try {
      res = await ctx.api.getSession(sessionId);
    } catch (err) {
      if (destroyed) return;
      loading.remove();
      if (err.code === 'SESSION_NOT_FOUND') {
        // サーバーの再起動などで会話が消えていたら、新しい業務連絡から始める
        ctx.storage.setSessionId(null);
        startNew();
      } else {
        showError(err, 'もう一度読み込む', () => {
          clearError();
          resume(sessionId);
        });
      }
      return;
    }
    if (destroyed) return;
    loading.remove();
    if (res.character?.id !== character.id) {
      ctx.storage.setSessionId(null);
      startNew();
      return;
    }
    applySession(res);
    await play(res.timeline, { animate: false });
    if (res.stage) setStage(res.stage.emotion, res.stage.angerLevel, false);
    if (res.pending) await waitForPending(res);
    else updateComposer();
  }

  // 返信を AI が処理している間にほかの画面へ移っていた場合：処理が終わるのを待って、続きを表示する
  async function waitForPending(res) {
    const shown = res.timeline.length;
    busy = true;
    updateComposer();
    const bubble = userMessage(res.pending);
    log.append(bubble);
    const typing = showTyping();
    let latest = res;
    try {
      while (latest.pending) {
        await sleep(1200);
        if (destroyed) return;
        latest = await ctx.api.getSession(session.sessionId);
        if (destroyed) return;
      }
    } catch (err) {
      if (destroyed) return;
      typing.remove();
      bubble.remove();
      busy = false;
      showError(err, 'もう一度読み込む', () => ctx.go('chat', {}, { replace: true }));
      updateComposer();
      return;
    }
    typing.remove();
    bubble.remove();
    busy = false;
    const added = latest.timeline.slice(shown);
    if (!added.length) {
      // AI の返事が作れなかった：送った文章を入力欄に戻す
      input.value = res.pending;
      showError(new Error('AIの返事を受け取れませんでした。もう一度送信してください。'), 'もう一度送信', () => send());
    }
    session.progress = latest.progress;
    await play(added, { animate: true, typing: true });
    renderProgress();
    updateComposer();
  }

  function applySession(res) {
    session = { sessionId: res.sessionId, scenarioIds: res.scenarioIds, progress: res.progress, finished: res.finished };
    renderProgress();
  }

  // ---------- 送信 ----------

  async function send() {
    const text = input.value.trim();
    if (!text || busy || !session || session.finished) return;
    busy = true;
    clearError();
    const bubble = userMessage(text);
    log.append(bubble);
    input.value = '';
    updateComposer();
    scrollToEnd(true);
    const typing = showTyping();

    try {
      const res = await ctx.api.sendMessage(session.sessionId, text);
      if (destroyed) return;
      typing.remove();
      session.progress = res.progress;
      await play(res.entries, { animate: true, typing: true });
      renderProgress();
    } catch (err) {
      if (destroyed) return;
      typing.remove();
      bubble.remove();
      if (!input.value) input.value = text; // 送れなかった文章を入力欄に戻す
      if (err.code === 'SESSION_NOT_FOUND') {
        ctx.storage.setSessionId(null);
        showError(err, '新しい業務連絡を受け取る', () => ctx.go('chat', {}, { replace: true }));
      } else {
        showError(err, 'もう一度送信', () => send());
      }
    } finally {
      busy = false;
      if (!destroyed) updateComposer();
    }
  }

  // タイムラインの項目を順番に表示する（新しい返事は少しずつ見せる）
  async function play(entries, { animate, typing = true }) {
    const slow = animate && !reducedMotion();
    for (const entry of entries) {
      if (destroyed) return;
      if (slow && entry.type === 'evaluation') await sleep(450);
      if (slow && entry.type === 'scenario') await sleep(600);
      if (slow && typing && entry.type === 'character' && entry.kind === 'message') {
        const t = showTyping();
        await sleep(850);
        t.remove();
      }
      if (destroyed) return;
      render(entry, animate);
    }
  }

  function render(entry, animate) {
    let node;
    if (entry.type === 'scenario') node = scenarioNote(entry);
    else if (entry.type === 'user') node = userMessage(entry.text);
    else if (entry.type === 'evaluation') {
      node = evaluationCard(entry);
      ctx.storage.addRecord(entry.scenarioId, entry.grade); // ホームの「学習の記録」
    } else if (entry.type === 'character') {
      node = characterMessage(character, entry);
      if (entry.kind === 'reaction' && animate) setStage(entry.emotion, entry.angerLevel, true);
    } else if (entry.type === 'finish') {
      finish();
      return;
    } else return;

    if (!animate) node.classList.add('no-anim');
    log.append(node);
    scrollToEnd(animate);
  }

  function finish() {
    session.finished = true;
    ctx.storage.addCompleted(session.scenarioIds);
    renderProgress();
    composer.classList.add('composer--done');
    composer.replaceChildren(
      h(
        'div',
        { class: 'finish-bar' },
        h('p', { class: 'finish-bar__text' }, '本日の業務はここまで！'),
        h(
          'button',
          { class: 'btn btn--accent btn--block', type: 'button', onClick: () => ctx.go('result', { sessionId: session.sessionId }) },
          '学習結果を見る',
          icon('arrow'),
        ),
      ),
    );
  }

  // ---------- 表示の更新 ----------

  function setStage(emotion = 'normal', level = 0, animate = true) {
    headFigure.set(emotion, level);
    if (!animate) el.querySelectorAll('.is-animating').forEach((node) => node.classList.remove('is-animating'));
    mood.textContent = moodLabel(emotion, level);
    mood.dataset.emotion = emotion;
    mood.dataset.level = String(level || 0);
  }

  function renderProgress() {
    if (!session) return;
    const { done, total } = session.progress;
    const label = session.finished ? '完了' : `${Math.min(done + 1, total)} / ${total}`;
    progress.replaceChildren(
      h('span', { class: 'progress__label' }, label),
      h(
        'span',
        { class: 'progress__dots', 'aria-hidden': 'true' },
        Array.from({ length: total }, (_, i) => h('i', { class: i < done || session.finished ? 'is-done' : i === done ? 'is-current' : '' })),
      ),
    );
    progress.setAttribute('aria-label', session.finished ? '学習完了' : `業務連絡 ${Math.min(done + 1, total)} / ${total}`);
  }

  function updateComposer() {
    if (destroyed || session?.finished) return;
    input.style.height = 'auto';
    input.style.height = `${Math.min(input.scrollHeight, 140)}px`;
    const length = input.value.length;
    counter.textContent = `${length} / ${maxLength}`;
    counter.classList.toggle('is-limit', length >= maxLength);
    sendButton.disabled = busy || !session || !input.value.trim();
    composer.classList.toggle('is-busy', busy);
  }

  function onKeyDown(event) {
    // 日本語入力の変換確定の Enter では送信しない（Safari は keyCode 229 で判定）
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing || event.keyCode === 229) return;
    if (!finePointer) return; // スマートフォンでは Enter は改行
    event.preventDefault();
    send();
  }

  function showTyping() {
    const node = typingMessage(character);
    log.append(node);
    scrollToEnd(true);
    return node;
  }

  function showError(err, actionLabel, onAction) {
    clearError();
    errorEl = alertBox({ message: err.message, actionLabel, onAction });
    log.append(errorEl);
    scrollToEnd(true);
  }

  function clearError() {
    errorEl?.remove();
    errorEl = null;
  }

  function scrollToEnd(smooth) {
    requestAnimationFrame(() => {
      log.scrollTo({ top: log.scrollHeight, behavior: smooth && !reducedMotion() ? 'smooth' : 'auto' });
    });
  }

  // スマートフォンでキーボードが出たとき、入力欄が隠れないように高さを合わせる（下のナビは隠す）
  function bindViewport() {
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => {
      const keyboard = window.innerHeight - vv.height > 120;
      el.classList.toggle('is-keyboard', keyboard);
      document.documentElement.classList.toggle('is-keyboard', keyboard);
      el.style.height = keyboard ? `${vv.height}px` : '';
      if (keyboard) {
        window.scrollTo(0, 0);
        scrollToEnd(false);
      }
    };
    vv.addEventListener('resize', update);
    cleanups.push(() => {
      vv.removeEventListener('resize', update);
      document.documentElement.classList.remove('is-keyboard');
    });
  }
}
