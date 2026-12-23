/* Sudoku – Oberfläche */
(function () {
  'use strict';
  const E = window.SudokuEngine;
  const $ = (id) => document.getElementById(id);
  const LEVEL_NAMES = { leicht: 'Leicht', mittel: 'Mittel', schwer: 'Schwer' };
  const store = {
    get(k, d) { try { const v = localStorage.getItem('sudoku.' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('sudoku.' + k, JSON.stringify(v)); } catch (e) { /* voll oder gesperrt */ } }
  };

  let settings = Object.assign({ showErrors: true, highlight: true, autoNotes: true, theme: 'light', fullscreen: true }, store.get('settings', {}));
  const darkQuery = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  function applyTheme() {
    const dark = settings.theme === 'dark' || (settings.theme === 'auto' && darkQuery && darkQuery.matches);
    document.documentElement.dataset.mode = dark ? 'dark' : 'light';
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = dark ? '#121316' : '#F6F4EF';
  }
  applyTheme();
  if (darkQuery && darkQuery.addEventListener) darkQuery.addEventListener('change', applyTheme);
  let stats = store.get('stats', {});
  let game = store.get('game', null);
  let sel = -1, notesMode = false, paused = false, currentHint = null, timer = null;

  // ---------- Hilfen ----------
  const fmt = (s) => { const m = Math.floor(s / 60), x = s % 60; return (m < 10 ? '0' : '') + m + ':' + (x < 10 ? '0' : '') + x; };
  const ROW = E.ROW, COL = E.COL, BOX = E.BOX;
  const valueAt = (i) => game.puzzle[i] || game.values[i];
  const grid = () => game.values.map((v, i) => game.puzzle[i] || v);
  const save = () => { if (game) store.set('game', game); };

  // ---------- Bildschirme ----------
  const screens = ['start', 'game', 'win', 'page'];
  function show(name) {
    for (const s of screens) $('screen-' + s).hidden = s !== name;
    if (name === 'game') startTimer(); else stopTimer();
    if (name === 'start') renderStart();
    window.scrollTo(0, 0);
  }

  // ---------- Start ----------
  document.querySelectorAll('.dots').forEach((el) => {
    const n = +el.dataset.n;
    el.innerHTML = [0, 1, 2].map((i) => '<span style="width:8px;height:8px;border-radius:4px;background:' + (i < n ? 'var(--accent)' : 'var(--line)') + '"></span>').join('');
    el.setAttribute('aria-hidden', 'true');
  });
  function renderStart() {
    const has = game && !game.done;
    $('resume').hidden = !has;
    if (!has) return;
    const empty = game.puzzle.filter((v) => !v).length;
    const filled = game.values.filter((v, i) => v && !game.puzzle[i] && v === game.solution[i]).length;
    const pct = empty ? Math.round((filled / empty) * 100) : 0;
    $('resume-time').textContent = fmt(game.time);
    $('resume-title').textContent = LEVEL_NAMES[game.level] + ' · ' + pct + ' % gelöst';
    $('resume-bar').style.width = pct + '%';
  }

  function newGame(level) {
    if (game && !game.done && game.values.some((v) => v)) { askLeave(level); return; }
    startNew(level);
  }
  function startNew(level) {
    $('confirm').hidden = true;
    $('busy').hidden = false;
    setTimeout(() => {
      const r = E.generate(level);
      game = { level, puzzle: r.puzzle, solution: r.solution, values: Array(81).fill(0), notes: Array(81).fill(0),
        time: 0, mistakes: 0, hints: 0, history: [], done: false };
      sel = -1; notesMode = false; paused = false;
      save();
      $('busy').hidden = true;
      openGame();
    }, 30);
  }
  let pendingLevel = null;
  function askLeave(level) { pendingLevel = level; $('confirm').hidden = false; $('confirm-yes').focus(); }

  // ---------- Spielfeld ----------
  const board = $('board'), cells = [];
  for (let i = 0; i < 81; i++) {
    const b = document.createElement('button');
    b.className = 'cell r' + ROW(i) + ' c' + COL(i);
    b.setAttribute('role', 'gridcell');
    b.addEventListener('click', () => { if (!paused) { sel = i; render(); } });
    board.appendChild(b); cells.push(b);
  }
  const pad = $('pad'), keys = [];
  for (let d = 1; d <= 9; d++) {
    const k = document.createElement('button');
    k.className = 'key';
    k.innerHTML = '<b>' + d + '</b><small></small>';
    k.setAttribute('aria-label', 'Zahl ' + d);
    k.addEventListener('click', () => input(d));
    pad.appendChild(k); keys.push(k);
  }

  function openGame() {
    $('game-level').textContent = LEVEL_NAMES[game.level];
    $('pause-cover').hidden = true; paused = false;
    show('game'); render();
  }

  function render() {
    if (!game) return;
    const g = grid();
    const hc = currentHint;
    const selVal = sel >= 0 ? g[sel] : 0;
    const hlUnit = hc ? new Set(hc.highlight) : null;
    for (let i = 0; i < 81; i++) {
      const c = cells[i], v = g[i], given = !!game.puzzle[i];
      const wrong = settings.showErrors && !given && v && v !== game.solution[i];
      const cls = ['cell', 'r' + ROW(i), 'c' + COL(i)];
      if (given) cls.push('given');
      if (hc) {
        if (i === hc.cell) cls.push('h-cell');
        else if (hc.sameDigit && v === hc.sameDigit) cls.push('h-same');
        else if (hlUnit.has(i)) cls.push('h-unit');
        if (wrong && i !== hc.cell) cls.push('wrong');
      } else {
        if (settings.highlight && sel >= 0 && i !== sel && (ROW(i) === ROW(sel) || COL(i) === COL(sel) || BOX(i) === BOX(sel))) cls.push('rel');
        if (settings.highlight && selVal && v === selVal && i !== sel) cls.push('same');
        if (wrong) cls.push('wrong');
        if (i === sel) cls.push('sel');
      }
      c.className = cls.join(' ');
      if (v) c.textContent = v;
      else if (game.notes[i]) {
        let h = '<span class="notes" aria-hidden="true">';
        for (let d = 1; d <= 9; d++) h += '<span>' + (game.notes[i] & (1 << d) ? d : '') + '</span>';
        c.innerHTML = h + '</span>';
      } else c.textContent = '';
      c.setAttribute('aria-label', 'Zeile ' + (ROW(i) + 1) + ', Spalte ' + (COL(i) + 1) + (v ? ', ' + v : ', leer') + (wrong ? ', falsch' : ''));
      c.setAttribute('aria-selected', i === sel ? 'true' : 'false');
    }
    const counts = Array(10).fill(0);
    g.forEach((v) => counts[v]++);
    keys.forEach((k, n) => {
      const left = Math.max(0, 9 - counts[n + 1]);
      k.querySelector('small').textContent = left ? 'noch ' + left : '';
      k.classList.toggle('done', left === 0);
    });
    pad.classList.toggle('notes-mode', notesMode);
    $('notes-btn').setAttribute('aria-pressed', notesMode ? 'true' : 'false');
    $('notes-label').textContent = 'Notizen';
    $('info-mistakes').textContent = 'Fehler: ' + game.mistakes;
    $('info-hints').textContent = 'Tipps: ' + game.hints;
    $('game-time').textContent = fmt(game.time);
  }

  function snapshot() {
    game.history.push({ v: game.values.slice(), n: game.notes.slice() });
    if (game.history.length > 200) game.history.shift();
  }

  function setValue(i, d) {
    game.values[i] = d; game.notes[i] = 0;
    if (d && settings.autoNotes) for (const p of E.PEERS[i]) game.notes[p] &= ~(1 << d);
    if (d && d !== game.solution[i]) game.mistakes++;
  }

  function input(d) {
    if (!game || paused || game.done || sel < 0 || game.puzzle[sel]) return;
    snapshot();
    if (notesMode) {
      if (game.values[sel]) { game.history.pop(); return; }
      game.notes[sel] ^= (1 << d);
    } else {
      setValue(sel, game.values[sel] === d ? 0 : d);
    }
    after();
  }

  function erase() {
    if (!game || paused || sel < 0 || game.puzzle[sel]) return;
    if (!game.values[sel] && !game.notes[sel]) return;
    snapshot(); game.values[sel] = 0; game.notes[sel] = 0; after();
  }

  function undo() {
    if (!game || paused) return;
    const h = game.history.pop();
    if (!h) return;
    game.values = h.v; game.notes = h.n; after();
  }

  function after() {
    save(); render();
    if (grid().every((v, i) => v === game.solution[i])) win();
  }

  // ---------- Tipps ----------
  function showHint() {
    if (!game || paused || game.done) return;
    const h = E.hint(grid(), game.solution);
    currentHint = h; sel = h.cell;
    $('sheet-tech').textContent = 'Technik: ' + h.technique;
    $('sheet-title').textContent = h.title;
    $('sheet-pre').innerHTML = '';
    (h.pre || []).forEach((t) => { const p = document.createElement('p'); p.textContent = t; $('sheet-pre').appendChild(p); });
    $('sheet-facts').innerHTML = '';
    (h.facts || []).forEach((f) => {
      const row = document.createElement('div'); row.className = 'fact';
      const a = document.createElement('span'); a.textContent = f.where;
      const b = document.createElement('span'); b.textContent = f.nums || '–';
      row.append(a, b); $('sheet-facts').appendChild(row);
    });
    $('sheet-text').textContent = h.text;
    if (h.kind === 'wrong') { $('sheet-apply').textContent = 'Entfernen'; $('sheet-self').textContent = 'Selbst ändern'; }
    else { $('sheet-apply').textContent = h.digit + ' eintragen'; $('sheet-self').textContent = 'Selbst eintragen'; }
    game.hints++; save();
    $('sheet').hidden = false; $('sheet-backdrop').hidden = false;
    render();
    liftBoard(h.cell);
    $('sheet-apply').focus({ preventScroll: true });
  }
  // Schiebt das Spielfeld hoch, damit das Tipp-Fenster das gelbe Feld nicht verdeckt.
  function liftBoard(cell) {
    const screen = $('screen-game');
    screen.style.transform = '';
    const top = window.innerHeight - $('sheet').offsetHeight - 8;
    const b = board.getBoundingClientRect(), c = cells[cell].getBoundingClientRect();
    const shift = Math.max(0, Math.min(b.bottom - top, b.top - 8), c.bottom - top);
    if (shift) screen.style.transform = 'translateY(' + -Math.ceil(shift) + 'px)';
  }
  function closeHint(apply) {
    const h = currentHint;
    currentHint = null;
    $('sheet').hidden = true; $('sheet-backdrop').hidden = true;
    $('screen-game').style.transform = '';
    if (apply && h) {
      snapshot();
      if (h.kind === 'wrong') { game.values[h.cell] = 0; game.notes[h.cell] = 0; }
      else setValue(h.cell, h.digit);
      sel = h.cell;
      after();
    } else render();
  }

  // ---------- Zeit ----------
  function startTimer() {
    stopTimer();
    timer = setInterval(() => {
      if (!game || game.done || paused || document.hidden) return;
      game.time++;
      $('game-time').textContent = fmt(game.time);
      if (game.time % 5 === 0) save();
    }, 1000);
  }
  function stopTimer() { if (timer) clearInterval(timer); timer = null; save(); }
  function setPaused(p) { paused = p; $('pause-cover').hidden = !p; }

  // ---------- Gewonnen ----------
  function win() {
    game.done = true; save();
    const s = stats[game.level] || { won: 0, best: null, totalTime: 0 };
    const newBest = s.best === null || game.time < s.best;
    s.won++; s.totalTime += game.time; if (newBest) s.best = game.time;
    stats[game.level] = s; store.set('stats', stats);
    $('win-sub').textContent = 'Du hast das Rätsel „' + LEVEL_NAMES[game.level] + '“ gelöst.';
    $('win-time').textContent = fmt(game.time);
    $('win-hints').textContent = game.hints;
    $('win-hints-label').textContent = game.hints === 1 ? 'Tipp' : 'Tipps';
    $('win-mistakes').textContent = game.mistakes;
    $('win-best').innerHTML = newBest && s.won > 1 ? '<strong>Neue Bestzeit!</strong>'
      : 'Deine beste Zeit auf „' + LEVEL_NAMES[game.level] + '“: <strong>' + fmt(s.best) + '</strong>';
    show('win');
  }

  // ---------- Infoseiten ----------
  function page(title, html) {
    $('page-title').textContent = title;
    $('page-body').innerHTML = html;
    show('page');
  }
  function showHelp() {
    page('Anleitung',
      '<h3>Das Ziel</h3><p>Fülle alle leeren Felder mit den Zahlen 1 bis 9. In jeder Zeile, jeder Spalte und jedem der neun 3×3-Blöcke darf jede Zahl genau einmal vorkommen.</p>' +
      '<h3>So spielst du</h3><p>Tippe ein Feld an und dann eine Zahl unten. Dieselbe Zahl noch einmal tippen nimmt sie wieder heraus.</p>' +
      '<h3>Notizen</h3><p>Mit „Notizen“ kannst du kleine Merkzahlen in ein Feld schreiben. Trägst du später eine Zahl ein, verschwindet sie automatisch aus den Notizen der Nachbarfelder.</p>' +
      '<h3>Tipps</h3><p>Der Tipp-Knopf zeigt dir das nächste Feld, das sich sicher bestimmen lässt, und erklärt in Worten, warum. Du kannst die Zahl dann selbst eintragen oder eintragen lassen.</p>' +
      '<h3>Fehler</h3><p>Falsche Zahlen werden orange markiert. Das kannst du in den Einstellungen ausschalten.</p>');
  }
  function showStats() {
    let h = '';
    for (const lv of ['leicht', 'mittel', 'schwer']) {
      const s = stats[lv] || { won: 0, best: null, totalTime: 0 };
      h += '<h3>' + LEVEL_NAMES[lv] + '</h3><div class="stat-grid">' +
        '<div><b>' + s.won + '</b><small>gelöst</small></div>' +
        '<div><b>' + (s.best === null ? '–' : fmt(s.best)) + '</b><small>Bestzeit</small></div>' +
        '<div><b>' + (s.won ? fmt(Math.round(s.totalTime / s.won)) : '–') + '</b><small>Durchschnitt</small></div></div>';
    }
    page('Statistik', h);
  }
  function showSettings() {
    const row = (key, label, sub) => '<label class="setting"><span>' + label + '<small>' + sub + '</small></span><input type="checkbox" data-setting="' + key + '"' + (settings[key] ? ' checked' : '') + '></label>';
    const themes = [['light', 'Hell'], ['dark', 'Dunkel'], ['auto', 'Automatisch']];
    page('Einstellungen',
      '<div class="setting-block"><span>Erscheinungsbild<small class="muted" style="display:block;font-size:13px">„Automatisch“ folgt der Einstellung des Handys</small></span>' +
      '<div class="segmented" role="group" aria-label="Erscheinungsbild">' +
      themes.map(([k, l]) => '<button data-theme-choice="' + k + '" aria-pressed="' + (settings.theme === k) + '">' + l + '</button>').join('') + '</div></div>' +
      row('showErrors', 'Fehler anzeigen', 'Falsche Zahlen orange markieren') +
      row('highlight', 'Hervorheben', 'Zeile, Spalte, Block und gleiche Zahlen markieren') +
      row('fullscreen', 'Vollbild', 'Navigationsleiste und Statusleiste des Handys ausblenden') +
      row('autoNotes', 'Notizen aufräumen', 'Notizen automatisch entfernen, wenn eine Zahl gesetzt wird'));
    $('page-body').querySelectorAll('input[data-setting]').forEach((inp) => {
      inp.addEventListener('change', () => {
        settings[inp.dataset.setting] = inp.checked; store.set('settings', settings);
        if (inp.dataset.setting === 'fullscreen') { if (inp.checked) goFullscreen(); else if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); }
      });
    });
    $('page-body').querySelectorAll('[data-theme-choice]').forEach((btn) => {
      btn.addEventListener('click', () => {
        settings.theme = btn.dataset.themeChoice; store.set('settings', settings); applyTheme();
        $('page-body').querySelectorAll('[data-theme-choice]').forEach((x) => x.setAttribute('aria-pressed', x === btn ? 'true' : 'false'));
      });
    });
  }

  // ---------- Ereignisse ----------
  document.addEventListener('click', (e) => {
    const lv = e.target.closest('[data-level]');
    if (lv) { newGame(lv.dataset.level); return; }
    const a = e.target.closest('[data-action]');
    if (!a) return;
    switch (a.dataset.action) {
      case 'resume': openGame(); break;
      case 'home': currentHint = null; show('start'); break;
      case 'pause': setPaused(true); break;
      case 'unpause': setPaused(false); break;
      case 'undo': undo(); break;
      case 'erase': erase(); break;
      case 'notes': notesMode = !notesMode; render(); break;
      case 'hint': showHint(); break;
      case 'hint-apply': closeHint(true); break;
      case 'hint-self': closeHint(false); break;
      case 'again': startNew(game ? game.level : 'mittel'); break;
      case 'confirm-yes': startNew(pendingLevel); break;
      case 'confirm-no': $('confirm').hidden = true; break;
      case 'help': showHelp(); break;
      case 'stats': showStats(); break;
      case 'settings': showSettings(); break;
    }
  });
  $('sheet-backdrop').addEventListener('click', () => closeHint(false));

  // Tastatur (für Tablets mit Tastatur oder den PC)
  document.addEventListener('keydown', (e) => {
    if ($('screen-game').hidden || !game) return;
    if (!$('sheet').hidden) { if (e.key === 'Escape') closeHint(false); return; }
    if (e.key >= '1' && e.key <= '9') { input(+e.key); e.preventDefault(); return; }
    if (e.key === 'Backspace' || e.key === 'Delete' || e.key === '0') { erase(); e.preventDefault(); return; }
    if (e.key === 'n' || e.key === 'N') { notesMode = !notesMode; render(); return; }
    const mv = { ArrowUp: -9, ArrowDown: 9, ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (mv) { sel = sel < 0 ? 0 : Math.min(80, Math.max(0, sel + mv)); render(); cells[sel].focus(); e.preventDefault(); }
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });

  // ---------- Vollbild (blendet die Android-Leisten aus) ----------
  function goFullscreen() {
    const el = document.documentElement;
    if (!settings.fullscreen || document.fullscreenElement || !el.requestFullscreen) return;
    if (window.matchMedia && !window.matchMedia('(pointer: coarse)').matches) return; // nur auf Touch-Geräten
    el.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
  }
  document.addEventListener('pointerup', goFullscreen, true);

  // ---------- Offline-Unterstützung ----------
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
  }

  show('start');
})();
