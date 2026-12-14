# WPU-Zuordnung

Desktop-Programm (Windows und Mac), das Schülerinnen und Schüler nach Erst- und Zweitwunsch auf WPU-Kurse verteilt.

## Vorgehen
1. **CSV öffnen** (oder in das Fenster ziehen). Spalten: `Schülername; Erstwunsch; Zweitwunsch; Drittwunsch` (Drittwunsch optional). Kopfzeile optional, Trennzeichen `;`, `,` oder Tab, UTF-8 oder Excel-Standard (Windows-1252). Beispiel: `beispiel.csv`.
2. **Mindest- und Höchstgröße** oben einstellen (Standard 6 / 30). In der Kurstabelle lassen sich Werte je Kurs abweichend setzen.
3. Ergebnis prüfen: Übersicht, **Konflikte**, Kurslisten, alle Schüler/innen.
4. **Manuell ändern:** In jeder Schülertabelle lässt sich der Kurs per Auswahl ändern. Manuelle Zuordnungen bleiben fest, alle anderen werden neu optimiert. „auto“ bzw. „zurücksetzen“ macht das rückgängig.
5. **Losgruppen** (Reiter Konflikte): Auswahl einer Kombination gleicher Wünsche, bei der nicht alle den Erstwunsch bekommen. Zeigt alle betroffenen SuS, als PDF-Losliste druckbar. Das Losergebnis wird über die Kurs-Auswahl eingetragen.
6. **Excel** (Blätter: Zuordnung, Kurse, Kurslisten, Konflikte, Losgruppen) oder **PDF** (Übersicht, Konflikte, je Kurs eine Seite, Gesamtliste) exportieren.

## Wie verteilt wird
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
GitHub → Actions → „Installer bauen“ → *Run workflow*. Danach liegt die `.exe` unter *Releases* bzw. *Artifacts*. Die App ist nicht signiert (Windows: SmartScreen → *Weitere Informationen* → *Trotzdem ausführen*).
