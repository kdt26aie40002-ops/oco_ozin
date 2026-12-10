import { h, icon, reducedMotion, themeStyle } from '../dom.js';

// 画面下のナビ（ホーム・メール・メニュー）。上司が決まるまで（はじめての上司選び）は出さない
// screen はそのタブで開く画面、sub はそのタブの中から開く画面（どのタブを選択中にするかに使う）

const TABS = [
  { label: 'ホーム', icon: 'home', screen: 'home', sub: [] },
  { label: 'メール', icon: 'mail', screen: 'chat', sub: ['result'] },
  { label: 'メニュー', icon: 'menu', screen: 'menu', sub: ['select'] },
];

export function createTabbar(ctx) {
  let currentScreen = null;
  const items = TABS.map((tab) => ({
    tab,
    button: h(
      'button',
      { class: 'tabbar__item', type: 'button', onClick: () => open(tab) },
      h('span', { class: 'tabbar__icon' }, icon(tab.icon)),
      h('span', { class: 'tabbar__label' }, tab.label),
    ),
  }));
  const el = h('nav', { class: 'tabbar', 'aria-label': 'メインナビゲーション', hidden: true }, items.map((item) => item.button));
  document.body.append(el);

  function open(tab) {
    // いま開いている画面のタブをもう一度押したら、先頭までスクロールする
    if (currentScreen === tab.screen) {
      window.scrollTo({ top: 0, behavior: reducedMotion() ? 'auto' : 'smooth' });
      return;
    }
    // ホームより上の画面は積み上げず、いったんホームまで戻ってから開く
    if (tab.screen === 'home') ctx.home();
    else ctx.home(tab.screen);
  }

  // 画面を切り替えるたびに呼ぶ
  function update(screen) {
    currentScreen = screen;
    const character = ctx.currentCharacter();
    const visible = Boolean(character);
    el.hidden = !visible;
    document.documentElement.toggleAttribute('data-tabbar', visible);
    if (!visible) return;
    for (const [prop, value] of Object.entries(themeStyle(character))) el.style.setProperty(prop, value);
    for (const { tab, button } of items) {
      const active = tab.screen === screen || tab.sub.includes(screen);
      button.classList.toggle('is-active', active);
      if (active) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    }
  }

  return { update };
}
