/* Computer players. They use the same commands as people: steer, action button, pick an upgrade. */
(function (root) {
  'use strict';
  const S = typeof module !== 'undefined' && module.exports ? require('./sim.js') : root.PetriSim;
  const { BACT, EUK, VIR, UP } = S;

  const TASTE = [
    ['metabolism', 'flagella', 'quorum', 'capsule', 'crispr', 'toxin', 'pilus', 'biofilm'],
    ['mitochondria', 'cyclin', 'pseudopods', 'chemotaxis', 'lysosomes', 'pellicle', 'meiosis', 'rnai'],
    ['hostjump', 'burst', 'replicase', 'fibers', 'capsid', 'prophage', 'anticrispr'],
  ];

  function nearest(list, x, y, ok) {
    let best = null, bd = Infinity;
    for (const o of list) {
      if (ok && !ok(o)) continue;
      const d = (o.x - x) ** 2 + (o.y - y) ** 2;
      if (d < bd) { bd = d; best = o; }
    }
    return best && { o: best, d: Math.sqrt(bd) };
  }

  function think(g, p) {
    const x = p.cx, y = p.cy;
    let tx = 0, ty = 0;
    const go = (o, w) => { const d = Math.hypot(o.x - x, o.y - y) || 1; tx += (o.x - x) / d * w; ty += (o.y - y) / d * w; };

    if (p.org === BACT) {
      const f = nearest(g.food, x, y);
      if (f) go(f.o, 1);
      const threat = nearest(g.cells, x, y, c => c.kind === EUK && c.owner !== p.idx);
      if (threat && threat.d < 190 && p.count < 14) go(threat.o, -1.6);
      if (g.actionState(p.idx).mode) g.action(p.idx);
    } else if (p.org === EUK) {
      const f = nearest(g.food, x, y), b = nearest(g.cells, x, y, c => c.kind === BACT);
      if (b && (!f || b.d < f.d * 2)) go(b.o, 1); else if (f) go(f.o, 1);
      const a = g.actionState(p.idx);
      if (a.mode === 2 || (a.mode === 1 && g.rand() < 0.5)) g.action(p.idx);
    } else {
      const h = nearest(g.cells, x, y, c => c.owner !== p.idx && g.canInfect(p.idx, c));
      if (h) go(h.o, 1);
      if (!p.up[UP[VIR].hostjump]) {
        const e = nearest(g.cells, x, y, c => c.kind === EUK && c.owner >= 0);
        if (e && e.d < 130) go(e.o, -0.9);
      }
      if (!p.count && g.actionState(p.idx).frac > 0.75) g.action(p.idx);
    }
    if (Math.hypot(x, y) > g.wetR - 120) { const d = Math.hypot(x, y); tx -= x / d * 2; ty -= y / d * 2; }
    const m = Math.hypot(tx, ty) || 1;
    g.setInput(p.idx, tx / m, ty / m);

    if (p.offer) {
      const order = TASTE[p.org].map(id => UP[p.org][id]);
      let slot = 0;
      if (g.rand() < 0.7) p.offer.forEach((u, i) => { if (order.indexOf(u) < order.indexOf(p.offer[slot])) slot = i; });
      g.pick(p.idx, slot);
    }
  }

  function step(g, dt) {
    for (const p of g.players) {
      if (!p.bot) continue;
      if (p.brain === null) p.brain = g.rand() * 0.35;
      p.brain -= dt;
      if (p.brain <= 0) { p.brain = 0.25 + g.rand() * 0.2; think(g, p); }
    }
  }
  const api = { step };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.PetriBots = api;
})(typeof self !== 'undefined' ? self : this);
