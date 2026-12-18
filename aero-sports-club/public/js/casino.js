// Gambling Corner: Slots, Roulette and Blackjack played with in-game coins only.
import { h, btn, modal, toast, banner } from './ui.js';

function betPicker(app, init = 25, opts = [10, 25, 50, 100, 250, 500]) {
  let bet = init; const row = h('div', { cls: 'row', style: { justifyContent: 'center' } });
  const draw = () => { row.innerHTML = ''; row.append(h('b', {}, 'Bet:')); opts.forEach(v => row.append(btn('🪙' + v, () => { bet = v; app.audio.play('chips'); draw(); }, 'small' + (v === bet ? ' orange' : ' grey')))); };
  draw(); return { el: row, get: () => bet };
}
function coinRow(app) { const s = h('span', {}, String(app.profile.coins)); const el = h('div', { cls: 'chip' }, h('span', { cls: 'coin-ico' }), s); return { el, upd: () => s.textContent = app.profile.coins }; }
function spend(app, n) { if (app.profile.coins < n) { toast('Not enough coins'); app.audio.play('jingle_lose', { vol: 0.5 }); if (app.profile.lifeline()) toast('Lifeline: here are 100 coins on the house 🫧'); return false; } app.profile.add(-n); const el = document.getElementById('coinval'); if (el) el.textContent = app.profile.coins; return true; }
function announce(app, text) { if (app.net?.online) app.net.chat(text); }
function open(hub, panel) { hub.casinoOpen = true; const m = modal(panel, () => { hub.casinoOpen = false; }); return m; }

// ---------------- Slots ----------------
const SYM = ['🫧', '🐬', '🌴', '🍀', '⭐', '💎', '7️⃣'];
const WEIGHT = [30, 24, 20, 14, 8, 3, 1];   // reel weights
const PAY3 = [5, 8, 12, 20, 40, 100, 500]; // three of a kind multiplier
function spinSym() { const tot = WEIGHT.reduce((a, b) => a + b); let r = Math.random() * tot; for (let i = 0; i < SYM.length; i++) { if ((r -= WEIGHT[i]) < 0) return i; } return 0; }

export function openSlots(app, hub) {
  const coins = coinRow(app), bet = betPicker(app, 25, [10, 25, 50, 100, 250]);
  const reels = [0, 1, 2].map(() => { const strip = h('div', { cls: 'strip' }, h('div', {}, SYM[Math.floor(Math.random() * 7)])); const r = h('div', { cls: 'reel' }, strip); return { r, strip }; });
  const msg = h('div', { style: { fontWeight: 800, fontSize: '20px', minHeight: '28px', textAlign: 'center' } }, 'Line up three to win!');
  let spinning = false;
  const pull = async () => {
    if (spinning) return; const b = bet.get(); if (!spend(app, b)) return; coins.upd(); spinning = true; app.audio.play('lever');
    reels.forEach(x => x.r.classList.remove('payline'));
    const res = [spinSym(), spinSym(), spinSym()];
    // near-miss flavour: occasionally tease
    await Promise.all(reels.map((x, i) => new Promise(done => {
      const n = 18 + i * 8, items = []; for (let k = 0; k < n; k++) items.push(SYM[Math.floor(Math.random() * 7)]); items.push(SYM[res[i]]);
      x.strip.innerHTML = ''; items.forEach(s => x.strip.append(h('div', {}, s)));
      x.strip.style.transition = 'none'; x.strip.style.transform = 'translateY(0)'; void x.strip.offsetHeight;
      const dur = 1.1 + i * 0.45; x.strip.style.transition = `transform ${dur}s cubic-bezier(.15,.6,.25,1.04)`; x.strip.style.transform = `translateY(-${(items.length - 1) * 120}px)`;
      const tick = setInterval(() => app.audio.play('slot_tick', { vol: 0.6 }), 70);
      setTimeout(() => { clearInterval(tick); app.audio.play('slot_stop'); done(); }, dur * 1000);
    })));
    let win = 0, txt = 'No luck — try again!';
    if (res[0] === res[1] && res[1] === res[2]) { win = b * PAY3[res[0]]; txt = `${SYM[res[0]]} ×3 — WIN ${win}!`; reels.forEach(x => x.r.classList.add('payline')); }
    else if (res[0] === res[1] || res[1] === res[2] || res[0] === res[2]) { const s = res[0] === res[1] ? res[0] : res[2]; if (s >= 3) { win = b * 2; txt = `Pair of ${SYM[s]} — WIN ${win}`; } else if (res.filter(r => r === 0).length === 2) { win = b; txt = 'Bubble pair — money back'; } }
    if (res.includes(5) && !win) { win = Math.round(b * 0.5); txt = '💎 Diamond consolation +' + win; }
    if (win) { app.profile.add(win, 'Slots'); app.audio.play(win >= b * 20 ? 'jingle_win' : 'cash'); if (win >= b * 40) { banner('JACKPOT!', true); announce(app, `🎰 hit a ${win}-coin jackpot on the slots!`); } if (win > app.profile.stats.biggestWin) { app.profile.stats.biggestWin = win; app.profile.save(); } }
    msg.textContent = txt; coins.upd(); spinning = false;
  };
  const table = h('div', { cls: 'mini', style: { textAlign: 'center' } }, SYM.map((s, i) => `${s}${s}${s} ×${PAY3[i]}`).join('  ·  ') + '  ·  pair of 🍀/⭐/💎/7️⃣ ×2  ·  any 💎 ×½');
  const panel = h('div', { cls: 'panel casino col', style: { alignItems: 'center' } }, h('h2', {}, '🎰 Bubble Slots'), coins.el, h('div', { cls: 'reels' }, reels.map(x => x.r)), msg, bet.el, btn('PULL!', pull, 'big pink'), table);
  const m = open(hub, panel);
  const key = e => { if (e.code === 'Space') { e.preventDefault(); pull(); } }; addEventListener('keydown', key);
  const obs = new MutationObserver(() => { if (!m.el.isConnected) { removeEventListener('keydown', key); obs.disconnect(); } }); obs.observe(document.getElementById('ui'), { childList: true });
}

// ---------------- Roulette (European, single zero) ----------------
const REDS = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
const WHEEL_ORDER = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26];
export function openRoulette(app, hub) {
  const coins = coinRow(app), chip = betPicker(app, 25, [5, 25, 100, 500]);
  const bets = new Map(); // key -> amount
  const cv = h('canvas', { width: 480, height: 480, style: { width: '240px', height: '240px' } });
  const g = cv.getContext('2d');
  let ang = 0, ballAng = 0, ballR = 215, spinning = false;
  const draw = () => {
    g.clearRect(0, 0, 480, 480); g.save(); g.translate(240, 240);
    g.beginPath(); g.arc(0, 0, 236, 0, 7); g.fillStyle = '#6a3a1a'; g.fill();
    g.rotate(ang); const n = 37;
    for (let i = 0; i < n; i++) { const a0 = i / n * Math.PI * 2 - Math.PI / 2 - Math.PI / n; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, 220, a0, a0 + Math.PI * 2 / n); const v = WHEEL_ORDER[i]; g.fillStyle = v === 0 ? '#12a24a' : REDS.has(v) ? '#d61a3a' : '#1a1a22'; g.fill(); g.save(); g.rotate(a0 + Math.PI / n + Math.PI / 2); g.fillStyle = '#fff'; g.font = 'bold 18px sans-serif'; g.textAlign = 'center'; g.fillText(v, 0, -195); g.restore(); }
    g.beginPath(); g.arc(0, 0, 150, 0, 7); const gr = g.createRadialGradient(-30, -30, 10, 0, 0, 150); gr.addColorStop(0, '#ffe9a0'); gr.addColorStop(1, '#a06a10'); g.fillStyle = gr; g.fill();
    for (let i = 0; i < 4; i++) { g.rotate(Math.PI / 2); g.fillStyle = '#ffe9a0'; g.fillRect(-6, -120, 12, 120); }
    g.restore();
    g.save(); g.translate(240, 240); g.beginPath(); g.arc(Math.cos(ballAng) * ballR, Math.sin(ballAng) * ballR, 9, 0, 7); g.fillStyle = '#fff'; g.shadowColor = '#000'; g.shadowBlur = 6; g.fill(); g.restore();
  };
  draw();
  const grid = h('div', { cls: 'rgrid' });
  const cell = (key, label, cls, span = 1) => { const c = h('div', { cls: 'rcell ' + cls, style: { gridColumn: `span ${span}` }, onClick: () => { if (spinning) return; const v = chip.get(); if (!spend(app, v)) return; bets.set(key, (bets.get(key) || 0) + v); app.audio.play('chips'); coins.upd(); c.classList.add('bet'); c.dataset.bet = bets.get(key); totalEl.textContent = 'Total bet: ' + [...bets.values()].reduce((a, b) => a + b, 0); } }, label); c.dataset.key = key; return c; };
  grid.append(cell('n0', '0', 'green', 12));
  for (let r = 0; r < 3; r++) for (let c = 0; c < 12; c++) { const v = c * 3 + (3 - r); grid.append(cell('n' + v, String(v), REDS.has(v) ? 'red' : 'black')); }
  [['d1', '1st 12'], ['d2', '2nd 12'], ['d3', '3rd 12']].forEach(([k, l]) => grid.append(cell(k, l, 'green', 4)));
  [['low', '1–18'], ['even', 'EVEN'], ['red', '◆ RED'], ['black', '◆ BLACK'], ['odd', 'ODD'], ['high', '19–36']].forEach(([k, l]) => grid.append(cell(k, l, k === 'red' ? 'red' : k === 'black' ? 'black' : 'green', 2)));
  const totalEl = h('div', { cls: 'mini' }, 'Total bet: 0'), msg = h('div', { style: { fontWeight: 800, fontSize: '20px', minHeight: '28px' } }, 'Place your chips, then spin.');
  const payout = (k, n, amt) => {
    if (k[0] === 'n') return +k.slice(1) === n ? amt * 36 : 0;
    if (n === 0) return 0;
    const ok = { d1: n <= 12, d2: n > 12 && n <= 24, d3: n > 24, low: n <= 18, high: n > 18, even: n % 2 === 0, odd: n % 2 === 1, red: REDS.has(n), black: !REDS.has(n) }[k];
    return ok ? amt * (k[0] === 'd' ? 3 : 2) : 0;
  };
  const spin = () => {
    if (spinning) return; if (!bets.size) { toast('Place a bet first'); return; }
    spinning = true; msg.textContent = 'No more bets!'; hub.wheelSpin = 6;
    const result = Math.floor(Math.random() * 37), idx = WHEEL_ORDER.indexOf(result);
    const t0 = performance.now(), dur = 5200, a0 = ang, ba0 = ballAng;
    const wheelTurns = Math.PI * 2 * 3, ballTurns = -Math.PI * 2 * 7;
    // final ball angle lines up with the winning pocket (pocket i center at i/37*2PI - PI/2, rotated by wheel angle)
    const finalWheel = a0 + wheelTurns; const target = idx / 37 * Math.PI * 2 - Math.PI / 2 + finalWheel;
    let baEnd = ba0 + ballTurns; baEnd = target + Math.round((baEnd - target) / (Math.PI * 2)) * Math.PI * 2;
    let lastTick = 0;
    const step = (now) => {
      const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      ang = a0 + wheelTurns * e; ballAng = ba0 + (baEnd - ba0) * e; ballR = k < 0.6 ? 215 : 215 - (k - 0.6) / 0.4 * 45;
      if (k > 0.55 && now - lastTick > 60 + k * 200 && k < 0.97) { lastTick = now; app.audio.play('roulette_ball', { vol: 0.6 }); }
      draw(); if (k < 1) requestAnimationFrame(step); else finish();
    };
    requestAnimationFrame(step);
    const finish = () => {
      let won = 0; for (const [k, amt] of bets) won += payout(k, result, amt);
      const col = result === 0 ? 'green' : REDS.has(result) ? 'red' : 'black';
      msg.textContent = `${result} ${col.toUpperCase()} — ${won ? 'you win ' + won + '!' : 'house wins'}`;
      if (won) { app.profile.add(won, 'Roulette'); app.audio.play(won >= 500 ? 'jingle_win' : 'cash'); if (won >= 1000) announce(app, `🎡 won ${won} coins on Roulette!`); } else app.audio.play('jingle_lose', { vol: 0.5 });
      bets.clear(); grid.querySelectorAll('.bet').forEach(c => c.classList.remove('bet')); totalEl.textContent = 'Total bet: 0'; coins.upd(); spinning = false; hub.wheelSpin = 0.3;
    };
  };
  const panel = h('div', { cls: 'panel casino col', style: { alignItems: 'center' } }, h('h2', {}, '🎡 Aqua Roulette'), coins.el, h('div', { cls: 'wheel-wrap' }, cv), msg, h('div', { cls: 'felt', style: { width: '100%' } }, grid), chip.el, totalEl, btn('SPIN', spin, 'big orange'),
    h('div', { cls: 'mini' }, 'Straight number 35:1 · Dozens 2:1 · Red/Black, Odd/Even, 1–18/19–36 pay 1:1 · Single zero'));
  open(hub, panel);
}

// ---------------- Blackjack ----------------
const SUITS = ['♠', '♥', '♦', '♣'], RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
function shoe() { const s = []; for (let d = 0; d < 6; d++) for (const su of SUITS) for (const r of RANKS) s.push({ r, su }); for (let i = s.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [s[i], s[j]] = [s[j], s[i]]; } return s; }
function val(hand) { let t = 0, aces = 0; for (const c of hand) { if (c.r === 'A') { aces++; t += 11; } else t += ['J', 'Q', 'K'].includes(c.r) ? 10 : +c.r; } while (t > 21 && aces) { t -= 10; aces--; } return { t, soft: aces > 0 }; }
export function openBlackjack(app, hub) {
  const coins = coinRow(app), bet = betPicker(app, 25, [10, 25, 50, 100, 250, 500]);
  let deck = shoe(), dealer = [], player = [], stake = 0, phase = 'bet', hideHole = true;
  const dEl = h('div', {}), pEl = h('div', {}), dV = h('div', { cls: 'mini' }), pV = h('div', { cls: 'mini' }), msg = h('div', { style: { fontWeight: 800, fontSize: '20px', minHeight: '28px' } }, 'Place a bet and deal.'), ctrls = h('div', { cls: 'row', style: { justifyContent: 'center' } });
  const card = (c, hidden) => hidden ? h('div', { cls: 'pcard back' }) : h('div', { cls: 'pcard' + (c.su === '♥' || c.su === '♦' ? ' red' : '') }, c.r + c.su);
  const draw = () => {
    dEl.innerHTML = ''; pEl.innerHTML = '';
    dealer.forEach((c, i) => dEl.append(card(c, i === 1 && hideHole))); player.forEach(c => pEl.append(card(c)));
    dV.textContent = dealer.length ? 'Dealer: ' + (hideHole ? val([dealer[0]]).t : val(dealer).t) : ''; pV.textContent = player.length ? 'You: ' + val(player).t + (val(player).soft && val(player).t < 21 ? ' (soft)' : '') : '';
    ctrls.innerHTML = '';
    if (phase === 'bet') ctrls.append(btn('Deal', deal, 'big green'));
    else if (phase === 'play') { ctrls.append(btn('Hit', hit, 'orange'), btn('Stand', stand, 'grey')); if (player.length === 2 && app.profile.coins >= stake) ctrls.append(btn('Double', dbl, 'pink')); }
  };
  const take = () => { if (deck.length < 60) deck = shoe(); app.audio.play('card'); return deck.pop(); };
  const deal = async () => {
    const b = bet.get(); if (!spend(app, b)) return; stake = b; coins.upd(); app.audio.play('chips');
    dealer = []; player = []; hideHole = true; phase = 'deal'; msg.textContent = '';
    for (const who of [player, dealer, player, dealer]) { who.push(take()); draw(); await wait(280); }
    const pb = val(player).t === 21, db = val(dealer).t === 21;
    if (pb || db) { hideHole = false; return settle(pb && db ? 'push' : pb ? 'bj' : 'lose'); }
    phase = 'play'; draw();
  };
  const hit = async () => { player.push(take()); draw(); if (val(player).t > 21) { hideHole = false; settle('bust'); } else if (val(player).t === 21) stand(); };
  const dbl = async () => { if (!spend(app, stake)) return; stake *= 2; coins.upd(); app.audio.play('chips'); player.push(take()); draw(); if (val(player).t > 21) { hideHole = false; settle('bust'); } else stand(); };
  const stand = async () => {
    phase = 'dealer'; hideHole = false; draw(); app.audio.play('card');
    // dealer stands on all 17s
    while (val(dealer).t < 17) { await wait(550); dealer.push(take()); draw(); }
    const p = val(player).t, d = val(dealer).t;
    settle(d > 21 || p > d ? 'win' : p === d ? 'push' : 'lose');
  };
  const settle = (r) => {
    phase = 'bet'; let back = 0;
    if (r === 'bj') { back = Math.floor(stake * 2.5); msg.textContent = 'Blackjack! Pays 3:2'; }
    else if (r === 'win') { back = stake * 2; msg.textContent = 'You win!'; }
    else if (r === 'push') { back = stake; msg.textContent = 'Push — bet returned'; }
    else msg.textContent = r === 'bust' ? 'Bust!' : 'Dealer wins';
    if (back) { app.profile.add(back, r === 'push' ? 'Push' : 'Blackjack'); app.audio.play(r === 'push' ? 'chips' : 'cash'); if (back >= 1000) announce(app, `🃏 won ${back} coins at Blackjack!`); } else app.audio.play('jingle_lose', { vol: 0.5 });
    coins.upd(); draw();
  };
  const panel = h('div', { cls: 'panel casino col', style: { alignItems: 'center' } }, h('h2', {}, '🃏 Lagoon Blackjack'), coins.el,
    h('div', { cls: 'felt col', style: { width: '100%', alignItems: 'center', minHeight: '300px' } }, dV, dEl, h('div', { style: { height: '14px' } }), pEl, pV), msg, bet.el, ctrls,
    h('div', { cls: 'mini' }, '6-deck shoe · Dealer stands on 17 · Blackjack pays 3:2 · Double on first two cards'));
  draw(); open(hub, panel);
}
const wait = ms => new Promise(r => setTimeout(r, ms));
