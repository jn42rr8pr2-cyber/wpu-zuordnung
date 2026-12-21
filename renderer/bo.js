// BO-Tag – Oberfläche (nutzt $, esc, toast, exportPdf, PDF_CSS aus app.js)
const bo = {
  file: '', students: [], warnings: [], result: null, basis: null, manuell: {}, tippOk: [], tipps: [],
  angebote: JSON.parse(localStorage.getItem('bo-angebote') || '[]')
};
{ const d = localStorage.getItem('bo-defmax'); if (d) $('boDefMax').value = d; }

const boMax = (a) => (a.max === '' || a.max == null ? parseInt($('boDefMax').value, 10) || 0 : parseInt(a.max, 10) || 0);
const boSave = () => localStorage.setItem('bo-angebote', JSON.stringify(bo.angebote));

function boRenderAngebote() {
  $('boAngebote').innerHTML = `<tr><th>Titel</th><th>Referent/in</th><th>Raum</th><th>Max</th><th title="Wie oft gewählt">Wahlen</th><th>Runden</th><th></th></tr>` +
    bo.angebote.map((a, i) => `<tr>
      <td><input type="text" data-i="${i}" data-f="titel" value="${esc(a.titel)}" placeholder="Titel"></td>
      <td><input type="text" data-i="${i}" data-f="referent" value="${esc(a.referent)}"></td>
      <td class="num"><input type="text" data-i="${i}" data-f="raum" value="${esc(a.raum)}"></td>
      <td class="num"><input type="number" min="0" data-i="${i}" data-f="max" value="${esc(a.max ?? '')}" placeholder="${esc($('boDefMax').value)}"></td>
      <td id="bo-nf-${i}"></td><td id="bo-rd-${i}"></td>
      <td><button class="small-btn" data-del="${i}" title="Angebot löschen">✕</button></td></tr>`).join('');
  boInfoSpalten();
}

function boInfoSpalten() {
  bo.angebote.forEach((a, i) => {
    const v = bo.result && bo.result.vortraege.find((x) => x.titel.toLowerCase() === String(a.titel).trim().replace(/\s+/g, ' ').toLowerCase());
    const nf = $('bo-nf-' + i), rd = $('bo-rd-' + i);
    if (!nf) return;
    nf.textContent = v ? v.nachfrage : '';
    const kurz = v && v.rundenAnzahl < 3;
    rd.innerHTML = !v ? '' : `<span class="badge ${kurz ? 'r1' : 'r3'}" title="${esc(v.erweitertGrund || (kurz ? 'Wenig gewählt: ' + WpuBo.rundenText(v.runden) : 'häufig gewählt'))}">${esc(v.runden.join('+'))}</span>`;
  });
}

let boTimer;
function boCompute(sofort) {
  clearTimeout(boTimer);
  if (!sofort) { boTimer = setTimeout(() => boCompute(true), 250); return; }
  if (!bo.students.length) { boInfoSpalten(); return; }
  const offers = bo.angebote.map((a) => ({ ...a, max: boMax(a) }));
  bo.basis = WpuBo.boAssign(bo.students, offers);
  bo.basis.konflikte.hinweise = [...bo.warnings.map((w) => w.text), ...bo.basis.konflikte.hinweise];
  boManuellAnwenden();
}

function boManuellAnwenden() {
  bo.result = WpuBo.boManuell(bo.basis, bo.manuell);
  boRender();
}

window.boLoadCsv = async ({ name, data, hinweise }) => {
  let { students, warnings } = WpuCsv.parseStudents(data);
  warnings = [...(hinweise || []).map((text) => ({ text })), ...warnings];
  if (!students.length) { toast('Keine Schüler/innen in der Datei gefunden.'); return; }
  students = await dublettenKlaeren(students);
  if (!students) return;
  Object.assign(bo, { file: name, students, warnings, manuell: {}, tippOk: [] });
  boZeigen();
  // Gewählte, aber noch nicht eingetragene Angebote ergänzen
  const da = new Set(bo.angebote.map((a) => String(a.titel).trim().toLowerCase()));
  const neu = [];
  students.forEach((s) => [s.w1, s.w2, s.w3].forEach((w) => {
    const k = String(w || '').trim().toLowerCase();
    if (k && !da.has(k)) { da.add(k); neu.push({ titel: String(w).trim(), referent: '', raum: '', max: '' }); }
  }));
  if (neu.length) {
    bo.angebote.push(...neu); boSave(); boRenderAngebote();
    toast(`${neu.length} gewählte Angebote ergänzt – bitte Referent/in und Max prüfen.`);
  }
  boCompute(true);
};

function boZeigen() {
  $('boFile').textContent = `${bo.file} · ${bo.students.length} Schüler/innen`;
  $('boLeer').hidden = true; $('boErgebnis').hidden = false;
  $('boStand').disabled = $('boXlsx').disabled = $('boPdf').disabled = $('boRundenPdf').disabled = false;
}

// Gespeicherten Stand laden (ersetzt auch die eingetragenen Angebote)
standZiele.bo = async (s) => {
  const d = s.daten;
  if (bo.angebote.length && JSON.stringify(bo.angebote) !== JSON.stringify(d.angebote) &&
    !(await frage(`<h2>Angebote ersetzen?</h2><p>Der gespeicherte Stand bringt eigene Angebote mit (${d.angebote.length}). Die ${bo.angebote.length} jetzt eingetragenen Angebote werden dadurch ersetzt.</p>`, 'Ersetzen'))) return false;
  Object.assign(bo, { file: d.file, students: d.students, warnings: d.warnings, angebote: d.angebote, manuell: d.manuell, tippOk: d.tippOk });
  $('boDefMax').value = d.max; localStorage.setItem('bo-defmax', d.max);
  boSave(); boZeigen(); boRenderAngebote(); boCompute(true);
  const anders = bo.result.schueler.filter((z, i) => z.runden.join('|') !== (d.ergebnis[i] || []).join('|'));
  if (anders.length) {
    bo.warnings = [...bo.warnings, { text: `Neu berechnet weichen ${anders.length} Pläne vom gespeicherten Stand ab: ${anders.map((z) => z.name).join(', ')}.` }];
    boCompute(true);
  }
};

function boTippEntscheiden({ von, nach, anzahl }, zusammenlegen) {
  if (zusammenlegen) {
    bo.students = wahlUmbenennen(bo.students, von, nach);
    bo.angebote = bo.angebote.filter((a) => !WpuTipp.gleich(a.titel, von));
    for (const m of Object.values(bo.manuell)) for (const r of Object.keys(m)) if (WpuTipp.gleich(m[r], von)) m[r] = nach;
    bo.warnings = [...bo.warnings, { text: `„${von}“ wurde mit „${nach}“ zusammengelegt (${anzahl}× gewählt).` }];
    boSave(); boRenderAngebote();
  } else bo.tippOk = [...bo.tippOk, WpuTipp.paar(von, nach)];
  boCompute(true);
}

const wunschMark = (z, r) => (z.runden[r] ? (z.wunschInRunde[r] ? ` <span class="w2">(W${z.wunschInRunde[r]})</span>` : ' <span class="nw">(kein Wunsch)</span>') : '');

function boRender() {
  const r = bo.result, s = r.stats, k = r.konflikte;
  const pct = (n) => (s.n ? Math.round((100 * n) / s.n) : 0);
  $('boStats').innerHTML = `
    <div class="stat"><span>Schüler/innen</span><b>${s.n}</b></div>
    <div class="stat good"><span>3 Wünsche erfüllt</span><b>${s.treffer[3]} <small>(${pct(s.treffer[3])} %)</small></b></div>
    <div class="stat good"><span>2 Wünsche erfüllt</span><b>${s.treffer[2]} <small>(${pct(s.treffer[2])} %)</small></b></div>
    <div class="stat ${s.treffer[1] ? 'bad' : ''}"><span>nur 1 Wunsch</span><b>${s.treffer[1]}</b></div>
    <div class="stat ${s.treffer[0] ? 'bad' : ''}"><span>kein Wunsch</span><b>${s.treffer[0]}</b></div>
    <div class="stat ${k.probleme.length ? 'bad' : 'good'}"><span>Probleme</span><b>${k.probleme.length}</b></div>`;
  boInfoSpalten();

  let h = '';
  const wenig = r.schueler.filter((z) => z.treffer < 2);
  if (!k.probleme.length && !wenig.length) h += `<div class="ok-box">Alle haben 3 Vorträge und mindestens 2 davon gewünscht.</div>`;
  // Beim Laden ergänzte Angebote haben noch keine Angaben und sind eher der Tippfehler
  bo.tipps = WpuTipp.vorschlaege(r.vortraege.map((v) => {
    const a = bo.angebote.find((x) => WpuTipp.gleich(x.titel, v.titel)) || {};
    return { name: v.titel, anzahl: v.nachfrage, sicher: !!(a.referent || a.raum || (a.max != null && a.max !== '')) };
  }), bo.tippOk);
  h += tippfehlerHtml(bo.tipps);
  if (k.probleme.length) h += `<h2>Probleme (${k.probleme.length})</h2>` + k.probleme.map((x) => `<div class="konflikt">${esc(x)}</div>`).join('');
  if (wenig.length) h += `<h2>Weniger als 2 Wünsche erfüllt (${wenig.length})</h2>` + wenig.map((z) =>
    `<div class="konflikt"><b>${esc(z.name)}</b> – Wünsche: ${esc(z.wuensche.map((w) => w || '–').join(' / '))}; bekommt: ${esc(z.runden.map((x) => x || '–').join(' / '))}</div>`).join('');
  const kurz = r.vortraege.filter((v) => v.rundenAnzahl < 3);
  if (kurz.length) h += `<h2>Nicht in allen Runden (${kurz.length})</h2><p class="muted small">Wenig gewählte Vorträge laufen nur in einer oder zwei Runden. Welche, wählt das Programm.</p>` +
    kurz.map((v) => `<div class="konflikt hinweis"><b>${esc(v.titel)}</b>: ${esc(WpuBo.rundenText(v.runden))} (${v.nachfrage} Wahlen, max. ${v.max} je Runde)</div>`).join('');
  const erweitert = r.vortraege.filter((v) => v.erweitertGrund);
  if (erweitert.length) h += `<h2>Mehr Runden als nötig (${erweitert.length})</h2>` +
    erweitert.map((v) => `<div class="konflikt hinweis"><b>${esc(v.titel)}</b> läuft in ${v.rundenAnzahl} Runden: ${esc(v.erweitertGrund)}</div>`).join('');
  if (k.hinweise.length) h += `<h2>Hinweise zur Datei (${k.hinweise.length})</h2>` + k.hinweise.map((x) => `<div class="konflikt hinweis">${esc(x)}</div>`).join('');
  $('botab-probleme').innerHTML = h;

  const wunschIn = (name, r0, titel) => {
    const z = bo.result.schueler.find((x) => x.name === name && x.runden[r0] === titel);
    return z && !z.wunschInRunde[r0] ? ' <span class="nw">(kein Wunsch)</span>' : '';
  };
  $('botab-runden').innerHTML = [0, 1, 2].map((rr) => `<div class="runde"><h2>Runde ${rr + 1}</h2><div class="listen">` +
    r.vortraege.filter((v) => v.angeboten[rr] && v.teilnehmer[rr].length).map((v) =>
      `<div class="liste"><b>${esc(v.titel)}</b> <span class="muted">(${v.teilnehmer[rr].length}/${v.max})</span>
       <div class="muted small">${esc([v.referent, v.raum].filter(Boolean).join(' · '))}</div>
       <ol>${v.teilnehmer[rr].map((n) => `<li>${esc(n)}${wunschIn(n, rr, v.titel)}</li>`).join('')}</ol></div>`).join('') + `</div></div>`).join('');
  boRenderPlan();
}

function boRenderPlan() {
  const q = $('boSearch').value.trim().toLowerCase();
  const rows = [...bo.result.schueler].sort((a, b) => a.name.localeCompare(b.name, 'de'))
    .filter((z) => !q || [z.name, ...z.runden, ...z.wuensche].join(' ').toLowerCase().includes(q));
  const vs = bo.result.vortraege.filter((v) => v.max > 0);
  const sel = (z, r) => `<select data-idx="${z.idx}" data-r="${r}"><option value="">–</option>` +
    vs.map((v) => `<option value="${esc(v.titel)}"${v.titel === z.runden[r] ? ' selected' : ''}>${esc(v.titel)} (${v.teilnehmer[r].length}/${v.max}${v.angeboten[r] ? '' : ', nicht in Runde ' + (r + 1)})</option>`).join('') + `</select>`;
  const anzahlMan = Object.keys(bo.manuell).length;
  $('boManInfo').innerHTML = anzahlMan ? `${anzahlMan} manuell geändert · <button class="small-btn" id="boManReset">alle zurücksetzen</button>` : 'Vortrag in der Auswahl ändern, um ihn manuell festzulegen.';
  $('boPlan').innerHTML = `<tr><th>Name</th><th>Runde 1</th><th>Runde 2</th><th>Runde 3</th><th>Wünsche</th><th>Erfüllt</th></tr>` +
    rows.map((z) => `<tr class="${z.treffer < 2 ? 'bad' : ''} ${z.manuell ? 'man' : ''}"><td>${esc(z.name)}${z.manuell ? ` <span class="tag">manuell</span> <button class="small-btn" data-auto="${z.idx}" title="Wieder automatisch zuordnen">auto</button>` : ''}</td>
      ${[0, 1, 2].map((r) => `<td>${sel(z, r)}${wunschMark(z, r)}</td>`).join('')}
      <td class="muted small">${esc(z.wuensche.map((w) => w || '–').join(' / '))}</td><td>${z.treffer}/3</td></tr>`).join('');
}

// ---------- PDF ----------
// Eine Seite je Vortrag und Runde mit der Teilnehmerliste.
function boRundenSeiten() {
  const datum = new Date().toLocaleDateString('de-DE');
  const seiten = [];
  bo.result.vortraege.forEach((v) => [0, 1, 2].forEach((rr) => {
    if (!v.angeboten[rr] || !v.teilnehmer[rr].length) return;
    seiten.push(`<div class="page"><h1>${esc(v.titel)} – Runde ${rr + 1}</h1>
      <div class="meta">${esc([v.referent, v.raum].filter(Boolean).join(' · '))}${v.referent || v.raum ? ' · ' : ''}${v.teilnehmer[rr].length} von ${v.max} Plätzen · BO-Tag, Stand ${datum}</div>
      <ol>${v.teilnehmer[rr].map((n) => `<li>${esc(n)}</li>`).join('')}</ol></div>`);
  }));
  return seiten;
}

function boRundenPdfHtml() {
  return `<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><style>${PDF_CSS}</style></head><body>
    <h1>BO-Tag – Vorträge je Runde</h1><div class="meta">${esc(bo.file)} · Stand ${new Date().toLocaleDateString('de-DE')}</div>
    ${boRundenSeiten().join('')}
  </body></html>`;
}

function boPdfHtml() {
  const r = bo.result, s = r.stats, k = r.konflikte;
  const datum = new Date().toLocaleDateString('de-DE');
  const seiten = boRundenSeiten();
  return `<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><style>${PDF_CSS}</style></head><body>
    <h1>BO-Tag – Vortragszuteilung</h1><div class="meta">${esc(bo.file)} · Stand ${datum}</div>
    <p>${s.n} Schüler/innen · 3 Wünsche: ${s.treffer[3]} · 2 Wünsche: ${s.treffer[2]} · 1 Wunsch: ${s.treffer[1]} · kein Wunsch: ${s.treffer[0]}</p>
    <h2>Vorträge</h2><table><tr><th>Vortrag</th><th>Referent/in</th><th>Raum</th><th>Max</th><th>Wahlen</th><th>R1</th><th>R2</th><th>R3</th></tr>
    ${r.vortraege.map((v) => `<tr><td>${esc(v.titel)}</td><td>${esc(v.referent)}</td><td>${esc(v.raum)}</td><td>${v.max}</td><td>${v.nachfrage}</td>${v.teilnehmer.map((l, i) => `<td>${v.angeboten[i] ? l.length : '–'}</td>`).join('')}</tr>`).join('')}</table>
    <h2>Probleme und Hinweise</h2>${k.probleme.length + k.hinweise.length ? `<ul>${[...k.probleme, ...k.hinweise].map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '<p>Keine.</p>'}
    <div class="page"><h1>Plan je Schüler/in</h1><table><tr><th>Name</th><th>Runde 1</th><th>Runde 2</th><th>Runde 3</th></tr>
    ${[...r.schueler].sort((a, b) => a.name.localeCompare(b.name, 'de')).map((z) => `<tr><td>${esc(z.name)}</td>${z.runden.map((x) => `<td>${esc(x || '–')}</td>`).join('')}</tr>`).join('')}</table></div>
    ${seiten.join('')}
  </body></html>`;
}

// ---------- Wahlzettel für die Schüler/innen ----------
function boWahlzettelHtml() {
  const liste = bo.angebote.filter((a) => String(a.titel || '').trim());
  const zeilen = liste.map((a, i) => `<tr><td class="nr">${i + 1}</td><td><b>${esc(a.titel)}</b>${a.referent ? `<div class="ref">${esc(a.referent)}</div>` : ''}</td><td class="box"></td></tr>`).join('');
  return `<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><style>${PDF_CSS}
    .kopf{display:flex;gap:24px;margin:14px 0 10px} .kopf div{flex:1;border-bottom:1px solid #1d2433;padding-top:18px;font-size:9pt;color:#6b7587}
    .info{background:#eef3fb;border-left:4px solid #1f4e8c;padding:8px 12px;margin:10px 0 14px;font-size:10.5pt}
    td{padding:7px 8px;vertical-align:middle} td.nr{width:28px;color:#6b7587} .ref{font-size:9pt;color:#6b7587}
    td.box{width:70px} td.box::after{content:'';display:block;width:34px;height:24px;border:1.5px solid #1d2433;border-radius:4px;margin:auto}
    tr{page-break-inside:avoid}
  </style></head><body>
    <h1>Wahlzettel BO-Tag</h1>
    <div class="kopf"><div>Name</div><div style="flex:.4">Klasse</div></div>
    <div class="info">Wähle <b>drei verschiedene</b> Vorträge. Trage in die Kästchen <b>1</b> (am liebsten), <b>2</b> und <b>3</b> ein.
      Du besuchst drei Vorträge, einen in jeder Runde. Wir versuchen, dass du möglichst alle drei Wünsche bekommst.</div>
    <table><tr><th></th><th>Vortrag</th><th style="text-align:center">Wunsch</th></tr>${zeilen}</table>
  </body></html>`;
}

const boBaseName = () => 'BO-Tag ' + (bo.file.replace(/\.[^.]+$/, '') || new Date().toISOString().slice(0, 10));

// ---------- Ereignisse ----------
$('boOpen').onclick = async () => {
  try { const f = await dateiOeffnen(); if (f) await dateiUebernehmen(f, window.boLoadCsv); }
  catch (e) { toast('Fehler: ' + e.message); }
};
$('boImport').onclick = async () => {
  try {
    const f = await dateiOeffnen(); if (!f) return;
    if (f.stand != null) throw new Error('Das ist ein gespeicherter Stand. Bitte über „Schülerdatei öffnen“ laden.');
    let rows = WpuCsv.parseTable(f.data);
    if (rows.length && WpuCsv.isOfferHeader(rows[0])) rows = rows.slice(1);
    const da = new Set(bo.angebote.map((a) => String(a.titel).trim().toLowerCase()));
    let n = 0;
    rows.forEach(([titel = '', referent = '', raum = '', max = '']) => {
      if (!titel || da.has(titel.toLowerCase())) return;
      da.add(titel.toLowerCase()); n++;
      bo.angebote.push({ titel, referent, raum, max: max && !isNaN(parseInt(max, 10)) ? parseInt(max, 10) : '' });
    });
    boSave(); boRenderAngebote(); boCompute(true);
    toast(`${n} Angebote übernommen (Spalten: Titel; Referent/in; Raum; Max).`);
  } catch (e) { toast('Fehler: ' + e.message); }
};
$('boAdd').onclick = () => {
  bo.angebote.push({ titel: '', referent: '', raum: '', max: '' }); boSave(); boRenderAngebote();
  const inp = document.querySelector(`#boAngebote input[data-i="${bo.angebote.length - 1}"]`); if (inp) inp.focus();
};
$('boAngebote').addEventListener('input', (e) => {
  const el = e.target; if (el.dataset.i == null) return;
  bo.angebote[el.dataset.i][el.dataset.f] = el.value; boSave(); boCompute();
});
$('boAngebote').addEventListener('click', (e) => {
  const i = e.target.dataset && e.target.dataset.del; if (i == null) return;
  bo.angebote.splice(+i, 1); boSave(); boRenderAngebote(); boCompute(true);
});
$('boDefMax').addEventListener('input', () => {
  localStorage.setItem('bo-defmax', $('boDefMax').value);
  document.querySelectorAll('#boAngebote input[data-f="max"]').forEach((x) => (x.placeholder = $('boDefMax').value));
  boCompute();
});
document.querySelectorAll('.bo-tabs button').forEach((b) => (b.onclick = () => {
  document.querySelectorAll('.bo-tabs button').forEach((x) => x.classList.toggle('active', x === b));
  document.querySelectorAll('.botab').forEach((t) => (t.hidden = t.id !== 'botab-' + b.dataset.botab));
}));
$('boSearch').addEventListener('input', boRenderPlan);
$('boPlan').addEventListener('change', (e) => {
  const el = e.target; if (el.dataset.idx == null) return;
  const m = bo.manuell[el.dataset.idx] || (bo.manuell[el.dataset.idx] = {});
  m[el.dataset.r] = el.value;
  boManuellAnwenden();
});
$('boPlan').addEventListener('click', (e) => {
  const i = e.target.dataset && e.target.dataset.auto; if (i == null) return;
  delete bo.manuell[i]; boManuellAnwenden();
});
$('boManInfo').addEventListener('click', (e) => {
  if (e.target.id !== 'boManReset') return;
  bo.manuell = {}; boManuellAnwenden();
});
$('botab-probleme').addEventListener('click', (e) => {
  const v = bo.tipps[e.target.dataset.tipp];
  if (v) boTippEntscheiden(v, !!e.target.dataset.ja);
});
$('boStand').onclick = () => {
  if (!bo.students.length) return;
  boCompute(true); // offene Eingaben bei den Angeboten berücksichtigen
  standSpeichern('bo', { file: bo.file, students: bo.students, warnings: bo.warnings, max: parseInt($('boDefMax').value, 10) || 0, angebote: bo.angebote,
    manuell: bo.manuell, tippOk: bo.tippOk, ergebnis: bo.result.schueler.map((z) => z.runden) }, boBaseName());
};
$('boXlsx').onclick = async () => {
  try { const f = await window.api.call('export-bo-xlsx', bo.result, boBaseName()); if (f) toast('Gespeichert: ' + f); }
  catch (e) { toast('Fehler: ' + e.message); }
};
$('boPdf').onclick = () => exportPdf(boPdfHtml(), boBaseName());
$('boRundenPdf').onclick = () => exportPdf(boRundenPdfHtml(), boBaseName() + ' Vorträge je Runde');
$('boZettel').onclick = () => {
  if (!bo.angebote.some((a) => String(a.titel || '').trim())) { toast('Bitte zuerst Angebote eintragen.'); return; }
  exportPdf(boWahlzettelHtml(), 'Wahlzettel BO-Tag');
};

dropZiele.bo = window.boLoadCsv;
boRenderAngebote();
