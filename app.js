const CELL_H = 112, REEL_LEN = 34, LAND_INDEX = REEL_LEN - 3, DEFAULT_BANKROLL = 1000;
const SYMBOLS = [
  { id: 'SEVEN', label: '777', glyph: '7', payout3: 50, weight: 2 },
  { id: 'DIAMOND', label: 'DIAMOND', glyph: '◆', payout3: 25, weight: 4 },
  { id: 'BAR', label: 'BAR', glyph: 'BAR', payout3: 15, weight: 7 },
  { id: 'BELL', label: 'BELL', glyph: '🔔', payout3: 10, weight: 10 },
  { id: 'CHERRY', label: 'CHERRY', glyph: '🍒', payout3: 6, weight: 16 },
  { id: 'LEMON', label: 'LEMON', glyph: '🍋', payout3: 4, weight: 18 },
];
const TOTAL_WEIGHT = SYMBOLS.reduce((s, x) => s + x.weight, 0);
const pickWeightedSymbol = () => {
  let r = Math.random() * TOTAL_WEIGHT;
  for (const s of SYMBOLS) { r -= s.weight; if (r <= 0) return s; }
  return SYMBOLS[SYMBOLS.length - 1];
};
const buildStrip = (o) => { const a = Array.from({ length: REEL_LEN }, pickWeightedSymbol); if (o) a[LAND_INDEX] = o; return a; };
const renderStrip = (el, strip) => { el.innerHTML = strip.map((s) => `<div class="symbol-cell" data-id="${s.id}">${s.glyph}</div>`).join(''); };
const easeOutQuart = (t) => 1 - Math.pow(1 - t, 4);

const audio = {
  ctx: null,
  ensure() {
    this.ctx ||= new (window.AudioContext || window.webkitAudioContext)();
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  },
  tone(type, f0, f1, dur, gainPeak, delay = 0) {
    const ctx = this.ensure(), osc = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + delay;
    osc.type = type; osc.frequency.setValueAtTime(f0, t);
    if (f1 !== null) osc.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(gainPeak, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g).connect(ctx.destination); osc.start(t); osc.stop(t + dur + 0.01);
  },
  tick() { this.tone('triangle', 520 + Math.random() * 140, null, 0.03, 0.035); },
  stop(i) { this.tone('sine', 160 - i * 18, 55, 0.13, 0.15); },
  win(big) { (big ? [523.25, 659.25, 783.99, 1046.5, 1318.5] : [523.25, 659.25, 783.99]).forEach((f, i) => this.tone('sawtooth', f, null, 0.25, 0.05, i * 0.08)); },
};

const reelEls = [0, 1, 2].map((i) => document.getElementById(`reel-${i}`));
const $ = (id) => document.getElementById(id);
const bankrollEl = $('bankroll'), betEl = $('bet'), statusEl = $('status'), spinBtn = $('spin-btn');
const betDownBtn = $('bet-down'), betUpBtn = $('bet-up'), resetBtn = $('reset-btn');
const paytableBtn = $('paytable-btn'), paytableModal = $('paytable-modal'), closePaytableBtn = $('close-paytable');

let bankroll = Number(localStorage.getItem('vegas_bankroll') || DEFAULT_BANKROLL);
let bet = 25, spinning = false;

$('paytable-rows').innerHTML = SYMBOLS.map((s) => `<tr><td>${s.glyph} ${s.label}</td><td>${s.payout3}x</td><td>${((s.weight / TOTAL_WEIGHT) * 100).toFixed(1)}%</td></tr>`).join('');

function syncUI() {
  if (bankroll > 0 && bet > bankroll) bet = Math.max(25, Math.floor(bankroll / 25) * 25 || 25);
  bankrollEl.textContent = `$${bankroll}`; betEl.textContent = `$${bet}`;
  localStorage.setItem('vegas_bankroll', String(bankroll));
  betDownBtn.disabled = spinning || bet <= 25; betUpBtn.disabled = spinning || bet >= bankroll;
  resetBtn.disabled = spinning; spinBtn.disabled = spinning || bankroll < bet;
}

reelEls.forEach((el) => { renderStrip(el, buildStrip(SYMBOLS[0])); el.style.transform = `translate3d(0, ${-(LAND_INDEX - 1) * CELL_H}px, 0)`; });
syncUI();

function evaluate([a, b, c], currentBet) {
  if (a.id === b.id && b.id === c.id) return { win: currentBet * a.payout3, label: `3x ${a.label}`, big: a.id === 'SEVEN' || a.payout3 >= 15 };
  if (a.id === 'CHERRY' && b.id === 'CHERRY') return { win: currentBet * 2, label: '2x CHERRY', big: false };
  return { win: 0, label: '', big: false };
}

function spin() {
  if (spinning || bankroll < bet) return;
  spinning = true; bankroll -= bet; syncUI(); statusEl.textContent = 'Spinning...';
  const currentBet = bet, outcomes = [pickWeightedSymbol(), pickWeightedSymbol(), pickWeightedSymbol()];
  const durations = [1100, 1550, 2000], startOffset = -CELL_H, endOffset = -(LAND_INDEX - 1) * CELL_H;
  let done = 0;

  reelEls.forEach((el, idx) => {
    renderStrip(el, buildStrip(outcomes[idx])); el.classList.add('spinning');
    const start = performance.now(); let lastCell = -1;
    const step = (now) => {
      const t = Math.min(1, (now - start) / durations[idx]);
      const y = startOffset + (endOffset - startOffset) * easeOutQuart(t);
      el.style.transform = `translate3d(0, ${y}px, 0)`;
      const cell = Math.floor(Math.abs(y) / CELL_H);
      if (cell !== lastCell) { lastCell = cell; audio.tick(); }
      if (t < 1) return requestAnimationFrame(step);
      el.classList.remove('spinning'); audio.stop(idx);
      if (++done === 3) {
        const res = evaluate(outcomes, currentBet);
        if (res.win > 0) { bankroll += res.win; statusEl.textContent = `${res.label} — WON $${res.win}!`; audio.win(res.big); }
        else statusEl.textContent = bankroll < 25 ? 'Out of bankroll — hit Reset.' : 'No hit on payline — spin again.';
        spinning = false; syncUI();
      }
    };
    requestAnimationFrame(step);
  });
}

betDownBtn.addEventListener('click', () => { bet = Math.max(25, bet - 25); syncUI(); });
betUpBtn.addEventListener('click', () => { bet = Math.min(bankroll || 25, bet + 25); syncUI(); });
resetBtn.addEventListener('click', () => { bankroll = DEFAULT_BANKROLL; bet = 25; statusEl.textContent = 'Bankroll reset to $1000.'; syncUI(); });
paytableBtn.addEventListener('click', () => paytableModal.showModal());
closePaytableBtn.addEventListener('click', () => paytableModal.close());
paytableModal.addEventListener('click', (e) => { if (e.target === paytableModal) paytableModal.close(); });
spinBtn.addEventListener('click', spin);
window.addEventListener('keydown', (e) => { if (e.code === 'Space' && !e.repeat && !paytableModal.open) { e.preventDefault(); spin(); } });
