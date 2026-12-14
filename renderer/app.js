// Schüler_innen Zuordnung – Oberfläche (Reiter WPU)
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const state = { file: '', students: [], warnings: [], courseOverrides: {}, fixed: {}, losKey: '', result: null };
const wunschText = (w) => ['ohne Platz', 'Erstwunsch', 'Zweitwunsch', 'Drittwunsch', 'anderer Kurs'][w];
const mitDritt = () => state.result && state.result.stats.mitDritt;
const wuensche = (z) => [z.erstwunsch, z.zweitwunsch, mitDritt() ? z.drittwunsch : null].filter((x) => x !== null).map((x) => x || '–').join(' / ');
const marker = (z) => (z.wunsch === 2 ? ' <span class="w2">(2. Wunsch)</span>' : z.wunsch === 3 ? ' <span class="w2">(3. Wunsch)</span>' : z.wunsch === 4 ? ' <span class="w2">(manuell)</span>' : '');

// Standardwerte merken
const saved = JSON.parse(localStorage.getItem('wpu-defaults') || '{}');
if (saved.min != null) $('defMin').value = saved.min;
if (saved.max != null) $('defMax').value = saved.max;

function toast(msg) {
  const t = $('toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), 3500);
}

function loadCsv(name, bytes) {
  const { students, warnings } = WpuCsv.parseStudents(bytes);
  if (!students.length) { toast('Keine Schüler/innen in der Datei gefunden.'); return; }
  Object.assign(state, { file: name, students, warnings, courseOverrides: {}, fixed: {}, losKey: '' });
  $('fileName').textContent = `${name} · ${students.length} Schüler/innen`;
  $('empty').hidden = true; $('result').hidden = false;
  $('btnXlsx').disabled = $('btnPdf').disabled = false;
  compute();
}

function settings() {
  const min = Math.max(0, parseInt($('defMin').value, 10) || 0);
  const max = Math.max(1, parseInt($('defMax').value, 10) || 1);
  return { min, max, courses: state.courseOverrides, fixed: state.fixed };
}

function compute() {
  if (!state.students.length) return;
  const r = WpuAssign.assign(state.students, settings());
  r.konflikte.hinweise = [...state.warnings.map((w) => w.text), ...r.konflikte.hinweise];
  state.result = r;
  render();
}

const teilnehmer = (kurs) => state.result.zuordnung.filter((z) => z.kurs === kurs)
  .sort((a, b) => a.name.localeCompare(b.name, 'de'));

function render() {
  const r = state.result, s = r.stats, k = r.konflikte;
  const pct = (n) => (s.schueler ? Math.round((100 * n) / s.schueler) : 0);
  $('stats').innerHTML = `
    <div class="stat"><span>Schüler/innen</span><b>${s.schueler}</b></div>
    <div class="stat good"><span>Erstwunsch</span><b>${s.erst} <small>(${pct(s.erst)} %)</small></b></div>
    <div class="stat"><span>Zweitwunsch</span><b>${s.zweit} <small>(${pct(s.zweit)} %)</small></b></div>
    ${s.mitDritt ? `<div class="stat"><span>Drittwunsch</span><b>${s.dritt} <small>(${pct(s.dritt)} %)</small></b></div>` : ''}
    <div class="stat ${s.ohne ? 'bad' : 'good'}"><span>Ohne Platz</span><b>${s.ohne}</b></div>
    <div class="stat ${k.unterMin.length ? 'bad' : 'good'}"><span>Kurse unter Mindestgröße</span><b>${k.unterMin.length}</b></div>
    ${s.manuell ? `<div class="stat manuell"><span>Manuell geändert</span><b>${s.manuell}</b>
      <button id="btnReset" class="small-btn">zurücksetzen</button></div>` : ''}`;
  if (s.manuell) $('btnReset').onclick = () => { state.fixed = {}; compute(); };

  const st = (x) => (x === 'ok' ? 'st-ok' : x === 'voll' ? 'st-voll' : 'st-unter');
  $('kurse').innerHTML = `<tr><th>Kurs</th><th>Min</th><th>Max</th><th>Belegt</th><th title="Erst-/Zweit-/Drittwahlen">Wahlen 1./2.${s.mitDritt ? '/3.' : ''}</th><th>Status</th></tr>` +
    r.kurse.map((c) => {
      const o = state.courseOverrides[c.name] || {};
      return `<tr><td>${esc(c.name)}</td>
        <td><input type="number" min="0" data-kurs="${esc(c.name)}" data-f="min" value="${o.min ?? ''}" placeholder="${$('defMin').value}"></td>
        <td><input type="number" min="1" data-kurs="${esc(c.name)}" data-f="max" value="${o.max ?? ''}" placeholder="${$('defMax').value}"></td>
        <td><b>${c.anzahl}</b></td><td>${c.erst} / ${c.zweit}${s.mitDritt ? ' / ' + c.dritt : ''}</td><td class="${st(c.status)}">${c.status}</td></tr>`;
    }).join('');

  let h = '';
  if (!k.ohnePlatz.length && !k.unterMin.length && !k.ueberMax.length) h += `<div class="ok-box">Alle haben einen ihrer Wünsche bekommen, alle Kurse erreichen die Mindestgröße.</div>`;
  h += losgruppenHtml(r);
  if (k.ohnePlatz.length) h += `<h2>Ohne Platz (${k.ohnePlatz.length})</h2>` + k.ohnePlatz.map((z) =>
    `<div class="konflikt"><b>${esc(z.name)}</b> – ${esc(z.grund)}. Wünsche: ${esc(wuensche(z))}</div>`).join('');
  if (k.unterMin.length) h += `<h2>Kurse unter Mindestgröße (${k.unterMin.length})</h2>` + k.unterMin.map((u) =>
    `<div class="konflikt"><b>${esc(u.kurs)}</b>: ${u.anzahl} von mindestens ${u.min} – ${esc(u.grund)}</div>`).join('');
  if (k.ueberMax.length) h += `<h2>Kurse über Höchstgröße (${k.ueberMax.length})</h2>` + k.ueberMax.map((u) =>
    `<div class="konflikt"><b>${esc(u.kurs)}</b>: ${u.anzahl} statt höchstens ${u.max} – ${esc(u.grund)}</div>`).join('');
  if (k.hinweise.length) h += `<h2>Hinweise zur Datei (${k.hinweise.length})</h2>` + k.hinweise.map((x) =>
    `<div class="konflikt hinweis">${esc(x)}</div>`).join('');
  $('tab-konflikte').innerHTML = h;
  const sel = $('losSel');
  if (sel) sel.onchange = () => { state.losKey = sel.value; render(); };
  const lp = $('btnLosPdf');
  if (lp) lp.onclick = () => exportPdf(losPdfHtml(r.losgruppen.find((g) => losKey(g) === state.losKey)), 'Losliste');

  $('tab-listen').innerHTML = `<div class="listen">` + r.kurse.map((c) =>
    `<div class="liste"><b>${esc(c.name)}</b> <span class="muted">(${c.anzahl})</span><ol>${teilnehmer(c.name).map((z) =>
      `<li>${esc(z.name)}${marker(z)}</li>`).join('')}</ol></div>`).join('') + `</div>`;
  renderAlle();
}

function kursSelect(z) {
  const opts = state.result.kurse.map((c) => `<option ${c.name === z.kurs ? 'selected' : ''}>${esc(c.name)}</option>`).join('');
  return `<select class="kursSel" data-idx="${z.idx}">${opts}<option value="" ${z.kurs ? '' : 'selected'}>– ohne Platz –</option></select>` +
    (z.manuell ? ` <button class="small-btn" data-auto="${z.idx}" title="Wieder automatisch zuordnen">auto</button>` : '');
}

function schuelerZeilen(list) {
  const d = mitDritt();
  return `<tr><th>Name</th><th>Kurs</th><th>Bekommen</th><th>Erstwunsch</th><th>Zweitwunsch</th>${d ? '<th>Drittwunsch</th>' : ''}</tr>` +
    list.map((z) => `<tr class="${z.wunsch === 0 ? 'bad' : ''} ${z.manuell ? 'man' : ''}"><td>${esc(z.name)}</td><td>${kursSelect(z)}</td>
      <td>${z.wunsch ? wunschText(z.wunsch) : '<b>ohne Platz</b>'}${z.manuell ? ' <span class="tag">manuell</span>' : ''}</td>
      <td>${esc(z.erstwunsch)}</td><td>${esc(z.zweitwunsch)}</td>${d ? `<td>${esc(z.drittwunsch)}</td>` : ''}</tr>`).join('');
}

const losKey = (g) => g.erstwunsch + '|' + g.zweitwunsch + '|' + g.drittwunsch;
const losName = (g) => [g.erstwunsch, g.zweitwunsch, mitDritt() ? g.drittwunsch : null].filter((x) => x !== null).map((x) => x || '–').join(' → ');

function losgruppenHtml(r) {
  const g = r.losgruppen;
  if (!g.length) return '';
  let cur = g.find((x) => losKey(x) === state.losKey);
  if (!cur) { cur = g[0]; state.losKey = losKey(cur); }
  const label = (x) => `${losName(x)}: ${x.schueler.length} SuS (${x.erst}× Erstwunsch, ${x.zweit}× Zweitwunsch${x.dritt ? `, ${x.dritt}× Drittwunsch` : ''}${x.ohne ? `, ${x.ohne}× ohne/anderer` : ''})`;
  return `<h2>Losgruppen (${g.length})</h2>
    <p class="muted small">Gleiche Wahlen, aber nicht alle bekommen den Erstwunsch. Wer ihn bekommt, kann extern gelost und hier per Auswahl eingetragen werden.</p>
    <div class="losbar"><select id="losSel">${g.map((x, i) => `<option value="${esc(losKey(x))}" ${x === cur ? 'selected' : ''}>${esc(label(x))}</option>`).join('')}</select>
    <button id="btnLosPdf">Losliste als PDF</button></div>
    <table class="los">${schuelerZeilen([...cur.schueler].sort((a, b) => a.name.localeCompare(b.name, 'de')))}</table>`;
}

function renderAlle() {
  const q = $('search').value.trim().toLowerCase();
  const rows = [...state.result.zuordnung].sort((a, b) => a.name.localeCompare(b.name, 'de'))
    .filter((z) => !q || [z.name, z.kurs, z.erstwunsch, z.zweitwunsch, z.drittwunsch].join(' ').toLowerCase().includes(q));
  $('alle').innerHTML = schuelerZeilen(rows);
}

// ---------- PDF-HTML ----------
const PDF_CSS = `body{font:11pt/1.4 "Segoe UI",system-ui,-apple-system,sans-serif;color:#1d2433;margin:0}
    h1{font-size:18pt;color:#1f4e8c;margin:0 0 2px} h2{font-size:13pt;color:#1f4e8c;margin:18px 0 6px}
    .meta{color:#6b7587;font-size:9pt;margin-bottom:12px}
    table{border-collapse:collapse;width:100%} th,td{border-bottom:1px solid #dde2ea;padding:3px 6px;text-align:left}
    th{font-size:9pt;color:#6b7587} .page{page-break-before:always} .w2{color:#6b7587;font-size:9pt}
    .bad{color:#b42318;font-weight:600} li{margin-bottom:2px}
    ol{columns:2;column-gap:32px;padding-left:24px}`;

function losPdfHtml(g) {
  const datum = new Date().toLocaleDateString('de-DE');
  const list = [...g.schueler].sort((a, b) => a.name.localeCompare(b.name, 'de'));
  return `<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><style>${PDF_CSS}</style></head><body>
    <h1>Losliste: ${esc(losName(g))}</h1>
    <div class="meta">${esc(state.file)} · Stand ${datum}</div>
    <p>${list.length} Schüler/innen mit dieser Wahl. Aktuell: ${g.erst}× Erstwunsch, ${g.zweit}× Zweitwunsch${g.dritt ? `, ${g.dritt}× Drittwunsch` : ''}${g.ohne ? `, ${g.ohne}× ohne Platz/anderer Kurs` : ''}.</p>
    <table><tr><th>Nr.</th><th>Name</th><th>Aktuell</th><th>Losergebnis</th></tr>
    ${list.map((z, i) => `<tr><td>${i + 1}</td><td>${esc(z.name)}</td><td>${esc(z.kurs || 'ohne Platz')}</td><td style="width:35%"></td></tr>`).join('')}</table>
  </body></html>`;
}

function pdfHtml() {
  const r = state.result, s = r.stats, k = r.konflikte;
  const datum = new Date().toLocaleDateString('de-DE');
  const konflikte = [
    ...k.ohnePlatz.map((z) => `<li><b>${esc(z.name)}</b>: ohne Platz – ${esc(z.grund)} (${esc(wuensche(z))})</li>`),
    ...k.unterMin.map((u) => `<li><b>${esc(u.kurs)}</b>: ${u.anzahl} von mindestens ${u.min} – ${esc(u.grund)}</li>`),
    ...k.ueberMax.map((u) => `<li><b>${esc(u.kurs)}</b>: ${u.anzahl} statt höchstens ${u.max} – ${esc(u.grund)}</li>`),
    ...k.hinweise.map((h) => `<li>${esc(h)}</li>`)
  ];
  return `<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><style>${PDF_CSS}</style></head><body>
    <h1>WPU-Zuordnung</h1><div class="meta">${esc(state.file)} · Stand ${datum}</div>
    <p>${s.schueler} Schüler/innen · Erstwunsch: ${s.erst} · Zweitwunsch: ${s.zweit}${s.mitDritt ? ` · Drittwunsch: ${s.dritt}` : ''} · ohne Platz: ${s.ohne}</p>
    <h2>Kurse</h2><table><tr><th>Kurs</th><th>Belegt</th><th>Min</th><th>Max</th><th>Wahlen 1./2.${s.mitDritt ? '/3.' : ''}</th><th>Status</th></tr>
    ${r.kurse.map((c) => `<tr><td>${esc(c.name)}</td><td><b>${c.anzahl}</b></td><td>${c.min}</td><td>${c.max}</td><td>${c.erst} / ${c.zweit}${s.mitDritt ? ' / ' + c.dritt : ''}</td><td class="${c.status === 'unter Mindestgröße' ? 'bad' : ''}">${c.status}</td></tr>`).join('')}</table>
    <h2>Konflikte und Hinweise</h2>${konflikte.length ? `<ul>${konflikte.join('')}</ul>` : '<p>Keine.</p>'}
    ${r.kurse.map((c) => `<div class="page"><h1>${esc(c.name)}</h1><div class="meta">${c.anzahl} Teilnehmende · Stand ${datum}</div>
      <ol>${teilnehmer(c.name).map((z) => `<li>${esc(z.name)}${marker(z)}</li>`).join('')}</ol></div>`).join('')}
    <div class="page"><h1>Alle Schüler/innen</h1><table><tr><th>Name</th><th>Kurs</th><th>Bekommen</th></tr>
    ${[...r.zuordnung].sort((a, b) => a.name.localeCompare(b.name, 'de')).map((z) =>
      `<tr><td>${esc(z.name)}</td><td>${esc(z.kurs || '–')}</td><td class="${z.wunsch ? '' : 'bad'}">${wunschText(z.wunsch)}${z.manuell ? ' (manuell)' : ''}</td></tr>`).join('')}</table></div>
  </body></html>`;
}

const baseName = () => 'WPU-Zuordnung ' + (state.file.replace(/\.[^.]+$/, '') || new Date().toISOString().slice(0, 10));

// ---------- Ereignisse ----------
$('btnOpen').onclick = async () => {
  try { const f = await window.api.call('csv-open'); if (f) loadCsv(f.name, f.bytes); }
  catch (e) { toast('Fehler: ' + e.message); }
};
for (const id of ['defMin', 'defMax']) $(id).addEventListener('input', () => {
  localStorage.setItem('wpu-defaults', JSON.stringify({ min: $('defMin').value, max: $('defMax').value }));
  compute();
});
$('kurse').addEventListener('change', (e) => {
  const el = e.target; if (!el.dataset.kurs) return;
  const o = state.courseOverrides[el.dataset.kurs] ||= {};
  if (el.value === '') delete o[el.dataset.f]; else o[el.dataset.f] = Math.max(0, parseInt(el.value, 10) || 0);
  compute();
});
document.querySelectorAll('#result .tabs button').forEach((b) => (b.onclick = () => {
  document.querySelectorAll('#result .tabs button').forEach((x) => x.classList.toggle('active', x === b));
  document.querySelectorAll('#result .tab').forEach((t) => (t.hidden = t.id !== 'tab-' + b.dataset.tab));
}));
$('search').addEventListener('input', renderAlle);
$('btnXlsx').onclick = async () => {
  try { const f = await window.api.call('export-xlsx', state.result, baseName()); if (f) toast('Gespeichert: ' + f); }
  catch (e) { toast('Fehler: ' + e.message); }
};
// Modus WPU / BO-Tag
document.querySelectorAll('.modes button').forEach((b) => (b.onclick = () => {
  document.body.dataset.mode = b.dataset.mode;
  document.querySelectorAll('.modes button').forEach((x) => x.classList.toggle('active', x === b));
  localStorage.setItem('wpu-mode', b.dataset.mode);
}));
{ const m = localStorage.getItem('wpu-mode'); const b = m && document.querySelector(`.modes button[data-mode="${m}"]`); if (b) b.click(); }

async function exportPdf(html, name) {
  try { const f = await window.api.call('export-pdf', html, name); if (f) toast('Gespeichert: ' + f); }
  catch (e) { toast('Fehler: ' + e.message); }
}
$('btnPdf').onclick = () => exportPdf(pdfHtml(), baseName());

// Manuelle Änderungen (Kurs-Auswahl in allen Schülertabellen)
document.addEventListener('change', (e) => {
  const el = e.target; if (!el.classList.contains('kursSel')) return;
  state.fixed[el.dataset.idx] = el.value;
  compute();
});
document.addEventListener('click', (e) => {
  const idx = e.target.dataset && e.target.dataset.auto; if (idx == null) return;
  delete state.fixed[idx];
  compute();
});

// Drag & Drop
document.addEventListener('dragover', (e) => { e.preventDefault(); $('empty').classList.add('over'); });
document.addEventListener('dragleave', () => $('empty').classList.remove('over'));
document.addEventListener('drop', async (e) => {
  e.preventDefault(); $('empty').classList.remove('over');
  if (document.body.dataset.mode !== 'wpu' && document.body.dataset.mode !== 'bo') return;
  if (document.body.dataset.mode === 'bo') { const f = e.dataTransfer.files[0]; if (f) window.boLoadCsv(f.name, new Uint8Array(await f.arrayBuffer())); return; }
  const f = e.dataTransfer.files[0]; if (!f) return;
  loadCsv(f.name, new Uint8Array(await f.arrayBuffer()));
});
