const test = require('node:test');
const assert = require('node:assert');
const { parseStudents, isOfferHeader, findDuplicates, applyDuplicates } = require('../src/csv');
const { umfragenAlsCsv, wunschNummer } = require('../src/pdfumfrage');
const { vorschlaege, paar } = require('../src/tippfehler');
const stand = require('../src/stand');

const namen = (t) => parseStudents(t).students.map((s) => s.name);

test('Kopfzeile: erste Person ohne Kopfzeile geht nicht verloren', () => {
  assert.deepEqual(namen('Schüler, Tim;Chor;Theater\nBen;Chor;Theater'), ['Schüler, Tim', 'Ben']);
  assert.deepEqual(namen('Anna;Wunschkonzert;Theater\nBen;Chor;Theater'), ['Anna', 'Ben']);
  assert.deepEqual(namen('Anna;Namensforschung;Wahlkampf\nBen;Chor;Theater'), ['Anna', 'Ben']);
});

test('Kopfzeile: übliche Überschriften werden erkannt', () => {
  for (const k of ['Schülername;Erstwunsch;Zweitwunsch', 'Name;Wunsch 1;Wunsch 2', 'Name, Vorname;A;B', 'Schüler/in;1. Wahl;2. Wahl',
    'Schüler;Kurs 1;Kurs 2', 'SuS;X;Y', 'Wer?;Erste Wahl;Zweite Wahl', 'Name;Q1: Was?;Q2: Und?', 'Name des Kindes;A;B', 'Kind;Dein Erstwunsch;Dein Zweitwunsch']) {
    assert.deepEqual(namen(k + '\nBen;Chor;Theater'), ['Ben'], k);
  }
  assert.ok(isOfferHeader(['Titel', 'Referent/in', 'Raum', 'Max']));
  assert.ok(!isOfferHeader(['Vortrag der Polizei', 'Frau Muster', 'A1', '20']));
});

test('PDF: Wunschnummer aus Frage, Dateiname, Titel', () => {
  const nr = (frage, titel = '', datei = '') => wunschNummer({ frage, titel }, datei);
  assert.equal(nr('Drittwunsch?', 'WPU Oberstufe'), 3);
  assert.equal(nr('Welcher Kurs?', 'Unterstufe', '2. Wunsch.pdf'), 2);
  assert.equal(nr('Welcher Kurs?', 'WPU Oberstufe', 'a.pdf'), null);
  assert.equal(nr('Welcher Kurs?', 'WPU-Wahl 2026', 'a.pdf'), null);
  assert.equal(nr('Dein Zweitwunsch, falls der Erstwunsch voll ist?', '', 'Zweitwunsch.pdf'), 2);
  assert.equal(nr('Was ist deine erste Wahl?'), 1);
  assert.equal(nr('', '', 'erst.pdf'), 1);
});

const pdf = (name, frage, antworten) => ({ name, umfrage: { frage, titel: 'WPU Oberstufe', antworten: Object.entries(antworten).map(([antwort, n]) => ({ antwort, anzahl: n.length, namen: n })) } });

test('PDF: Reihenfolge trotz „Oberstufe“ richtig, unklare Reihenfolge wird gemeldet', () => {
  const c = umfragenAlsCsv([pdf('Dritt.pdf', 'Drittwunsch?', { D: ['Anna'] }), pdf('Erst.pdf', 'Erstwunsch?', { E: ['Anna'] }), pdf('Zweit.pdf', 'Zweitwunsch?', { Z: ['Anna'] })]);
  assert.equal(c.text.split('\n')[1], 'Anna;E;Z;D');
  assert.equal(c.hinweise.length, 0);
  const u = umfragenAlsCsv([pdf('b.pdf', 'Kurs?', { B: ['Anna'] }), pdf('a.pdf', 'Kurs?', { A: ['Anna'] })]);
  assert.equal(u.text.split('\n')[1], 'Anna;A;B');
  assert.match(u.hinweise[0], /nicht eindeutig/);
});

test('PDF: gleiche Namen bleiben als zwei Zeilen erhalten', () => {
  const c = umfragenAlsCsv([pdf('1.pdf', 'Erstwunsch', { X: ['Max'], Y: ['Max', 'Eva'] }), pdf('2.pdf', 'Zweitwunsch', { X: ['Eva'], Z: ['Max', 'Max'] })]);
  assert.deepEqual(c.text.split('\n').slice(1), ['Max;X;Z', 'Max;Y;Z', 'Eva;Y;X']);
  assert.ok(c.hinweise.some((h) => /Max kommt 2× vor/.test(h)));
});

test('Gleiche Namen: verschiedene Personen, erste oder letzte Wahl', () => {
  const s = [['Max', 'X'], ['Eva', 'Y'], ['max', 'Z']].map(([name, w1]) => ({ name, w1 }));
  const g = findDuplicates(s);
  assert.deepEqual(g, [[0, 2]]);
  assert.deepEqual(applyDuplicates(s, g, ['alle']).map((x) => x.name), ['Max (1)', 'Eva', 'max (2)']);
  assert.deepEqual(applyDuplicates(s, g, ['erste']).map((x) => x.w1), ['X', 'Y']);
  assert.deepEqual(applyDuplicates(s, g, ['letzte']).map((x) => x.w1), ['Y', 'Z']);
});

test('Tippfehler werden vorgeschlagen, absichtliche Unterschiede nicht', () => {
  const v = (...k) => vorschlaege(k.map(([name, anzahl, sicher]) => ({ name, anzahl, sicher }))).map((x) => `${x.von}>${x.nach}`);
  assert.deepEqual(v(['Theather', 1], ['Theater', 9], ['Chor', 5]), ['Theather>Theater']);
  assert.deepEqual(v(['Theater AG', 9], ['Theater-AG', 1]), ['Theater-AG>Theater AG']);
  assert.deepEqual(v(['Sport 1', 9], ['Sport 2', 8], ['Kunst A', 3], ['Kunst B', 2], ['Mathe I', 3], ['Mathe II', 2], ['Chor', 4], ['Chur', 1]), []);
  assert.deepEqual(v(['Polizei', 1, true], ['Polizie', 9]), ['Polizie>Polizei']);
  assert.deepEqual(vorschlaege([{ name: 'Theater', anzahl: 9 }, { name: 'Theather', anzahl: 1 }], [paar('Theater', 'Theather')]), []);
});

test('Stand: speichern und laden, fremde Inhalte werden abgewiesen bzw. bereinigt', () => {
  const daten = { file: 'a.csv', students: [{ zeile: 2, name: 'Anna', w1: 'X', w2: 'Y', w3: '' }], warnings: [{ text: 'h' }], tippOk: ['a|b'], min: 6, max: 30,
    courseOverrides: { X: { max: 3 } }, fixed: { 0: 'Y' }, ergebnis: ['Y'] };
  assert.deepEqual(stand.lesen(stand.schreiben('wpu', daten)), { reiter: 'wpu', daten });
  assert.throws(() => stand.lesen('{'), /beschädigt/);
  assert.throws(() => stand.lesen('{"a":1}'), /kein gespeicherter Stand/);
  assert.throws(() => stand.lesen(stand.schreiben('wpu', { students: [] })), /Schülerliste/);
  assert.throws(() => stand.lesen(stand.schreiben('wpu', daten).replace('"version": 1', '"version": 2')), /neueren/);
  const boese = stand.lesen(stand.schreiben('wpu', { ...daten, courseOverrides: { X: { min: '"><img src=x>' } } }));
  assert.deepEqual(boese.daten.courseOverrides, { X: { min: 0 } });
});
