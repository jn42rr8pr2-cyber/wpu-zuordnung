// BO-Tag: Vorträge in 3 Runden verteilen.
// Jede/r wählt 3 verschiedene Vorträge und besucht 3 verschiedene (einen je Runde).
// Ziele (lexikografisch): jede/r hat 3 Vorträge > möglichst viele mit ≥1 Wunsch > ≥2 Wünsche > 3 Wünsche > Rangfolge.
// Ein Vortrag läuft nur so viele Runden, wie seine Wahlen es brauchen (immer ab Runde 1):
//   Wahlen ≤ Max → nur Runde 1, Wahlen ≤ 2·Max → Runde 1 und 2, sonst alle 3 Runden.
// Reicht das nicht (zu wenig Plätze in späteren Runden, Überschneidungen), wird ein Vortrag um eine Runde erweitert.
(function (root) {
  const MCF = (typeof module !== 'undefined' && module.exports) ? require('./assign').MinCostFlow : root.WpuAssign.MinCostFlow;
  const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  const key = (s) => norm(s).toLocaleLowerCase('de');
  const RUNDEN = 3;

  // Phase 1: welche 3 Vorträge besucht jede/r? anz[t] = Anzahl Runden, in denen t läuft (1–3).
  // Pro Person höchstens 1 Vortrag, der nur in Runde 1 läuft, und höchstens 2, die nur bis Runde 2 laufen.
  function waehle(studs, talks, anz) {
    const N = studs.length, K = talks.length;
    const C = 6 * N + 1, B = C * (N + 1), A = B * (N + 1), U = A * (N + 1) * 3 + 1;
    // Knoten: S, je Schüler 5 (in, W, N, bis2, nur1), Vorträge, NONE, T
    const S = 0, base = 1, t0 = base + 5 * N, NONE = t0 + K, T = NONE + 1;
    const mcf = new MCF(T + 1);
    const alle = [];
    studs.forEach((s, i) => {
      const sin = base + 5 * i, sw = sin + 1, sn = sin + 2, bis2 = sin + 3, nur1 = sin + 4;
      mcf.addEdge(S, sin, 3, 0);
      [-A, -B, -C].forEach((r) => mcf.addEdge(sin, sw, 1, r));
      mcf.addEdge(sin, sn, 3, 0);
      mcf.addEdge(sin, NONE, 3, U);
      mcf.addEdge(sw, bis2, 2, 0);
      mcf.addEdge(bis2, nur1, 1, 0);
      const ws = new Set(s.w);
      const edges = [];
      s.w.forEach((t, rank) => {
        const von = anz[t] === 1 ? nur1 : anz[t] === 2 ? bis2 : sw;
        edges.push({ t, e: mcf.addEdge(von, t0 + t, 1, rank) });
      });
      // Auffüllen ohne Wunsch nur mit Vorträgen, die in allen Runden laufen
      talks.forEach((_, t) => { if (!ws.has(t) && anz[t] === RUNDEN) edges.push({ t, e: mcf.addEdge(sn, t0 + t, 1, 0) }); });
      alle.push(edges);
    });
    talks.forEach((tk, t) => mcf.addEdge(t0 + t, T, Math.max(0, tk.max) * anz[t], 0));
    mcf.addEdge(NONE, T, 3 * N, 0);
    mcf.run(S, T, 3 * N);
    return alle.map((edges) => edges.filter((x) => x.e.cap === 0).map((x) => x.t));
  }

  // Phase 2: Vorträge der Schüler/innen auf Runden verteilen (Runde für Runde per Flow mit Untergrenzen)
  function runden(sets, talks, anz) {
    const N = sets.length, K = talks.length;
    const rest = sets.map((s) => [...s]);
    const plan = sets.map(() => Array(RUNDEN).fill(-1));
    for (let r = 0; r < RUNDEN; r++) {
      const danach = RUNDEN - r - 1;
      const spaeter = (t) => Math.max(0, anz[t] - r - 1); // Runden nach r, in denen t noch läuft
      const load = Array(K).fill(0);
      rest.forEach((s) => s.forEach((t) => load[t]++));
      const F = (N + 1) * (K + 1) * 4, P = N + 1;
      const S = 0, s0 = 1, t0 = 1 + N, T = t0 + K;
      const mcf = new MCF(T + 1);
      const edges = rest.map((s, i) => {
        if (!s.length) return [];
        // Dringend: gibt es eine Frist d, bis zu der genauso viele Vorträge enden wie Runden übrig sind?
        let dringBis = -1;
        for (let d = r; d < RUNDEN; d++) {
          if (s.filter((t) => anz[t] - 1 <= d).length >= d - r + 1) { dringBis = d; break; }
        }
        mcf.addEdge(S, s0 + i, 1, s.length > danach ? -F : 0);
        return s.filter((t) => anz[t] > r).map((t) => ({ t, e: mcf.addEdge(s0 + i, t0 + t, 1, dringBis >= 0 && anz[t] - 1 <= dringBis ? -F : 0) }));
      });
      talks.forEach((tk, t) => {
        if (anz[t] <= r) return;
        const max = Math.max(0, tk.max);
        const lower = Math.min(max, Math.max(0, load[t] - spaeter(t) * tk.max));
        if (lower > 0) mcf.addEdge(t0 + t, T, lower, -P);
        if (max - lower > 0) mcf.addEdge(t0 + t, T, max - lower, 0);
      });
      mcf.run(S, T, N);
      edges.forEach((es, i) => {
        const hit = es.find((x) => x.e.cap === 0);
        if (hit) { plan[i][r] = hit.t; rest[i].splice(rest[i].indexOf(hit.t), 1); }
      });
    }
    return { plan };
  }

  // students: [{name, w1, w2, w3, zeile?}], offers: [{titel, referent, raum, max}]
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

    // Rundenzahl je Vortrag aus den Wahlen
    const anz = talks.map((tk, t) => (tk.max <= 0 ? RUNDEN : Math.min(RUNDEN, Math.max(1, Math.ceil(nachfrage[t] / tk.max)))));
    const grund = Array(K).fill('');
    const erweitern = (t, warum) => { if (anz[t] >= RUNDEN) return false; anz[t]++; grund[t] = warum; return true; };
    const kapRunde = (r) => talks.reduce((a, tk, t) => a + (anz[t] > r ? tk.max : 0), 0);
    // Runde 2 und 3 müssen für alle reichen
    for (const r of [1, 2]) {
      while (kapRunde(r) < N) {
        const t = talks.map((_, i) => i).filter((i) => anz[i] === r && talks[i].max > 0).sort((a, b) => talks[b].max - talks[a].max)[0];
        if (t == null) break;
        erweitern(t, `sonst zu wenig Plätze in Runde ${r + 1}`);
      }
    }
    const probleme = [];
    for (const r of [0, 1, 2]) if (kapRunde(r) < N) probleme.push(`Zu wenig Plätze: Runde ${r + 1} hat ${kapRunde(r)} Plätze für ${N} Schüler/innen.`);
    if (talks.length < 3) probleme.push('Es gibt weniger als 3 Angebote.');

    // Nachbesserung: Vortrag um eine Runde erweitern, wenn
    //  a) jemand einen Wunsch nur wegen der Rundenbegrenzung verliert, oder
    //  b) sonst nicht alle 3 verschiedene Vorträge bekommen.
    let sets, plan;
    for (let it = 0; it < 2 * K * RUNDEN + 2; it++) {
      sets = waehle(studs, talks, anz);
      let geaendert = false;
      studs.forEach((s, i) => {
        const kurz = s.w.filter((t) => anz[t] < RUNDEN);
        if (kurz.length < 2) return;
        for (const t of kurz) if (!sets[i].includes(t) && anz[t] < RUNDEN && nachfrage[t] > 0) {
          // Nur erweitern, wenn der Vortrag noch Platz hätte (sonst ist es kein Rundenproblem)
          const belegt = sets.filter((x) => x.includes(t)).length;
          if (belegt < talks[t].max * anz[t] && erweitern(t, 'Überschneidung mit anderem kurzen Vortrag')) geaendert = true;
        }
      });
      if (geaendert) continue;
      ({ plan } = runden(sets, talks, anz));
      const luecken = plan.some((p) => p.some((t) => t < 0));
      const kandidat = talks.map((_, t) => t).filter((t) => anz[t] < RUNDEN && talks[t].max > 0).sort((a, b) => anz[a] - anz[b] || talks[b].max - talks[a].max)[0];
      if (!luecken || kandidat == null) break;
      erweitern(kandidat, 'sonst bekommen nicht alle 3 Vorträge');
    }

    const schueler = studs.map((s, i) => {
      const r = plan[i].map((t) => (t >= 0 ? talks[t].titel : ''));
      const treffer = plan[i].filter((t) => t >= 0 && s.w.includes(t)).length;
      return { idx: i, name: s.name, zeile: s.zeile, wuensche: s.roh, runden: r,
        wunschInRunde: plan[i].map((t) => (t >= 0 ? s.w.indexOf(t) + 1 : 0)), treffer,
        luecken: plan[i].filter((t) => t < 0).length };
    });
    const vortraege = talks.map((tk, t) => {
      const teil = [0, 1, 2].map((r) => schueler.filter((_, i) => plan[i][r] === t).map((z) => z.name).sort((a, b) => a.localeCompare(b, 'de')));
      return { ...tk, nachfrage: nachfrage[t], rundenAnzahl: anz[t], einmal: anz[t] === 1, erweitertGrund: grund[t],
        angeboten: [0, 1, 2].map((r) => r < anz[t]), teilnehmer: teil };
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
