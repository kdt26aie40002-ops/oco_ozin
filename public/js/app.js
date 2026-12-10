import { api } from './api.js';
import { storage } from './storage.js';
import { createTabbar } from './components/tabbar.js';
import { HomeScreen } from './screens/home.js';
import { MenuScreen } from './screens/menu.js';
import { SelectScreen } from './screens/select.js';
import { ChatScreen } from './screens/chat.js';
import { ResultScreen } from './screens/result.js';

// 画面の切り替え。履歴のいちばん下（depth 0）はホーム画面で、メール（メッセージ）・メニュー・学習結果・上司の変更は
// その上に積む。ブラウザやスマートフォンの「戻る」でもホームに戻れるようにする。
// 画面下のナビでメールやメニューを開くときは、いったんホームまで戻ってから開く（履歴が積み上がらないように）。
// 上司をまだ選んでいなければ、最初に上司選びを出す

const SCREENS = { home: HomeScreen, menu: MenuScreen, select: SelectScreen, chat: ChatScreen, result: ResultScreen };
// 画面を切り替えたら、いつも先頭から表示する（戻ったときにブラウザが前の位置へスクロールしないように）
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
const root = document.getElementById('app');
let current = null;
let currentName = null;
let afterHome = null; // ホームまで戻ったあとに開く画面 { next, params }
let popping = false; // 「戻る」の結果（popstate）を待っている間。続けて押されても二重に戻らないように

const ctx = {
  api,
  storage,
  state: { health: null, characters: [], charactersError: null, scenarios: null },
  go,
  back,
  home,
  character(id) {
    return this.state.characters.find((c) => c.id === id) ?? null;
  },
  currentCharacter() {
    return this.character(storage.getCharacterId());
  },
  async loadCharacters() {
    try {
      this.state.characters = (await api.characters()).characters;
      this.state.charactersError = null;
    } catch (err) {
      this.state.charactersError = err;
    }
    return this.state.characters;
  },
  // AI の準備状況。準備OKなら結果を使い回し、だめなら次に呼んだときに確認し直す
  checkHealth({ force = false } = {}) {
    if (force || !this._health) {
      this._health = api.health().then((health) => {
        this.state.health = health;
        if (!health.ollama || !health.modelAvailable) this._health = null;
        else if (!this._warmedUp) {
          this._warmedUp = true;
          api.warmUp(); // 先にモデルを読み込んでおき、最初の返事を速くする
        }
        return health;
      });
      this._health.catch(() => (this._health = null));
    }
    return this._health;
  },
};

const tabbar = createTabbar(ctx);

const depth = () => history.state?.depth ?? 0;

function go(name, params = {}, { replace = false } = {}) {
  const state = { name, params, depth: depth() + (replace ? 0 : 1) };
  if (replace) history.replaceState(state, '', `#${name}`);
  else history.pushState(state, '', `#${name}`);
  show(name, params);
}

// 1つ前の画面へ（アプリ内の履歴がなければホーム画面へ）
function back() {
  if (popping) return;
  if (depth() > 0) {
    popping = true;
    history.back();
  } else go('home', {}, { replace: true });
}

// ホーム画面（履歴のいちばん下）まで戻る。next を渡すと、戻ったあとその画面を開く
function home(next = null, params = {}) {
  if (depth() > 0) {
    afterHome = { next, params };
    if (!popping) {
      popping = true;
      history.go(-depth());
    }
    return;
  }
  if (currentName !== 'home') go('home', {}, { replace: true });
  if (next) go(next, params);
}

function show(name, params) {
  if (!SCREENS[name]) name = 'home';
  // 以前の版はホームを 'menu' と呼んでいた。履歴のいちばん下に残っている 'menu' はホームとして開く
  if (name === 'menu' && depth() === 0) {
    name = 'home';
    history.replaceState({ name, params: {}, depth: 0 }, '', '#home');
  }
  // 上司が決まっていなければ上司選びへ（キャラクターを読み込めなかったときはホームでエラーを出す）
  if (name !== 'select' && !ctx.state.charactersError && !ctx.currentCharacter()) {
    name = 'select';
    params = {};
    history.replaceState({ name, params, depth: depth() }, '', '#select');
  }
  current?.destroy?.();
  current = null;
  root.replaceChildren();
  currentName = name;
  document.documentElement.dataset.screen = name;
  tabbar.update(name);
  window.scrollTo(0, 0);
  current = SCREENS[name](root, ctx, params ?? {});
}

window.addEventListener('popstate', (event) => {
  popping = false;
  if (afterHome && depth() > 0) {
    // 「戻る」の途中で下のナビが押された：ホームまで戻りきる
    popping = true;
    history.go(-depth());
    return;
  }
  if (afterHome) {
    const { next, params } = afterHome;
    afterHome = null;
    if (next) {
      go(next, params);
      return;
    }
  }
  const state = event.state;
  if (state?.name && SCREENS[state.name]) show(state.name, state.params ?? {});
  else go('home', {}, { replace: true });
});

async function boot() {
  await ctx.loadCharacters();
  ctx.checkHealth().catch(() => {});

  // 再読み込み：ブラウザに残っている履歴をそのまま使う
  const state = history.state;
  if (state?.name && SCREENS[state.name] && typeof state.depth === 'number') {
    show(state.name, state.params ?? {});
    return;
  }
  // 新しく開いた：ホームを下に敷いてから、URL の画面を開く
  const hash = location.hash.replace('#', '');
  history.replaceState({ name: 'home', params: {}, depth: 0 }, '', '#home');
  if (['chat', 'result', 'select', 'menu'].includes(hash)) go(hash);
  else show('home', {});
}

boot();
