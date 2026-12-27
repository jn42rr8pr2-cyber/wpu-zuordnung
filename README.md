# Schüler_innen Zuordnung

Desktop-Programm (Windows und Mac) zum Zuordnen von Schülerinnen und Schülern. Oben gibt es einen Reiter je Projekt: **WPU**, **Lütjenburg-Tag**, **BO-Tag**, **Vorlese-Tag**, **Sprachenwahl**.

- **WPU, Lütjenburg-Tag, Vorlese-Tag:** gleiche Funktion (bis zu drei Wünsche, Min/Max je Kurs bzw. Angebot, Konflikte, Losgruppen, manuelle Änderung). Jeder Reiter hat eigene Daten und eigene Standardwerte.
- **Sprachenwahl:** wie WPU, aber nur Latein oder Französisch. Fehlt der Zweitwunsch, gilt automatisch die andere Sprache. Andere Angaben werden als Hinweis gemeldet.
- **BO-Tag:** Vorträge in 3 Runden (siehe unten).

## Dateiformate
- **CSV** (`;`, `,` oder Tab; UTF-8 oder Windows-1252): `Name; Wunsch 1; Wunsch 2; Wunsch 3`, Kopfzeile optional.
- **Excel (xlsx)**, auch direkt der **itslearning-Umfrage-Export**: Blatt „Antworten“ mit `Name`, `Übermittelt`, `Q1: …`, `Q2: …`, `Q3: …`. Die Spalte „Übermittelt“ wird ignoriert, Q1–Q3 sind Erst- bis Drittwunsch.
- **PDF einer itslearning-Umfrage** („Umfrageergebnisse von …“, Tabelle Antwort | Anzahl | Teilnehmer). Eine Umfrage = eine Frage, daher je Wunsch eine PDF: mehrere PDFs gleichzeitig auswählen oder hineinziehen. Reihenfolge: „Erst-/Zweit-/Drittwunsch“ bzw. „Wunsch 1/2/3“ in Frage, Titel oder Dateiname, sonst alphabetisch nach Dateiname. Umgebrochene Namen werden anhand der Spalte „Anzahl“ wieder zusammengesetzt (`src/pdfumfrage.js`).
- Gilt für alle Reiter, auch für die Angebotsliste beim BO-Tag.
- **Gleiche Namen** (zwei Personen oder doppelte Abgabe) klärt eine Rückfrage beim Import.
- **Ähnliche Kursnamen** („Theather“/„Theater“) erscheinen als möglicher Tippfehler und lassen sich zusammenlegen.

## Stand speichern
„Stand speichern“ legt Wahlen, Größen, Angebote (BO-Tag) und manuelle Änderungen des Reiters in einer Datei `.zuordnung` ab. Geöffnet wird sie wie jede andere Datei („Datei öffnen“ oder hineinziehen), das Programm wechselt dabei in den passenden Reiter. Die Datei ist nicht verschlüsselt und enthält Klarnamen.

## Neuen Reiter anlegen
- Reiter mit Wahlen: in `renderer/start.js` eine Zeile `wahlReiter({ id, titel, … })` ergänzen und in `renderer/index.html` einen Knopf `<button data-mode="id">` in `.modes`.
- Eigener Aufbau: Vorbild BO-Tag (`src/bo.js` Logik, `renderer/bo.js` Oberfläche). Elemente mit Klasse `mode-<id>` sind nur in diesem Reiter sichtbar. Neue Aufrufe an den Hauptprozess in `main.js` per `handle(...)` und in `preload.js` in `ERLAUBT` eintragen.

## Reiter WPU
Schülerinnen und Schüler nach Erst-, Zweit- und Drittwunsch auf WPU-Kurse verteilen.

### Vorgehen
1. **CSV öffnen** (oder in das Fenster ziehen). Spalten: `Schülername; Erstwunsch; Zweitwunsch; Drittwunsch` (Drittwunsch optional). Kopfzeile optional, Trennzeichen `;`, `,` oder Tab, UTF-8 oder Excel-Standard (Windows-1252). Beispiel: `beispiel.csv`.
2. **Mindest- und Höchstgröße** oben einstellen (Standard 6 / 30). In der Kurstabelle lassen sich Werte je Kurs abweichend setzen.
3. Ergebnis prüfen: Übersicht, **Konflikte**, Kurslisten, alle Schüler/innen.
4. **Manuell ändern:** In jeder Schülertabelle lässt sich der Kurs per Auswahl ändern. Manuelle Zuordnungen bleiben fest, alle anderen werden neu optimiert. „auto“ bzw. „zurücksetzen“ macht das rückgängig.
5. **Losgruppen** (Reiter Konflikte): Auswahl einer Kombination gleicher Wünsche, bei der nicht alle den Erstwunsch bekommen. Zeigt alle betroffenen SuS, als PDF-Losliste druckbar. Das Losergebnis wird über die Kurs-Auswahl eingetragen.
6. **Excel** (Blätter: Zuordnung, Kurse, Kurslisten, Konflikte, Losgruppen) oder **PDF** (Übersicht, Konflikte, je Kurs eine Seite, Gesamtliste) exportieren.

## Reiter BO-Tag
Vorträge von Referent/innen in **3 Runden** verteilen.
1. **Angebote** eintragen (Titel, Referent/in, Raum, Max je Runde) oder per CSV laden (`Titel; Referent/in; Raum; Max`). Die Angebote bleiben gespeichert.
2. **Schüler-CSV** öffnen: `Schülername; Wunsch 1; Wunsch 2; Wunsch 3`. Gewählte, noch nicht eingetragene Angebote werden ergänzt.
3. Jede/r besucht 3 verschiedene Vorträge, einen je Runde. Ziele: alle haben 3 Vorträge > möglichst alle mindestens 1, dann 2, dann 3 Wünsche > Rangfolge der Wünsche.
4. Vorträge laufen nur so viele Runden wie nötig: Wahlen ≤ Max → **eine Runde**, Wahlen ≤ 2 × Max → **zwei Runden**, sonst alle drei. **Welche** Runde(n), wählt das Programm: Plätze je Runde ausgleichen und gemeinsam gewählte kurze Vorträge nicht in dieselbe Runde legen. Reicht das nicht, wird ein Vortrag um eine Runde erweitert und das angezeigt.
5. **Wahlzettel (PDF)** aus den eingetragenen Angeboten: Name, Klasse, Liste der Vorträge mit Kästchen für Wunsch 1–3.
6. **Manuell ändern:** Unter „Schüler/innen“ je Runde den Vortrag auswählen. Belegung, Wünsche und Probleme (z. B. Überbelegung) werden sofort neu berechnet; „auto“ bzw. „alle zurücksetzen“ nimmt Änderungen zurück. Die übrigen Zuordnungen bleiben unverändert.
7. **PDF „Vorträge je Runde“:** eine Seite je Vortrag und Runde mit Teilnehmerliste.
6. Export: Excel (Schülerplan, Vorträge, Teilnehmerlisten, Probleme) und PDF (Übersicht, Plan je Schüler/in, eine Seite je Vortrag und Runde).

### Wie im WPU-Reiter verteilt wird
Optimale Lösung per Min-Cost-Flow, Ziele in dieser Rangfolge:
1. Jede/r bekommt einen der Wünsche.
2. Jeder Kurs erreicht seine Mindestgröße.
3. Möglichst wenige bekommen den Drittwunsch (nur als Ausweg).
4. Möglichst viele bekommen den Erstwunsch.

Höchstgrößen werden nie überschritten. Was nicht erfüllbar ist, wird nur als Konflikt gemeldet (keine Zwangszuteilung).

## Entwicklung
```
npm install
npm test
npm start
```

## Installer bauen
GitHub → Actions → „Installer bauen“ → *Run workflow*. Danach liegt die `.exe` unter *Releases* bzw. *Artifacts*. Die App ist nicht signiert (Windows: SmartScreen → *Weitere Informationen* → *Trotzdem ausführen*). Fehlende Installer der aktuellen Version baut GitHub etwa alle 30 Minuten von selbst nach und veröffentlicht sie (`nachbauen.yml`).

## Sicherheit und Datenschutz
- Eingelesene Dateien: höchstens 20 MB; Excel zusätzlich begrenzt (Anzahl/Größe der ZIP-Einträge, Schutz vor Zip-Bomben), PDF höchstens 50 Seiten. PDF-Leser: pdfjs-dist 6 ohne Skriptausführung.
- Aus PDFs zusammengesetzte Namen (Zeilenumbruch) und Abweichungen zur Spalte „Anzahl“ erscheinen unter „Hinweise“ zur Kontrolle.
- Automatisch gespeichert werden nur Einstellungen (Min/Max, Reiter) und die BO-Angebote – keine Schülerdaten. Diese landen nur auf Wunsch über „Stand speichern“ in einer Datei.
- Exporte (Excel/PDF mit Klarnamen) landen dort, wo man sie im Speichern-Dialog ablegt; Vorschlag ist „Downloads“.
- Releases enthalten `SHA256-Windows.txt` / `SHA256-macOS.txt` mit Prüfsummen. GitHub-Actions sind auf feste Commits gepinnt.
- `exceljs` wird nur zum Schreiben der Excel-Exporte genutzt; die `npm audit`-Meldungen dazu (unzipper, uuid, glob) betreffen das Entpacken bzw. Funktionen, die die App nicht verwendet.
