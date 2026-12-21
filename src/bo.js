// BO-Tag: Vorträge in 3 Runden verteilen.
// Jede/r wählt 3 verschiedene Vorträge und besucht 3 verschiedene (einen je Runde).
// Ziele (lexikografisch): jede/r hat 3 Vorträge > möglichst viele mit ≥1 Wunsch > ≥2 Wünsche > 3 Wünsche > Rangfolge.
// Ein Vortrag läuft nur so viele Runden, wie seine Wahlen es brauchen:
//   Wahlen ≤ Max → 1 Runde, Wahlen ≤ 2·Max → 2 Runden, sonst alle 3 Runden.
// Welche Runde(n) das sind, wählt das Programm (Plätze je Runde ausgleichen, Überschneidungen vermeiden).
// Reicht das nicht, wird ein Vortrag um eine Runde erweitert (mit Begründung).
(function (root) {
  const MCF = (typeof module !== 'undefined' && module.exports) ? require('./assign').MinCostFlow : root.WpuAssign.MinCostFlow;
  const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  const key = (s) => norm(s).toLocaleLowerCase('de');
  const RUNDEN = 3;
  const ALLE = [0, 1, 2];

  // Passen die Vorträge (Liste von Rundenmengen) einer Person auf verschiedene Runden?
  // frei = Runden, die noch zur Verfügung stehen.
  function passt(mengen, frei) {
    if (!mengen.length) return true;
    const [m, ...rest] = mengen;
    return m.some((r) => frei.includes(r) && passt(rest, frei.filter((x) => x !== r)));
  }

  // Phase 1: welche 3 Vorträge besucht jede/r? rs[t] = Runden, in denen t läuft.
  // Pro Person höchstens 1 Vortrag je Einzelrunde (Vorträge, die nur in Runde r laufen).
  function waehle(studs, talks, rs) {
    const N = studs.length, K = talks.length;
    const C = 6 * N + 1, B = C * (N + 1), A = B * (N + 1), U = A * (N + 1) * 3 + 1;
    const PRO = 9; // in, W, N, hub0-2 (Wunsch), hubN0-2 (Auffüllen)
    const S = 0, base = 1, t0 = base + PRO * N, NONE = t0 + K, T = NONE + 1;
    const mcf = new MCF(T + 1);
    const alle = [];
    studs.forEach((s, i) => {
      const sin = base + PRO * i, sw = sin + 1, sn = sin + 2, hub = (r) => sin + 3 + r, hubN = (r) => sin + 6 + r;
      mcf.addEdge(S, sin, 3, 0);
      [-A, -B, -C].forEach((r) => mcf.addEdge(sin, sw, 1, r));
      mcf.addEdge(sin, sn, 3, 0);
      mcf.addEdge(sin, NONE, 3, U);
      ALLE.forEach((r) => { mcf.addEdge(sw, hub(r), 1, 0); mcf.addEdge(sn, hubN(r), 1, 0); });
      const ws = new Set(s.w);
      const edges = [];
      s.w.forEach((t, rank) => {
        const von = rs[t].length === 1 ? hub(rs[t][0]) : sw;
        edges.push({ t, e: mcf.addEdge(von, t0 + t, 1, rank) });
      });
      // Auffüllen ohne Wunsch (kurze Vorträge nur nachrangig; ob es zeitlich passt, prüft die Nachbesserung)
      talks.forEach((_, t) => {
        if (ws.has(t)) return;
        const von = rs[t].length === 1 ? hubN(rs[t][0]) : sn;
        edges.push({ t, e: mcf.addEdge(von, t0 + t, 1, rs[t].length === RUNDEN ? 0 : 1) });
      });
      alle.push(edges);
    });
    talks.forEach((tk, t) => mcf.addEdge(t0 + t, T, Math.max(0, tk.max) * rs[t].length, 0));
    mcf.addEdge(NONE, T, 3 * N, 0);
    mcf.runSchnell(S, T, 3 * N);
    return alle.map((edges) => edges.filter((x) => x.e.cap === 0).map((x) => x.t));
  }

  // Phase 2: Vorträge der Schüler/innen auf Runden verteilen (Runde für Runde per Flow mit Untergrenzen)
  function runden(sets, talks, rs) {
    const N = sets.length, K = talks.length;
    const rest = sets.map((s) => [...s]);
    const plan = sets.map(() => Array(RUNDEN).fill(-1));
    for (let r = 0; r < RUNDEN; r++) {
      const spaeter = ALLE.filter((x) => x > r);
      const load = Array(K).fill(0);
      rest.forEach((s) => s.forEach((t) => load[t]++));
      const F = (N + 1) * (K + 1) * 4, P = N + 1;
      const S = 0, s0 = 1, t0 = 1 + N, T = t0 + K;
      const mcf = new MCF(T + 1);
      const edges = rest.map((s, i) => {
        if (!s.length) return [];
        // Erlaubt jetzt: Vortrag läuft in Runde r und der Rest passt danach noch
        const erlaubt = s.filter((t) => rs[t].includes(r) && passt(s.filter((x) => x !== t).map((x) => rs[x]), spaeter));
        const restPasst = passt(s.map((x) => rs[x]), spaeter);
        mcf.addEdge(S, s0 + i, 1, restPasst ? 0 : -F);
        // Leicht bevorzugen: Vorträge mit wenigen verbleibenden Runden zuerst
        return erlaubt.map((t) => ({ t, e: mcf.addEdge(s0 + i, t0 + t, 1, rs[t].filter((x) => x > r).length) }));
      });
      talks.forEach((tk, t) => {
        if (!rs[t].includes(r)) return;
        const max = Math.max(0, tk.max);
        const lower = Math.min(max, Math.max(0, load[t] - rs[t].filter((x) => x > r).length * tk.max));
        if (lower > 0) mcf.addEdge(t0 + t, T, lower, -P);
        if (max - lower > 0) mcf.addEdge(t0 + t, T, max - lower, 0);
      });
      mcf.runSchnell(S, T, N);
      edges.forEach((es, i) => {
        const hit = es.find((x) => x.e.cap === 0);
        if (hit) { plan[i][r] = hit.t; rest[i].splice(rest[i].indexOf(hit.t), 1); }
      });
    }
    return { plan };
  }

  // Rundenmengen für kurze Vorträge wählen: Plätze je Runde ausgleichen, gemeinsame Wahlen nicht in dieselbe Einzelrunde.
  function rundenWaehlen(talks, anz, studs, N) {
    const rs = talks.map((_, t) => (anz[t] === RUNDEN ? [...ALLE] : null));
    const kap = [0, 0, 0];
    rs.forEach((m, t) => m && m.forEach((r) => (kap[r] += talks[t].max)));
    const zusammen = talks.map(() => new Map()); // t -> (u -> Anzahl gemeinsamer Wahlen)
    studs.forEach((s) => s.w.forEach((a) => s.w.forEach((b) => { if (a !== b) zusammen[a].set(b, (zusammen[a].get(b) || 0) + 1); })));
    const kurz = talks.map((_, t) => t).filter((t) => !rs[t]).sort((a, b) => anz[a] - anz[b] || talks[b].max - talks[a].max);
    const kandidaten = { 1: [[0], [1], [2]], 2: [[0, 1], [1, 2], [0, 2]] };
    for (const t of kurz) {
      let best = null, bestScore = Infinity;
      for (const m of kandidaten[anz[t]]) {
        // Konflikt: gemeinsame Wahl mit einem anderen kurzen Vortrag, der dieselbe Einzelrunde belegt
        let konflikt = 0;
        for (const [u, n] of zusammen[t]) if (rs[u] && rs[u].length < RUNDEN && m.length === 1 && rs[u].length === 1 && rs[u][0] === m[0]) konflikt += n;
        const neu = kap.map((k, r) => k + (m.includes(r) ? talks[t].max : 0));
        const fehlt = neu.reduce((a, k) => a + Math.max(0, N - k), 0);
        const score = konflikt * 1e6 + fehlt * 1e3 - Math.min(...neu) + m[0] * 0.01;
        if (score < bestScore) { bestScore = score; best = m; }
      }
      rs[t] = best;
      best.forEach((r) => (kap[r] += talks[t].max));
    }
    return rs;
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

    // Rundenzahl je Vortrag aus den Wahlen, dann passende Runden wählen
    const anz = talks.map((tk, t) => (tk.max <= 0 ? RUNDEN : Math.min(RUNDEN, Math.max(1, Math.ceil(nachfrage[t] / tk.max)))));
    const rs = rundenWaehlen(talks, anz, studs, N);
    const grund = Array(K).fill('');
    const kapRunde = (r) => talks.reduce((a, tk, t) => a + (rs[t].includes(r) ? tk.max : 0), 0);
    // Um eine Runde erweitern: die Runde mit den wenigsten Plätzen (oder die angegebene)
    const erweitern = (t, warum, runde) => {
      if (rs[t].length >= RUNDEN) return false;
      const frei = ALLE.filter((r) => !rs[t].includes(r));
      const r = runde != null && frei.includes(runde) ? runde : frei.sort((a, b) => kapRunde(a) - kapRunde(b) || a - b)[0];
      rs[t] = [...rs[t], r].sort(); grund[t] = warum; return true;
    };
    // Jede Runde muss für alle reichen
    for (const r of ALLE) {
      while (kapRunde(r) < N) {
        const t = talks.map((_, i) => i).filter((i) => !rs[i].includes(r) && talks[i].max > 0).sort((a, b) => talks[b].max - talks[a].max)[0];
        if (t == null) break;
        erweitern(t, `sonst zu wenig Plätze in Runde ${r + 1}`, r);
      }
    }
    const probleme = [];
    for (const r of ALLE) if (kapRunde(r) < N) probleme.push(`Zu wenig Plätze: Runde ${r + 1} hat ${kapRunde(r)} Plätze für ${N} Schüler/innen.`);
    if (talks.length < 3) probleme.push('Es gibt weniger als 3 Angebote.');

    // Nachbesserung: Vortrag um eine Runde erweitern, wenn
    //  a) jemand einen Wunsch nur wegen der Rundenbegrenzung verliert,
    //  b) die Vorträge einer Person nicht auf verschiedene Runden passen, oder
    //  c) sonst nicht alle 3 verschiedene Vorträge bekommen.
    let sets, plan;
    for (let it = 0; it < 2 * K * RUNDEN + 2; it++) {
      sets = waehle(studs, talks, rs);
      let geaendert = false;
      studs.forEach((s, i) => {
        if (!passt(sets[i].map((t) => rs[t]), ALLE)) {
          const t = [...sets[i]].sort((a, b) => rs[a].length - rs[b].length)[0];
          if (erweitern(t, 'Überschneidung mit anderem kurzen Vortrag')) geaendert = true;
          return;
        }
        const kurz = s.w.filter((t) => rs[t].length === 1);
        if (kurz.length < 2) return;
        for (const t of kurz) if (!sets[i].includes(t) && rs[t].length < RUNDEN) {
          const belegt = sets.filter((x) => x.includes(t)).length;
          if (belegt < talks[t].max * rs[t].length && erweitern(t, 'Überschneidung mit anderem kurzen Vortrag')) geaendert = true;
        }
      });
      if (geaendert) continue;
      ({ plan } = runden(sets, talks, rs));
      const luecken = plan.some((p) => p.some((t) => t < 0));
      const kandidat = talks.map((_, t) => t).filter((t) => rs[t].length < RUNDEN && talks[t].max > 0).sort((a, b) => rs[a].length - rs[b].length || talks[b].max - talks[a].max)[0];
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
      const teil = ALLE.map((r) => schueler.filter((_, i) => plan[i][r] === t).map((z) => z.name).sort((a, b) => a.localeCompare(b, 'de')));
      return { ...tk, nachfrage: nachfrage[t], rundenAnzahl: rs[t].length, runden: rs[t].map((r) => r + 1),
        erweitertGrund: grund[t], angeboten: ALLE.map((r) => rs[t].includes(r)), teilnehmer: teil };
    });
    vortraege.forEach((v) => v.teilnehmer.forEach((l, r) => {
      if (l.length > v.max) probleme.push(`${v.titel}, Runde ${r + 1}: ${l.length} statt höchstens ${v.max}.`);
    }));
    schueler.filter((z) => z.luecken).forEach((z) => probleme.push(`${z.name}: nur ${3 - z.luecken} von 3 Vorträgen (zu wenig Plätze).`));
    const stats = { n: N, treffer: [0, 1, 2, 3].map((k) => schueler.filter((z) => z.treffer === k).length) };
    return { schueler, vortraege, stats, konflikte: { probleme, hinweise } };
  }

  // Runden als Text: [1] → „Runde 1“, [1,2] → „Runde 1 und 2“, [1,3] → „Runde 1 und 3“, [1,2,3] → „alle Runden“
  const rundenText = (rr) => (rr.length === 3 ? 'alle Runden' : rr.length === 1 ? `Runde ${rr[0]}` : `Runde ${rr[0]} und ${rr[1]}`);

  // Manuelle Änderungen auf ein Ergebnis anwenden.
  // manuell = { [idx]: { [runde0]: 'Titel' oder '' } }. Gibt ein neues Ergebnis zurück.
  function boManuell(res, manuell) {
    const key = (x) => String(x || '').trim().replace(/\s+/g, ' ').toLowerCase();
    const titelVon = new Map(res.vortraege.map((v) => [key(v.titel), v.titel]));
    const schueler = res.schueler.map((z) => {
      const m = manuell[z.idx];
      if (!m) return z;
      const runden = z.runden.map((t, r) => (r in m ? (titelVon.get(key(m[r])) || '') : t));
      const wk = z.wuensche.map(key);
      const wunschInRunde = runden.map((t) => (t ? wk.indexOf(key(t)) + 1 : 0));
      const treffer = new Set(runden.filter((t, r) => t && wunschInRunde[r]).map(key)).size;
      return { ...z, runden, wunschInRunde, treffer, luecken: runden.filter((t) => !t).length,
        manuell: [0, 1, 2].filter((r) => r in m) };
    });
    const probleme = res.konflikte.probleme.filter((x) => !/ statt höchstens | von 3 Vorträgen /.test(x));
    const vortraege = res.vortraege.map((v) => {
      const teilnehmer = ALLE.map((r) => schueler.filter((z) => key(z.runden[r]) === key(v.titel)).map((z) => z.name).sort((a, b) => a.localeCompare(b, 'de')));
      const angeboten = ALLE.map((r) => v.angeboten[r] || teilnehmer[r].length > 0);
      const runden = ALLE.filter((r) => angeboten[r]).map((r) => r + 1);
      return { ...v, teilnehmer, angeboten, runden, rundenAnzahl: runden.length };
    });
    vortraege.forEach((v) => v.teilnehmer.forEach((l, r) => {
      if (l.length > v.max) probleme.push(`${v.titel}, Runde ${r + 1}: ${l.length} statt höchstens ${v.max}.`);
    }));
    schueler.forEach((z) => {
      if (z.luecken) probleme.push(`${z.name}: nur ${3 - z.luecken} von 3 Vorträgen${z.manuell ? ' (manuell)' : ' (zu wenig Plätze)'}.`);
      const doppelt = z.runden.filter((t, i) => t && z.runden.findIndex((u) => key(u) === key(t)) !== i);
      if (z.manuell && doppelt.length) probleme.push(`${z.name}: ${doppelt[0]} doppelt (manuell).`);
    });
    const stats = { n: schueler.length, treffer: [0, 1, 2, 3].map((k) => schueler.filter((z) => z.treffer === k).length) };
    return { ...res, schueler, vortraege, stats, konflikte: { ...res.konflikte, probleme } };
  }

  const api = { boAssign, boManuell, rundenText };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.WpuBo = api;
})(typeof window !== 'undefined' ? window : globalThis);
