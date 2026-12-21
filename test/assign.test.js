const test = require('node:test');
const assert = require('node:assert');
const { assign, MinCostFlow } = require('../src/assign');
const { parseStudents } = require('../src/csv');

const mk = (list) => list.map(([name, w1, w2]) => ({ name, w1, w2 }));

// Brute force: alle Kombinationen 1./2. Wunsch, Ziel lexikografisch
function brute(students, min, max) {
  let best = null;
  const n = students.length;
  for (let m = 0; m < 1 << n; m++) {
    const cnt = {}; let erst = 0;
    students.forEach((s, i) => { const k = m >> i & 1 ? s.w2 : s.w1; cnt[k] = (cnt[k] || 0) + 1; if (!(m >> i & 1)) erst++; });
    if (Object.values(cnt).some((c) => c > max)) continue;
    const courses = new Set(students.flatMap((s) => [s.w1, s.w2]));
    const fehl = [...courses].reduce((a, c) => a + Math.max(0, min - (cnt[c] || 0)), 0);
    const score = [fehl, -erst];
    if (!best || score[0] < best[0] || (score[0] === best[0] && score[1] < best[1])) best = score;
  }
  return best;
}

test('alle bekommen Erstwunsch, wenn Platz ist', () => {
  const r = assign(mk([['A', 'Chor', 'Theater'], ['B', 'Chor', 'Theater'], ['C', 'Theater', 'Chor']]), { min: 0, max: 30 });
  assert.equal(r.stats.erst, 3);
  assert.equal(r.konflikte.ohnePlatz.length, 0);
});

test('Höchstgröße wird eingehalten, Rest bekommt Zweitwunsch', () => {
  const r = assign(mk([['A', 'X', 'Y'], ['B', 'X', 'Y'], ['C', 'X', 'Y']]), { min: 0, max: 2 });
  assert.equal(r.stats.erst, 2); assert.equal(r.stats.zweit, 1);
});

test('Umsortieren maximiert Erstwünsche', () => {
  // A: X>Y, B: X>Z, C: Y>X; max 1 -> A muss Y nicht nehmen wenn B Z nimmt...
  const r = assign(mk([['A', 'X', 'Y'], ['B', 'Y', 'X'], ['C', 'X', 'Z']]), { min: 0, max: 1 });
  assert.equal(r.stats.ohne, 0);
  assert.equal(r.stats.erst, 2);
});

test('Konflikt: Erst- und Zweitwunsch voll', () => {
  const r = assign(mk([['A', 'X', 'Y'], ['B', 'X', 'Y'], ['C', 'X', 'Y']]), { min: 0, max: 1 });
  assert.equal(r.konflikte.ohnePlatz.length, 1);
});

test('Mindestgröße hat Vorrang vor Erstwünschen', () => {
  const s = mk([['A', 'X', 'Y'], ['B', 'X', 'Y'], ['C', 'X', 'Y'], ['D', 'Y', 'X']]);
  const r = assign(s, { min: 2, max: 30 });
  assert.equal(r.konflikte.unterMin.length, 0);
  assert.equal(r.stats.erst, 3);
});

test('Kurs mit zu wenigen Wahlen wird als Konflikt gemeldet', () => {
  const r = assign(mk([['A', 'X', 'Y'], ['B', 'X', 'Y']]), { min: 6, max: 30 });
  assert.ok(r.konflikte.unterMin.length >= 1);
});

test('Einzelwerte je Kurs überschreiben Standard', () => {
  const r = assign(mk([['A', 'X', 'Y'], ['B', 'X', 'Y']]), { min: 0, max: 30, courses: { X: { min: 0, max: 1 } } });
  assert.equal(r.kurse.find((k) => k.name === 'X').anzahl, 1);
});

test('Zufallsfälle: optimal laut Brute Force', () => {
  let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
  const K = ['A', 'B', 'C', 'D'];
  for (let t = 0; t < 300; t++) {
    const n = 3 + Math.floor(rnd() * 8);
    const s = Array.from({ length: n }, (_, i) => {
      const a = K[Math.floor(rnd() * 4)]; let b; do b = K[Math.floor(rnd() * 4)]; while (b === a);
      return { name: 'S' + i, w1: a, w2: b };
    });
    const min = Math.floor(rnd() * 3), max = min + 1 + Math.floor(rnd() * 3);
    const best = brute(s, min, max);
    const r = assign(s, { min, max });
    if (!best) { assert.ok(r.stats.ohne > 0); continue; }
    assert.equal(r.stats.ohne, 0, 'alle zugeordnet');
    const fehl = r.kurse.reduce((a, k) => a + Math.max(0, k.min - k.anzahl), 0);
    assert.deepStrictEqual([fehl, -r.stats.erst], best);
    assert.ok(r.kurse.every((k) => k.anzahl <= k.max));
  }
});

test('CSV: Kopfzeile, Semikolon, Anführungszeichen, Windows-1252', () => {
  const r = parseStudents('Schülername;Erstwunsch;Zweitwunsch\r\n"Müller, Anna";Chor;Theater\r\n\r\nBen;Theater;Chor\r\n');
  assert.equal(r.students.length, 2);
  assert.equal(r.students[0].name, 'Müller, Anna');
  const bytes = Buffer.from([0x4d, 0xfc, 0x6c, 0x6c, 0x65, 0x72, 0x3b, 0x58, 0x3b, 0x59]); // "Müller;X;Y" in cp1252
  assert.equal(parseStudents(new Uint8Array(bytes)).students[0].name, 'Müller');
  assert.equal(parseStudents('Anna,X,Y\nBen,Y,X').students.length, 2);
});

test('Manuelle Zuordnung wird übernommen und belegt Plätze', () => {
  const s = mk([['A', 'X', 'Y'], ['B', 'X', 'Y'], ['C', 'Y', 'X']]);
  const r = assign(s, { min: 0, max: 2, fixed: { 2: 'X' } });
  const c = r.zuordnung[2];
  assert.equal(c.kurs, 'X'); assert.equal(c.wunsch, 2); assert.ok(c.manuell);
  assert.equal(r.kurse.find((k) => k.name === 'X').anzahl, 2);
  assert.equal(r.stats.ohne, 0);
});

test('Manuell über Höchstgröße wird gemeldet', () => {
  const r = assign(mk([['A', 'X', 'Y'], ['B', 'Y', 'X']]), { min: 0, max: 1, fixed: { 0: 'X', 1: 'X' } });
  assert.equal(r.konflikte.ueberMax.length, 1);
  assert.equal(r.zuordnung[1].wunsch, 2);
});

test('Manuell ohne Platz', () => {
  const r = assign(mk([['A', 'X', 'Y']]), { min: 0, max: 5, fixed: { 0: '' } });
  assert.equal(r.stats.ohne, 1); assert.equal(r.konflikte.ohnePlatz[0].grund, 'manuell ohne Platz');
});

test('Losgruppen: gleiche Wahl, nicht alle bekommen Erstwunsch', () => {
  const r = assign(mk([['A', 'X', 'Y'], ['B', 'X', 'Y'], ['C', 'X', 'Y'], ['D', 'Y', 'X']]), { min: 0, max: 2 });
  assert.equal(r.losgruppen.length, 1);
  const g = r.losgruppen[0];
  assert.equal(g.erstwunsch, 'X'); assert.equal(g.schueler.length, 3); assert.equal(g.erst, 2);
});

// Brute Force mit Drittwunsch: Ziel [fehlende Mindestplätze, Drittwünsche, -Erstwünsche]
function brute3(students, min, max) {
  let best = null; const n = students.length;
  const courses = new Set(students.flatMap((s) => [s.w1, s.w2, s.w3]));
  for (let m = 0; m < 3 ** n; m++) {
    const cnt = {}; let erst = 0, dritt = 0, x = m;
    students.forEach((s) => { const r = x % 3; x = (x - r) / 3; const k = [s.w1, s.w2, s.w3][r]; cnt[k] = (cnt[k] || 0) + 1; if (r === 0) erst++; if (r === 2) dritt++; });
    if (Object.values(cnt).some((c) => c > max)) continue;
    const fehl = [...courses].reduce((a, c) => a + Math.max(0, min - (cnt[c] || 0)), 0);
    const score = [fehl, dritt, -erst];
    if (!best || score.join() !== best.join() && (score[0] - best[0] || score[1] - best[1] || score[2] - best[2]) < 0) best = score;
  }
  return best;
}

test('Drittwunsch nur als Ausweg, Ergebnis optimal (Zufallsfälle)', () => {
  let seed = 11; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
  const K = ['A', 'B', 'C', 'D', 'E'];
  for (let t = 0; t < 200; t++) {
    const n = 3 + Math.floor(rnd() * 5);
    const s = Array.from({ length: n }, (_, i) => {
      const p = [...K].sort(() => rnd() - 0.5);
      return { name: 'S' + i, w1: p[0], w2: p[1], w3: p[2] };
    });
    const min = Math.floor(rnd() * 2), max = 1 + Math.floor(rnd() * 3);
    const best = brute3(s, min, max);
    const r = assign(s, { min, max });
    if (!best) { assert.ok(r.stats.ohne > 0); continue; }
    assert.equal(r.stats.ohne, 0);
    const fehl = r.kurse.reduce((a, k) => a + Math.max(0, k.min - k.anzahl), 0);
    assert.deepStrictEqual([fehl, r.stats.dritt, -r.stats.erst], best);
  }
});

test('Drittwunsch verhindert "ohne Platz"', () => {
  const r = assign([{ name: 'A', w1: 'X', w2: 'Y', w3: 'Z' }, { name: 'B', w1: 'X', w2: 'Y', w3: 'Z' }, { name: 'C', w1: 'X', w2: 'Y', w3: 'Z' }], { min: 0, max: 1 });
  assert.equal(r.stats.ohne, 0); assert.equal(r.stats.dritt, 1);
});

test('CSV mit vierter Spalte', () => {
  const r = parseStudents('Name;Erstwunsch;Zweitwunsch;Drittwunsch\nAnna;X;Y;Z\nBen;Y;X\n');
  assert.equal(r.students[0].w3, 'Z'); assert.equal(r.students[1].w3, '');
});

test('runSchnell findet dieselben Kosten wie run (Zufallsnetze mit negativen Kosten)', () => {
  let seed = 5; const rnd = (n) => Math.floor(((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31) * n);
  for (let t = 0; t < 300; t++) {
    const n = 4 + rnd(10), a = new MinCostFlow(n), b = new MinCostFlow(n);
    for (let k = 0; k < 4 * n; k++) {
      const u = rnd(n - 1), v = u + 1 + rnd(n - 1 - u), cap = 1 + rnd(5), cost = rnd(30) - 10; // kreisfrei
      a.addEdge(u, v, cap, cost); b.addEdge(u, v, cap, cost);
    }
    const max = 1 + rnd(20);
    assert.deepStrictEqual(b.runSchnell(0, n - 1, max), a.run(0, n - 1, max));
  }
});
