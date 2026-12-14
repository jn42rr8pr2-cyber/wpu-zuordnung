# WPU-Zuordnung

Desktop-Programm (Windows und Mac), das Schülerinnen und Schüler nach Erst- und Zweitwunsch auf WPU-Kurse verteilt.

## Vorgehen
1. **CSV öffnen** (oder in das Fenster ziehen). Spalten: `Schülername; Erstwunsch; Zweitwunsch; Drittwunsch` (Drittwunsch optional). Kopfzeile optional, Trennzeichen `;`, `,` oder Tab, UTF-8 oder Excel-Standard (Windows-1252). Beispiel: `beispiel.csv`.
2. **Mindest- und Höchstgröße** oben einstellen (Standard 6 / 30). In der Kurstabelle lassen sich Werte je Kurs abweichend setzen.
3. Ergebnis prüfen: Übersicht, **Konflikte**, Kurslisten, alle Schüler/innen.
4. **Manuell ändern:** In jeder Schülertabelle lässt sich der Kurs per Auswahl ändern. Manuelle Zuordnungen bleiben fest, alle anderen werden neu optimiert. „auto“ bzw. „zurücksetzen“ macht das rückgängig.
5. **Losgruppen** (Reiter Konflikte): Auswahl einer Kombination gleicher Wünsche, bei der nicht alle den Erstwunsch bekommen. Zeigt alle betroffenen SuS, als PDF-Losliste druckbar. Das Losergebnis wird über die Kurs-Auswahl eingetragen.
6. **Excel** (Blätter: Zuordnung, Kurse, Kurslisten, Konflikte, Losgruppen) oder **PDF** (Übersicht, Konflikte, je Kurs eine Seite, Gesamtliste) exportieren.

## BO-Tag (Reiter oben)
Vorträge von Referent/innen in **3 Runden** verteilen.
1. **Angebote** eintragen (Titel, Referent/in, Raum, Max je Runde) oder per CSV laden (`Titel; Referent/in; Raum; Max`). Die Angebote bleiben gespeichert.
2. **Schüler-CSV** öffnen: `Schülername; Wunsch 1; Wunsch 2; Wunsch 3`. Gewählte, noch nicht eingetragene Angebote werden ergänzt.
3. Jede/r besucht 3 verschiedene Vorträge, einen je Runde. Ziele: alle haben 3 Vorträge > möglichst alle mindestens 1, dann 2, dann 3 Wünsche > Rangfolge der Wünsche.
4. Vorträge, die höchstens so oft gewählt wurden, wie ein Durchgang Plätze hat, laufen **nur in Runde 1**. Ausnahmen (werden angezeigt): sonst zu wenig Plätze in Runde 2/3, Überschneidung zweier Einmal-Vorträge bei einer Person, oder sonst bekämen nicht alle 3 Vorträge.
5. Export: Excel (Schülerplan, Vorträge, Teilnehmerlisten, Probleme) und PDF (Übersicht, Plan je Schüler/in, eine Seite je Vortrag und Runde).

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
