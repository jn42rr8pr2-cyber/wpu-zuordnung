// WPU-Zuordnung per Min-Cost-Flow.
// Rangfolge der Ziele (lexikografisch über die Kosten):
//   1. jede/r bekommt Erst- oder Zweitwunsch (sonst Konflikt)
//   2. jeder Kurs erreicht seine Mindestgröße (sonst Konflikt)
//   3. möglichst viele bekommen den Erstwunsch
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
  }

  // Kurse aus den Wünschen sammeln (Groß-/Kleinschreibung egal, erste Schreibweise gewinnt)
  function collectCourses(students) {
    const map = new Map();
    for (const s of students) for (const w of [s.w1, s.w2]) {
      const k = key(w); if (k && !map.has(k)) map.set(k, norm(w));
    }
    return [...map.values()].sort((a, b) => a.localeCompare(b, 'de'));
  }

  // students: [{name, w1, w2, zeile?}]
  // settings: { min, max, courses: { [kursname]: {min, max} } }
  function assign(students, settings) {
    const defMin = Number(settings.min) || 0, defMax = Number(settings.max) || 0;
    const courseNames = collectCourses(students);
    const ci = new Map(courseNames.map((c, i) => [key(c), i]));
    const courses = courseNames.map((name) => {
      const o = (settings.courses && settings.courses[name]) || {};
      const min = Number.isFinite(+o.min) && o.min !== '' && o.min != null ? +o.min : defMin;
      const max = Number.isFinite(+o.max) && o.max !== '' && o.max != null ? +o.max : defMax;
      return { name, min, max, erst: 0, zweit: 0, members: [] };
    });

    const hinweise = [];
    const studs = students.map((s, i) => {
      const a = ci.has(key(s.w1)) ? ci.get(key(s.w1)) : -1;
      let b = ci.has(key(s.w2)) ? ci.get(key(s.w2)) : -1;
      const wo = s.zeile ? ` (Zeile ${s.zeile})` : '';
      if (a < 0) hinweise.push(`${s.name}${wo}: kein Erstwunsch angegeben.`);
      if (b < 0) hinweise.push(`${s.name}${wo}: kein Zweitwunsch angegeben.`);
      if (a >= 0 && a === b) { hinweise.push(`${s.name}${wo}: Erst- und Zweitwunsch sind gleich.`); b = -1; }
      if (a >= 0) courses[a].erst++;
      if (b >= 0) courses[b].zweit++;
      return { idx: i, name: s.name, zeile: s.zeile, w1: norm(s.w1), w2: norm(s.w2), a, b };
    });
    const seen = new Map();
    for (const s of studs) { const k = key(s.name); seen.set(k, (seen.get(k) || 0) + 1); }
    for (const [k, n] of seen) if (n > 1) hinweise.push(`Name kommt ${n}× vor: ${studs.find((s) => key(s.name) === k).name}`);
    for (const c of courses) if (c.min > c.max) hinweise.push(`Kurs ${c.name}: Mindestgröße (${c.min}) ist größer als Höchstgröße (${c.max}).`);

    // Graph
    const N = studs.length, C = courses.length;
    const S = 0, st0 = 1, co0 = 1 + N, NONE = 1 + N + C, T = NONE + 1;
    const P = N + 1;               // Strafe je fehlendem Platz bis zur Mindestgröße
    const U = P * (N + 1) * (C + 1) + 1; // Strafe je Schüler/in ohne Platz
    const mcf = new MinCostFlow(T + 1);
    const edges = studs.map((s, i) => {
      mcf.addEdge(S, st0 + i, 1, 0);
      return {
        e1: s.a >= 0 ? mcf.addEdge(st0 + i, co0 + s.a, 1, 0) : null,
        e2: s.b >= 0 ? mcf.addEdge(st0 + i, co0 + s.b, 1, 1) : null,
        none: mcf.addEdge(st0 + i, NONE, 1, U)
      };
    });
    courses.forEach((c, j) => {
      const max = Math.max(0, c.max), min = Math.max(0, Math.min(c.min, max));
      if (min > 0) mcf.addEdge(co0 + j, T, min, -P);
      if (max - min > 0) mcf.addEdge(co0 + j, T, max - min, 0);
    });
    mcf.addEdge(NONE, T, N, 0);
    mcf.run(S, T, N);

    // Ergebnis
    const zuordnung = studs.map((s, i) => {
      const e = edges[i];
      let kurs = null, wunsch = 0;
      if (e.e1 && e.e1.cap === 0) { kurs = s.a; wunsch = 1; }
      else if (e.e2 && e.e2.cap === 0) { kurs = s.b; wunsch = 2; }
      if (kurs != null) courses[kurs].members.push(s.name);
      return { name: s.name, zeile: s.zeile, erstwunsch: s.w1, zweitwunsch: s.w2,
        kurs: kurs != null ? courses[kurs].name : '', wunsch };
    });
    courses.forEach((c) => c.members.sort((x, y) => x.localeCompare(y, 'de')));

    const ohnePlatz = zuordnung.filter((z) => !z.wunsch).map((z) => {
      const grund = !z.erstwunsch && !z.zweitwunsch ? 'keine Wünsche angegeben'
        : 'Erst- und Zweitwunsch sind voll belegt';
      return { ...z, grund };
    });
    const unterMin = courses.filter((c) => c.members.length < c.min).map((c) => ({
      kurs: c.name, anzahl: c.members.length, min: c.min,
      grund: c.erst + c.zweit < c.min ? `nur ${c.erst + c.zweit} Wahlen insgesamt` : 'zu wenige ohne andere Kurse zu gefährden'
    }));
    const stats = {
      schueler: N,
      erst: zuordnung.filter((z) => z.wunsch === 1).length,
      zweit: zuordnung.filter((z) => z.wunsch === 2).length,
      ohne: ohnePlatz.length
    };
    return {
      zuordnung,
      kurse: courses.map(({ name, min, max, erst, zweit, members }) => ({
        name, min, max, erst, zweit, anzahl: members.length, mitglieder: members,
        status: members.length < min ? 'unter Mindestgröße' : members.length >= max ? 'voll' : 'ok'
      })),
      konflikte: { ohnePlatz, unterMin, hinweise },
      stats
    };
  }

  const api = { assign, collectCourses };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.WpuAssign = api;
})(typeof window !== 'undefined' ? window : globalThis);
