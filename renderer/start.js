// Reiter anlegen und starten
wahlReiter({ id: 'wpu', titel: 'WPU', pdfTitel: 'WPU-Zuordnung', storageKey: 'wpu-defaults' });
wahlReiter({ id: 'luetjenburg', titel: 'Lütjenburg-Tag', kursWort: 'Angebot', kursWortPlural: 'Angebote', listenTitel: 'Teilnehmerlisten', storageKey: 'luetjenburg-defaults' });
wahlReiter({ id: 'vorlese', titel: 'Vorlese-Tag', kursWort: 'Angebot', kursWortPlural: 'Angebote', listenTitel: 'Teilnehmerlisten', storageKey: 'vorlese-defaults' });
wahlReiter({
  id: 'sprachen', titel: 'Sprachenwahl', kursWort: 'Sprache', kursWortPlural: 'Sprachen', listenTitel: 'Sprachlisten',
  storageKey: 'sprachen-defaults', kursliste: SPRACHEN, normalisiere: sprachenNormalisieren,
  spalten: 'Name; Erstwunsch; Zweitwunsch', spaltenHinweis: 'nur Latein oder Französisch; fehlt der Zweitwunsch, gilt automatisch die andere Sprache',
  ziel: 'Ziel: Jede/r bekommt Latein oder Französisch, beide Gruppen erreichen ihre Mindestgröße, und möglichst viele bekommen ihren Erstwunsch.'
});
modiStarten();
