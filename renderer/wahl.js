// Reiter mit Wahlen (Erst-, Zweit-, Drittwunsch): WPU, Lütjenburg-Tag, Vorlese-Tag, Sprachenwahl.
// Jeder Reiter ist eine eigene Instanz mit eigenem Zustand und eigenen Einstellungen.
const wunschText = (w) => ['ohne Platz', 'Erstwunsch', 'Zweitwunsch', 'Drittwunsch', 'anderer Kurs'][w];
const marker = (z) => (z.wunsch === 2 ? ' <span class="w2">(2. Wunsch)</span>' : z.wunsch === 3 ? ' <span class="w2">(3. Wunsch)</span>' : z.wunsch === 4 ? ' <span class="w2">(manuell)</span>' : '');

function wahlReiter(cfg) {
  const K = cfg.kursWort || 'Kurs', Ks = cfg.kursWortPlural || 'Kurse';
  const st = { file: '', students: [], warnings: [], courseOverrides: {}, fixed: {}, losKey: '', result: null, tippOk: [] };

  // ---------- Oberfläche anlegen ----------
  const bar = document.createElement('span');
  bar.className = `mode-${cfg.id} bar`;
  bar.innerHTML = `
    <button data-el="open" class="primary">Datei öffnen …</button>
    <span data-el="fileName" class="muted"></span>
    <div class="spacer"></div>
    <label>Mindestgröße <input data-el="defMin" type="number" min="0" value="${cfg.min ?? 6}"></label>
    <label>Höchstgröße <input data-el="defMax" type="number" min="1" value="${cfg.max ?? 30}"></label>
    <button data-el="stand" disabled>Stand speichern</button>
    <button data-el="xlsx" disabled>Excel exportieren</button>
    <button data-el="pdf" disabled>PDF exportieren</button>`;
  document.querySelector('header').appendChild(bar);

  const leer = document.createElement('main');
  leer.className = `drop mode-${cfg.id}`;
  leer.innerHTML = `<div>
    <h2>${esc(cfg.titel)}: Datei hierher ziehen oder „Datei öffnen“ klicken</h2>
    <p>CSV, Excel oder itslearning-Umfrage (Excel-Export oder PDF; bei PDFs je Wunsch eine Datei, mehrere auf einmal auswählen oder hierher ziehen). Spalten: <code>${esc(cfg.spalten || 'Name; Erstwunsch; Zweitwunsch; Drittwunsch')}</code>${cfg.spaltenHinweis ? ' – ' + esc(cfg.spaltenHinweis) : ' (Drittwunsch optional)'}.</p>
    <p class="muted">${esc(cfg.ziel || `Ziel: Jede/r bekommt einen Wunsch (Drittwunsch nur als Ausweg), die ${Ks} erreichen ihre Mindestgröße, und möglichst viele bekommen den Erstwunsch.`)}</p>
  </div>`;

  const main = document.createElement('main');
  main.className = `mode-${cfg.id} mit-signatur`;
  main.hidden = true;
  main.innerHTML = `
    <section data-el="stats" class="stats"></section>
    <div class="cols">
      <section class="card">
        <h2>${esc(Ks)}</h2>
        <p class="muted small">Min/Max lassen sich hier je ${esc(K)} ändern. Leere Felder = Standardwert oben.</p>
        <table data-el="kurse"></table>
      </section>
      <section class="card grow">
        <nav class="tabs">
          <button data-tab="konflikte" class="active">Konflikte</button>
          <button data-tab="listen">${esc(cfg.listenTitel || 'Kurslisten')}</button>
          <button data-tab="alle">Alle Schüler/innen</button>
        </nav>
        <div data-tab-inhalt="konflikte" class="tab"></div>
        <div data-tab-inhalt="listen" class="tab" hidden></div>
        <div data-tab-inhalt="alle" class="tab" hidden>
          <input data-el="search" type="search" placeholder="Suchen …" class="suche">
          <table data-el="alle"></table>
        </div>
      </section>
    </div>`;
  const toastEl = $('toast');
  document.body.insertBefore(leer, toastEl);
  document.body.insertBefore(main, toastEl);

  const q = (n) => bar.querySelector(`[data-el="${n}"]`) || main.querySelector(`[data-el="${n}"]`);
  const tab = (n) => main.querySelector(`[data-tab-inhalt="${n}"]`);

  // Standardwerte merken
  const saved = JSON.parse(localStorage.getItem(cfg.storageKey) || '{}');
  if (saved.min != null) q('defMin').value = saved.min;
  if (saved.max != null) q('defMax').value = saved.max;

  let tipps = [];
  const mitDritt = () => st.result && st.result.stats.mitDritt;
  const wuensche = (z) => [z.erstwunsch, z.zweitwunsch, mitDritt() ? z.drittwunsch : null].filter((x) => x !== null).map((x) => x || '–').join(' / ');

  async function laden({ name, data, hinweise }) {
    let { students, warnings } = WpuCsv.parseStudents(data);
    warnings = [...(hinweise || []).map((text) => ({ text })), ...warnings];
    if (!students.length) { toast('Keine Schüler/innen in der Datei gefunden.'); return; }
    students = await dublettenKlaeren(students);
    if (!students) return;
    if (cfg.normalisiere) ({ students, warnings } = cfg.normalisiere(students, warnings));
    uebernehmen({ file: name, students, warnings, courseOverrides: {}, fixed: {}, tippOk: [] });
  }

  function uebernehmen(neu) {
    Object.assign(st, neu, { losKey: '' });
    q('fileName').textContent = `${st.file} · ${st.students.length} Schüler/innen`;
    leer.hidden = true; main.hidden = false;
    q('stand').disabled = q('xlsx').disabled = q('pdf').disabled = false;
    compute();
  }

  // Gespeicherten Stand laden: gleiche Wahlen, Größen und manuelle Änderungen, dann neu berechnen
  function standLaden(s) {
    const d = s.daten;
    q('defMin').value = d.min; q('defMax').value = d.max;
    standardMerken();
    uebernehmen({ file: d.file, students: d.students, warnings: d.warnings, courseOverrides: d.courseOverrides, fixed: d.fixed, tippOk: d.tippOk });
    const anders = st.result.zuordnung.filter((z, i) => z.kurs !== d.ergebnis[i]);
    if (anders.length) {
      st.warnings = [...st.warnings, { text: `Neu berechnet weichen ${anders.length} Zuordnungen vom gespeicherten Stand ab: ${anders.map((z) => z.name).join(', ')}.` }];
      compute();
    }
  }

  function settings() {
    const min = Math.max(0, parseInt(q('defMin').value, 10) || 0);
    const max = Math.max(1, parseInt(q('defMax').value, 10) || 1);
    return { min, max, courses: st.courseOverrides, fixed: st.fixed, kursliste: cfg.kursliste };
  }

  function compute() {
    if (!st.students.length) return;
    const r = WpuAssign.assign(st.students, settings());
    r.konflikte.hinweise = [...st.warnings.map((w) => w.text), ...r.konflikte.hinweise];
    st.result = r;
    render();
  }

  const teilnehmer = (kurs) => st.result.zuordnung.filter((z) => z.kurs === kurs).sort((a, b) => a.name.localeCompare(b.name, 'de'));

  function render() {
    const r = st.result, s = r.stats, k = r.konflikte;
    const pct = (n) => (s.schueler ? Math.round((100 * n) / s.schueler) : 0);
    q('stats').innerHTML = `
      <div class="stat"><span>Schüler/innen</span><b>${s.schueler}</b></div>
      <div class="stat good"><span>Erstwunsch</span><b>${s.erst} <small>(${pct(s.erst)} %)</small></b></div>
      <div class="stat"><span>Zweitwunsch</span><b>${s.zweit} <small>(${pct(s.zweit)} %)</small></b></div>
      ${s.mitDritt ? `<div class="stat"><span>Drittwunsch</span><b>${s.dritt} <small>(${pct(s.dritt)} %)</small></b></div>` : ''}
      <div class="stat ${s.ohne ? 'bad' : 'good'}"><span>Ohne Platz</span><b>${s.ohne}</b></div>
      <div class="stat ${k.unterMin.length ? 'bad' : 'good'}"><span>${esc(Ks)} unter Mindestgröße</span><b>${k.unterMin.length}</b></div>
      ${s.manuell ? `<div class="stat manuell"><span>Manuell geändert</span><b>${s.manuell}</b>
        <button data-el="reset" class="small-btn">zurücksetzen</button></div>` : ''}`;
    if (s.manuell) q('reset').onclick = () => { st.fixed = {}; compute(); };

    const stc = (x) => (x === 'ok' ? 'st-ok' : x === 'voll' ? 'st-voll' : 'st-unter');
    q('kurse').innerHTML = `<tr><th>${esc(K)}</th><th>Min</th><th>Max</th><th>Belegt</th><th title="Erst-/Zweit-/Drittwahlen">Wahlen 1./2.${s.mitDritt ? '/3.' : ''}</th><th>Status</th></tr>` +
      r.kurse.map((c) => {
        const o = st.courseOverrides[c.name] || {};
        return `<tr><td>${esc(c.name)}</td>
          <td><input type="number" min="0" data-kurs="${esc(c.name)}" data-f="min" value="${o.min ?? ''}" placeholder="${esc(q('defMin').value)}"></td>
          <td><input type="number" min="1" data-kurs="${esc(c.name)}" data-f="max" value="${o.max ?? ''}" placeholder="${esc(q('defMax').value)}"></td>
          <td><b>${c.anzahl}</b></td><td>${c.erst} / ${c.zweit}${s.mitDritt ? ' / ' + c.dritt : ''}</td><td class="${stc(c.status)}">${c.status}</td></tr>`;
      }).join('');

    let h = '';
    if (!k.ohnePlatz.length && !k.unterMin.length && !k.ueberMax.length) h += `<div class="ok-box">Alle haben einen ihrer Wünsche bekommen, alle ${esc(Ks)} erreichen die Mindestgröße.</div>`;
    tipps = WpuTipp.vorschlaege(r.kurse.map((c) => ({ name: c.name, anzahl: c.erst + c.zweit + c.dritt })), st.tippOk);
    h += tippfehlerHtml(tipps);
    h += losgruppenHtml(r);
    if (k.ohnePlatz.length) h += `<h2>Ohne Platz (${k.ohnePlatz.length})</h2>` + k.ohnePlatz.map((z) =>
      `<div class="konflikt"><b>${esc(z.name)}</b> – ${esc(z.grund)}. Wünsche: ${esc(wuensche(z))}</div>`).join('');
    if (k.unterMin.length) h += `<h2>${esc(Ks)} unter Mindestgröße (${k.unterMin.length})</h2>` + k.unterMin.map((u) =>
      `<div class="konflikt"><b>${esc(u.kurs)}</b>: ${u.anzahl} von mindestens ${u.min} – ${esc(u.grund)}</div>`).join('');
    if (k.ueberMax.length) h += `<h2>${esc(Ks)} über Höchstgröße (${k.ueberMax.length})</h2>` + k.ueberMax.map((u) =>
      `<div class="konflikt"><b>${esc(u.kurs)}</b>: ${u.anzahl} statt höchstens ${u.max} – ${esc(u.grund)}</div>`).join('');
    if (k.hinweise.length) h += `<h2>Hinweise zur Datei (${k.hinweise.length})</h2>` + k.hinweise.map((x) =>
      `<div class="konflikt hinweis">${esc(x)}</div>`).join('');
    tab('konflikte').innerHTML = h;
    const sel = main.querySelector('[data-el="losSel"]');
    if (sel) sel.onchange = () => { st.losKey = sel.value; render(); };
    const lp = main.querySelector('[data-el="losPdf"]');
    if (lp) lp.onclick = () => exportPdf(losPdfHtml(r.losgruppen.find((g) => losKey(g) === st.losKey)), `Losliste ${cfg.titel}`);

    tab('listen').innerHTML = `<div class="listen">` + r.kurse.map((c) =>
      `<div class="liste"><b>${esc(c.name)}</b> <span class="muted">(${c.anzahl})</span><ol>${teilnehmer(c.name).map((z) =>
        `<li>${esc(z.name)}${marker(z)}</li>`).join('')}</ol></div>`).join('') + `</div>`;
    renderAlle();
  }

  function tippEntscheiden({ von, nach, anzahl }, zusammenlegen) {
    if (zusammenlegen) {
      st.students = wahlUmbenennen(st.students, von, nach);
      for (const i of Object.keys(st.fixed)) if (WpuTipp.gleich(st.fixed[i], von)) st.fixed[i] = nach;
      delete st.courseOverrides[von];
      st.warnings = [...st.warnings, { text: `„${von}“ wurde mit „${nach}“ zusammengelegt (${anzahl}× gewählt).` }];
    } else st.tippOk = [...st.tippOk, WpuTipp.paar(von, nach)];
    compute();
  }

  function kursSelect(z) {
    const opts = st.result.kurse.map((c) => `<option ${c.name === z.kurs ? 'selected' : ''}>${esc(c.name)}</option>`).join('');
    return `<select class="kursSel" data-idx="${z.idx}">${opts}<option value="" ${z.kurs ? '' : 'selected'}>– ohne Platz –</option></select>` +
      (z.manuell ? ` <button class="small-btn" data-auto="${z.idx}" title="Wieder automatisch zuordnen">auto</button>` : '');
  }

  function schuelerZeilen(list) {
    const d = mitDritt();
    return `<tr><th>Name</th><th>${esc(K)}</th><th>Bekommen</th><th>Erstwunsch</th><th>Zweitwunsch</th>${d ? '<th>Drittwunsch</th>' : ''}</tr>` +
      list.map((z) => `<tr class="${z.wunsch === 0 ? 'bad' : ''} ${z.manuell ? 'man' : ''}"><td>${esc(z.name)}</td><td>${kursSelect(z)}</td>
        <td>${z.wunsch ? wunschText(z.wunsch) : '<b>ohne Platz</b>'}${z.manuell ? ' <span class="tag">manuell</span>' : ''}</td>
        <td>${esc(z.erstwunsch)}</td><td>${esc(z.zweitwunsch)}</td>${d ? `<td>${esc(z.drittwunsch)}</td>` : ''}</tr>`).join('');
  }

  const losKey = (g) => g.erstwunsch + '|' + g.zweitwunsch + '|' + g.drittwunsch;
  const losName = (g) => [g.erstwunsch, g.zweitwunsch, mitDritt() ? g.drittwunsch : null].filter((x) => x !== null).map((x) => x || '–').join(' → ');

  function losgruppenHtml(r) {
    const g = r.losgruppen;
    if (!g.length) return '';
    let cur = g.find((x) => losKey(x) === st.losKey);
    if (!cur) { cur = g[0]; st.losKey = losKey(cur); }
    const label = (x) => `${losName(x)}: ${x.schueler.length} SuS (${x.erst}× Erstwunsch, ${x.zweit}× Zweitwunsch${x.dritt ? `, ${x.dritt}× Drittwunsch` : ''}${x.ohne ? `, ${x.ohne}× ohne/anderer` : ''})`;
    return `<h2>Losgruppen (${g.length})</h2>
      <p class="muted small">Gleiche Wahlen, aber nicht alle bekommen den Erstwunsch. Wer ihn bekommt, kann extern gelost und hier per Auswahl eingetragen werden.</p>
      <div class="losbar"><select data-el="losSel">${g.map((x) => `<option value="${esc(losKey(x))}" ${x === cur ? 'selected' : ''}>${esc(label(x))}</option>`).join('')}</select>
      <button data-el="losPdf">Losliste als PDF</button></div>
      <table class="los">${schuelerZeilen([...cur.schueler].sort((a, b) => a.name.localeCompare(b.name, 'de')))}</table>`;
  }

  function renderAlle() {
    const qq = q('search').value.trim().toLowerCase();
    const rows = [...st.result.zuordnung].sort((a, b) => a.name.localeCompare(b.name, 'de'))
      .filter((z) => !qq || [z.name, z.kurs, z.erstwunsch, z.zweitwunsch, z.drittwunsch].join(' ').toLowerCase().includes(qq));
    q('alle').innerHTML = schuelerZeilen(rows);
  }

  // ---------- PDF ----------
  function losPdfHtml(g) {
    const datum = new Date().toLocaleDateString('de-DE');
    const list = [...g.schueler].sort((a, b) => a.name.localeCompare(b.name, 'de'));
    return `<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><style>${PDF_CSS}</style></head><body>
      <h1>Losliste: ${esc(losName(g))}</h1>
      <div class="meta">${esc(cfg.titel)} · ${esc(st.file)} · Stand ${datum}</div>
      <p>${list.length} Schüler/innen mit dieser Wahl. Aktuell: ${g.erst}× Erstwunsch, ${g.zweit}× Zweitwunsch${g.dritt ? `, ${g.dritt}× Drittwunsch` : ''}${g.ohne ? `, ${g.ohne}× ohne Platz/anderer ${esc(K)}` : ''}.</p>
      <table><tr><th>Nr.</th><th>Name</th><th>Aktuell</th><th>Losergebnis</th></tr>
      ${list.map((z, i) => `<tr><td>${i + 1}</td><td>${esc(z.name)}</td><td>${esc(z.kurs || 'ohne Platz')}</td><td style="width:35%"></td></tr>`).join('')}</table>
    </body></html>`;
  }

  function pdfHtml() {
    const r = st.result, s = r.stats, k = r.konflikte;
    const datum = new Date().toLocaleDateString('de-DE');
    const konflikte = [
      ...k.ohnePlatz.map((z) => `<li><b>${esc(z.name)}</b>: ohne Platz – ${esc(z.grund)} (${esc(wuensche(z))})</li>`),
      ...k.unterMin.map((u) => `<li><b>${esc(u.kurs)}</b>: ${u.anzahl} von mindestens ${u.min} – ${esc(u.grund)}</li>`),
      ...k.ueberMax.map((u) => `<li><b>${esc(u.kurs)}</b>: ${u.anzahl} statt höchstens ${u.max} – ${esc(u.grund)}</li>`),
      ...k.hinweise.map((x) => `<li>${esc(x)}</li>`)
    ];
    return `<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><style>${PDF_CSS}</style></head><body>
      <h1>${esc(cfg.pdfTitel || cfg.titel)}</h1><div class="meta">${esc(st.file)} · Stand ${datum}</div>
      <p>${s.schueler} Schüler/innen · Erstwunsch: ${s.erst} · Zweitwunsch: ${s.zweit}${s.mitDritt ? ` · Drittwunsch: ${s.dritt}` : ''} · ohne Platz: ${s.ohne}</p>
      <h2>${esc(Ks)}</h2><table><tr><th>${esc(K)}</th><th>Belegt</th><th>Min</th><th>Max</th><th>Wahlen 1./2.${s.mitDritt ? '/3.' : ''}</th><th>Status</th></tr>
      ${r.kurse.map((c) => `<tr><td>${esc(c.name)}</td><td><b>${c.anzahl}</b></td><td>${c.min}</td><td>${c.max}</td><td>${c.erst} / ${c.zweit}${s.mitDritt ? ' / ' + c.dritt : ''}</td><td class="${c.status === 'unter Mindestgröße' ? 'bad' : ''}">${c.status}</td></tr>`).join('')}</table>
      <h2>Konflikte und Hinweise</h2>${konflikte.length ? `<ul>${konflikte.join('')}</ul>` : '<p>Keine.</p>'}
      ${r.kurse.map((c) => `<div class="page"><h1>${esc(c.name)}</h1><div class="meta">${esc(cfg.titel)} · ${c.anzahl} Teilnehmende · Stand ${datum}</div>
        <ol>${teilnehmer(c.name).map((z) => `<li>${esc(z.name)}${marker(z)}</li>`).join('')}</ol></div>`).join('')}
      <div class="page"><h1>Alle Schüler/innen</h1><table><tr><th>Name</th><th>${esc(K)}</th><th>Bekommen</th></tr>
      ${[...r.zuordnung].sort((a, b) => a.name.localeCompare(b.name, 'de')).map((z) =>
        `<tr><td>${esc(z.name)}</td><td>${esc(z.kurs || '–')}</td><td class="${z.wunsch ? '' : 'bad'}">${wunschText(z.wunsch)}${z.manuell ? ' (manuell)' : ''}</td></tr>`).join('')}</table></div>
    </body></html>`;
  }

  const baseName = () => `${cfg.pdfTitel || cfg.titel} ` + (st.file.replace(/\.[^.]+$/, '') || new Date().toISOString().slice(0, 10));

  // ---------- Ereignisse ----------
  q('open').onclick = async () => {
    try { const f = await dateiOeffnen(); if (f) await dateiUebernehmen(f, laden); }
    catch (e) { toast('Fehler: ' + e.message); }
  };
  dropZiele[cfg.id] = laden;
  standZiele[cfg.id] = standLaden;
  q('stand').onclick = () => {
    const { min, max } = settings();
    standSpeichern(cfg.id, { file: st.file, students: st.students, warnings: st.warnings, min, max, courseOverrides: st.courseOverrides,
      fixed: st.fixed, tippOk: st.tippOk, ergebnis: st.result.zuordnung.map((z) => z.kurs) }, baseName());
  };
  const standardMerken = () => localStorage.setItem(cfg.storageKey, JSON.stringify({ min: q('defMin').value, max: q('defMax').value }));
  for (const id of ['defMin', 'defMax']) q(id).addEventListener('input', () => {
    standardMerken();
    compute();
  });
  q('kurse').addEventListener('change', (e) => {
    const el = e.target; if (!el.dataset.kurs) return;
    const o = st.courseOverrides[el.dataset.kurs] ||= {};
    if (el.value === '') delete o[el.dataset.f]; else o[el.dataset.f] = Math.max(0, parseInt(el.value, 10) || 0);
    compute();
  });
  main.querySelectorAll('.tabs button').forEach((b) => (b.onclick = () => {
    main.querySelectorAll('.tabs button').forEach((x) => x.classList.toggle('active', x === b));
    main.querySelectorAll('.tab').forEach((t) => (t.hidden = t.dataset.tabInhalt !== b.dataset.tab));
  }));
  q('search').addEventListener('input', renderAlle);
  q('xlsx').onclick = async () => {
    try { const f = await window.api.call('export-xlsx', st.result, baseName()); if (f) toast('Gespeichert: ' + f); }
    catch (e) { toast('Fehler: ' + e.message); }
  };
  q('pdf').onclick = () => exportPdf(pdfHtml(), baseName());
  // Manuelle Änderungen (Kurs-Auswahl in allen Schülertabellen dieses Reiters)
  main.addEventListener('change', (e) => {
    const el = e.target; if (!el.classList.contains('kursSel')) return;
    st.fixed[el.dataset.idx] = el.value;
    compute();
  });
  main.addEventListener('click', (e) => {
    const v = e.target.dataset && tipps[e.target.dataset.tipp];
    if (v) { tippEntscheiden(v, !!e.target.dataset.ja); return; }
    const idx = e.target.dataset && e.target.dataset.auto; if (idx == null) return;
    delete st.fixed[idx];
    compute();
  });
  return { laden, zustand: st };
}

// ---------- Sprachenwahl: nur Latein oder Französisch ----------
const SPRACHEN = ['Latein', 'Französisch'];
function spracheErkennen(w) {
  const k = String(w || '').trim().toLowerCase();
  if (!k) return '';
  if (/^lat/.test(k)) return 'Latein';
  if (/^fran|^franz|^frz/.test(k)) return 'Französisch';
  return null;
}
function sprachenNormalisieren(students, warnings) {
  const w = [...warnings];
  const out = students.map((s) => {
    const wo = s.zeile ? ` (Zeile ${s.zeile})` : '';
    const a = spracheErkennen(s.w1), b = spracheErkennen(s.w2);
    if (a === null) w.push({ text: `${s.name}${wo}: „${s.w1}“ ist weder Latein noch Französisch – ignoriert.` });
    if (b === null) w.push({ text: `${s.name}${wo}: „${s.w2}“ ist weder Latein noch Französisch – ignoriert.` });
    let w1 = a || '', w2 = b || '';
    if (!w1 && w2) { w1 = w2; w2 = ''; }
    // Bei nur zwei Sprachen ist der Zweitwunsch automatisch die andere Sprache
    if (w1 && (!w2 || w2 === w1)) w2 = SPRACHEN.find((x) => x !== w1);
    return { ...s, w1, w2, w3: '' };
  });
  return { students: out, warnings: w };
}
