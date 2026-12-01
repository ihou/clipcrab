/*
 * ClipCrab · the crab
 * One small mascot, shared by the in-page HUD and every extension page.
 *   F.crab()            → a fresh <svg class="crab">, sized by CSS (64 × 48 grid, same as icons/icon.svg)
 *   F.crab.mood(el, m)  → 'idle' | 'busy' | 'happy' | 'sad'
 *   F.crab.snip(el)     → one quick pinch, for "that block is gone"
 *   F.crab.css          → the rules that make it move; add them wherever the crab lives
 * Built with DOM calls instead of innerHTML, so pages that enforce Trusted Types cannot object.
 */
(() => {
  'use strict';
  const F = (globalThis.__clipcrab = globalThis.__clipcrab || {});
  if (F.crab) return;

  const NS = 'http://www.w3.org/2000/svg';
  const SHELL = '#f0563a', LIMB = '#d5412a', ARM = '#e24a2b', INK = '#1b1416';

  function node(tag, attrs, parent) {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }

  /** A claw is two half discs hinged at the wrist; rotating them apart opens the pincer. */
  function arm(svg, side) {
    const left = side === 'l';
    const x = (v) => (left ? v : 64 - v);
    const g = node('g', { class: 'crab-arm crab-arm-' + side }, svg);
    g.style.transformOrigin = `${x(18)}px 27px`;
    node('path', { d: left ? 'M18 27Q8.5 25 7.6 16.5' : 'M46 27q9.5-2 10.4-10.5', fill: 'none', stroke: ARM, 'stroke-width': 4.6, 'stroke-linecap': 'round' }, g);
    [[left ? 1 : 0, left ? -16 : 16], [left ? 0 : 1, left ? 16 : -16]].forEach(([sweep, open]) => {
      const jaw = node('path', { class: 'crab-jaw', d: `M${x(7.25)} 16A7.5 7.5 0 0 ${sweep} ${x(14.75)} 3Z`, fill: SHELL }, g);
      jaw.style.transformOrigin = `${x(7.25)}px 16px`;
      jaw.style.setProperty('--open', open + 'deg');
    });
  }

  function crab() {
    const svg = node('svg', { class: 'crab', viewBox: '0 0 64 48', 'aria-hidden': 'true', focusable: 'false' });
    const legs = { fill: 'none', stroke: LIMB, 'stroke-width': 3.2, 'stroke-linecap': 'round' };
    node('path', { class: 'crab-legs crab-legs-l', d: 'M18 31 9.5 33.5M19 35.5l-7.5 5M23 38.5l-5 6', ...legs }, svg);
    node('path', { class: 'crab-legs crab-legs-r', d: 'M46 31l8.5 2.5M45 35.5l7.5 5M41 38.5l5 6', ...legs }, svg);
    arm(svg, 'l');
    arm(svg, 'r');
    node('ellipse', { class: 'crab-shell', cx: 32, cy: 30, rx: 17, ry: 11.5, fill: SHELL }, svg);
    const eyes = node('g', { class: 'crab-eyes' }, svg);
    node('circle', { cx: 25.5, cy: 19.5, r: 4.6, fill: '#fff' }, eyes);
    node('circle', { cx: 38.5, cy: 19.5, r: 4.6, fill: '#fff' }, eyes);
    node('circle', { class: 'crab-pupil', cx: 26.4, cy: 19.9, r: 2.3, fill: INK }, eyes);
    node('circle', { class: 'crab-pupil', cx: 37.6, cy: 19.9, r: 2.3, fill: INK }, eyes);
    node('path', { class: 'crab-smile', d: 'M28.6 33.2Q32 36.2 35.4 33.2', fill: 'none', stroke: '#8a2110', 'stroke-width': 1.7, 'stroke-linecap': 'round' }, svg);
    return svg;
  }

  crab.mood = (el, mood) => {
    if (!el) return;
    for (const m of ['busy', 'happy', 'sad']) el.classList.toggle('is-' + m, m === mood);
  };

  crab.snip = (el) => {
    if (!el) return;
    el.classList.remove('is-snip');
    void el.getBoundingClientRect();                        // restart the animation if it is mid-pinch
    el.classList.add('is-snip');
    clearTimeout(el.__snip);
    el.__snip = setTimeout(() => el.classList.remove('is-snip'), 700);
  };

  crab.css = `
    .crab { display: block; flex: none; overflow: visible; }
    .crab-jaw { transform: rotate(var(--open)); }
    .crab-arm { transition: transform .32s cubic-bezier(.3, 1.5, .5, 1); }
    .crab-legs { transform-origin: 32px 30px; }
    .crab-eyes { transform-origin: 32px 19.5px; animation: crab-blink 5.2s infinite; }
    .crab-pupil { transition: transform .25s ease; }
    .crab-smile { transform-origin: 32px 34.4px; transition: transform .25s ease; }
    @keyframes crab-blink { 0%, 93%, 100% { transform: scaleY(1); } 96% { transform: scaleY(.1); } }
    @keyframes crab-snip { 0%, 100% { transform: rotate(var(--open)); } 45%, 62% { transform: rotate(0deg); } }
    @keyframes crab-step { from { transform: rotate(-5deg); } to { transform: rotate(5deg); } }
    @keyframes crab-scuttle { 0%, 100% { transform: translateX(-2px); } 50% { transform: translateX(2px); } }
    @keyframes crab-hop { 0% { transform: translateY(0) scale(1); } 30% { transform: translateY(-5px) scale(1.06); } 60% { transform: translateY(0) scale(1); } 78% { transform: translateY(-2px); } 100% { transform: none; } }

    /* busy: sideways scuttle, snip-snip */
    .crab.is-busy { animation: crab-scuttle 1.15s ease-in-out infinite; }
    .crab.is-busy .crab-jaw { animation: crab-snip .56s ease-in-out infinite; }
    .crab.is-busy .crab-arm-r .crab-jaw { animation-delay: -.28s; }
    .crab.is-busy .crab-legs-l { animation: crab-step .26s ease-in-out infinite alternate; }
    .crab.is-busy .crab-legs-r { animation: crab-step .26s ease-in-out infinite alternate-reverse; }

    /* happy: a hop with both claws thrown up */
    .crab.is-happy { animation: crab-hop .62s cubic-bezier(.3, 1.4, .5, 1) 1; }
    .crab.is-happy .crab-arm-l { transform: rotate(13deg); }
    .crab.is-happy .crab-arm-r { transform: rotate(-13deg); }
    .crab.is-happy .crab-jaw { animation: crab-snip .3s ease-in-out 2 .12s; }

    /* sad: claws down, eyes down, mouth down */
    .crab.is-sad .crab-arm-l { transform: rotate(-40deg); }
    .crab.is-sad .crab-arm-r { transform: rotate(40deg); }
    .crab.is-sad .crab-jaw { transform: rotate(0deg); }
    .crab.is-sad .crab-pupil { transform: translateY(1.5px); }
    .crab.is-sad .crab-smile { transform: scaleY(-1); }
    .crab.is-sad .crab-eyes { animation: none; }

    /* one pinch on request */
    .crab.is-snip .crab-jaw { animation: crab-snip .3s ease-in-out 2; }
    @media (prefers-reduced-motion: reduce) { .crab, .crab * { animation: none !important; transition: none !important; } }
  `;

  F.crab = crab;

  // Extension pages get the rules automatically; the content script adds them to its own shadow root.
  if (location.protocol === 'chrome-extension:' && document.head) {
    const style = document.createElement('style');
    style.textContent = crab.css;
    document.head.appendChild(style);
  }
})();
