// BO-Tag: Vorträge in 3 Runden verteilen.
// Jede/r wählt 3 verschiedene Vorträge und besucht 3 verschiedene (einen je Runde).
// Ziele (lexikografisch): jede/r hat 3 Vorträge > möglichst viele mit ≥1 Wunsch > ≥2 Wünsche > 3 Wünsche > Rangfolge.
// Vorträge, die höchstens so oft gewählt wurden, wie ein Durchgang Plätze hat, laufen nur in Runde 1
// (sofern die Plätze in Runde 2 und 3 trotzdem für alle reichen).
(function (root) {
  const MCF = (typeof module !== 'undefined' && module.exports) ? require('./assign').MinCostFlow : root.WpuAssign.MinCostFlow;
  const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  const key = (s) => norm(s).toLocaleLowerCase('de');
  const RUNDEN = 3;

  // Phase 1: welche 3 Vorträge besucht jede/r?
  function waehle(studs, talks, einmal) {
    const N = studs.length, K = talks.length;
    const C = 6 * N + 1, B = C * (N + 1), A = B * (N + 1), U = A * (N + 1) * 3 + 1;
    // Knoten: S, je Schüler 4 (in, W, N, hub), Vorträge, NONE, T
    const S = 0, base = 1, t0 = base + 4 * N, NONE = t0 + K, T = NONE + 1;
    const mcf = new MCF(T + 1);
    const wishEdges = [];
    studs.forEach((s, i) => {
      const sin = base + 4 * i, sw = sin + 1, sn = sin + 2, hub = sin + 3;
      mcf.addEdge(S, sin, 3, 0);
      [-A, -B, -C].forEach((r) => mcf.addEdge(sin, sw, 1, r));
      mcf.addEdge(sin, sn, 3, 0);
      mcf.addEdge(sin, NONE, 3, U);
      mcf.addEdge(sw, hub, 1, 0);
      const ws = new Set(s.w);
      const edges = [];
      s.w.forEach((t, rank) => {
        edges.push({ t, e: mcf.addEdge(einmal[t] ? hub : sw, t0 + t, 1, rank) });
      });
      talks.forEach((_, t) => { if (!ws.has(t) && !einmal[t]) edges.push({ t, e: mcf.addEdge(sn, t0 + t, 1, 0) }); });
      wishEdges.push(edges);
    });
    talks.forEach((tk, t) => mcf.addEdge(t0 + t, T, Math.max(0, tk.max) * (einmal[t] ? 1 : RUNDEN), 0));
    mcf.addEdge(NONE, T, 3 * N, 0);
    mcf.run(S, T, 3 * N);
    return wishEdges.map((edges) => edges.filter((x) => x.e.cap === 0).map((x) => x.t));
  }

  // Phase 2: Vorträge der Schüler/innen auf Runden verteilen (Runde für Runde per Flow mit Untergrenzen)
  function runden(sets, talks, einmal) {
    const N = sets.length, K = talks.length;
    const rest = sets.map((s) => [...s]);
    const plan = sets.map(() => Array(RUNDEN).fill(-1));
    const probleme = [];
    for (let r = 0; r < RUNDEN; r++) {
      const danach = RUNDEN - r - 1;
      const load = Array(K).fill(0);
      rest.forEach((s) => s.forEach((t) => load[t]++));
      const F = (N + 1) * (K + 1) * 4, P = N + 1;
      const S = 0, s0 = 1, t0 = 1 + N, T = t0 + K;
      const mcf = new MCF(T + 1);
      const edges = rest.map((s, i) => {
        if (!s.length) return [];
        mcf.addEdge(S, s0 + i, 1, s.length > danach ? -F : 0);
        return s.map((t) => ({ t, e: mcf.addEdge(s0 + i, t0 + t, 1, einmal[t] && r === 0 ? -F : 0) }));
      });
      talks.forEach((tk, t) => {
        const max = einmal[t] && r > 0 ? 0 : Math.max(0, tk.max);
        const lower = Math.min(max, Math.max(0, load[t] - (einmal[t] ? 0 : danach * tk.max)));
        if (lower > 0) mcf.addEdge(t0 + t, T, lower, -P);
        if (max - lower > 0) mcf.addEdge(t0 + t, T, max - lower, 0);
      });
      mcf.run(S, T, N);
      edges.forEach((es, i) => {
        const hit = es.find((x) => x.e.cap === 0);
        if (hit) { plan[i][r] = hit.t; rest[i].splice(rest[i].indexOf(hit.t), 1); }
      });
    }
    rest.forEach((s, i) => { if (s.length) probleme.push(i); });
    return { plan, probleme };
  }

  // students: [{name, w1, w2, w3, zeile?}], offers: [{titel, referent, max}]
  function boAssign(students, offers) {
    const hinweise = [];
    const talks = offers.map((o) => ({ titel: norm(o.titel), referent: norm(o.referent), raum: norm(o.raum), max: Math.max(0, parseInt(o.max, 10) || 0) }))
      .filter((o) => o.titel);
    const ti = new Map(talks.map((t, i) => [key(t.titel), i]));
    const N = students.length, K = talks.length;
    const studs = students.map((s) => {
      const wo = s.zeile ? ` (Zeile ${s.zeile})` : '';
      const w = [];
      [s.w1, s.w2, s.w3].forEach((x, r) => {
        if (!norm(x)) { hinweise.push(`${s.name}${wo}: ${r + 1}. Wunsch fehlt.`); return; }
        if (!ti.has(key(x))) { hinweise.push(`${s.name}${wo}: „${norm(x)}“ ist kein eingetragenes Angebot.`); return; }
        const t = ti.get(key(x));
        if (w.includes(t)) { hinweise.push(`${s.name}${wo}: „${norm(x)}“ doppelt gewählt.`); return; }
        w.push(t);
      });
      return { name: s.name, zeile: s.zeile, roh: [s.w1, s.w2, s.w3].map(norm), w };
    });
    const nachfrage = Array(K).fill(0);
    studs.forEach((s) => s.w.forEach((t) => nachfrage[t]++));

    // Einmal-Vorträge bestimmen
    const einmal = talks.map((tk, t) => nachfrage[t] <= tk.max);
    const mehrfachGrund = Array(K).fill('');
    const kap = () => talks.reduce((a, tk, t) => a + (einmal[t] ? 0 : tk.max), 0);
    const kandidaten = talks.map((_, t) => t).filter((t) => einmal[t]).sort((a, b) => talks[b].max - talks[a].max);
    while (kap() < N && kandidaten.length) {
      const t = kandidaten.shift(); einmal[t] = false; mehrfachGrund[t] = 'sonst zu wenig Plätze in Runde 2/3';
    }
    const probleme = [];
    const kapR1 = talks.reduce((a, tk) => a + tk.max, 0);
    if (kapR1 < N) probleme.push(`Zu wenig Plätze: Runde 1 hat ${kapR1} Plätze für ${N} Schüler/innen.`);
    if (kap() < N) probleme.push(`Zu wenig Plätze: Runden 2/3 haben je ${kap()} Plätze für ${N} Schüler/innen.`);
    if (talks.length < 3) probleme.push('Es gibt weniger als 3 Angebote.');

    // Nachbesserung: Einmal-Vorträge wieder für alle Runden öffnen, wenn
    //  a) jemand zwei Einmal-Vorträge gewählt hat und sonst einen davon verliert, oder
    //  b) sonst nicht alle 3 verschiedene Vorträge bekommen.
    let sets, plan, rp;
    for (let it = 0; it < 2 * K + 2; it++) {
      sets = waehle(studs, talks, einmal);
      let geaendert = false;
      studs.forEach((s, i) => {
        const em = s.w.filter((t) => einmal[t]);
        if (em.length < 2) return;
        for (const t of em) if (!sets[i].includes(t) && einmal[t]) {
          einmal[t] = false; mehrfachGrund[t] = 'Überschneidung mit anderem Einmal-Vortrag'; geaendert = true;
        }
      });
      if (geaendert) continue;
      ({ plan, probleme: rp } = runden(sets, talks, einmal));
      const luecken = plan.some((p) => p.some((t) => t < 0));
      const offen = talks.map((_, t) => t).filter((t) => einmal[t] && talks[t].max > 0).sort((a, b) => talks[b].max - talks[a].max);
      if (!luecken || !offen.length) break;
      einmal[offen[0]] = false; mehrfachGrund[offen[0]] = 'sonst bekommen nicht alle 3 Vorträge';
    }
    rp.forEach((i) => probleme.push(`${studs[i].name}: konnte nicht auf alle Runden verteilt werden.`));

    const schueler = studs.map((s, i) => {
      const r = plan[i].map((t) => (t >= 0 ? talks[t].titel : ''));
      const treffer = plan[i].filter((t) => t >= 0 && s.w.includes(t)).length;
      return { idx: i, name: s.name, zeile: s.zeile, wuensche: s.roh, runden: r,
        wunschInRunde: plan[i].map((t) => (t >= 0 ? s.w.indexOf(t) + 1 : 0)), treffer,
        luecken: plan[i].filter((t) => t < 0).length };
    });
    const vortraege = talks.map((tk, t) => {
      const teil = [0, 1, 2].map((r) => schueler.filter((_, i) => plan[i][r] === t).map((z) => z.name).sort((a, b) => a.localeCompare(b, 'de')));
      return { ...tk, nachfrage: nachfrage[t], einmal: einmal[t], mehrfachGrund: mehrfachGrund[t],
        angeboten: einmal[t] ? [true, false, false] : [true, true, true], teilnehmer: teil };
    });
    vortraege.forEach((v) => v.teilnehmer.forEach((l, r) => {
      if (l.length > v.max) probleme.push(`${v.titel}, Runde ${r + 1}: ${l.length} statt höchstens ${v.max}.`);
    }));
    schueler.filter((z) => z.luecken).forEach((z) => probleme.push(`${z.name}: nur ${3 - z.luecken} von 3 Vorträgen (zu wenig Plätze).`));
    const stats = { n: N, treffer: [0, 1, 2, 3].map((k) => schueler.filter((z) => z.treffer === k).length) };
    return { schueler, vortraege, stats, konflikte: { probleme, hinweise } };
  }

  const api = { boAssign };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.WpuBo = api;
})(typeof window !== 'undefined' ? window : globalThis);
