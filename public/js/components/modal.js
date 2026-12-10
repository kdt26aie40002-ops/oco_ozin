import { h } from '../dom.js';

// ダイアログの土台。close(value) で閉じて、その値で解決する
function openModal({ title, className = '', build }) {
  return new Promise((resolve) => {
    const previousFocus = document.activeElement;
    const close = (value) => {
      document.removeEventListener('keydown', onKey);
      backdrop.remove();
      previousFocus?.focus?.();
      resolve(value);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') close(false);
    };

    const { body, actions, focus } = build(close);
    const dialog = h(
      'div',
      { class: `modal ${className}`, role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'modal-title' },
      h('h2', { class: 'modal__title', id: 'modal-title' }, title),
      body,
      h('div', { class: 'modal__actions' }, actions),
    );
    const backdrop = h('div', { class: 'modal-backdrop' }, dialog);
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) close(false);
    });

    document.addEventListener('keydown', onKey);
    document.body.append(backdrop);
    focus?.focus();
  });
}

// 確認ダイアログ。OK なら true、キャンセルなら false で解決する
export function confirmDialog({ title, message, confirmLabel = 'OK', cancelLabel = 'キャンセル' }) {
  return openModal({
    title,
    build(close) {
      const confirmButton = h('button', { class: 'btn btn--primary', type: 'button', onClick: () => close(true) }, confirmLabel);
      return {
        body: message ? h('p', { class: 'modal__text' }, message) : null,
        actions: [h('button', { class: 'btn btn--ghost', type: 'button', onClick: () => close(false) }, cancelLabel), confirmButton],
        focus: confirmButton,
      };
    },
  });
}

// 読むだけのダイアログ（あそびかた など）
export function infoDialog({ title, content, closeLabel = '閉じる' }) {
  return openModal({
    title,
    className: 'modal--info',
    build(close) {
      const closeButton = h('button', { class: 'btn btn--primary btn--block', type: 'button', onClick: () => close(true) }, closeLabel);
      return { body: h('div', { class: 'modal__body' }, content), actions: closeButton, focus: closeButton };
    },
  });
}
