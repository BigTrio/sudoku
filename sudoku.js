/* Sudoku-Engine: Generator, Löser, Schwierigkeitsbewertung und erklärte Tipps.
   Gitter = Array mit 81 Zahlen (0 = leer). Kandidaten als Bitmaske (Bit d = Ziffer d). */
(function (root) {
  'use strict';

  const ROW = (i) => Math.floor(i / 9);
  const COL = (i) => i % 9;
  const BOX = (i) => Math.floor(ROW(i) / 3) * 3 + Math.floor(COL(i) / 3);
  const ALL = 0x3fe;

  const UNITS = [];
  for (let r = 0; r < 9; r++) UNITS.push({ kind: 'row', idx: r, cells: [...Array(9)].map((_, c) => r * 9 + c) });
  for (let c = 0; c < 9; c++) UNITS.push({ kind: 'col', idx: c, cells: [...Array(9)].map((_, r) => r * 9 + c) });
  for (let b = 0; b < 9; b++) {
    const r0 = Math.floor(b / 3) * 3, c0 = (b % 3) * 3, cells = [];
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) cells.push((r0 + r) * 9 + c0 + c);
    UNITS.push({ kind: 'box', idx: b, cells });
  }
  const PEERS = [...Array(81)].map((_, i) => {
    const s = new Set();
    for (const u of UNITS) if (u.cells.includes(i)) for (const p of u.cells) if (p !== i) s.add(p);
    return [...s];
  });

  const bitCount = (m) => { let n = 0; while (m) { m &= m - 1; n++; } return n; };
  const digitsOf = (m) => { const out = []; for (let d = 1; d <= 9; d++) if (m & (1 << d)) out.push(d); return out; };
  const firstDigit = (m) => { for (let d = 1; d <= 9; d++) if (m & (1 << d)) return d; return 0; };
  const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

  function candMask(g, i) {
    if (g[i]) return 0;
    let m = ALL;
    for (const p of PEERS[i]) m &= ~(1 << g[p]);
    return m;
  }

  // Zählt Lösungen bis limit; schreibt die erste Lösung nach out (falls übergeben).
  function countSolutions(grid, limit, out) {
    const g = grid.slice();
    let count = 0;
    (function rec() {
      let best = -1, bestMask = 0, bestN = 10;
      for (let i = 0; i < 81; i++) {
        if (g[i]) continue;
        const m = candMask(g, i), n = bitCount(m);
        if (n === 0) return;
        if (n < bestN) { best = i; bestMask = m; bestN = n; if (n === 1) break; }
      }
      if (best < 0) { count++; if (out && count === 1) for (let i = 0; i < 81; i++) out[i] = g[i]; return; }
      for (const d of digitsOf(bestMask)) {
        g[best] = d; rec(); if (count >= limit) break;
      }
      g[best] = 0;
    })();
    return count;
  }

  function randomSolution() {
    const g = Array(81).fill(0);
    (function rec() {
      let best = -1, bestMask = 0, bestN = 10;
      for (let i = 0; i < 81; i++) {
        if (g[i]) continue;
        const m = candMask(g, i), n = bitCount(m);
        if (n === 0) return false;
        if (n < bestN) { best = i; bestMask = m; bestN = n; }
      }
      if (best < 0) return true;
      for (const d of shuffle(digitsOf(bestMask))) { g[best] = d; if (rec()) return true; }
      g[best] = 0; return false;
    })();
    return g;
  }

  // ---------- Logische Lösungsschritte (wie ein Mensch) ----------
  // Stufe: 1 = versteckter Einer im Block, 2 = nackter Einer / versteckter Einer in Zeile/Spalte,
  // 3 = Block-Zeile/Spalte-Wechselwirkung, 4 = Paare.
  function initCands(g) { return g.map((_, i) => candMask(g, i)); }

  function findStep(g, cm) {
    // Versteckter Einer im Block, dann nackter Einer, dann Zeile/Spalte.
    const hidden = (kinds) => {
      for (const u of UNITS) {
        if (!kinds.includes(u.kind)) continue;
        for (let d = 1; d <= 9; d++) {
          const bit = 1 << d; let pos = -1, n = 0, present = false;
          for (const i of u.cells) { if (g[i] === d) { present = true; break; } if (cm[i] & bit) { pos = i; n++; } }
          if (!present && n === 1 && bitCount(cm[pos]) > 1) return { type: 'hidden', cell: pos, digit: d, unit: u, level: u.kind === 'box' ? 1 : 2 };
        }
      }
      return null;
    };
    let s = hidden(['box']);
    if (s) return s;
    for (let i = 0; i < 81; i++) if (!g[i] && bitCount(cm[i]) === 1) return { type: 'naked', cell: i, digit: firstDigit(cm[i]), level: 2 };
    s = hidden(['row', 'col']);
    if (s) return s;

    // Block/Linie-Wechselwirkung
    for (const u of UNITS) {
      for (let d = 1; d <= 9; d++) {
        const bit = 1 << d, cells = u.cells.filter((i) => cm[i] & bit);
        if (cells.length < 2) continue;
        if (u.kind === 'box') {
          for (const kind of ['row', 'col']) {
            const f = kind === 'row' ? ROW : COL, v = f(cells[0]);
            if (!cells.every((i) => f(i) === v)) continue;
            const line = UNITS.find((x) => x.kind === kind && x.idx === v);
            const elims = line.cells.filter((i) => BOX(i) !== u.idx && (cm[i] & bit)).map((i) => [i, d]);
            if (elims.length) return { type: 'elim', tech: 'pointing', digit: d, box: u, line, cells, elims, level: 3 };
          }
        } else {
          const b = BOX(cells[0]);
          if (!cells.every((i) => BOX(i) === b)) continue;
          const box = UNITS[18 + b];
          const elims = box.cells.filter((i) => !u.cells.includes(i) && (cm[i] & bit)).map((i) => [i, d]);
          if (elims.length) return { type: 'elim', tech: 'claiming', digit: d, box, line: u, cells, elims, level: 3 };
        }
      }
    }
    // Nackte Paare
    for (const u of UNITS) {
      const two = u.cells.filter((i) => !g[i] && bitCount(cm[i]) === 2);
      for (let a = 0; a < two.length; a++) for (let b = a + 1; b < two.length; b++) {
        const m = cm[two[a]];
        if (cm[two[b]] !== m) continue;
        const elims = [];
        for (const i of u.cells) if (i !== two[a] && i !== two[b]) for (const d of digitsOf(cm[i] & m)) elims.push([i, d]);
        if (elims.length) return { type: 'elim', tech: 'nakedPair', unit: u, cells: [two[a], two[b]], digits: digitsOf(m), elims, level: 4 };
      }
    }
    // Versteckte Paare
    for (const u of UNITS) {
      const where = {};
      for (let d = 1; d <= 9; d++) {
        if (u.cells.some((i) => g[i] === d)) continue;
        const cs = u.cells.filter((i) => cm[i] & (1 << d));
        if (cs.length === 2) where[d] = cs;
      }
      const ds = Object.keys(where).map(Number);
      for (let a = 0; a < ds.length; a++) for (let b = a + 1; b < ds.length; b++) {
        const A = where[ds[a]], B = where[ds[b]];
        if (A[0] !== B[0] || A[1] !== B[1]) continue;
        const keep = (1 << ds[a]) | (1 << ds[b]), elims = [];
        for (const i of A) for (const d of digitsOf(cm[i] & ~keep)) elims.push([i, d]);
        if (elims.length) return { type: 'elim', tech: 'hiddenPair', unit: u, cells: A, digits: [ds[a], ds[b]], elims, level: 4 };
      }
    }
    return null;
  }

  function applyStep(g, cm, s) {
    if (s.type === 'elim') { for (const [i, d] of s.elims) cm[i] &= ~(1 << d); return; }
    g[s.cell] = s.digit; cm[s.cell] = 0;
    for (const p of PEERS[s.cell]) cm[p] &= ~(1 << s.digit);
  }

  // Liefert die höchste benötigte Stufe oder 99, wenn logisch nicht lösbar.
  function rate(puzzle) {
    const g = puzzle.slice(), cm = initCands(g);
    let max = 0;
    for (let guard = 0; guard < 1000; guard++) {
      if (g.every((v) => v)) return max;
      const s = findStep(g, cm);
      if (!s) return 99;
      max = Math.max(max, s.level);
      applyStep(g, cm, s);
    }
    return 99;
  }

  const LEVELS = {
    leicht: { minClues: 38, maxLevel: 2, needLevel: 0 },
    mittel: { minClues: 28, maxLevel: 2, needLevel: 2 },
    schwer: { minClues: 22, maxLevel: 4, needLevel: 3 }
  };

  function makePuzzle(solution, cfg) {
    const p = solution.slice();
    let clues = 81;
    for (const i of shuffle([...Array(41).keys()])) {
      if (clues <= cfg.minClues) break;
      const j = 80 - i, pair = i === j ? [i] : [i, j];
      const saved = pair.map((k) => p[k]);
      pair.forEach((k) => { p[k] = 0; });
      if (countSolutions(p, 2) !== 1 || rate(p) > cfg.maxLevel) pair.forEach((k, n) => { p[k] = saved[n]; });
      else clues -= pair.length;
    }
    return p;
  }

  function generate(levelName) {
    const cfg = LEVELS[levelName] || LEVELS.mittel;
    const t0 = Date.now();
    let fallback = null;
    for (let attempt = 0; attempt < 60; attempt++) {
      const solution = randomSolution();
      const puzzle = makePuzzle(solution, cfg);
      const lvl = rate(puzzle);
      const res = { puzzle, solution, rating: lvl };
      if (lvl >= cfg.needLevel && lvl <= cfg.maxLevel) return res;
      if (!fallback || lvl > fallback.rating) fallback = res;
      if (Date.now() - t0 > 4000) break;
    }
    return fallback;
  }

  // ---------- Erklärte Tipps ----------
  const BOXNAMES = ['oben links', 'oben in der Mitte', 'oben rechts', 'links in der Mitte', 'in der Mitte', 'rechts in der Mitte', 'unten links', 'unten in der Mitte', 'unten rechts'];
  const unitName = (u) => u.kind === 'row' ? 'Zeile ' + (u.idx + 1) : u.kind === 'col' ? 'Spalte ' + (u.idx + 1) : 'dem Block ' + BOXNAMES[u.idx];
  const inUnit = (u) => u.kind === 'box' ? 'im Block ' + BOXNAMES[u.idx] : 'in ' + unitName(u);
  const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
  const cellName = (i) => 'Zeile ' + (ROW(i) + 1) + ', Spalte ' + (COL(i) + 1);
  const list = (a) => a.length <= 1 ? a.join('') : a.slice(0, -1).join(', ') + ' und ' + a[a.length - 1];
  const present = (g, cells) => [...new Set(cells.map((i) => g[i]).filter(Boolean))].sort((a, b) => a - b);

  function explainElim(s) {
    switch (s.tech) {
      case 'pointing':
        return 'Im Block ' + BOXNAMES[s.box.idx] + ' kann die ' + s.digit + ' nur in ' + unitName(s.line) +
          ' stehen. Deshalb kommt sie im Rest von ' + unitName(s.line) + ' nicht mehr in Frage.';
      case 'claiming':
        return cap(inUnit(s.line)) + ' kann die ' + s.digit + ' nur im Block ' + BOXNAMES[s.box.idx] +
          ' stehen. Deshalb fällt sie in den übrigen Feldern dieses Blocks weg.';
      case 'nakedPair':
        return 'Zwei Felder ' + inUnit(s.unit) + ' können nur ' + list(s.digits) +
          ' enthalten. Diese beiden Zahlen sind dort also schon vergeben und fallen in den anderen Feldern weg.';
      case 'hiddenPair':
        return cap(inUnit(s.unit)) + ' passen ' + list(s.digits) +
          ' nur in dieselben zwei Felder. Dort ist also für andere Zahlen kein Platz mehr.';
    }
    return '';
  }

  // Freie Felder einer Einheit, außer den angegebenen.
  const others = (g, u, except) => u.cells.filter((i) => !g[i] && !except.includes(i));

  /* Nur die Ausschluss-Schritte, auf denen der Tipp wirklich beruht, in ihrer Reihenfolge.
     needs: Paare [Feld, Ziffer], die ausgeschlossen sein müssen. Direkt sichtbare Ausschlüsse brauchen keinen Schritt. */
  function neededSteps(g, steps, needs) {
    const vis = initCands(g), used = new Set();
    const need = (i, d) => {
      if (!(vis[i] & (1 << d))) return;
      const n = steps.findIndex((s) => s.elims.some(([c, x]) => c === i && x === d));
      if (n < 0 || used.has(n)) return;
      used.add(n);
      const s = steps[n];
      if (s.tech === 'pointing') others(g, s.box, s.cells).forEach((c) => need(c, s.digit));
      else if (s.tech === 'claiming') others(g, s.line, s.cells).forEach((c) => need(c, s.digit));
      else if (s.tech === 'nakedPair') s.cells.forEach((c) => digitsOf(vis[c]).filter((x) => !s.digits.includes(x)).forEach((x) => need(c, x)));
      else others(g, s.unit, s.cells).forEach((c) => s.digits.forEach((x) => need(c, x)));
    };
    needs.forEach(([i, d]) => need(i, d));
    return steps.filter((_, n) => used.has(n));
  }

  // Welche bereits stehenden d sperren die Felder? Möglichst wenige, jedes Feld wird einmal gezählt.
  function blockers(g, cells, d) {
    const out = [];
    let open = cells.slice();
    while (open.length) {
      let best = -1, hit = [];
      for (let i = 0; i < 81; i++) {
        if (g[i] !== d) continue;
        const h = open.filter((c) => PEERS[i].includes(c));
        if (h.length > hit.length) { best = i; hit = h; }
      }
      if (best < 0) break;
      out.push({ cell: best, count: hit.length });
      open = open.filter((c) => !hit.includes(c));
    }
    return out;
  }
  const fields = (n) => n === 1 ? '1 Feld' : n + ' Felder';

  /* values: aktuelles Gitter (Vorgaben + Eingaben), solution: Lösung.
     Gibt ein Tipp-Objekt zurück: {cell, digit, kind, title, technique, facts[], text, pre[], highlight[]} */
  function hint(values, solution) {
    for (let i = 0; i < 81; i++) {
      if (values[i] && values[i] !== solution[i]) {
        return {
          kind: 'wrong', cell: i, digit: solution[i], technique: 'Fehler gefunden',
          title: 'Hier stimmt etwas nicht.',
          text: 'In ' + cellName(i) + ' steht eine ' + values[i] + ', die gehört dort nicht hin. Nimm sie am besten heraus, sonst führen dich die nächsten Schritte in die Irre.',
          facts: [], pre: [], highlight: []
        };
      }
    }
    const g = values.slice(), cm = initCands(g), steps = [];
    for (let guard = 0; guard < 50; guard++) {
      const s = findStep(g, cm);
      if (!s) break;
      if (s.type === 'elim') { steps.push(s); applyStep(g, cm, s); continue; }
      const i = s.cell, d = s.digit;
      const rowU = UNITS[ROW(i)], colU = UNITS[9 + COL(i)], boxU = UNITS[18 + BOX(i)];
      // Zahlen, die nach Zeile, Spalte und Block im gelben Feld noch möglich aussehen
      const also = digitsOf(candMask(g, i) & ~(1 << d));
      if (s.type === 'naked') {
        const pre = neededSteps(g, steps, also.map((x) => [i, x])).map(explainElim);
        return {
          kind: 'place', cell: i, digit: d, pre, technique: 'Einziger Kandidat',
          title: 'Ins gelbe Feld passt nur eine Zahl.',
          facts: [
            { where: 'Zeile ' + (ROW(i) + 1) + ' hat schon', nums: present(g, rowU.cells).join(' · ') },
            { where: 'Spalte ' + (COL(i) + 1) + ' hat schon', nums: present(g, colU.cells).join(' · ') },
            { where: 'Block hat schon', nums: present(g, boxU.cells).join(' · ') }
          ],
          text: pre.length ? 'Damit bleiben zunächst ' + list(digitsOf(candMask(g, i))) + '. ' + (also.length === 1 ? 'Die ' + also[0] + ' fällt' : list(also) + ' fallen') +
            ' durch die Überlegung oben weg. Also gehört hier die ' + d + ' hin.' : 'Damit bleibt von 1 bis 9 nur die ' + d + ' übrig.',
          highlight: [...new Set([...rowU.cells, ...colU.cells, ...boxU.cells])]
        };
      }
      const rest = others(g, s.unit, [i]);
      const seen = rest.filter((c) => !(candMask(g, c) & (1 << d))), viaPre = rest.length - seen.length;
      const pre = neededSteps(g, steps, rest.map((c) => [c, d])).map(explainElim);
      const facts = blockers(g, seen, d).map((b) => ({ where: 'Die ' + d + ' in ' + cellName(b.cell), nums: 'sperrt ' + fields(b.count) }));
      if (viaPre) facts.push({ where: 'Die Überlegung oben', nums: 'sperrt ' + fields(viaPre) });
      const where = cap(inUnit(s.unit));
      return {
        kind: 'place', cell: i, digit: d, pre, technique: 'Einziger Platz',
        title: where + ' hat die ' + d + ' nur einen Platz.',
        facts,
        text: 'Also muss die ' + d + ' ins gelbe Feld.' +
          (also.length ? ' ' + (also.length === 1 ? 'Die ' + also[0] + ' sieht' : list(also) + ' sehen') +
            ' hier zwar auch möglich aus, aber dann hätte die ' + d + ' ' + inUnit(s.unit) + ' keinen Platz mehr.' : ''),
        highlight: s.unit.cells, sameDigit: d
      };
    }
    // Rückfall: Feld mit den wenigsten Möglichkeiten aufdecken.
    let best = -1, bn = 10;
    for (let i = 0; i < 81; i++) if (!values[i]) { const n = bitCount(candMask(values, i)); if (n < bn) { bn = n; best = i; } }
    return {
      kind: 'place', cell: best, digit: solution[best], pre: [], technique: 'Aufdecken',
      title: 'Hier hilft gerade nur Aufdecken.',
      text: 'Mit den einfachen Regeln geht es gerade nicht weiter. Im gelben Feld kommen nur ' + list(digitsOf(candMask(values, best))) + ' in Frage, richtig ist die ' + solution[best] + '.',
      facts: [], highlight: []
    };
  }

  root.SudokuEngine = { generate, hint, countSolutions, rate, candMask, PEERS, ROW, COL, BOX };
})(typeof window !== 'undefined' ? window : globalThis);
