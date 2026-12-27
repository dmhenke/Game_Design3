/* Computer players. They use the same commands as people: steer, action button, pick an upgrade. */
(function (root) {
  'use strict';
  const S = typeof module !== 'undefined' && module.exports ? require('./sim.js') : root.PetriSim;
  const { BACT, EUK, VIR, UP } = S;

  const TASTE = [
    ['metabolism', 'flagella', 'quorum', 'capsule', 'toxin', 'pilus', 'biofilm', 'crispr', 'acid', 'base'],
    ['mitochondria', 'cyclin', 'pseudopods', 'chemotaxis', 'lysosomes', 'pellicle', 'meiosis', 'rnai', 'receptors', 'acid', 'base'],
    ['burst', 'hostjump', 'replicase', 'fibers', 'capsid', 'anticrispr', 'prophage', 'base', 'acid'],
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
      const threat = nearest(g.cells, x, y, c => c.kind === EUK && c.owner !== p.idx && g.line(c).def.hunts !== undefined && (g.line(c).targets & (1 << p.def.cls)));
      if (threat && threat.d < 190 && p.count < 14) go(threat.o, -1.6);
      if (g.actionState(p.idx).mode) g.action(p.idx);
    } else if (p.org === EUK) {
      const f = nearest(g.food, x, y), b = nearest(g.cells, x, y, c => c.kind === BACT && c.owner !== p.idx && (p.targets & (1 << g.line(c).def.cls)));
      if (b && (!f || b.d < f.d * 2)) go(b.o, 1); else if (f) go(f.o, 1);
      const a = g.actionState(p.idx);
      if (a.mode === 2 || (a.mode === 1 && g.rand() < 0.5)) g.action(p.idx);
    } else {
      const h = nearest(g.cells, x, y, c => c.owner !== p.idx && g.canInfect(p.idx, c));
      if (h) go(h.o, 1);
      if (g.actionState(p.idx).frac > 0.8 && g.rand() < 0.5) g.action(p.idx);
    }
    // Rivals: go for a marked rival or the crowned leader when in reach, and contest blooms.
    const m0 = p.mission, race = m0 && S.MISSIONS[m0.type] === 'race';
    if (m0 && S.MISSIONS[m0.type] === 'mob') { const t = nearest(g.cells, x, y, c => c.mob === p.idx); if (t) go(t.o, 1.2); }
    const prey = c => c.owner >= 0 && c.owner !== p.idx && !c.inf && c.shield <= 0 && g.line(c) && c.kind !== VIR && (p.targets & (1 << g.line(c).def.cls));
    const foe = nearest(g.cells, x, y, c => prey(c) && (c.owner === g.crown || (m0 && m0.rival === c.owner)));
    if (foe && foe.d < 600 && p.count > 3) go(foe.o, 1.1);
    if (g.bloom && p.count > 2 && p.idx % 3 !== Math.floor(g.t / 100) % 3) { if (Math.hypot(g.bloom.x - x, g.bloom.y - y) > g.bloom.r * 0.5) go(g.bloom, 1.8); }
    if (race && p.count > 2) go(m0, 2.5);
    for (const f of g.features) {
      const d = Math.hypot(f.x - x, f.y - y), spill = f.type === S.FEATURE.ACID || f.type === S.FEATURE.BASE;
      if (spill ? !race && d < f.r + 60 && p.lead && g.exposure(p.lead, f.type) > 0 : f.type !== S.FEATURE.SUGAR && d < f.r + 70) {
        go(f, -1.3);
        const side = p.idx % 2 ? 1 : -1; tx += (f.y - y) / d * side; ty -= (f.x - x) / d * side;   // slide around it
      }
    }
    const coin = nearest(g.nts, x, y);
    if (coin && coin.d < 160) go(coin.o, 0.8);
    if (Math.hypot(x, y) > g.wetR - 120) { const d = Math.hypot(x, y); tx -= x / d * 2; ty -= y / d * 2; }
    // Settle where it is calm, use the signature ability when it matters, and make or break pacts.
    const enemy = nearest(g.cells, x, y, c => c.owner !== p.idx && !g.friends(c.owner, p.idx) && !c.inf && c.kind !== VIR && c.shield <= 0 && (p.targets & (1 << g.line(c).def.cls)));
    const danger = nearest(g.cells, x, y, c => c.owner !== p.idx && !g.friends(c.owner, p.idx) && (c.kind === VIR ? g.canInfect(c.owner, p.lead || c) : c.kind === EUK && (g.line(c).targets & (1 << p.def.cls)) && (c.owner >= 0 || g.line(c).def.hunts)));
    if (g.t > 40 && p.count >= S.CFG.film.settlers[p.org] + 3 && g.duration - g.t > 40 && g.filmState(p).mode === 1 && g.rand() < 0.15) g.settle(p.idx);
    if (p.sigCd <= 0) {
      if (p.org === BACT ? enemy && enemy.d < 110 : p.org === EUK ? danger && danger.d < 80 && p.lead && p.lead.hp < g.maxHp(p.lead) * 0.8 : p.hosts >= 3 && g.rand() < 0.1) g.signature(p.idx);
    }
    const s = g.pactState(p);
    if (s.mode === 1 && g.rand() < 0.02) g.pact(p.idx);
    else if (s.mode === 3 && g.rand() < 0.12) g.pact(p.idx);
    else if (s.mode === 5 && p.idx % 3 === 1 && g.players[s.who].nt > 30 && g.rand() < 0.03) g.pact(p.idx);
    const m = Math.hypot(tx, ty) || 1;
    g.setInput(p.idx, tx / m, ty / m);

    // Take the offered mutation it likes best; one in four bots saves up for the stronger one.
    if (p.offer && (p.rare >= 0 || p.idx % 4 !== 3)) {
      const order = TASTE[p.org].map(id => UP[p.org][id]);
      // A mutation that brings a final form closer is worth more, the more so near the end of the path.
      const rank = u => order.indexOf(u) - (p.form || p.up[u] ? 0 : Math.max(...S.PATHS[p.org].map((q, k) => (q.genes.includes(S.UPGRADES[p.org][u].id) ? 3 * S.pathSteps(p.org, k, p.up) : 0))));
      g.buy(p.idx, p.rare >= 0 ? p.rare : p.offer.slice().sort((a, b) => rank(a) - rank(b))[0]);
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
