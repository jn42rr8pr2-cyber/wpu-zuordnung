const test = require('node:test');
const assert = require('node:assert');
const JSZip = require('jszip');
const ExcelJS = require('exceljs');
const { xlsxTabelle, xlsxAlsCsv } = require('../src/xlsx');
const { parseStudents } = require('../src/csv');

// Nachbau des itslearning-Exports (Präfix x:, absolute Pfade, Text direkt in der Zelle, leeres erstes Blatt)
async function itslearning(rows) {
  const zip = new JSZip();
  const c = (ref, v) => `<x:c r="${ref}" t="str"><x:v>${v}</x:v></x:c>`;
  const sheet = (rs) => `<?xml version="1.0" encoding="utf-8"?><x:worksheet xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><x:sheetData>${
    rs.map((r, i) => `<x:row r="${i + 1}">${r.map((v, j) => c(String.fromCharCode(65 + j) + (i + 1), v)).join('')}</x:row>`).join('')}</x:sheetData></x:worksheet>`;
  zip.file('_rels/.rels', '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Type="x" Target="/xl/workbook.xml" Id="R1" /></Relationships>');
  zip.file('xl/workbook.xml', '<?xml version="1.0"?><x:workbook xmlns:r="r" xmlns:x="x"><x:sheets><x:sheet name="Antworten" sheetId="1" r:id="Ra" /><x:sheet name="Zusammenfassung" sheetId="2" r:id="Rb" /></x:sheets></x:workbook>');
  zip.file('xl/_rels/workbook.xml.rels', '﻿<?xml version="1.0"?><Relationships xmlns="r"><Relationship Type="w" Target="/xl/worksheets/sheet1.xml" Id="R0" /><Relationship Type="w" Target="/xl/worksheets/sheet2.xml" Id="Ra" /><Relationship Type="w" Target="/xl/worksheets/sheet3.xml" Id="Rb" /></Relationships>');
  zip.file('xl/worksheets/sheet1.xml', '<?xml version="1.0"?><x:worksheet xmlns:x="x"><x:sheetData /></x:worksheet>');
  zip.file('xl/worksheets/sheet2.xml', sheet(rows));
  zip.file('xl/worksheets/sheet3.xml', sheet([['Nummer der Frage', 'Fragetyp'], ['1', 'Multiple-Choice']]));
  return zip.generateAsync({ type: 'nodebuffer' });
}

test('itslearning-Export: Name + Q-Spalten, Zeitspalte entfernt', async () => {
  const buf = await itslearning([
    ['Name', 'Übermittelt', 'Q1: Erstwunsch?\n', 'Q2: Zweitwunsch?', 'Q3: Drittwunsch?'],
    ['Muster, Max', '2026-11-30T08:36:29', 'Theater', 'Chor', 'Kunst'],
    ['Beispiel, Bea &amp; Co', '2026-11-30T08:37:47', 'Chor', 'Theater', 'Sport']
  ]);
  const rows = await xlsxTabelle(buf);
  assert.deepStrictEqual(rows[0], ['Name', 'Q1: Erstwunsch?', 'Q2: Zweitwunsch?', 'Q3: Drittwunsch?']);
  assert.deepStrictEqual(rows[2], ['Beispiel, Bea & Co', 'Chor', 'Theater', 'Sport']);
  const st = parseStudents(await xlsxAlsCsv(buf)).students;
  assert.equal(st.length, 2);
  assert.deepStrictEqual([st[0].name, st[0].w1, st[0].w2, st[0].w3], ['Muster, Max', 'Theater', 'Chor', 'Kunst']);
});

test('Normale Excel-Datei (gemeinsame Texte, Zahlen)', async () => {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Tabelle1');
  ws.addRow(['Schülername', 'Erstwunsch', 'Zweitwunsch']);
  ws.addRow(['Anna; A.', 'Latein', 'Französisch']);
  ws.addRow(['Ben', 'Französisch', 42]);
  const buf = await wb.xlsx.writeBuffer();
  const st = parseStudents(await xlsxAlsCsv(buf)).students;
  assert.deepStrictEqual(st.map((s) => [s.name, s.w1, s.w2]), [['Anna; A.', 'Latein', 'Französisch'], ['Ben', 'Französisch', '42']]);
});

test('Zip-Bombe / riesige Einträge werden abgelehnt', async () => {
  const { leseXlsx } = require('../src/xlsx');
  const zip = new JSZip();
  zip.file('xl/workbook.xml', '<workbook/>');
  zip.file('xl/worksheets/sheet1.xml', 'A'.repeat(60e6)); // packt sich auf wenige KB
  const buf = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
  assert.ok(buf.length < 1e6);
  await assert.rejects(() => leseXlsx(buf), /zu groß/);
  await assert.rejects(() => leseXlsx(Buffer.alloc(21e6)), /zu groß/);
});
