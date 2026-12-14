const test = require('node:test');
const assert = require('node:assert');
const { boAssign } = require('../src/bo');

function pruefe(r, offers) {
  const max = new Map(offers.map((o) => [o.titel, o.max]));
  for (const z of r.schueler) {
    const belegt = z.runden.filter(Boolean);
    assert.equal(new Set(belegt).size, belegt.length, 'kein Vortrag doppelt');
  }
  for (const v of r.vortraege) {
    v.teilnehmer.forEach((l, i) => {
      assert.ok(l.length <= max.get(v.titel), `${v.titel} R${i + 1} über Max`);
      if (!v.angeboten[i]) assert.equal(l.length, 0, `${v.titel} läuft nicht in Runde ${i + 1}`);
    });
  }
}

test('Einfacher Fall: alle bekommen alle 3 Wünsche', () => {
  const offers = ['A', 'B', 'C', 'D'].map((t) => ({ titel: t, max: 10 }));
  const s = Array.from({ length: 12 }, (_, i) => ({ name: 'S' + i, w1: 'A', w2: 'B', w3: 'C' }));
  const r = boAssign(s, offers);
  pruefe(r, offers);
  assert.equal(r.stats.treffer[3], 12);
  assert.equal(r.konflikte.probleme.length, 0);
});

test('Wenig gewählter Vortrag läuft nur in einer Runde', () => {
  const offers = [{ titel: 'Polizei', max: 20 }, { titel: 'Bank', max: 20 }, { titel: 'Klinik', max: 20 }, { titel: 'Handwerk', max: 20 }];
  const s = Array.from({ length: 30 }, (_, i) => ({ name: 'S' + i, w1: 'Polizei', w2: 'Bank', w3: i < 5 ? 'Handwerk' : 'Klinik' }));
  const r = boAssign(s, offers);
  pruefe(r, offers);
  const h = r.vortraege.find((v) => v.titel === 'Handwerk');
  assert.equal(h.rundenAnzahl, 1);
  assert.equal(h.teilnehmer.reduce((a, l) => a + l.length, 0) >= 5, true);
  assert.equal(r.stats.treffer[3], 30);
});

test('Einmal-Vortrag wird wieder geöffnet, wenn Runde 2/3 sonst zu klein', () => {
  const offers = [{ titel: 'A', max: 10 }, { titel: 'B', max: 10 }, { titel: 'C', max: 10 }];
  const s = Array.from({ length: 10 }, (_, i) => ({ name: 'S' + i, w1: 'A', w2: 'B', w3: 'C' }));
  const r = boAssign(s, offers);
  pruefe(r, offers);
  assert.equal(r.stats.treffer[3], 10);
  assert.equal(r.konflikte.probleme.length, 0);
});

test('Zufallsfälle: gültige Pläne, keine Probleme bei genug Plätzen', () => {
  let seed = 3; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
  for (let t = 0; t < 150; t++) {
    const K = 4 + Math.floor(rnd() * 8);
    const offers = Array.from({ length: K }, (_, i) => ({ titel: 'V' + i, max: 2 + Math.floor(rnd() * 10) }));
    const kap = offers.reduce((a, o) => a + o.max, 0);
    const n = Math.max(3, Math.floor(kap * (0.4 + rnd() * 0.5)));
    const pop = offers.map(() => rnd() ** 2 + 0.05);
    const pick = (ex) => { for (;;) { let x = rnd() * pop.reduce((a, b) => a + b); for (let i = 0; i < K; i++) { x -= pop[i]; if (x <= 0) { if (!ex.includes(i)) return i; break; } } } };
    const s = Array.from({ length: n }, (_, i) => { const a = pick([]), b = pick([a]), c = pick([a, b]); return { name: 'S' + i, w1: 'V' + a, w2: 'V' + b, w3: 'V' + c }; });
    const r = boAssign(s, offers);
    pruefe(r, offers);
    // offensichtlich unlösbar (jede/r kann jeden Vortrag nur einmal besuchen)? Dann muss ein Problem gemeldet sein.
    const moeglich = offers.reduce((a, o) => a + Math.min(3 * o.max, n), 0) >= 3 * n;
    if (!moeglich) { assert.ok(r.konflikte.probleme.length > 0); continue; }
    const voll = r.schueler.every((z) => z.runden.every(Boolean));
    assert.ok(voll, `Fall ${t}: alle haben 3 Vorträge (${r.konflikte.probleme.join('; ')})`);
    assert.equal(r.konflikte.probleme.length, 0, `Fall ${t}: ${r.konflikte.probleme.join('; ')}`);
  }
});

test('Mittlere Nachfrage: Vortrag läuft nur in Runde 1 und 2', () => {
  const offers = [{ titel: 'A', max: 20 }, { titel: 'B', max: 20 }, { titel: 'C', max: 20 }, { titel: 'D', max: 10 }, { titel: 'E', max: 20 }];
  const s = Array.from({ length: 40 }, (_, i) => ({ name: 'S' + i, w1: i < 15 ? 'D' : 'A', w2: 'B', w3: i < 15 ? 'E' : 'C' }));
  const r = boAssign(s, offers);
  pruefe(r, offers);
  const d = r.vortraege.find((v) => v.titel === 'D');
  assert.equal(d.rundenAnzahl, 2);
  assert.equal(d.teilnehmer.reduce((a, l) => a + l.length, 0), 15);
  assert.equal(r.konflikte.probleme.length, 0);
});

test('Kurze Vorträge dürfen auch in Runde 2 oder 3 liegen (gemeinsam Gewählte nicht zusammen)', () => {
  const offers = [{ titel: 'A', max: 30 }, { titel: 'B', max: 30 }, { titel: 'C', max: 30 }, { titel: 'X', max: 10 }, { titel: 'Y', max: 10 }];
  // 8 Personen wählen X und Y: beide laufen nur einmal, also in verschiedenen Runden
  const s = Array.from({ length: 30 }, (_, i) => (i < 8 ? { name: 'S' + i, w1: 'X', w2: 'Y', w3: 'A' } : { name: 'S' + i, w1: 'A', w2: 'B', w3: 'C' }));
  const r = boAssign(s, offers);
  pruefe(r, offers);
  const x = r.vortraege.find((v) => v.titel === 'X'), y = r.vortraege.find((v) => v.titel === 'Y');
  assert.equal(x.rundenAnzahl, 1); assert.equal(y.rundenAnzahl, 1);
  assert.notDeepStrictEqual(x.runden, y.runden);
  assert.equal(r.stats.treffer[3], 30);
});

test('Manuelle Änderung: Teilnehmer, Treffer und Probleme werden neu berechnet', () => {
  const { boAssign, boManuell } = require('../src/bo');
  const offers = ['A', 'B', 'C', 'D'].map((titel) => ({ titel, max: 2 }));
  const studs = [['S1', 'A', 'B', 'C'], ['S2', 'A', 'B', 'C'], ['S3', 'B', 'C', 'D']]
    .map(([name, w1, w2, w3], i) => ({ zeile: i + 2, name, w1, w2, w3 }));
  const basis = boAssign(studs, offers);
  const z = basis.schueler[0];
  const r = boManuell(basis, { 0: { 0: 'D', 1: z.runden[0] === 'D' ? 'A' : z.runden[1] } });
  const n = r.schueler[0];
  assert.equal(n.runden[0], 'D');
  assert.deepEqual(n.manuell, [0, 1]);
  const d = r.vortraege.find((v) => v.titel === 'D');
  assert.ok(d.teilnehmer[0].includes('S1'));
  assert.ok(d.angeboten[0]);
  assert.equal(r.stats.treffer.reduce((a, b) => a + b), 3);
  // Überbelegung wird gemeldet
  const voll = boManuell(basis, { 0: { 0: 'A' }, 1: { 0: 'A' }, 2: { 0: 'A' } });
  assert.ok(voll.konflikte.probleme.some((x) => /A, Runde 1: 3 statt höchstens 2/.test(x)));
  // Basis bleibt unverändert
  assert.equal(basis.schueler[0].runden[0], z.runden[0]);
});
