const CELL_H = 112;
const REEL_LEN = 34;
const LAND_INDEX = REEL_LEN - 3;

const SYMBOLS = [
  { id: 'SEVEN',   label: '777',     glyph: '7',   payout3: 50, weight: 2 },
  { id: 'DIAMOND', label: 'DIAMOND', glyph: '◆',   payout3: 25, weight: 4 },
  { id: 'BAR',     label: 'BAR',     glyph: 'BAR', payout3: 15, weight: 7 },
  { id: 'BELL',    label: 'BELL',    glyph: '🔔',  payout3: 10, weight: 10 },
  { id: 'CHERRY',  label: 'CHERRY',  glyph: '🍒',  payout3: 6,  weight: 16 },
  { id: 'LEMON',   label: 'LEMON',   glyph: '🍋',  payout3: 4,  weight: 18 },
];

const TOTAL_WEIGHT = SYMBOLS.reduce((sum, s) => sum + s.weight, 0);

function pickWeightedSymbol() {
  let r = Math.random() * TOTAL_WEIGHT;
  for (const s of SYMBOLS) {
    r -= s.weight;
    if (r <= 0) return s;
  }
  return SYMBOLS[SYMBOLS.length - 1];
}

function buildStrip(finalOutcome) {
  const strip = Array.from({ length: REEL_LEN }, pickWeightedSymbol);
  if (finalOutcome) strip[LAND_INDEX] = finalOutcome;
  return strip;
}

function renderStrip(el, strip) {
  el.innerHTML = strip
    .map((s) => `<div class="symbol-cell" data-id="${s.id}">${s.glyph}</div>`)
    .join('');
}

function easeOutQuart(t) {
  return 1 - Math.pow(1 - t, 4);
}

const audio = {
  ctx: null,
  ensure() {
    if (!this.ctx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new Ctx();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  },
  tick() {
    const ctx = this.ensure();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520 + Math.random() * 140, ctx.currentTime);
    gain.gain.setValueAtTime(0.035, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.03);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.035);
  },
  stop(idx) {
    const ctx = this.ensure();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(160 - idx * 18, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(55, ctx.currentTime + 0.12);
    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.14);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.15);
  },
  win(big = false) {
    const ctx = this.ensure();
    const notes = big ? [523.25, 659.25, 783.99, 1046.5, 1318.5] : [523.25, 659.25, 783.99];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const t = ctx.currentTime + i * 0.08;
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.05, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.28);
    });
  },
};

const reelEls = [0, 1, 2].map((i) => document.getElementById(`reel-${i}`));
const bankrollEl = document.getElementById('bankroll');
const betEl = document.getElementById('bet');
const statusEl = document.getElementById('status');
const spinBtn = document.getElementById('spin-btn');
const betDownBtn = document.getElementById('bet-down');
const betUpBtn = document.getElementById('bet-up');

let bankroll = Number(localStorage.getItem('vegas_bankroll') || 1000);
let bet = 25;
let spinning = false;

function syncUI() {
  bankrollEl.textContent = `$${bankroll}`;
  betEl.textContent = `$${bet}`;
  localStorage.setItem('vegas_bankroll', String(bankroll));
  betDownBtn.disabled = spinning || bet <= 25;
  betUpBtn.disabled = spinning || bet >= bankroll;
  spinBtn.disabled = spinning || bankroll < bet;
}

reelEls.forEach((el) => {
  renderStrip(el, buildStrip(SYMBOLS[0]));
  el.style.transform = `translate3d(0, ${-(LAND_INDEX - 1) * CELL_H}px, 0)`;
});
syncUI();

function evaluate(outcomes, currentBet) {
  const [a, b, c] = outcomes;
  if (a.id === b.id && b.id === c.id) {
    return { win: currentBet * a.payout3, label: `3x ${a.label}`, big: a.id === 'SEVEN' || a.payout3 >= 15 };
  }
  if (a.id === 'CHERRY' && b.id === 'CHERRY') {
    return { win: currentBet * 2, label: '2x CHERRY', big: false };
  }
  return { win: 0, label: '', big: false };
}

function spin() {
  if (spinning || bankroll < bet) return;
  spinning = true;
  bankroll -= bet;
  syncUI();
  statusEl.textContent = 'Spinning...';

  const currentBet = bet;
  const outcomes = [pickWeightedSymbol(), pickWeightedSymbol(), pickWeightedSymbol()];
  const durations = [1100, 1550, 2000];
  const startOffset = -1 * CELL_H;
  const endOffset = -(LAND_INDEX - 1) * CELL_H;

  let done = 0;

  reelEls.forEach((el, idx) => {
    renderStrip(el, buildStrip(outcomes[idx]));
    el.classList.add('spinning');
    const start = performance.now();
    let lastCell = -1;

    const step = (now) => {
      const t = Math.min(1, (now - start) / durations[idx]);
      const y = startOffset + (endOffset - startOffset) * easeOutQuart(t);
      el.style.transform = `translate3d(0, ${y}px, 0)`;

      const cell = Math.floor(Math.abs(y) / CELL_H);
      if (cell !== lastCell) {
        lastCell = cell;
        audio.tick();
      }

      if (t < 1) {
        requestAnimationFrame(step);
      } else {
        el.classList.remove('spinning');
        audio.stop(idx);
        done += 1;

        if (done === 3) {
          const res = evaluate(outcomes, currentBet);
          if (res.win > 0) {
            bankroll += res.win;
            statusEl.textContent = `${res.label} — WON $${res.win}!`;
            audio.win(res.big);
          } else {
            statusEl.textContent = 'No hit on payline — spin again.';
          }
          spinning = false;
          syncUI();
        }
      }
    };

    requestAnimationFrame(step);
  });
}

betDownBtn.addEventListener('click', () => {
  bet = Math.max(25, bet - 25);
  syncUI();
});

betUpBtn.addEventListener('click', () => {
  bet = Math.min(bankroll || 25, bet + 25);
  syncUI();
});

spinBtn.addEventListener('click', spin);
window.addEventListener('keydown', (e) => {
  if (e.code === 'Space') {
    e.preventDefault();
    spin();
  }
});
