// Gespeicherter Stand eines Reiters (Datei .zuordnung, JSON).
// Beim Lesen wird jedes Feld geprüft und umgewandelt, damit fremde oder beschädigte Dateien nichts anrichten.
(function (root) {
  const FORMAT = 'schueler-innen-zuordnung', VERSION = 1;
  const text = (x) => (typeof x === 'string' || typeof x === 'number' ? String(x) : '');
  const zahl = (x) => Math.max(0, parseInt(x, 10) || 0);
  const liste = (x, f) => (Array.isArray(x) ? x.map(f) : []);
  const objekt = (x, f) => Object.fromEntries(Object.entries(x && typeof x === 'object' ? x : {}).map(([k, v]) => [k, f(v || {})]));

  const schreiben = (reiter, daten) => JSON.stringify({ format: FORMAT, version: VERSION, reiter, daten }, null, 1);

  function lesen(inhalt) {
    let s;
    try { s = JSON.parse(inhalt); } catch { throw new Error('Der gespeicherte Stand ist beschädigt und kann nicht gelesen werden.'); }
    if (!s || s.format !== FORMAT || !s.daten) throw new Error('Das ist kein gespeicherter Stand dieses Programms.');
    if (s.version > VERSION) throw new Error('Der Stand stammt aus einer neueren Programmversion. Bitte das Programm aktualisieren.');
    const d = s.daten;
    const daten = {
      file: text(d.file),
      students: liste(d.students, (x) => ({ zeile: zahl(x && x.zeile), name: text(x && x.name), w1: text(x && x.w1), w2: text(x && x.w2), w3: text(x && x.w3) })),
      warnings: liste(d.warnings, (x) => ({ text: text(x && x.text) })),
      tippOk: liste(d.tippOk, text),
      max: zahl(d.max)
    };
    if (!daten.students.length || daten.students.some((x) => !x.name)) throw new Error('Der gespeicherte Stand enthält keine gültige Schülerliste.');
    if (s.reiter === 'bo') Object.assign(daten, {
      angebote: liste(d.angebote, (a) => ({ titel: text(a && a.titel), referent: text(a && a.referent), raum: text(a && a.raum), max: text(a && a.max) === '' ? '' : zahl(a.max) })),
      manuell: objekt(d.manuell, (m) => Object.fromEntries(['0', '1', '2'].filter((r) => r in m).map((r) => [r, text(m[r])]))),
      ergebnis: liste(d.ergebnis, (r) => liste(r, text))
    });
    else Object.assign(daten, {
      min: zahl(d.min),
      courseOverrides: objekt(d.courseOverrides, (o) => Object.fromEntries(['min', 'max'].filter((f) => o[f] != null).map((f) => [f, zahl(o[f])]))),
      fixed: Object.fromEntries(Object.entries(d.fixed && typeof d.fixed === 'object' ? d.fixed : {}).map(([k, v]) => [k, text(v)])),
      ergebnis: liste(d.ergebnis, text)
    });
    return { reiter: text(s.reiter), daten };
  }

  const api = { schreiben, lesen };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.WpuStand = api;
})(typeof window !== 'undefined' ? window : globalThis);
