// Schüler_innen Zuordnung – gemeinsame Hilfsfunktionen aller Reiter
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function toast(msg) {
  const t = $('toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), 3500);
}

const PDF_CSS = `body{font:11pt/1.4 "Segoe UI",system-ui,-apple-system,sans-serif;color:#1d2433;margin:0}
    h1{font-size:18pt;color:#1f4e8c;margin:0 0 2px} h2{font-size:13pt;color:#1f4e8c;margin:18px 0 6px}
    .meta{color:#6b7587;font-size:9pt;margin-bottom:12px}
    table{border-collapse:collapse;width:100%} th,td{border-bottom:1px solid #dde2ea;padding:3px 6px;text-align:left}
    th{font-size:9pt;color:#6b7587} .page{page-break-before:always} .w2{color:#6b7587;font-size:9pt}
    .bad{color:#b42318;font-weight:600} li{margin-bottom:2px}
    ol{columns:2;column-gap:32px;padding-left:24px}`;

async function exportPdf(html, name) {
  try { const f = await window.api.call('export-pdf', html, name); if (f) toast('Gespeichert: ' + f); }
  catch (e) { toast('Fehler: ' + e.message); }
}

// Datei mit Wahlen öffnen (CSV, Excel oder itslearning-PDF). Liefert { name, data } – data ist Text oder Bytes.
async function dateiOeffnen() {
  const f = await window.api.call('csv-open');
  if (f && f.stand != null) return { name: f.name, stand: f.stand };
  if (f) pdfHinweisToast(f);
  return f ? { name: f.name, data: f.text != null ? f.text : f.bytes, hinweise: [f.hinweis, ...(f.hinweise || [])].filter(Boolean) } : null;
}
function pdfHinweisToast(f) {
  const n = (f.hinweise || []).length;
  const t = [f.hinweis, n ? `${n} Name(n) bitte prüfen – siehe Hinweise.` : ''].filter(Boolean).join(' · ');
  if (t) setTimeout(() => toast(t), 1500);
}
// Mehrere PDFs (Wunsch 1, 2, 3) per Drag & Drop
async function pdfsAusDrop(files) {
  const dateien = [];
  for (const f of files) dateien.push({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) });
  const r = await window.api.call('pdf-text', dateien);
  pdfHinweisToast(r);
  return { name: r.name, data: r.text, hinweise: [r.hinweis, ...(r.hinweise || [])].filter(Boolean) };
}
async function dateiAusDrop(file) {
  if (/\.zuordnung$/i.test(file.name)) {
    if (file.size > 20e6) throw new Error('Die Datei ist zu groß.');
    return { name: file.name, stand: await file.text() };
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (/\.xlsx$/i.test(file.name)) return { name: file.name, data: await window.api.call('xlsx-text', bytes) };
  return { name: file.name, data: bytes };
}

// Geöffnete Datei an den Reiter geben; ein gespeicherter Stand geht an den Reiter, aus dem er stammt.
async function dateiUebernehmen(f, laden) {
  if (f.stand == null) return laden(f);
  const stand = WpuStand.lesen(f.stand);
  const ziel = standZiele[stand.reiter];
  if (!ziel) throw new Error('Der gespeicherte Stand gehört zu einem unbekannten Reiter.');
  if (await ziel(stand) !== false) modusSetzen(stand.reiter);
}
async function standSpeichern(reiter, daten, name) {
  try { const f = await window.api.call('stand-speichern', WpuStand.schreiben(reiter, daten), name); if (f) toast('Gespeichert: ' + f); }
  catch (e) { toast('Fehler: ' + e.message); }
}

// Rückfrage im Fenster. Liefert bei „ok“ die ausgefüllten Felder (FormData), sonst null.
function frage(html, ok) {
  return new Promise((fertig) => {
    const d = document.createElement('dialog');
    d.innerHTML = `<form method="dialog">${html}<div class="row"><button value="ok" class="primary">${esc(ok)}</button><button value="" formnovalidate>Abbrechen</button></div></form>`;
    d.addEventListener('close', () => { const r = d.returnValue === 'ok' ? new FormData(d.querySelector('form')) : null; d.remove(); fertig(r); });
    document.body.appendChild(d); d.showModal();
  });
}

// Gleiche Namen beim Import klären. Liefert die bereinigte Liste oder null (abgebrochen).
async function dublettenKlaeren(students) {
  const gruppen = WpuCsv.findDuplicates(students);
  if (!gruppen.length) return students;
  const wuensche = (i) => esc([students[i].w1, students[i].w2, students[i].w3].filter(Boolean).join(' / ') || 'keine Wünsche');
  const antwort = await frage(`<h2>Gleiche Namen (${gruppen.length})</h2>
    <p class="muted small">Sind das verschiedene Personen oder wurde doppelt abgestimmt? Verschiedene Personen werden durchnummeriert.</p>
    <div class="dubletten">${gruppen.map((g, k) => `<fieldset><legend>${esc(students[g[0]].name)}</legend>
      <label><input type="radio" name="g${k}" value="alle" checked> ${g.length} verschiedene Personen</label>
      <label><input type="radio" name="g${k}" value="erste"> Eine Person, die erste Wahl gilt: ${wuensche(g[0])}</label>
      <label><input type="radio" name="g${k}" value="letzte"> Eine Person, die letzte Wahl gilt: ${wuensche(g[g.length - 1])}</label></fieldset>`).join('')}</div>`, 'Übernehmen');
  return antwort && WpuCsv.applyDuplicates(students, gruppen, gruppen.map((_, k) => antwort.get('g' + k)));
}

// Mögliche Tippfehler in Kursnamen: Hinweis mit Knöpfen (data-tipp = Nummer des Vorschlags)
function tippfehlerHtml(liste) {
  if (!liste.length) return '';
  return `<h2>Mögliche Tippfehler (${liste.length})</h2>` + liste.map((v, i) =>
    `<div class="konflikt hinweis">„${esc(v.von)}“ (${v.anzahl}× gewählt): Meintest du „${esc(v.nach)}“?
      <button class="small-btn" data-tipp="${i}" data-ja="1">Zusammenlegen</button> <button class="small-btn" data-tipp="${i}">Ist richtig so</button></div>`).join('');
}
const wahlUmbenennen = (students, von, nach) => students.map((s) => {
  const neu = (w) => (WpuTipp.gleich(w, von) ? nach : w);
  return { ...s, w1: neu(s.w1), w2: neu(s.w2), w3: neu(s.w3) };
});

// ---------- Reiter (Modus) ----------
// Elemente mit der Klasse mode-<name> sind nur im Reiter <name> sichtbar.
const dropZiele = {}; // Modus -> function({name, data})
const standZiele = {}; // Modus -> function(stand); false = abgebrochen
function modusSetzen(m) {
  document.body.dataset.mode = m;
  document.querySelectorAll('.modes button').forEach((x) => x.classList.toggle('active', x.dataset.mode === m));
  document.querySelectorAll('[class*="mode-"]').forEach((el) => {
    const c = [...el.classList].find((x) => x.startsWith('mode-'));
    el.classList.toggle('inaktiv', c !== 'mode-' + m);
  });
  localStorage.setItem('wpu-mode', m);
}
function modiStarten() {
  document.querySelectorAll('.modes button').forEach((b) => (b.onclick = () => modusSetzen(b.dataset.mode)));
  const m = localStorage.getItem('wpu-mode');
  modusSetzen(m && document.querySelector(`.modes button[data-mode="${m}"]`) ? m : 'wpu');
}

// Drag & Drop: Datei geht an den aktiven Reiter
document.addEventListener('dragover', (e) => { e.preventDefault(); document.querySelectorAll('.drop').forEach((d) => d.classList.add('over')); });
document.addEventListener('dragleave', () => document.querySelectorAll('.drop').forEach((d) => d.classList.remove('over')));
document.addEventListener('drop', async (e) => {
  e.preventDefault(); document.querySelectorAll('.drop').forEach((d) => d.classList.remove('over'));
  const ziel = dropZiele[document.body.dataset.mode]; const f = e.dataTransfer.files[0];
  if (!ziel || !f || document.querySelector('dialog[open]')) return;
  const pdfs = [...e.dataTransfer.files].filter((x) => /\.pdf$/i.test(x.name));
  try { await dateiUebernehmen(pdfs.length ? await pdfsAusDrop(pdfs) : await dateiAusDrop(f), ziel); } catch (err) { toast('Fehler: ' + err.message); }
});
