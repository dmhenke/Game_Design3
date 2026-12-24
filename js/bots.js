/* Computer players. They use the same commands as people: steer, action button, pick an upgrade. */
(function (root) {
  'use strict';
  const S = typeof module !== 'undefined' && module.exports ? require('./sim.js') : root.PetriSim;
  const { BACT, EUK, VIR, UP } = S;

  const TASTE = [
    ['metabolism', 'flagella', 'quorum', 'capsule', 'toxin', 'pilus', 'biofilm', 'crispr'],
    ['mitochondria', 'cyclin', 'pseudopods', 'chemotaxis', 'lysosomes', 'pellicle', 'meiosis', 'rnai'],
    ['burst', 'hostjump', 'replicase', 'fibers', 'capsid', 'prophage', 'anticrispr'],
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
      if (g.actionState(p.idx).frac > 0.8 && g.rand() < 0.5) g.action(p.idx);
    }
    const m0 = p.mission, race = m0 && S.MISSIONS[m0.type] === 'race';
    if (m0 && S.MISSIONS[m0.type] === 'mob') { const t = nearest(g.cells, x, y, c => c.mob === p.idx); if (t) go(t.o, 1.2); }
    if (race && p.count > 2) go(m0, 2.5);
    for (const f of g.features) {
      const d = Math.hypot(f.x - x, f.y - y);
      if (f.type === S.FEATURE.ACID ? !race && d < f.r + 60 : f.type !== S.FEATURE.SUGAR && d < f.r + 70) {
        go(f, -1.3);
        const side = p.idx % 2 ? 1 : -1; tx += (f.y - y) / d * side; ty -= (f.x - x) / d * side;   // slide around it
      }
    }
    const coin = nearest(g.nts, x, y);
    if (coin && coin.d < 160) go(coin.o, 0.8);
    if (Math.hypot(x, y) > g.wetR - 120) { const d = Math.hypot(x, y); tx -= x / d * 2; ty -= y / d * 2; }
    const m = Math.hypot(tx, ty) || 1;
    g.setInput(p.idx, tx / m, ty / m);

    // Buy in order of taste, now and then on a whim.
    const order = TASTE[p.org].map(id => UP[p.org][id]);
    const want = g.rand() < 0.02 ? order[Math.floor(g.rand() * order.length)] : order.find(u => p.up[u] === Math.min(...order.slice(0, 4).map(v => p.up[v])) && p.up[u] < S.CFG.upgradeMax);
    const pick = want === undefined ? order.find(u => p.up[u] < S.CFG.upgradeMax) : want;
    if (pick !== undefined) g.buy(p.idx, pick);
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
