const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { leseUmfragePdf, umfragenAlsCsv } = require('../src/pdfumfrage');
const { parseStudents } = require('../src/csv');

const fx = (n) => fs.readFileSync(path.join(__dirname, 'fixtures', n));

test('itslearning-Umfrage-PDF: Antworten und umgebrochene Namen', async () => {
  const u = await leseUmfragePdf(fx('umfrage-wunsch1.pdf'));
  assert.equal(u.frage, 'Welcher Kurs ist dein Erstwunsch?');
  assert.deepEqual(u.antworten.map((a) => [a.antwort, a.anzahl, a.namen.length]), [['Informatik', 9, 9], ['Theater', 7, 7], ['Spanisch', 8, 8]]);
  const alle = u.antworten.flatMap((a) => a.namen);
  assert.ok(alle.includes('David von Probenhausen-Schmidt'));
  assert.ok(alle.includes('Emil Johannes Friedrich Wilhelm Erfunden'));
  assert.ok(alle.includes('Greta Charlotte Elisabeth Muster'));
});

test('Mehrere PDFs → CSV mit Wunsch 1 und 2 (Reihenfolge aus der Frage)', async () => {
  const d = [
    { name: 'b.pdf', umfrage: await leseUmfragePdf(fx('umfrage-wunsch2.pdf')) },
    { name: 'a.pdf', umfrage: await leseUmfragePdf(fx('umfrage-wunsch1.pdf')) }
  ];
  const c = umfragenAlsCsv(d);
  assert.deepEqual(c.reihenfolge, ['a.pdf', 'b.pdf']);
  const { students } = parseStudents(c.text);
  assert.equal(students.length, 24);
  const s = students.find((x) => x.name === 'Anna Lena Muster');
  assert.equal(s.w1, 'Informatik'); assert.equal(s.w2, 'Theater');
});

test('Keine Umfrage-PDF → verständlicher Fehler', async () => {
  await assert.rejects(() => leseUmfragePdf(Buffer.from('kein pdf')), /PDF konnte nicht gelesen/);
});
