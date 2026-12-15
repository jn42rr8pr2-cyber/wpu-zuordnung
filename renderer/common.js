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
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (/\.xlsx$/i.test(file.name)) return { name: file.name, data: await window.api.call('xlsx-text', bytes) };
  return { name: file.name, data: bytes };
}

// ---------- Reiter (Modus) ----------
// Elemente mit der Klasse mode-<name> sind nur im Reiter <name> sichtbar.
const dropZiele = {}; // Modus -> function({name, data})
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
  if (!ziel || !f) return;
  const pdfs = [...e.dataTransfer.files].filter((x) => /\.pdf$/i.test(x.name));
  try { ziel(pdfs.length ? await pdfsAusDrop(pdfs) : await dateiAusDrop(f)); } catch (err) { toast('Fehler: ' + err.message); }
});
