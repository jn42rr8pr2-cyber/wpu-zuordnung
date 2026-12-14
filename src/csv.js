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

  const isHeader = (r) => /name|sch(ü|ue)ler|wunsch/i.test(r.join(' '));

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

  const api = { parseStudents, parseTable, decode };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.WpuCsv = api;
})(typeof window !== 'undefined' ? window : globalThis);
