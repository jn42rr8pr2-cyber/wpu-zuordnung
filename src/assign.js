// WPU-Zuordnung per Min-Cost-Flow.
// Rangfolge der Ziele (lexikografisch über die Kosten):
//   1. jede/r bekommt einen ihrer Wünsche (sonst Konflikt)
//   2. jeder Kurs erreicht seine Mindestgröße (sonst Konflikt)
//   3. möglichst wenige bekommen den Drittwunsch (nur als Ausweg)
//   4. möglichst viele bekommen den Erstwunsch
// Höchstgrößen werden nie überschritten.
(function (root) {
  const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  const key = (s) => norm(s).toLocaleLowerCase('de');

  class MinCostFlow {
    constructor(n) { this.n = n; this.g = Array.from({ length: n }, () => []); }
    addEdge(u, v, cap, cost) {
      const a = { to: v, cap, cost, rev: this.g[v].length };
      const b = { to: u, cap: 0, cost: -cost, rev: this.g[u].length };
      this.g[u].push(a); this.g[v].push(b);
      return a;
    }
    // Successive Shortest Path mit SPFA (verträgt negative Kosten ohne negative Kreise)
    run(s, t, maxFlow) {
      let flow = 0, cost = 0;
      while (flow < maxFlow) {
        const dist = new Array(this.n).fill(Infinity), inQ = new Array(this.n).fill(false);
        const prevNode = new Array(this.n).fill(-1), prevEdge = new Array(this.n).fill(-1);
        dist[s] = 0; const q = [s]; inQ[s] = true;
        while (q.length) {
          const u = q.shift(); inQ[u] = false;
          this.g[u].forEach((e, i) => {
            if (e.cap > 0 && dist[u] + e.cost < dist[e.to]) {
              dist[e.to] = dist[u] + e.cost; prevNode[e.to] = u; prevEdge[e.to] = i;
              if (!inQ[e.to]) { q.push(e.to); inQ[e.to] = true; }
            }
          });
        }
        if (dist[t] === Infinity) break;
        let f = maxFlow - flow;
        for (let v = t; v !== s; v = prevNode[v]) f = Math.min(f, this.g[prevNode[v]][prevEdge[v]].cap);
        for (let v = t; v !== s; v = prevNode[v]) {
          const e = this.g[prevNode[v]][prevEdge[v]];
          e.cap -= f; this.g[v][e.rev].cap += f;
        }
        flow += f; cost += f * dist[t];
      }
      return { flow, cost };
    }

    // Gleiches Optimum wie run(), aber viel schneller bei großen Netzen (BO-Tag): Statt je Weg neu zu suchen,
    // werden alle kürzesten Wege gleicher Länge auf einmal gefüllt (Primal-Dual mit Potentialen).
    // Bei Gleichstand kann eine andere, gleich gute Lösung herauskommen als bei run().
    runSchnell(s, t, maxFlow) {
      const { n, g } = this;
      const pot = this.startPotentiale(s);
      let flow = 0, cost = 0;
      while (flow < maxFlow) {
        // Dijkstra auf den reduzierten Kosten (alle ≥ 0)
        const dist = new Array(n).fill(Infinity), fertig = new Array(n).fill(false);
        const heap = new Heap(); dist[s] = 0; heap.push(0, s);
        while (heap.size) {
          const u = heap.pop();
          if (fertig[u]) continue;
          fertig[u] = true;
          for (const e of g[u]) {
            if (e.cap <= 0 || fertig[e.to]) continue;
            const d = dist[u] + e.cost + pot[u] - pot[e.to];
            if (d < dist[e.to]) { dist[e.to] = d; heap.push(d, e.to); }
          }
        }
        if (dist[t] === Infinity) break;
        for (let v = 0; v < n; v++) pot[v] += Math.min(dist[v], dist[t]);
        const laenge = pot[t] - pot[s];
        // Alle Wege dieser Länge füllen (Dinic auf den Kanten mit reduzierten Kosten 0)
        while (flow < maxFlow) {
          const stufe = new Array(n).fill(-1); stufe[s] = 0;
          const q = [s];
          for (let k = 0; k < q.length; k++) for (const e of g[q[k]]) {
            if (e.cap > 0 && stufe[e.to] < 0 && e.cost + pot[q[k]] - pot[e.to] === 0) { stufe[e.to] = stufe[q[k]] + 1; q.push(e.to); }
          }
          if (stufe[t] < 0) break;
          const naechste = new Array(n).fill(0);
          const schieben = (u, menge) => {
            if (u === t) return menge;
            let geschafft = 0;
            for (; naechste[u] < g[u].length; naechste[u]++) {
              const e = g[u][naechste[u]];
              if (e.cap <= 0 || stufe[e.to] !== stufe[u] + 1 || e.cost + pot[u] - pot[e.to] !== 0) continue;
              const f = schieben(e.to, Math.min(menge - geschafft, e.cap));
              e.cap -= f; g[e.to][e.rev].cap += f; geschafft += f;
              if (geschafft === menge) break;
            }
            return geschafft;
          };
          const f = schieben(s, maxFlow - flow);
          flow += f; cost += f * laenge;
        }
      }
      return { flow, cost };
    }

    // Kürzeste Wege ab s bei teils negativen Kosten (Bellman-Ford mit Warteschlange).
    // Nicht erreichbare Knoten bleiben es auch später und bekommen 0.
    startPotentiale(s) {
      const pot = new Array(this.n).fill(Infinity), inQ = new Array(this.n).fill(false);
      pot[s] = 0; const q = [s];
      for (let k = 0; k < q.length; k++) {
        const u = q[k]; inQ[u] = false;
        for (const e of this.g[u]) if (e.cap > 0 && pot[u] + e.cost < pot[e.to]) {
          pot[e.to] = pot[u] + e.cost;
          if (!inQ[e.to]) { inQ[e.to] = true; q.push(e.to); }
        }
      }
      return pot.map((p) => (p === Infinity ? 0 : p));
    }
  }

  // Minimaler Binärheap für Dijkstra
  class Heap {
    constructor() { this.a = []; }
    get size() { return this.a.length; }
    push(d, v) {
      const a = this.a; let i = a.length; a.push([d, v]);
      while (i > 0) { const p = (i - 1) >> 1; if (a[p][0] <= a[i][0]) break; [a[p], a[i]] = [a[i], a[p]]; i = p; }
    }
    pop() {
      const a = this.a, oben = a[0][1], letzte = a.pop();
      if (a.length) {
        a[0] = letzte;
        for (let i = 0; ;) {
          let k = 2 * i + 1; if (k >= a.length) break;
          if (k + 1 < a.length && a[k + 1][0] < a[k][0]) k++;
          if (a[i][0] <= a[k][0]) break;
          [a[i], a[k]] = [a[k], a[i]]; i = k;
        }
      }
      return oben;
    }
  }

  // Kurse aus den Wünschen sammeln (Groß-/Kleinschreibung egal, erste Schreibweise gewinnt)
  function collectCourses(students) {
    const map = new Map();
    for (const s of students) for (const w of [s.w1, s.w2, s.w3]) {
      const k = key(w); if (k && !map.has(k)) map.set(k, norm(w));
    }
    return [...map.values()].sort((a, b) => a.localeCompare(b, 'de'));
  }

  // students: [{name, w1, w2, zeile?}]
  // settings: { min, max, courses: { [kursname]: {min, max} }, fixed: { [schülerIndex]: kursname | '' } }
  // fixed = manuelle Zuordnung: wird nicht optimiert, belegt aber Plätze ('' = bewusst ohne Platz).
  function assign(students, settings) {
    const defMin = Number(settings.min) || 0, defMax = Number(settings.max) || 0;
    // settings.kursliste: Kurse, die immer angezeigt werden (z. B. Latein/Französisch), auch ohne Wahl
    const courseNames = collectCourses(students);
    for (const k of settings.kursliste || []) if (!courseNames.some((c) => key(c) === key(k))) courseNames.push(norm(k));
    const ci = new Map(courseNames.map((c, i) => [key(c), i]));
    const courses = courseNames.map((name) => {
      const o = (settings.courses && settings.courses[name]) || {};
      const min = Number.isFinite(+o.min) && o.min !== '' && o.min != null ? +o.min : defMin;
      const max = Number.isFinite(+o.max) && o.max !== '' && o.max != null ? +o.max : defMax;
      return { name, min, max, erst: 0, zweit: 0, dritt: 0, members: [] };
    });

    const hinweise = [];
    const mitDritt = students.some((s) => norm(s.w3));
    const studs = students.map((s, i) => {
      const a = ci.has(key(s.w1)) ? ci.get(key(s.w1)) : -1;
      let b = ci.has(key(s.w2)) ? ci.get(key(s.w2)) : -1;
      let c = ci.has(key(s.w3)) ? ci.get(key(s.w3)) : -1;
      const wo = s.zeile ? ` (Zeile ${s.zeile})` : '';
      if (a < 0) hinweise.push(`${s.name}${wo}: kein Erstwunsch angegeben.`);
      if (b < 0) hinweise.push(`${s.name}${wo}: kein Zweitwunsch angegeben.`);
      if (a >= 0 && a === b) { hinweise.push(`${s.name}${wo}: Erst- und Zweitwunsch sind gleich.`); b = -1; }
      if (c >= 0 && (c === a || c === b)) { hinweise.push(`${s.name}${wo}: Drittwunsch wiederholt einen anderen Wunsch.`); c = -1; }
      if (c < 0 && mitDritt && !norm(s.w3)) hinweise.push(`${s.name}${wo}: kein Drittwunsch angegeben.`);
      if (a >= 0) courses[a].erst++;
      if (b >= 0) courses[b].zweit++;
      if (c >= 0) courses[c].dritt++;
      return { idx: i, name: s.name, zeile: s.zeile, w1: norm(s.w1), w2: norm(s.w2), w3: norm(s.w3), a, b, c };
    });
    const seen = new Map();
    for (const s of studs) { const k = key(s.name); seen.set(k, (seen.get(k) || 0) + 1); }
    for (const [k, n] of seen) if (n > 1) hinweise.push(`Name kommt ${n}× vor: ${studs.find((s) => key(s.name) === k).name}`);
    for (const c of courses) if (c.min > c.max) hinweise.push(`Kurs ${c.name}: Mindestgröße (${c.min}) ist größer als Höchstgröße (${c.max}).`);

    // Manuell festgelegte Zuordnungen
    const fixed = settings.fixed || {};
    const pinned = new Map(); // idx -> Kursindex oder -1
    for (const [i, kurs] of Object.entries(fixed)) {
      const idx = +i; if (!studs[idx]) continue;
      const k = key(kurs);
      if (!k) pinned.set(idx, -1);
      else if (ci.has(k)) pinned.set(idx, ci.get(k));
    }
    const pinnedCount = courses.map(() => 0);
    for (const c of pinned.values()) if (c >= 0) pinnedCount[c]++;

    // Graph
    const N = studs.length, C = courses.length;
    const S = 0, st0 = 1, co0 = 1 + N, NONE = 1 + N + C, T = NONE + 1;
    const D = N + 1;               // Kosten Drittwunsch (wiegt mehr als alle Zweitwünsche zusammen)
    const P = N * D + N + 1;       // Strafe je fehlendem Platz bis zur Mindestgröße
    const U = P * (N + 1) * (C + 1) + 1; // Strafe je Schüler/in ohne Platz
    const mcf = new MinCostFlow(T + 1);
    const edges = studs.map((s, i) => {
      if (pinned.has(i)) return {};
      mcf.addEdge(S, st0 + i, 1, 0);
      return {
        e1: s.a >= 0 ? mcf.addEdge(st0 + i, co0 + s.a, 1, 0) : null,
        e2: s.b >= 0 ? mcf.addEdge(st0 + i, co0 + s.b, 1, 1) : null,
        e3: s.c >= 0 ? mcf.addEdge(st0 + i, co0 + s.c, 1, D) : null,
        none: mcf.addEdge(st0 + i, NONE, 1, U)
      };
    });
    courses.forEach((c, j) => {
      const max = Math.max(0, c.max - pinnedCount[j]), min = Math.max(0, Math.min(c.min - pinnedCount[j], max));
      if (min > 0) mcf.addEdge(co0 + j, T, min, -P);
      if (max - min > 0) mcf.addEdge(co0 + j, T, max - min, 0);
    });
    mcf.addEdge(NONE, T, N, 0);
    mcf.run(S, T, N - pinned.size);

    // Ergebnis
    const zuordnung = studs.map((s, i) => {
      const e = edges[i];
      let kurs = null, wunsch = 0;
      const manuell = pinned.has(i);
      if (manuell) {
        const c = pinned.get(i);
        if (c >= 0) { kurs = c; wunsch = c === s.a ? 1 : c === s.b ? 2 : c === s.c ? 3 : 4; }
      } else if (e.e1 && e.e1.cap === 0) { kurs = s.a; wunsch = 1; }
      else if (e.e2 && e.e2.cap === 0) { kurs = s.b; wunsch = 2; }
      else if (e.e3 && e.e3.cap === 0) { kurs = s.c; wunsch = 3; }
      if (kurs != null) courses[kurs].members.push(s.name);
      // wunsch: 1/2/3 = Erst-/Zweit-/Drittwunsch, 4 = manuell in anderen Kurs, 0 = ohne Platz
      return { idx: i, name: s.name, zeile: s.zeile, erstwunsch: s.w1, zweitwunsch: s.w2, drittwunsch: s.w3,
        kurs: kurs != null ? courses[kurs].name : '', wunsch, manuell };
    });
    courses.forEach((c) => c.members.sort((x, y) => x.localeCompare(y, 'de')));

    const ohnePlatz = zuordnung.filter((z) => !z.wunsch).map((z) => {
      const grund = z.manuell ? 'manuell ohne Platz' : !z.erstwunsch && !z.zweitwunsch && !z.drittwunsch ? 'keine Wünsche angegeben'
        : 'alle Wünsche sind voll belegt';
      return { ...z, grund };
    });
    const ueberMax = courses.filter((c) => c.members.length > c.max).map((c) => ({
      kurs: c.name, anzahl: c.members.length, max: c.max, grund: 'durch manuelle Zuordnung'
    }));
    const unterMin = courses.filter((c) => c.members.length < c.min).map((c) => ({
      kurs: c.name, anzahl: c.members.length, min: c.min,
      grund: c.erst + c.zweit + c.dritt < c.min ? `nur ${c.erst + c.zweit + c.dritt} Wahlen insgesamt` : 'zu wenige ohne andere Kurse zu gefährden'
    }));
    const stats = {
      schueler: N,
      erst: zuordnung.filter((z) => z.wunsch === 1).length,
      zweit: zuordnung.filter((z) => z.wunsch === 2).length,
      dritt: zuordnung.filter((z) => z.wunsch === 3).length,
      andere: zuordnung.filter((z) => z.wunsch === 4).length,
      mitDritt,
      manuell: pinned.size,
      ohne: ohnePlatz.length
    };
    return {
      zuordnung,
      kurse: courses.map(({ name, min, max, erst, zweit, dritt, members }) => ({
        name, min, max, erst, zweit, dritt, anzahl: members.length, mitglieder: members,
        status: members.length < min ? 'unter Mindestgröße' : members.length > max ? 'über Höchstgröße' : members.length === max ? 'voll' : 'ok'
      })),
      konflikte: { ohnePlatz, unterMin, ueberMax, hinweise },
      losgruppen: losgruppen(zuordnung),
      stats
    };
  }

  // Gruppen mit gleicher Erst-, Zweit- und Drittwahl, in denen nicht alle den Erstwunsch bekommen
  // (dort entscheidet sonst der Zufall der Reihenfolge -> extern losen).
  function losgruppen(zuordnung) {
    const map = new Map();
    for (const z of zuordnung) {
      if (!z.erstwunsch) continue;
      const k = key(z.erstwunsch) + '|' + key(z.zweitwunsch) + '|' + key(z.drittwunsch);
      if (!map.has(k)) map.set(k, { erstwunsch: z.erstwunsch, zweitwunsch: z.zweitwunsch, drittwunsch: z.drittwunsch, schueler: [] });
      map.get(k).schueler.push(z);
    }
    return [...map.values()].map((g) => ({
      ...g,
      erst: g.schueler.filter((z) => z.wunsch === 1).length,
      zweit: g.schueler.filter((z) => z.wunsch === 2).length,
      dritt: g.schueler.filter((z) => z.wunsch === 3).length,
      ohne: g.schueler.filter((z) => z.wunsch === 0 || z.wunsch === 4).length
    })).filter((g) => g.erst < g.schueler.length)
      .sort((a, b) => b.ohne - a.ohne || (b.schueler.length - b.erst) - (a.schueler.length - a.erst));
  }

  const api = { assign, collectCourses, losgruppen, MinCostFlow };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.WpuAssign = api;
})(typeof window !== 'undefined' ? window : globalThis);
