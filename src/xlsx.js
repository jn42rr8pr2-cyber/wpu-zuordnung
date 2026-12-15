// Excel-Import (xlsx) ohne Formatierung, auch für Exporte aus itslearning (Umfrage-Ergebnisse).
// Läuft im Hauptprozess (Node).
const JSZip = require('jszip');

const ent = (s) => s.replace(/&(lt|gt|quot|apos|amp|#\d+|#x[0-9a-f]+);/gi, (m, e) => {
  const k = e.toLowerCase();
  if (k === 'lt') return '<'; if (k === 'gt') return '>'; if (k === 'quot') return '"'; if (k === 'apos') return "'"; if (k === 'amp') return '&';
  return String.fromCodePoint(k[1] === 'x' ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10));
});
const texte = (xml) => [...xml.matchAll(/<(?:\w+:)?t\b[^>]*>([\s\S]*?)<\/(?:\w+:)?t>/g)].map((m) => ent(m[1])).join('');
const spalte = (ref) => { let n = 0; for (const ch of ref.replace(/\d+/g, '')) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
const attr = (s, name) => { const m = s.match(new RegExp(`\\b${name}="([^"]*)"`)); return m ? m[1] : null; };

// Pfad aus einer Beziehung auflösen (absolut "/xl/…" oder relativ zu xl/)
const pfad = (target) => (target.startsWith('/') ? target.slice(1) : 'xl/' + target.replace(/^\.\//, ''));

// Grenzen gegen präparierte Dateien (Zip-Bombe, riesige Tabellen); itslearning-Exporte sind winzig.
const GRENZEN = { datei: 20e6, eintraege: 2000, entpacktGesamt: 200e6, entpacktDatei: 50e6 };
const zuGross = () => new Error('Die Excel-Datei ist zu groß oder ungewöhnlich aufgebaut und wird nicht gelesen.');

async function leseXlsx(buffer) {
  if (buffer.length > GRENZEN.datei) throw zuGross();
  let zip;
  try { zip = await JSZip.loadAsync(buffer); } catch { throw new Error('Die Excel-Datei konnte nicht gelesen werden (kein gültiges xlsx).'); }
  const eintraege = Object.values(zip.files);
  const groesse = (f) => (f._data && Number.isFinite(f._data.uncompressedSize) ? f._data.uncompressedSize : 0);
  if (eintraege.length > GRENZEN.eintraege || eintraege.some((f) => groesse(f) > GRENZEN.entpacktDatei) ||
    eintraege.reduce((s, f) => s + groesse(f), 0) > GRENZEN.entpacktGesamt) throw zuGross();
  const datei = async (p) => {
    const f = zip.file(p) || zip.file(Object.keys(zip.files).find((k) => k.toLowerCase() === p.toLowerCase()) || '');
    if (!f) return null;
    if (groesse(f) > GRENZEN.entpacktDatei) throw zuGross();
    const text = await f.async('string');
    if (text.length > GRENZEN.entpacktDatei) throw zuGross(); // falls die Größenangabe im ZIP gelogen war
    return text;
  };
  const wb = await datei('xl/workbook.xml');
  if (!wb) throw new Error('Keine gültige Excel-Datei (xlsx).');
  const rels = (await datei('xl/_rels/workbook.xml.rels')) || '';
  const relMap = new Map([...rels.matchAll(/<Relationship\b([^>]*)\/?>/g)].map((m) => [attr(m[1], 'Id'), attr(m[1], 'Target')]));
  const ssXml = await datei('xl/sharedStrings.xml');
  const shared = ssXml ? [...ssXml.matchAll(/<(?:\w+:)?si\b[^>]*>([\s\S]*?)<\/(?:\w+:)?si>/g)].map((m) => texte(m[1])) : [];

  const sheets = [];
  for (const m of wb.matchAll(/<(?:\w+:)?sheet\b([^>]*)\/?>/g)) {
    const name = ent(attr(m[1], 'name') || '');
    const rid = attr(m[1], 'r:id') || attr(m[1], 'id');
    const target = relMap.get(rid);
    const xml = target ? await datei(pfad(target)) : null;
    if (!xml) continue;
    const rows = [];
    for (const r of xml.matchAll(/<(?:\w+:)?row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?row>)/g)) {
      const row = [];
      const ri = parseInt(attr(r[1], 'r'), 10);
      for (const c of (r[2] || '').matchAll(/<(?:\w+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g)) {
        const ref = attr(c[1], 'r'), t = attr(c[1], 't'), inner = c[2] || '';
        const v = inner.match(/<(?:\w+:)?v\b[^>]*>([\s\S]*?)<\/(?:\w+:)?v>/);
        let wert = '';
        if (t === 's') wert = v ? shared[parseInt(v[1], 10)] ?? '' : '';
        else if (t === 'inlineStr') wert = texte(inner);
        else if (t === 'b') wert = v && v[1] === '1' ? 'WAHR' : 'FALSCH';
        else wert = v ? ent(v[1]) : '';
        row[ref ? spalte(ref) : row.length] = String(wert).replace(/\s+/g, ' ').trim();
      }
      for (let i = 0; i < row.length; i++) if (row[i] == null) row[i] = '';
      rows[Number.isFinite(ri) ? ri - 1 : rows.length] = row;
    }
    sheets.push({ name, rows: [...rows].map((x) => x || []) });
  }
  return sheets;
}

// Tabelle für den Import: Blatt „Antworten“ (itslearning) oder das erste Blatt mit Inhalt.
// itslearning: Spalten „Name“, „Übermittelt“, „Q1: …“, „Q2: …“ – die Zeitspalte wird entfernt.
async function xlsxTabelle(buffer) {
  const sheets = await leseXlsx(buffer);
  const voll = sheets.filter((s) => s.rows.some((r) => r.some((c) => c)));
  const sh = voll.find((s) => /^antworten$/i.test(s.name)) || voll[0];
  if (!sh) throw new Error('Die Excel-Datei enthält keine Daten.');
  let rows = sh.rows.filter((r) => r.some((c) => c));
  const kopf = rows[0] || [];
  const weg = kopf.map((h, i) => (/^(übermittelt|submitted|zeitstempel|zeit|datum|date|timestamp)$/i.test(h) ? i : -1)).filter((i) => i >= 0);
  if (weg.length) rows = rows.map((r) => r.filter((_, i) => !weg.includes(i)));
  return rows;
}

// Als CSV-Text (Semikolon) für die vorhandenen Einleser
const csv = (rows) => rows.map((r) => r.map((c) => (/[;"\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(';')).join('\n');
async function xlsxAlsCsv(buffer) { return csv(await xlsxTabelle(buffer)); }

module.exports = { leseXlsx, xlsxTabelle, xlsxAlsCsv, GRENZEN };
