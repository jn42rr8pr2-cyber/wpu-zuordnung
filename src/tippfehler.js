// Mögliche Tippfehler in Kursnamen finden („Theather“ → „Theater“). Es wird nur vorgeschlagen, nichts geändert.
(function (root) {
  const key = (s) => String(s || '').replace(/\s+/g, ' ').trim().toLocaleLowerCase('de');
  const gleich = (a, b) => key(a) === key(b);
  const paar = (a, b) => [key(a), key(b)].sort().join('|');

  // Anzahl der Änderungen zwischen zwei Wörtern (vertauschte Nachbarn zählen als eine)
  function abstand(a, b) {
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
    return d[a.length][b.length];
  }

  const woerter = (s) => key(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  // Kennungen unterscheiden Kurse absichtlich: „Sport 1“/„Sport 2“, „Kunst A“/„Kunst B“, „Mathe I“/„Mathe II“
  const kennungen = (s) => woerter(s).filter((w) => w.length === 1 || /\d/.test(w) || /^[ivx]+$/.test(w)).join(' ');

  function aehnlich(a, b) {
    if (kennungen(a) !== kennungen(b)) return Infinity;
    const x = woerter(a).join(''), y = woerter(b).join('');
    const kurz = Math.min(x.length, y.length);
    const d = abstand(x, y);
    return d <= (kurz >= 8 ? 2 : kurz >= 5 ? 1 : 0) ? d : Infinity;
  }

  // kurse: [{ name, anzahl, sicher? }], ignoriert: [paar(…)] → [{ von, nach, anzahl }]
  // Vorgeschlagen wird immer der sichere bzw. häufiger gewählte Name.
  function vorschlaege(kurse, ignoriert = []) {
    const weg = new Set(ignoriert), out = [];
    const rang = (a, b) => (b.sicher ? 1 : 0) - (a.sicher ? 1 : 0) || b.anzahl - a.anzahl;
    const sortiert = [...kurse].sort(rang);
    sortiert.forEach((k, i) => {
      if (!k.anzahl) return;
      let best = null, bestD = Infinity;
      for (const z of sortiert.slice(0, i)) {
        if (weg.has(paar(k.name, z.name)) || (k.sicher && z.sicher)) continue;
        const d = aehnlich(k.name, z.name);
        if (d < bestD) { best = z; bestD = d; }
      }
      if (best) out.push({ von: k.name, nach: best.name, anzahl: k.anzahl });
    });
    return out;
  }

  const api = { vorschlaege, paar, gleich };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.WpuTipp = api;
})(typeof window !== 'undefined' ? window : globalThis);
