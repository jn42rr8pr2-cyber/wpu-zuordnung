// itslearning-Umfrage als PDF („Umfrageergebnisse von …“) lesen.
// Aufbau: Kopf (Frage, Erstellt, …), dann Tabelle Antwort | Anzahl | Teilnehmer.
// Lange Namen werden in der PDF umgebrochen; die Spalte „Anzahl“ verrät, wie viele Namen es sind.
const path = require('path');

// Grenzen gegen präparierte Dateien (itslearning-Umfragen sind klein)
const MAX_BYTES = 20e6, MAX_SEITEN = 50;

let pdfjsPromise;
// pdfjs braucht beim Laden ein DOMMatrix-Objekt (nur fürs Zeichnen). Für reinen Text reicht ein
// einfacher Ersatz; so entfällt die native Zusatzbibliothek @napi-rs/canvas (stört den Mac-Build).
function domMatrixErsatz() {
  if (globalThis.DOMMatrix) return;
  globalThis.DOMMatrix = class DOMMatrix {
    constructor(m) { [this.a, this.b, this.c, this.d, this.e, this.f] = Array.isArray(m) && m.length >= 6 ? m : [1, 0, 0, 1, 0, 0]; }
  };
}
const pdfjs = () => (pdfjsPromise ||= (domMatrixErsatz(), import('pdfjs-dist/legacy/build/pdf.mjs')));

// Textstücke der PDF: [{ seite, x, y, x2, text }]
async function textStuecke(buffer) {
  const lib = await pdfjs();
  // pdfjs verlangt einen Schrägstrich am Ende (unter Windows sonst Backslash → Fehler)
  const fonts = path.join(path.dirname(require.resolve('pdfjs-dist/package.json')), 'standard_fonts').replace(/\\/g, '/') + '/';
  if (buffer.length > MAX_BYTES) throw new Error(`Die PDF ist zu groß (höchstens ${MAX_BYTES / 1e6} MB).`);
  const task = lib.getDocument({ data: new Uint8Array(buffer), isEvalSupported: false, disableFontFace: true,
    enableXfa: false, standardFontDataUrl: fonts, verbosity: 0 });
  let doc;
  try { doc = await task.promise; } catch (e) {
    await task.destroy().catch(() => {});
    throw new Error('Die PDF konnte nicht gelesen werden' + (e && e.message ? ` (${e.message})` : '') + '.');
  }
  if (doc.numPages > MAX_SEITEN) { await task.destroy(); throw new Error(`Die PDF hat zu viele Seiten (höchstens ${MAX_SEITEN}).`); }
  const out = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const tc = await (await doc.getPage(p)).getTextContent();
    tc.items.forEach((it) => {
      const text = (it.str || '').replace(/\s+/g, ' ').trim();
      if (text) out.push({ seite: p, x: it.transform[4], y: it.transform[5], x2: it.transform[4] + it.width, text });
    });
  }
  await task.destroy();
  return out;
}

// Textstücke zu Zeilen gruppieren (gleiche Seite, fast gleiche Höhe)
function zeilen(stuecke) {
  const s = [...stuecke].sort((a, b) => a.seite - b.seite || b.y - a.y || a.x - b.x);
  const res = [];
  s.forEach((t) => {
    const z = res[res.length - 1];
    if (z && z.seite === t.seite && Math.abs(z.y - t.y) < 2) z.teile.push(t);
    else res.push({ seite: t.seite, y: t.y, teile: [t] });
  });
  return res;
}

// Umgebrochene Namen wieder zusammensetzen, bis es genau `soll` Namen sind.
// Eine Zeile ist Fortsetzung, wenn ihr erstes Wort nicht mehr in die Vorzeile gepasst hätte.
// Es werden genau so viele Umbrüche gewählt, wie Zeilen zu viel sind (die wahrscheinlichsten).
function namenZusammensetzen(zeilenNamen, soll, breiteMax) {
  const n = zeilenNamen;
  const zuViel = n.length - soll;
  if (!soll || zuViel <= 0) return n.map((z) => z.text);
  const kandidaten = [];
  for (let i = 1; i < n.length; i++) {
    const t = n[i].text, erstes = t.split(' ')[0];
    const erstesBreite = (n[i].breite * erstes.length) / Math.max(t.length, 1);
    const leer = n[i].breite / Math.max(t.length, 1); // Breite eines Zeichens ≈ Leerzeichen
    let wert = (n[i - 1].breite + leer + erstesBreite - breiteMax) / breiteMax; // > 0: passte nicht mehr
    if (/-$/.test(n[i - 1].text)) wert += 1;
    if (!t.includes(' ')) wert += 0.5;
    if (/^[a-zäöü]/.test(t)) wert += 0.5;
    kandidaten.push({ i, wert });
  }
  const umbruch = new Set(kandidaten.sort((a, b) => b.wert - a.wert).slice(0, zuViel).map((k) => k.i));
  const out = [];
  n.forEach((z, i) => {
    if (umbruch.has(i)) out[out.length - 1] += (/-$/.test(out[out.length - 1]) ? '' : ' ') + z.text;
    else out.push(z.text);
  });
  return out;
}

async function leseUmfragePdf(buffer) {
  const stuecke = await textStuecke(buffer);
  if (!stuecke.length) throw new Error('Die PDF enthält keinen lesbaren Text.');
  const zl = zeilen(stuecke);
  const wert = (label) => {
    const z = zl.find((r) => r.teile[0].text === label && r.teile.length > 1);
    return z ? z.teile.slice(1).map((t) => t.text).join(' ') : '';
  };
  const titelZ = stuecke.find((t) => /^Umfrageergebnisse von /i.test(t.text));
  const umfrage = { titel: titelZ ? titelZ.text.replace(/^Umfrageergebnisse von /i, '') : '', frage: wert('Frage'), antworten: [] };

  let kopf = null; // Spaltengrenzen aus der Kopfzeile „Antwort | Anzahl | Teilnehmer“
  let akt = null;
  const roh = []; // { antwort, anzahl, namen: [{text, breite}] }
  for (const z of zl) {
    const texte = z.teile.map((t) => t.text);
    if (/\bAntwort\b/.test(texte.join(' ')) && /\bAnzahl\b/.test(texte.join(' '))) {
      const a = z.teile.find((t) => /\bAnzahl\b/.test(t.text));
      // „Anzahl“ kann mit „Antwort“ in einem Textstück stehen → Lage anteilig schätzen
      const i = a.text.indexOf('Anzahl');
      const x = a.x + ((a.x2 - a.x) * i) / a.text.length;
      kopf = { anzahlX: x, anzahlX2: a.text.endsWith('Anzahl') ? a.x2 : x + ((a.x2 - a.x) * 6) / a.text.length };
      continue;
    }
    if (!kopf) continue;
    if (/\d+ von \d+ Stimmen/.test(texte.join(' '))) { kopf = null; akt = null; continue; }
    let antwort = [], anzahl = null; const namen = [];
    z.teile.forEach((t) => {
      if (t.x2 <= kopf.anzahlX - 2) antwort.push(t.text);
      else if (t.x <= kopf.anzahlX2 + 8 && /^\d+$/.test(t.text)) anzahl = parseInt(t.text, 10);
      else if (t.x > kopf.anzahlX2) namen.push({ text: t.text, breite: t.x2 - t.x });
      else antwort.push(t.text);
    });
    if (anzahl != null) { akt = { antwort: antwort.join(' '), anzahl, namen: [] }; roh.push(akt); }
    else if (akt && antwort.length) akt.antwort += ' ' + antwort.join(' ');
    if (akt) akt.namen.push(...namen);
  }
  if (!roh.length) throw new Error('Keine Umfrage-Ergebnisse gefunden (erwartet: itslearning-Umfrage als PDF mit Antwort, Anzahl, Teilnehmer).');
  const breiteMax = Math.max(...roh.flatMap((r) => r.namen.map((n) => n.breite)), 1);
  umfrage.antworten = roh.map((r) => ({ antwort: r.antwort.trim(), anzahl: r.anzahl,
    namen: namenZusammensetzen(r.namen, r.anzahl, breiteMax) }));
  // Kontrolle: Namen, die aus mehreren Zeilen zusammengesetzt wurden, und Abweichungen von „Anzahl“
  umfrage.zusammengesetzt = umfrage.antworten.flatMap((a, k) => {
    const zeilenText = new Set(roh[k].namen.map((n) => n.text));
    return a.namen.filter((n) => !zeilenText.has(n));
  });
  umfrage.abweichungen = umfrage.antworten.filter((a) => a.anzahl && a.namen.length !== a.anzahl)
    .map((a) => `„${a.antwort}“: ${a.namen.length} Namen gelesen, laut PDF ${a.anzahl}.`);
  return umfrage;
}

// Rangfolge der Datei (Erst-/Zweit-/Drittwunsch) aus Frage, Dateiname oder Titel; null = nicht eindeutig.
// „Oberstufe“, „Unterstufe“ oder „Wahl 2026“ dürfen dabei nicht als Nummer gelten.
const WORT = ['erst', 'zweit', 'dritt'];
const deutlich = WORT.map((w, i) => new RegExp(
  `${w}(e[rnsm]?)?[\\s_-]*(wunsch|wahl)|(?<!\\d)${i + 1}\\.?[\\s_-]*(wunsch|wahl)|(wunsch|wahl)[\\s_-]*${i + 1}(?!\\d)`));
const knapp = WORT.map((w) => new RegExp(`(?<!\\p{L})${w}(e[rnsm]?)?(?!\\p{L})`, 'u'));
function wunschNummer(u, dateiname) {
  for (const muster of [deutlich, knapp]) for (const quelle of [u.frage, dateiname, u.titel]) {
    const t = String(quelle || '').normalize('NFC').toLowerCase();
    const treffer = [1, 2, 3].filter((n) => muster[n - 1].test(t));
    if (treffer.length === 1) return treffer[0];
  }
  return null;
}

// Eine oder mehrere Umfragen → CSV „Name;Wunsch 1;Wunsch 2;…“.
// dateien: [{ name, umfrage }]. Reihenfolge: erkannte Wunschnummer, sonst Dateiname.
function umfragenAlsCsv(dateien) {
  const mitNr = dateien.map((d) => ({ d, nr: wunschNummer(d.umfrage, d.name) }));
  const sortiert = [...mitNr].sort((a, b) => (a.nr || 9) - (b.nr || 9) || a.d.name.localeCompare(b.d.name, 'de', { numeric: true })).map((x) => x.d);
  const personen = new Map(); const hinweise = [];
  if (dateien.length > 1 && (mitNr.some((x) => !x.nr) || new Set(mitNr.map((x) => x.nr)).size < mitNr.length)) {
    hinweise.push('Die Reihenfolge der Wünsche ließ sich nicht eindeutig erkennen – bitte prüfen (z. B. „Erstwunsch“ in den Dateinamen schreiben).');
  }
  sortiert.forEach((d) => {
    (d.umfrage.abweichungen || []).forEach((x) => hinweise.push(`${d.name}: ${x} Bitte prüfen.`));
    (d.umfrage.zusammengesetzt || []).forEach((n) => hinweise.push(`${d.name}: Name über mehrere Zeilen zusammengesetzt – bitte prüfen: ${n}`));
  });
  // Je Name die Antworten jeder Datei sammeln: [[Antworten Datei 1], [Antworten Datei 2], …]
  sortiert.forEach((d, k) => d.umfrage.antworten.forEach((a) => a.namen.forEach((n) => {
    if (!personen.has(n)) personen.set(n, sortiert.map(() => []));
    personen.get(n)[k].push(a.antwort);
  })));
  // Kommt ein Name in einer Datei mehrfach vor, entstehen mehrere Zeilen; ob es verschiedene Personen sind, fragt die Oberfläche.
  const personenZeilen = [];
  for (const [n, w] of personen) {
    const anzahl = Math.max(...w.map((x) => x.length));
    if (anzahl > 1 && sortiert.length > 1) hinweise.push(`${n} kommt ${anzahl}× vor. Welche Wünsche zusammengehören, steht nicht in den PDFs – bitte prüfen.`);
    for (let i = 0; i < anzahl; i++) personenZeilen.push([n, ...w.map((x) => x[i] || '')]);
  }
  const q = (v) => (/[;"\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v);
  const kopf = ['Name', ...sortiert.map((_, k) => `Wunsch ${k + 1}`)];
  const zeilen = [kopf, ...personenZeilen];
  return { text: zeilen.map((z) => z.map(q).join(';')).join('\n'), hinweise, reihenfolge: sortiert.map((d) => d.name) };
}

module.exports = { leseUmfragePdf, umfragenAlsCsv, namenZusammensetzen, wunschNummer };
