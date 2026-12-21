// CSV einlesen: "Schülername; Erstwunsch; Zweitwunsch[; Drittwunsch]"
// Trennzeichen ; , oder Tab (automatisch), Kopfzeile optional, Anführungszeichen erlaubt.
(function (root) {
  function decode(bytes) {
    // UTF-8 versuchen, sonst Windows-1252 (Excel unter Windows)
    let text;
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
    catch { text = new TextDecoder('windows-1252').decode(bytes); }
    return text.replace(/^﻿/, '');
  }

  function detectSep(text) {
    const first = text.split(/\r?\n/).find((l) => l.trim()) || '';
    const counts = [';', ',', '\t'].map((s) => [s, first.split(s).length - 1]);
    counts.sort((a, b) => b[1] - a[1]);
    return counts[0][1] > 0 ? counts[0][0] : ';';
  }

  function parseRows(text, sep) {
    const rows = []; let row = []; let cell = ''; let q = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) {
        if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
        else cell += ch;
      } else if (ch === '"') q = true;
      else if (ch === sep) { row.push(cell); cell = ''; }
      else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        row.push(cell); rows.push(row); row = []; cell = '';
      } else cell += ch;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows.map((r) => r.map((c) => c.replace(/\s+/g, ' ').trim()));
  }

  // Kopfzeile nur an typischen Überschriften erkennen, nicht an Namen („Schüler, Tim“) oder Kursen („Wunschkonzert“).
  const NAME_KOPF = /(^|[^\p{L}])\p{L}*name([^\p{L}]|$)|^sch(ü|ue)ler([/_*:]?-?in(nen)?)?$|^sus$|^teilnehmer([/_*:]?-?in(nen)?)?$/iu;
  const WUNSCH_KOPF = /^q\d+:|(erst|zweit|dritt)(e[rnsm]?)?[\s-]*(wunsch|wahl)(?!\p{L})|^[123]\.?\s*(wunsch|wahl)$|^(wunsch|wahl)\s*[123]?$/iu;
  const isHeader = (r) => {
    const [erste = '', ...rest] = r;
    return NAME_KOPF.test(erste) || rest.some((c) => WUNSCH_KOPF.test(c));
  };
  // Dasselbe für die Angebotsliste beim BO-Tag (Titel; Referent/in; Raum; Max)
  const isOfferHeader = (r) => /^(titel|vortrag(stitel)?|angebot|thema|beruf)$/i.test(r[0] || '') ||
    r.slice(1).some((c) => /^(referent([/_*:]?-?in(nen)?)?|raum|max(\.|imum)?|plätze)$/i.test(c));

  // Gleiche Namen: Gruppen von Indizes, z. B. [[0, 7]] (zwei Personen oder doppelte Abgabe, entscheidet der Mensch)
  function findDuplicates(students) {
    const map = new Map();
    students.forEach((s, i) => { const k = s.name.toLocaleLowerCase('de'); map.set(k, [...(map.get(k) || []), i]); });
    return [...map.values()].filter((g) => g.length > 1);
  }
  // wahl je Gruppe: 'alle' (verschiedene Personen, werden durchnummeriert), 'erste' oder 'letzte' (doppelte Abgabe)
  function applyDuplicates(students, gruppen, wahl) {
    const weg = new Set(), name = new Map();
    const belegt = new Set(students.map((s) => s.name.toLocaleLowerCase('de')));
    gruppen.forEach((g, k) => {
      if (wahl[k] === 'erste') g.slice(1).forEach((i) => weg.add(i));
      else if (wahl[k] === 'letzte') g.slice(0, -1).forEach((i) => weg.add(i));
      else {
        let nr = 0;
        g.forEach((i) => {
          let neu; do neu = `${students[i].name} (${++nr})`; while (belegt.has(neu.toLocaleLowerCase('de')));
          name.set(i, neu);
        });
      }
    });
    return students.map((s, i) => (name.has(i) ? { ...s, name: name.get(i) } : s)).filter((_, i) => !weg.has(i));
  }

  // Liefert { students: [{zeile, name, w1, w2, w3}], warnings: [...] }
  function parseStudents(input) {
    const text = typeof input === 'string' ? input.replace(/^﻿/, '') : decode(input);
    const sep = detectSep(text);
    let rows = parseRows(text, sep);
    let offset = 1;
    const firstIdx = rows.findIndex((r) => r.some((c) => c));
    if (firstIdx >= 0 && isHeader(rows[firstIdx])) { offset = firstIdx + 2; rows = rows.slice(firstIdx + 1); }
    const students = []; const warnings = [];
    rows.forEach((r, i) => {
      const zeile = i + offset;
      if (!r.some((c) => c)) return;
      const [name = '', w1 = '', w2 = '', w3 = ''] = r;
      if (!name) { warnings.push({ zeile, text: `Zeile ${zeile}: kein Name – übersprungen.` }); return; }
      students.push({ zeile, name, w1, w2, w3 });
    });
    return { students, warnings, sep };
  }

  // Beliebige Tabelle (für Angebote): Liefert Zeilen ohne Leerzeilen
  function parseTable(input) {
    const text = typeof input === 'string' ? input.replace(/^\uFEFF/, '') : decode(input);
    return parseRows(text, detectSep(text)).filter((r) => r.some((c) => c));
  }

  const api = { parseStudents, parseTable, decode, isOfferHeader, findDuplicates, applyDuplicates };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.WpuCsv = api;
})(typeof window !== 'undefined' ? window : globalThis);
