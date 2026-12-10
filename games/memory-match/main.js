/* Memory Match — plain HTML/CSS/JS, no dependencies. */
(() => {
  'use strict';

  // ---------- Settings (easy to tweak) ----------
  const CONFIG = {
    symbols: ['🍎', '🐶', '🚀', '🌈', '🎸', '⚽', '🍕', '🦋'], // 8 pairs
    mismatchDelay: 900,   // ms before non-matching cards flip back
    flipDuration: 450,    // ms, keep in sync with --flip-ms in style.css
    bestKey: 'memory-match-best',
  };
  const TOTAL_PAIRS = CONFIG.symbols.length;

  // ---------- DOM ----------
  const $ = (id) => document.getElementById(id);
  const els = {
    board: $('board'),
    moves: $('moves'),
    pairs: $('pairs'),
    time: $('time'),
    hint: $('hint'),
    overlay: $('winOverlay'),
    finalMoves: $('finalMoves'),
    finalTime: $('finalTime'),
    bestText: $('bestText'),
    restart: $('restartBtn'),
    playAgain: $('playAgainBtn'),
    confetti: $('confetti'),
  };

  // ---------- State ----------
  const state = {
    flipped: [],      // cards currently face up and not yet resolved (max 2)
    locked: false,    // true while a mismatched pair is waiting to flip back
    moves: 0,
    matched: 0,
    startTime: 0,
    elapsed: 0,
    timerId: null,
    pendingTimeouts: [],
  };

  // ---------- Helpers ----------
  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function formatTime(ms) {
    const total = Math.floor(ms / 1000);
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  }

  function later(fn, ms) {
    const id = setTimeout(() => {
      state.pendingTimeouts = state.pendingTimeouts.filter((t) => t !== id);
      fn();
    }, ms);
    state.pendingTimeouts.push(id);
  }

  function bump(el) {
    el.classList.remove('bump');
    void el.offsetWidth; // restart the animation
    el.classList.add('bump');
  }

  // ---------- Timer ----------
  function startTimer() {
    if (state.timerId) return;
    state.startTime = performance.now();
    state.timerId = setInterval(updateTime, 250);
  }

  function stopTimer() {
    if (state.timerId) {
      updateTime();
      clearInterval(state.timerId);
      state.timerId = null;
    }
  }

  function updateTime() {
    state.elapsed = performance.now() - state.startTime;
    els.time.textContent = formatTime(state.elapsed);
  }

  // ---------- Rendering ----------
  function createCard(symbol, index) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'card';
    card.dataset.symbol = symbol;
    card.style.setProperty('--i', index);
    card.setAttribute('aria-label', 'Hidden card');
    card.innerHTML = `
      <div class="card-inner">
        <div class="card-face card-back"></div>
        <div class="card-face card-front"><span>${symbol}</span></div>
      </div>`;
    return card;
  }

  function renderStats() {
    els.moves.textContent = state.moves;
    els.pairs.textContent = state.matched;
  }

  function setHint(text) {
    els.hint.textContent = text;
  }

  // ---------- Game flow ----------
  function newGame() {
    state.pendingTimeouts.forEach(clearTimeout);
    state.pendingTimeouts = [];
    clearInterval(state.timerId);
    Object.assign(state, {
      flipped: [], locked: false, moves: 0, matched: 0,
      startTime: 0, elapsed: 0, timerId: null,
    });

    els.overlay.hidden = true;
    els.confetti.innerHTML = '';
    els.time.textContent = '0:00';
    renderStats();
    setHint('Tap a card to begin');

    const deck = shuffle([...CONFIG.symbols, ...CONFIG.symbols]);
    const frag = document.createDocumentFragment();
    deck.forEach((symbol, i) => frag.appendChild(createCard(symbol, i)));
    els.board.replaceChildren(frag);

    els.board.classList.add('dealing');
    later(() => els.board.classList.remove('dealing'), 16 * 35 + 500);
  }

  function onBoardClick(e) {
    const card = e.target.closest('.card');
    if (!card || !els.board.contains(card)) return;
    flipCard(card);
  }

  function flipCard(card) {
    if (state.locked) return;
    if (card.classList.contains('matched') || card.classList.contains('flipped')) return;
    if (state.flipped.length >= 2) return;

    startTimer();
    card.classList.add('flipped');
    card.setAttribute('aria-label', `Card ${card.dataset.symbol}`);
    state.flipped.push(card);

    if (state.flipped.length === 1) {
      setHint('Now find its match');
      return;
    }

    // Two cards up: this counts as one move.
    state.moves++;
    renderStats();
    bump(els.moves);
    checkPair();
  }

  function checkPair() {
    const [a, b] = state.flipped;
    if (a.dataset.symbol === b.dataset.symbol) {
      onMatch(a, b);
    } else {
      onMismatch(a, b);
    }
  }

  function onMatch(a, b) {
    state.flipped = [];
    state.matched++;
    [a, b].forEach((card) => {
      card.classList.add('matched');
      card.disabled = true;
      card.setAttribute('aria-label', `Matched ${card.dataset.symbol}`);
    });
    later(() => {
      [a, b].forEach(burstSparkles);
      renderStats();
      bump(els.pairs);
    }, CONFIG.flipDuration);

    if (state.matched === TOTAL_PAIRS) {
      stopTimer();
      setHint('');
      later(showWin, CONFIG.flipDuration + 700);
    } else {
      setHint('Nice! Keep going');
    }
  }

  function onMismatch(a, b) {
    state.locked = true;
    setHint('Not a match…');
    later(() => {
      a.classList.add('wrong');
      b.classList.add('wrong');
    }, CONFIG.flipDuration);

    later(() => {
      [a, b].forEach((card) => {
        card.classList.remove('flipped', 'wrong');
        card.setAttribute('aria-label', 'Hidden card');
      });
      state.flipped = [];
      state.locked = false;
      setHint('Try another pair');
    }, CONFIG.flipDuration + CONFIG.mismatchDelay);
  }

  // ---------- Effects ----------
  const SPARK_COLORS = ['#ffd166', '#2ee59d', '#ff5ca8', '#7c5cff', '#4cc9f0'];

  function burstSparkles(card) {
    const count = 10;
    for (let i = 0; i < count; i++) {
      const s = document.createElement('span');
      s.className = 'sparkle';
      const angle = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const dist = 40 + Math.random() * 30;
      s.style.setProperty('--dx', `${Math.cos(angle) * dist}px`);
      s.style.setProperty('--dy', `${Math.sin(angle) * dist}px`);
      s.style.setProperty('--c', SPARK_COLORS[i % SPARK_COLORS.length]);
      card.appendChild(s);
      s.addEventListener('animationend', () => s.remove(), { once: true });
    }
  }

  function launchConfetti() {
    const frag = document.createDocumentFragment();
    for (let i = 0; i < 90; i++) {
      const c = document.createElement('i');
      c.style.left = `${Math.random() * 100}vw`;
      c.style.background = SPARK_COLORS[i % SPARK_COLORS.length];
      c.style.animationDuration = `${2.2 + Math.random() * 1.8}s`;
      c.style.animationDelay = `${Math.random() * 0.8}s`;
      c.style.transform = `rotate(${Math.random() * 360}deg)`;
      c.addEventListener('animationend', () => c.remove(), { once: true });
      frag.appendChild(c);
    }
    els.confetti.appendChild(frag);
  }

  // ---------- Win ----------
  function loadBest() {
    try { return JSON.parse(localStorage.getItem(CONFIG.bestKey)); } catch { return null; }
  }

  function saveBest(best) {
    try { localStorage.setItem(CONFIG.bestKey, JSON.stringify(best)); } catch { /* storage unavailable */ }
  }

  function showWin() {
    els.finalMoves.textContent = state.moves;
    els.finalTime.textContent = formatTime(state.elapsed);

    // Best = fewest moves, then fastest time.
    const best = loadBest();
    const isBetter = !best || state.moves < best.moves ||
      (state.moves === best.moves && state.elapsed < best.time);
    if (isBetter) {
      saveBest({ moves: state.moves, time: state.elapsed });
      els.bestText.textContent = best ? '★ New best score!' : '★ First win recorded!';
      els.bestText.classList.add('new');
    } else {
      els.bestText.textContent = `Best: ${best.moves} moves in ${formatTime(best.time)}`;
      els.bestText.classList.remove('new');
    }

    els.overlay.hidden = false;
    launchConfetti();
    els.playAgain.focus();
  }

  // ---------- Events ----------
  els.board.addEventListener('click', onBoardClick);
  els.restart.addEventListener('click', newGame);
  els.playAgain.addEventListener('click', newGame);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !els.overlay.hidden) newGame();
  });

  newGame();
})();
