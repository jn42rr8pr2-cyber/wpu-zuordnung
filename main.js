// Schüler_innen Zuordnung – Hauptprozess (Electron)
const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const ExcelJS = require('exceljs');
const { xlsxAlsCsv } = require('./src/xlsx');
const { leseUmfragePdf, umfragenAlsCsv } = require('./src/pdfumfrage');

let win;
function createWindow() {
  win = new BrowserWindow({
    width: 1280, height: 860, minWidth: 900, minHeight: 600,
    title: 'Schüler_innen Zuordnung',
    icon: path.join(__dirname, 'renderer', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  win.setMenuBarVisibility(false);
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}
// Gespeicherte Einstellungen (Standardwerte, BO-Angebote) bleiben trotz Umbenennung erhalten.
app.setPath('userData', path.join(app.getPath('appData'), 'WPU-Zuordnung'));
app.setAboutPanelOptions({ copyright: 'Felix Bartels · erstellt mit Claude Opus 5.5' });
app.whenReady().then(createWindow);
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow(); });

// ---------- Sicherheit ----------
// Nur die eigene Oberfläche (renderer/index.html im Hauptframe) darf den Hauptprozess aufrufen.
const vomFenster = (e) => {
  const f = e.senderFrame;
  return !!f && !f.parent && /^file:\/\/.*\/renderer\/index\.html$/.test(f.url.split(/[?#]/)[0]);
};
// Keine Navigation weg von der App, keine neuen Fenster.
app.on('web-contents-created', (_e, wc) => {
  wc.on('will-navigate', (ev, url) => { if (url !== wc.getURL()) ev.preventDefault(); });
  wc.setWindowOpenHandler(() => ({ action: 'deny' }));
});

const handle = (name, fn) => ipcMain.handle(name, async (e, ...args) => {
  if (!vomFenster(e)) return { ok: false, error: 'Nicht erlaubt' };
  try { return { ok: true, data: await fn(...args) }; }
  catch (err) { return { ok: false, error: err.message || String(err) }; }
});

handle('csv-open', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: 'Datei mit Wahlen öffnen (CSV, Excel oder itslearning-PDF; mehrere PDFs = Wunsch 1, 2, 3)',
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'CSV, Excel, PDF oder gespeicherter Stand', extensions: ['csv', 'txt', 'xlsx', 'pdf', 'zuordnung'] }]
  });
  if (r.canceled || !r.filePaths[0]) return null;
  const pdfs = r.filePaths.filter((f) => /\.pdf$/i.test(f));
  r.filePaths.forEach(groesseOk);
  if (pdfs.length) return pdfAlsCsv(pdfs.map((f) => ({ name: path.basename(f), bytes: fs.readFileSync(f) })));
  const f = r.filePaths[0];
  const buf = fs.readFileSync(f);
  // Gespeicherter Stand (enthält Reiter, Wahlen und manuelle Änderungen)
  if (/\.zuordnung$/i.test(f)) return { name: path.basename(f), stand: buf.toString('utf8') };
  // Excel (auch itslearning-Export) wird hier in CSV-Text umgewandelt
  if (/\.xlsx$/i.test(f)) return { name: path.basename(f), text: await xlsxAlsCsv(buf) };
  return { name: path.basename(f), bytes: new Uint8Array(buf) };
});

// Grenze für eingelesene Dateien (Schutz vor präparierten, riesigen Dateien)
const MAX_DATEI = 20e6;
function groesseOk(f) {
  if (fs.statSync(f).size > MAX_DATEI) throw new Error(`${path.basename(f)} ist zu groß (höchstens ${MAX_DATEI / 1e6} MB).`);
}

// Excel-Datei per Drag & Drop: Inhalt kommt aus der Oberfläche
handle('xlsx-text', async (bytes) => {
  if (!bytes || bytes.length > MAX_DATEI) throw new Error(`Die Datei ist zu groß (höchstens ${MAX_DATEI / 1e6} MB).`);
  return xlsxAlsCsv(Buffer.from(bytes));
});

// itslearning-Umfragen als PDF (eine PDF je Frage) → CSV-Text
async function pdfAlsCsv(dateien) {
  const gelesen = [];
  for (const d of dateien.slice(0, 5)) gelesen.push({ name: d.name, umfrage: await leseUmfragePdf(d.bytes) });
  const c = umfragenAlsCsv(gelesen);
  const name = c.reihenfolge.length > 1 ? c.reihenfolge.join(' + ') : c.reihenfolge[0];
  const hinweis = c.reihenfolge.length > 1 ? 'Reihenfolge der Wünsche: ' + c.reihenfolge.map((n, i) => `${i + 1}. ${n}`).join(', ') : '';
  return { name, text: c.text, hinweis, hinweise: c.hinweise };
}
handle('pdf-text', async (dateien) => {
  if (!Array.isArray(dateien) || !dateien.length) throw new Error('Keine PDF übergeben.');
  if (dateien.some((d) => !d || !d.bytes || d.bytes.length > MAX_DATEI)) throw new Error(`Eine PDF ist zu groß (höchstens ${MAX_DATEI / 1e6} MB).`);
  return pdfAlsCsv(dateien.map((d) => ({ name: String(d.name), bytes: Buffer.from(d.bytes) })));
});

async function saveDialog(title, defaultName, ext, label) {
  const r = await dialog.showSaveDialog(win, {
    title, defaultPath: path.join(app.getPath('downloads'), defaultName),
    filters: [{ name: label, extensions: [ext] }]
  });
  return r.canceled ? null : r.filePath;
}

// ---------- Stand speichern ----------
handle('stand-speichern', async (text, baseName) => {
  const file = await saveDialog('Stand speichern', `${baseName}.zuordnung`, 'zuordnung', 'Zuordnung');
  if (!file) return null;
  fs.writeFileSync(file, String(text));
  return file;
});

// ---------- Excel ----------
handle('export-xlsx', async (res, baseName) => {
  const file = await saveDialog('Als Excel speichern', `${baseName}.xlsx`, 'xlsx', 'Excel');
  if (!file) return null;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Schüler_innen Zuordnung';
  const bold = (ws) => { ws.getRow(1).font = { bold: true }; ws.views = [{ state: 'frozen', ySplit: 1 }]; };
  const wunschText = (w) => ['ohne Platz', 'Erstwunsch', 'Zweitwunsch', 'Drittwunsch', 'anderer Kurs'][w] || '';

  const ws1 = wb.addWorksheet('Zuordnung');
  ws1.columns = [
    { header: 'Name', key: 'name', width: 30 }, { header: 'Kurs', key: 'kurs', width: 24 },
    { header: 'Bekommen', key: 'w', width: 14 }, { header: 'Erstwunsch', key: 'erstwunsch', width: 24 },
    { header: 'Zweitwunsch', key: 'zweitwunsch', width: 24 },
    ...(res.stats.mitDritt ? [{ header: 'Drittwunsch', key: 'drittwunsch', width: 24 }] : []),
    { header: 'Manuell', key: 'man', width: 10 }
  ];
  [...res.zuordnung].sort((a, b) => a.name.localeCompare(b.name, 'de'))
    .forEach((z) => {
      const row = ws1.addRow({ ...z, w: wunschText(z.wunsch), man: z.manuell ? 'ja' : '' });
      if (!z.wunsch) row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFDE2E2' } };
    });
  bold(ws1); ws1.autoFilter = { from: 'A1', to: { row: 1, column: ws1.columns.length } };

  const ws2 = wb.addWorksheet('Kurse');
  ws2.columns = [
    { header: 'Kurs', key: 'name', width: 24 }, { header: 'Teilnehmende', key: 'anzahl', width: 14 },
    { header: 'Min', key: 'min', width: 8 }, { header: 'Max', key: 'max', width: 8 },
    { header: 'Erstwahlen', key: 'erst', width: 12 }, { header: 'Zweitwahlen', key: 'zweit', width: 12 },
    ...(res.stats.mitDritt ? [{ header: 'Drittwahlen', key: 'dritt', width: 12 }] : []),
    { header: 'Status', key: 'status', width: 20 }
  ];
  res.kurse.forEach((k) => ws2.addRow(k)); bold(ws2);

  const ws3 = wb.addWorksheet('Kurslisten');
  const maxLen = Math.max(0, ...res.kurse.map((k) => k.mitglieder.length));
  ws3.columns = res.kurse.map((k) => ({ header: `${k.name} (${k.anzahl})`, width: 26 }));
  for (let i = 0; i < maxLen; i++) ws3.addRow(res.kurse.map((k) => k.mitglieder[i] || ''));
  bold(ws3);

  const ws4 = wb.addWorksheet('Konflikte');
  ws4.columns = [{ header: 'Art', width: 24 }, { header: 'Betrifft', width: 30 }, { header: 'Details', width: 70 }];
  const k = res.konflikte;
  k.ohnePlatz.forEach((z) => ws4.addRow(['Ohne Platz', z.name, `${z.grund} (Wünsche: ${[z.erstwunsch, z.zweitwunsch, res.stats.mitDritt ? z.drittwunsch : null].filter((x) => x !== null).map((x) => x || '–').join(' / ')})`]));
  k.unterMin.forEach((u) => ws4.addRow(['Kurs unter Mindestgröße', u.kurs, `${u.anzahl} von mindestens ${u.min}; ${u.grund}`]));
  (k.ueberMax || []).forEach((u) => ws4.addRow(['Kurs über Höchstgröße', u.kurs, `${u.anzahl} statt höchstens ${u.max}; ${u.grund}`]));
  k.hinweise.forEach((h) => ws4.addRow(['Hinweis', '', h]));
  if (!k.ohnePlatz.length && !k.unterMin.length && !(k.ueberMax || []).length && !k.hinweise.length) ws4.addRow(['–', '', 'Keine Konflikte']);
  bold(ws4);

  if (res.losgruppen && res.losgruppen.length) {
    const ws5 = wb.addWorksheet('Losgruppen');
    ws5.columns = [{ header: res.stats.mitDritt ? 'Erst- → Zweit- → Drittwunsch' : 'Erstwunsch → Zweitwunsch', width: 40 }, { header: 'Name', width: 30 },
      { header: 'Aktuell', width: 24 }, { header: 'Bekommen', width: 14 }];
    res.losgruppen.forEach((g) => {
      const head = ws5.addRow([`${[g.erstwunsch, g.zweitwunsch, res.stats.mitDritt ? g.drittwunsch : null].filter((x) => x !== null).map((x) => x || '–').join(' → ')} (${g.schueler.length} SuS, ${g.erst}× Erstwunsch)`]);
      head.font = { bold: true }; head.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEEF3FB' } };
      [...g.schueler].sort((a, b) => a.name.localeCompare(b.name, 'de'))
        .forEach((z) => ws5.addRow(['', z.name, z.kurs || 'ohne Platz', wunschText(z.wunsch)]));
    });
    bold(ws5);
  }

  await wb.xlsx.writeFile(file);
  return file;
});

// ---------- Excel BO-Tag ----------
handle('export-bo-xlsx', async (res, baseName) => {
  const file = await saveDialog('Als Excel speichern', `${baseName}.xlsx`, 'xlsx', 'Excel');
  if (!file) return null;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Schüler_innen Zuordnung';
  const bold = (ws) => { ws.getRow(1).font = { bold: true }; ws.views = [{ state: 'frozen', ySplit: 1 }]; };
  const mark = (z, r) => (z.runden[r] ? (z.wunschInRunde[r] ? '' : ' (kein Wunsch)') : '');

  const ws1 = wb.addWorksheet('Schülerplan');
  ws1.columns = [{ header: 'Name', width: 30 }, { header: 'Runde 1', width: 28 }, { header: 'Runde 2', width: 28 },
    { header: 'Runde 3', width: 28 }, { header: 'Wünsche erfüllt', width: 15 },
    { header: 'Wunsch 1', width: 24 }, { header: 'Wunsch 2', width: 24 }, { header: 'Wunsch 3', width: 24 }];
  [...res.schueler].sort((a, b) => a.name.localeCompare(b.name, 'de')).forEach((z) => {
    const row = ws1.addRow([z.name, ...[0, 1, 2].map((r) => (z.runden[r] || '–') + mark(z, r)), `${z.treffer}/3`, ...z.wuensche]);
    if (z.treffer < 2) row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFDE2E2' } };
  });
  bold(ws1); ws1.autoFilter = 'A1:H1';

  const ws2 = wb.addWorksheet('Vorträge');
  ws2.columns = [{ header: 'Vortrag', width: 30 }, { header: 'Referent/in', width: 24 }, { header: 'Raum', width: 10 },
    { header: 'Max je Runde', width: 13 }, { header: 'Wahlen', width: 9 }, { header: 'Runden', width: 10 },
    { header: 'Runde 1', width: 9 }, { header: 'Runde 2', width: 9 }, { header: 'Runde 3', width: 9 }];
  res.vortraege.forEach((v) => ws2.addRow([v.titel, v.referent, v.raum, v.max, v.nachfrage, v.runden.join('+'),
    ...v.teilnehmer.map((l, i) => (v.angeboten[i] ? l.length : '–'))]));
  bold(ws2);

  const ws3 = wb.addWorksheet('Teilnehmerlisten');
  ws3.columns = [{ header: 'Vortrag / Runde', width: 40 }, { header: 'Name', width: 30 }];
  res.vortraege.forEach((v) => [0, 1, 2].forEach((r) => {
    if (!v.angeboten[r] || !v.teilnehmer[r].length) return;
    const head = ws3.addRow([`${v.titel} – Runde ${r + 1} (${v.teilnehmer[r].length}/${v.max})${v.raum ? ' · ' + v.raum : ''}`]);
    head.font = { bold: true }; head.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEEF3FB' } };
    v.teilnehmer[r].forEach((n) => ws3.addRow(['', n]));
  }));
  bold(ws3);

  const ws4 = wb.addWorksheet('Probleme');
  ws4.columns = [{ header: 'Art', width: 14 }, { header: 'Details', width: 90 }];
  res.konflikte.probleme.forEach((x) => ws4.addRow(['Problem', x]));
  res.schueler.filter((z) => z.treffer < 2).forEach((z) => ws4.addRow(['< 2 Wünsche', `${z.name}: ${z.runden.join(' / ')}`]));
  res.konflikte.hinweise.forEach((x) => ws4.addRow(['Hinweis', x]));
  bold(ws4);

  await wb.xlsx.writeFile(file);
  return file;
});

// ---------- PDF ----------
handle('export-pdf', async (html, baseName) => {
  const file = await saveDialog('Als PDF speichern', `${baseName}.pdf`, 'pdf', 'PDF');
  if (!file) return null;
  const pw = new BrowserWindow({ show: false, webPreferences: { javascript: false, sandbox: true, contextIsolation: true, nodeIntegration: false } });
  try {
    await pw.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
    const pdf = await pw.webContents.printToPDF({
      pageSize: 'A4', printBackground: true,
      margins: { top: 0.6, bottom: 0.6, left: 0.6, right: 0.6 }
    });
    fs.writeFileSync(file, pdf);
  } finally { pw.destroy(); }
  return file;
});

handle('show-file', async (f) => { shell.showItemInFolder(f); return true; });
