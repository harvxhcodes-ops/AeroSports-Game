// Tiny DOM helpers for the glossy overlay UI
export const $ui = () => document.getElementById('ui');
export function h(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
    else if (k.startsWith('on')) e.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'html') e.innerHTML = v;
    else if (v !== false && v != null) e.setAttribute(k === 'cls' ? 'class' : k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) e.append(k.nodeType ? k : document.createTextNode(k));
  return e;
}
let audioRef = null;
export function setUiAudio(a) { audioRef = a; }
export function btn(label, onClick, cls = '') {
  return h('button', { cls: 'btn ' + cls, onClick: (e) => { audioRef?.play('ui_click'); onClick(e); }, onMouseenter: () => audioRef?.play('ui_hover', { vol: 0.5 }) }, label);
}
export function clearUI() { $ui().innerHTML = ''; }
export function layer(cls = '') { const l = h('div', { cls: 'pass ' + cls, style: { position: 'fixed', inset: 0 } }); $ui().append(l); return l; }
let toastWrap;
export function toast(text, cls = '') {
  if (!toastWrap || !toastWrap.isConnected) { toastWrap = h('div', { cls: 'toast-wrap' }); document.body.append(toastWrap); }
  const t = h('div', { cls: 'chip toast ' + cls }, text); toastWrap.append(t); setTimeout(() => t.remove(), 3100);
}
export function banner(text, gold = false, ms = 1600) {
  const b = h('div', { cls: 'banner' + (gold ? ' gold' : '') }, text); document.body.append(b); setTimeout(() => b.remove(), ms);
}
export function bubbles(parent, n = 18) {
  const w = h('div', { cls: 'bubbles' });
  for (let i = 0; i < n; i++) { const s = 20 + Math.random() * 70; w.append(h('span', { style: { left: Math.random() * 100 + '%', width: s + 'px', height: s + 'px', animationDuration: 8 + Math.random() * 12 + 's', animationDelay: -Math.random() * 20 + 's' } })); }
  parent.append(w); return w;
}
export function modal(content, onClose) {
  const back = h('div', { style: { position: 'fixed', inset: 0, background: 'rgba(10,60,120,0.25)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 20 } });
  const close = () => { back.remove(); audioRef?.play('ui_back'); onClose && onClose(); };
  back.addEventListener('mousedown', e => { if (e.target === back) close(); });
  back.append(content); $ui().append(back); audioRef?.play('ui_open');
  return { el: back, close };
}
export const SPORT_ICON = { bowling: '🎳', golf: '⛳', pingpong: '🏓', pool: '🎱', soccer: '⚽' };
export const SPORT_BG = { bowling: 'linear-gradient(160deg,#c77dff,#6a3df0)', golf: 'linear-gradient(160deg,#9cf06a,#2fae22)', pingpong: 'linear-gradient(160deg,#ffb36a,#ff6a2a)', pool: 'linear-gradient(160deg,#4fdcb0,#0b8e6e)', soccer: 'linear-gradient(160deg,#6fd8ff,#0a86e6)' };
