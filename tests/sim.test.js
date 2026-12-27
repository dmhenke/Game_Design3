'use strict';
const test = require('node:test'), assert = require('node:assert');
const S = require('../js/sim.js'), Bots = require('../js/bots.js'), P = require('../js/protocol.js');
const { BACT, EUK, VIR, UP } = S, DT = 1 / 30;

/* A dish with nothing in it but one founder per listed organism, far apart. */
function bare(orgs, types = [], seed = 7) {
  const g = new S.Game({ seed, duration: 240, players: orgs.map((org, i) => ({ name: 'P' + i, org, type: types[i] || 0 })) });
  g.food = []; g.cells = g.cells.filter(c => c.owner >= 0);
  g.nts = []; g.features = []; g.replenish = () => {}; g.runMission = () => {};
  g.cells.forEach(c => { c.shield = 0; });
  g.recount();
  return g;
}
const mine = (g, i) => g.cells.filter(c => c.owner === i);
const run = (g, secs) => { for (let t = 0; t < secs; t += DT) g.step(DT); };

test('each player starts with exactly one unit of the chosen organism', () => {
  const g = new S.Game({ seed: 1, duration: 240, players: [0, 1, 2].map(org => ({ name: 'x', org })) });
  [0, 1, 2].forEach(i => { assert.equal(mine(g, i).length, 1); assert.equal(mine(g, i)[0].kind, i); });
});
test('a bacterium divides by itself after enough nutrients, but a newborn has to mature first', () => {
  const g = bare([BACT]), c = mine(g, 0)[0];
  c.age = 0; c.e = 3; run(g, 1); assert.equal(mine(g, 0).length, 1); c.age = 99; c.e = 0;
  for (let i = 0; i < 3; i++) g.spawnFood(c.x, c.y);
  run(g, 0.1);
  assert.equal(mine(g, 0).length, 2);
});
test('conjugation recruits nearby wild bacteria and then needs to recharge', () => {
  const g = bare([BACT]), c = mine(g, 0)[0];
  g.spawnWild(BACT, c.x + 60, c.y); g.recount();
  assert.equal(g.action(0), true);
  assert.equal(mine(g, 0).length, 2);
  g.spawnWild(BACT, c.x + 60, c.y);
  assert.equal(g.action(0), false);
});
test('conjugation with a rival colony copies one of its genes', () => {
  const g = bare([BACT, BACT]), a = mine(g, 0)[0], b = mine(g, 1)[0];
  b.x = a.x + 80; b.y = a.y; g.mutate(g.players[1], UP[BACT].toxin, 1);
  g.action(0);
  assert.equal(g.players[0].up[UP[BACT].toxin], 1);
  assert.equal(g.players[1].up[UP[BACT].toxin], 1);
});
test('a eukaryote engulfs a bacterium and divides only with enough energy', () => {
  const g = bare([EUK]), c = mine(g, 0)[0], before = c.e;
  g.spawnWild(BACT, c.x + 5, c.y, 0); run(g, 0.5);
  assert.ok(c.e > before); assert.equal(g.cells.length, 1);
  assert.equal(g.action(0), false);
  c.e = 12; assert.equal(g.action(0), true);
  assert.equal(mine(g, 0).length, 2);
});
test('mating needs a eukaryote of another lineage, and can pass on its mutation', () => {
  const g = bare([EUK]), c = mine(g, 0)[0];
  c.e = 7; assert.equal(g.actionState(0).mode, 0);
  g.spawnWild(EUK, c.x + 90, c.y, 4);                    // a wild strain with RNA interference
  assert.equal(g.actionState(0).mode, 2);
  g.action(0);
  assert.equal(mine(g, 0).length, 2); assert.equal(g.players[0].stats.matings, 1);
  assert.equal(g.players[0].up[UP[EUK].rnai], 1);
});
/* Makes dice rolls of the rules come out as given. */
const roll = (g, v) => { g.rand = () => v; };
test('waiting longer gives a bigger burst', () => {
  const burst = wait => {
    const g = bare([VIR]), v = mine(g, 0)[0], h = g.spawnWild(BACT, v.x + 5, v.y, 0);
    roll(g, 0.99); run(g, 0.1); assert.ok(h.inf);
    run(g, wait); assert.equal(g.action(0), true);
    assert.ok(h.dead); return mine(g, 0).length;
  };
  assert.ok(burst(3.2) > burst(1.5));
});
test('each virus type infects only its own class, and Host jump adds one class per level', () => {
  const wild = [[BACT, 0], [BACT, 1], [EUK, 2], [EUK, 0]];                   // Gram-negative, Gram-positive, alga, protozoan
  [0, 1, 2, 3].forEach(type => {
    const g = bare([VIR], [type]), cells = wild.map(([k, s]) => g.spawnWild(k, 0, 0, s));
    assert.deepEqual(cells.map(c => g.canInfect(0, c)), [0, 1, 2, 3].map(i => i === type));
    for (let l = 1; l <= 3; l++) { g.mutate(g.players[0], UP[VIR].hostjump, 1); assert.equal(cells.filter(c => g.canInfect(0, c)).length, 1 + l); }
  });
});
test('a virus is hidden only from cells it cannot infect, and Pattern receptors reveal it', () => {
  const g = bare([VIR, BACT, BACT, EUK], [0, 0, 1, 0]), v = mine(g, 0)[0], seen = i => !g.hiddenFrom(g.players[i], v);
  assert.equal(seen(1), true); assert.equal(seen(2), false); assert.equal(seen(3), false);
  g.mutate(g.players[3], UP[EUK].receptors, 1); assert.equal(seen(3), true);
});
test('a non-host bumps into the virus and gets hurt; a host can digest it', () => {
  const g = bare([VIR, EUK], [0, 0]), v = mine(g, 0)[0], e = mine(g, 1)[0], hp = e.hp;
  v.x = e.x + e.r; v.y = e.y; g.contact(v, e, e.r, 0.5);
  assert.ok(e.hp < hp); assert.equal(e.inf, null); assert.equal(v.dead, false);
  const h = g.spawnWild(BACT, v.x, v.y, 4);                                  // CRISPR strain of the host class
  roll(g, 0.3); g.contact(v, h, 1, 0.1);
  assert.equal(v.dead, true); assert.equal(h.inf, null);
});
test('viruses do not fight, but an infected host is taken', () => {
  const g = bare([VIR, VIR]), [a, b] = [mine(g, 0)[0], mine(g, 1)[0]];
  g.contact(a, b, 1, 1); assert.ok(!a.dead && !b.dead);
  const h = g.spawnWild(BACT, 0, 0, 0); roll(g, 0.99);
  g.contact(a, h, 1, 0.1); assert.equal(h.inf.owner, 0);
  g.contact(b, h, 1, 0.1); assert.equal(h.inf.owner, 0); assert.equal(b.dead, false);
});
test('toxins work on target classes and barely on others; a grazer needs three times as long for other prey', () => {
  const g = bare([BACT], [1]), c = mine(g, 0)[0], loss = (k, s) => { const w = g.spawnWild(k, 0, 0, s), hp = w.hp; g.poison(c, w, 1); return hp - w.hp; };
  assert.ok(loss(EUK, 0) > 4 * loss(EUK, 2));
  const h = bare([EUK], [3]), d = mine(h, 0)[0], gn = h.spawnWild(BACT, d.x, d.y, 0), gp = h.spawnWild(BACT, d.x, d.y, 1);
  const secs = b => { d.cd = 0; let t = 0; while (!b.dead && t < 9) { h.contact(d, b, 1, 0.05); t += 0.05; } return t; };
  const slow = secs(gn), fast = secs(gp); assert.ok(gn.dead && gp.dead); assert.ok(slow > 2.5 * fast);
});
test('Bacillus survives death once as a spore', () => {
  const g = bare([BACT], [2]), c = mine(g, 0)[0];
  g.hurt(c, 99, -1); assert.equal(c.dead, false); assert.ok(c.dormant > 0);
  g.hurt(c, 99, -1); assert.equal(c.dead, false);
  run(g, 7); assert.ok(c.dormant <= 0);
  g.hurt(c, 99, -1); assert.equal(c.dead, true);
});
test('acid and base harm only the unadapted', () => {
  const loss = (type, spill, gene, level) => {
    const g = bare([BACT], [type]), c = mine(g, 0)[0], hp = c.hp;
    for (let i = 0; i < level; i++) g.mutate(g.players[0], UP[BACT][gene], 1);
    g.features = [{ type: spill, x: c.x, y: c.y, r: 120 }]; run(g, 1); return hp - c.hp;
  };
  const { ACID, BASE } = S.FEATURE;
  assert.ok(loss(0, ACID) > 0.8); assert.ok(loss(0, BASE) > 0.8);
  assert.ok(loss(3, ACID) <= 0); assert.ok(loss(3, BASE) > loss(0, BASE));   // the acidophile
  assert.ok(loss(0, ACID, 'acid', 1) < loss(0, ACID)); assert.ok(loss(0, ACID, 'acid', 3) <= 0);
});
const each = f => S.TYPES.map((list, k) => list.map((_, t) => f(k, t)));
/* Every value of the first list lies above every value of the second. */
const above = (hi, lo, what) => assert.ok(Math.min(...hi) > Math.max(...lo), `${what}: ${hi} against ${lo}`);
test('every starting virus outruns every bacterium, and every bacterium every eukaryote', () => {
  const v = each((k, t) => { const g = bare([k], [t]), c = mine(g, 0)[0]; c.x = c.y = 0; c.life = 99; roll(g, 0.5); g.setInput(0, 1, 0); run(g, 4); return Math.hypot(c.vx, c.vy); });
  above(v[VIR], v[BACT], 'speed'); above(v[BACT], v[EUK], 'speed');
});
test('viruses replicate fastest, then bacteria, then eukaryotes', () => {
  // Shortest possible generation of a fully fed newborn: maturing until division, or infection until a full burst.
  const time = each((k, t) => {
    const g = bare([k], [t]), p = g.players[0];
    if (k === VIR) { const [kind, s] = g.preyOf(p); return S.CFG.mature[VIR] + g.latentTime(g.spawnWild(kind, 0, 0, s), 0); }
    const c = mine(g, 0)[0]; c.age = 0; let s = 0;
    while (p.count < 2 && s < 60) { c.e = 20; if (k === EUK) g.action(0); g.step(DT); s += DT; }
    return s;
  });
  above(time[BACT], time[VIR], 'generation'); above(time[EUK], time[BACT], 'generation');
});
test('acid, base, copper, drying and brine affect viruses most', () => {
  const { ACID, BASE, COPPER, SALT } = S.FEATURE;
  // Share of its health or lifetime that each type loses in half a second.
  const loss = (k, t, type) => {
    const g = bare([k], [t]), c = mine(g, 0)[0]; g.moveCell = () => {};
    if (k === VIR) c.life = S.CFG.virionLife * g.mod(c, 'life');
    const full = k === VIR ? c.life : c.hp;
    if (type === 'dry') { g.wetR = 10; } else g.features = [{ type, x: c.x + (type === COPPER ? 50 + c.r : 0), y: c.y, r: type === COPPER ? 49 : 120 }];
    run(g, 0.5); return (full - (k === VIR ? c.life : c.hp)) / full;
  };
  for (const type of [ACID, BASE, COPPER, 'dry']) { const v = each((k, t) => loss(k, t, type)); above(v[VIR], v[BACT].concat(v[EUK]), 'harm of ' + type); }
  const [b, e, v] = S.CFG.brineSlow; assert.ok(v < b && v < e && SALT);
});
test('every mutation states a benefit and a cost, and the cost is real', () => {
  S.UPGRADES.forEach((list, org) => list.forEach((u, i) => {
    assert.ok(u.text && u.minus, u.name);
    const g = bare([org]), p = g.players[0], before = { ...p.mod };
    g.mutate(p, i, 1);
    for (const k in u.cost) {
      const worse = ['hurt', 'cost', 'latent', 'acid', 'base'].includes(k) ? p.mod[k] > before[k] : p.mod[k] < before[k];
      assert.ok(worse, u.name + ' ' + k);
    }
    assert.ok(Object.keys(u.cost).length);
  }));
});
test('three mutations are drawn when affordable, and hoarding adds a stronger fourth', () => {
  const g = bare([BACT]), p = g.players[0];
  g.draw(p); assert.equal(p.offer, null); assert.equal(g.buy(0, 0), false);
  p.nt = g.price(p); g.draw(p); assert.equal(new Set(p.offer).size, 3); assert.equal(p.rare, -1);
  const kept = p.offer.slice();
  p.nt = Math.ceil(S.CFG.rareAt * g.price(p)); g.draw(p);
  assert.deepEqual(p.offer, kept); assert.ok(p.rare >= 0 && !p.offer.includes(p.rare));
  for (const bad of [-1, 99, 1.5, '0', undefined, NaN, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].find(u => u !== p.rare && !p.offer.includes(u))]) assert.equal(g.buy(0, bad), false);
  const u = p.rare, nt = p.nt, cost = g.price(p);
  assert.equal(g.buy(0, u), true); assert.equal(p.up[u], 1.5); assert.equal(p.taken[u], 1); assert.equal(p.nt, nt - cost);
});
test('a rare mutation is stronger than the ordinary one', () => {
  const g = bare([VIR]), p = g.players[0], h = g.spawnWild(BACT, 0, 0, 0);
  g.mutate(p, UP[VIR].hostjump, S.CFG.rareLevel);
  assert.equal([[BACT, 0], [BACT, 1], [EUK, 2], [EUK, 0]].filter(([k, s]) => g.canInfect(0, g.spawnWild(k, 0, 0, s))).length, 3);
  const b = bare([BACT]), c = mine(b, 0)[0], at = l => { b.players[0].up[UP[BACT].acid] = l; return b.exposure(c, S.FEATURE.ACID); };
  assert.ok(at(1) > at(1.5) && at(1.5) > at(2) && at(3) === 0 && at(4.5) === 0);
});
test('buying on and on stops at the limits', () => {
  for (const org of [BACT, EUK, VIR]) {
    const g = bare([org]), p = g.players[0];
    for (let i = 0; i < 200; i++) { p.nt = 9999; g.draw(p); if (!p.offer) break; g.buy(0, p.rare >= 0 && i % 2 ? p.rare : p.offer[0]); }
    g.draw(p); assert.equal(p.offer, null);
    assert.ok(p.up.every(v => v <= 4.5)); assert.ok(g.resist(g.spawnWild(BACT, 0, 0, 4), 0) < 1);
  }
});
test('the player steers one unit, and relatives follow it', () => {
  const g = bare([BACT]), lead = g.players[0].lead;
  const kin = [40, 60, 80].map(d => g.addCell(BACT, 0, lead.x - d, lead.y, 0));
  const x0 = lead.x, spread = () => Math.max(...kin.map(k => Math.hypot(k.x - lead.x, k.y - lead.y)));
  g.setInput(0, -Math.sign(x0), 0); run(g, 7);
  assert.equal(g.players[0].lead, lead);
  assert.ok(Math.abs(lead.x - x0) > 400); assert.ok(spread() < 330, 'kin stay near: ' + spread());
});
test('the closest relative takes over when the led unit dies', () => {
  const g = bare([BACT]), lead = g.players[0].lead;
  g.addCell(BACT, 0, lead.x + 200, lead.y, 0); const near = g.addCell(BACT, 0, lead.x + 60, lead.y, 0);
  g.kill(lead, -1); g.cells = g.cells.filter(c => !c.dead); g.recount();
  assert.equal(g.players[0].lead, near);
});
test('a virus leads from inside its host, and then from the burst', () => {
  const g = bare([VIR]), v = mine(g, 0)[0], h = g.spawnWild(BACT, v.x + 5, v.y, 0);
  roll(g, 0.99); run(g, 0.1); assert.equal(g.players[0].lead, h);
  run(g, 2); g.action(0);
  assert.equal(g.players[0].lead.kind, VIR); assert.equal(g.players[0].lead.owner, 0);
});
test('crystals block, copper kills bacteria', () => {
  const g = bare([BACT]), c = mine(g, 0)[0];
  g.features = [{ type: S.FEATURE.SALT, x: c.x + 5, y: c.y, r: 50 }];
  g.step(DT); assert.ok(Math.hypot(c.x - g.features[0].x, c.y - g.features[0].y) >= 50 + c.r - 0.01);
  g.features[0].type = S.FEATURE.COPPER; c.hp = 5; c.vx = c.vy = 0; g.moveCell = () => {}; run(g, 4);
  assert.equal(c.dead, true);
});
test('dishes have one acid spill, one base spill and up to three crystals, far apart', () => {
  for (let seed = 1; seed < 40; seed++) {
    const g = new S.Game({ seed, duration: 240, players: Array.from({ length: 8 }, () => ({ name: 'x', org: 0 })) }), f = g.features;
    assert.ok(f.some(q => q.type === S.FEATURE.ACID) && f.some(q => q.type === S.FEATURE.BASE) && f.length >= 3 && f.length <= 5, `seed ${seed}: ${f.length}`);
    f.forEach((a, i) => f.slice(i + 1).forEach(b => assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= 380)));
  }
});
test('the race pays only after crossing the acid', () => {
  const g = bare([BACT]), p = g.players[0], l = p.lead;
  delete g.runMission; g.features = [{ type: S.FEATURE.ACID, x: 0, y: 0, r: 100 }];
  p.lastMission = 1;
  p.mission = { type: 0, n: 0, goal: 1, left: 30, reward: 40, x: 180, y: 0, touched: false };
  l.x = 180; l.y = 0; g.step(DT); assert.equal(p.nt, 0);
  l.x = 0; g.step(DT); l.x = 180; g.step(DT);
  assert.equal(p.nt, 40); assert.equal(p.mission, null);
});
test('clearing a marked mob pays its reward', () => {
  const g = bare([EUK]), p = g.players[0];
  delete g.runMission;
  for (p.lastMission = 0; !p.mission || S.MISSIONS[p.mission.type] !== 'mob'; p.lastMission = 0) { p.mission = null; g.cells.forEach(c => { c.mob = -1; }); g.newMission(p); }
  const mob = g.cells.filter(c => c.mob === 0);
  assert.ok(mob.length >= p.mission.goal);
  mob.slice(0, p.mission.goal).forEach(c => g.kill(c, 0));
  g.step(DT); assert.equal(p.mission, null); assert.ok(p.nt >= S.CFG.mission.reward.mob);
});
test('virions decay without a host, and the lineage then restarts with one', () => {
  const g = bare([VIR]);
  mine(g, 0)[0].life = 0.5; run(g, 1);
  assert.equal(mine(g, 0).length, 0);
  run(g, 3); assert.equal(mine(g, 0).length, 1);
});
test('bad input from a guest is ignored', () => {
  const g = bare([BACT]);
  g.setInput(0, NaN, 1); g.setInput(9, 1, 1); g.setInput(0, 50, 0);
  assert.equal(g.players[0].ix, 1);
});
test('snapshots survive encoding, and stay small', () => {
  const g = new S.Game({ seed: 3, duration: 240, players: Array.from({ length: 8 }, (_, i) => ({ name: 'B', org: i % 3, type: i % 4, bot: true })) });
  let max = 0;
  for (let i = 0; i < 1800; i++) {
    Bots.step(g, DT); g.step(DT);
    if (i % 60 === 0) {
      const b = P.encode(g, 7, i, { w: 700, h: 700 }, g.events.splice(0)), s = P.decode(b);
      max = Math.max(max, b.byteLength);
      assert.equal(s.seq, i); assert.equal(s.me, 7); assert.equal(s.players.length, 8);
      assert.deepEqual(s.players.map(p => p.up.slice(0, S.SLOTS)), g.players.map(p => p.up)); assert.deepEqual(s.players.map(p => p.type), g.players.map(p => p.type));
      assert.deepEqual(s.offer, g.players[7].offer || []); assert.equal(s.rare, g.players[7].rare); assert.equal(s.price, g.price(g.players[7]));
      assert.equal(s.nt, g.players[7].nt); assert.equal(!!s.mission, !!g.players[7].mission);
      assert.equal(s.cells.filter(c => c.owner === 7).length, mine(g, 7).length);
    }
  }
  assert.ok(max < 8000, 'largest snapshot ' + max + ' bytes');
});
test('a full match keeps every value finite, inside the dish and under the caps', () => {
  const g = new S.Game({ seed: 5, duration: 120, players: Array.from({ length: 8 }, (_, i) => ({ name: 'B', org: i % 3, bot: true })) });
  while (!g.over) {
    Bots.step(g, DT); g.step(DT); g.events.length = 0;
    for (const c of g.cells) assert.ok(Number.isFinite(c.x + c.y + c.r + c.hp) && Math.hypot(c.x, c.y) <= S.CFG.dishR + 60);
    for (const p of g.players) assert.ok(p.count <= g.capOf(p) + 1);
    assert.ok(g.cells.length < 500);
  }
  assert.equal(g.standings().length, 8);
});

test('destroying a rival unit pays points and takes nucleotides, and double against the leader', () => {
  const pay = crown => {
    const g = bare([BACT, EUK]), p = g.players[0], q = g.players[1];
    g.crown = crown; q.nt = 40; g.kill(mine(g, 1)[0], 0);
    assert.ok(p.nt >= 10 && p.nt < 15); assert.equal(q.nt, 30); assert.equal(p.stats.raids, 1);
    return p.score;
  };
  assert.ok(pay(1) > pay(-1) + 5);
});
test('a rival mission counts only units of the marked rival', () => {
  const g = bare([EUK, BACT, BACT]), p = g.players[0];
  delete g.runMission;
  p.mission = { type: S.MISSIONS.indexOf('rival'), n: 0, goal: 1, left: 30, reward: 50, x: 0, y: 0, touched: false, rival: 1 };
  g.kill(mine(g, 2)[0], 0); g.step(DT); assert.equal(p.mission.n, 0);
  g.kill(mine(g, 1)[0], 0); g.step(DT); assert.equal(p.mission, null); assert.ok(p.nt >= 50);
});
test('the crown goes to the player in front, after a grace period', () => {
  const g = bare([BACT, EUK]);
  g.players[1].score = 50; g.step(DT); assert.equal(g.crown, -1);
  g.t = S.CFG.crownFrom; g.step(DT); assert.equal(g.crown, 1);
});
test('a bloom rewards the lineage with the most units inside, and a tie rewards nobody', () => {
  const g = bare([BACT, BACT]), [a, b] = [mine(g, 0)[0], mine(g, 1)[0]];
  g.moveCell = () => {}; g.spawnFood = () => {};
  g.bloom = { x: a.x, y: a.y, r: S.CFG.bloom.r, left: 30, holder: -1, acc: 0, food: 0 };
  const before = g.players[0].score;
  run(g, 5); assert.equal(g.bloom.holder, 0); assert.ok(g.players[0].score > before + 3); assert.ok(g.players[0].nt >= 2);
  b.x = a.x + 60; b.y = a.y; g.step(DT); assert.equal(g.bloom.holder, -1);
});
test('wild cells level up with time and meals, up to level 5, and get tougher', () => {
  const g = bare([BACT]), w = g.spawnWild(EUK, 0, 0, 0), hp = g.maxHp(w), r = w.r;
  assert.equal(w.lvl, 1);
  w.xp = 9; g.levelUp(w);
  assert.equal(w.lvl, S.CFG.level.max); assert.ok(g.maxHp(w) > hp * 1.5); assert.ok(w.r > r);
  const levels = t => { const q = bare([BACT], [], 9); q.t = t; let n = 0; for (let i = 0; i < 40; i++) n += q.spawnWild(BACT, 300, 0).lvl; return n / 40; };
  assert.ok(levels(230) > levels(0) + 1);
});
test('fog of war: a snapshot leaves out spills and crystals that the player has not found', () => {
  const g = bare([BACT, BACT]), l = g.players[0].lead, view = { w: 300, h: 300 };
  const far = { type: S.FEATURE.SALT, x: l.x > 0 ? l.x - 1000 : l.x + 1000, y: l.y, r: 50 };
  g.features = [far]; g.look();
  assert.equal(P.decode(P.encode(g, 0, 1, view, [])).features.length, 0);
  l.x = far.x + 300; g.look(); l.x = far.x + (far.x > 0 ? -1000 : 1000);
  assert.equal(P.decode(P.encode(g, 0, 2, view, [])).features.length, 1);
});
test('snapshots carry the crown, the bloom, the marked rival and wild levels', () => {
  const g = bare([BACT, EUK]), p = g.players[0];
  g.crown = 1; g.bloom = { x: -120, y: 80, r: 165, left: 12.2, holder: 0 };
  p.mission = { type: 4, n: 1, goal: 2, left: 60, reward: 50, x: 5, y: 6, touched: false, rival: 1 };
  const w = g.spawnWild(BACT, p.cx + 50, p.cy, 1); w.xp = 2; g.levelUp(w);
  const s = P.decode(P.encode(g, 0, 1, { w: 700, h: 700 }, []));
  assert.equal(s.crown.idx, 1); assert.deepEqual(s.bloom, { x: -120, y: 80, left: 13, holder: 0 }); assert.equal(s.mission.rival, 1);
  const c = s.cells.find(q => q.id === w.id); assert.equal(c.lvl, 2); assert.equal(c.strain, 1);
});
test('a won battle pays by size and difficulty, and nobody pays for deaths by accident', () => {
  const pay = (kind, lvl, strain) => { const g = bare([BACT]), w = g.spawnWild(kind, 0, 0, strain); w.xp = lvl; g.levelUp(w); w.strain = strain; const p = g.players[0]; g.kill(w, 0); return p.nt + p.due; };
  assert.ok(pay(EUK, 1, 0) > 2 * pay(BACT, 1, 0));             // larger
  assert.ok(pay(EUK, 5, 0) > 1.8 * pay(EUK, 1, 0));            // higher level
  assert.ok(pay(BACT, 1, 5) > pay(BACT, 1, 1));                // the same type with a capsule
  const g = bare([BACT]); g.kill(g.spawnWild(EUK, 0, 0, 0), -1); assert.equal(g.players[0].nt, 0); assert.ok(g.nts.length > 0);
});
test('battles cost the attacker health or energy, but winning never kills it', () => {
  const g = bare([EUK]), c = mine(g, 0)[0], b = g.spawnWild(BACT, c.x, c.y, 0);
  c.hp = 20; for (let i = 0; i < 20 && !b.dead; i++) g.contact(c, b, 1, 0.1);
  assert.ok(b.dead); assert.ok(c.hp < 20);
  c.hp = 1; g.wound(c, 50); assert.equal(c.hp, 1);
  const h = bare([BACT]), t = mine(h, 0)[0], w = h.spawnWild(EUK, 0, 0, 0);
  t.e = 1; h.poison(t, w, 1); assert.ok(t.e < 1); t.e = 0; const hp = t.hp; h.poison(t, w, 1); assert.ok(t.hp < hp);
  const k = bare([VIR]), v = mine(k, 0)[0], a = k.spawnWild(EUK, 0, 0, 0), life = v.life; k.contact(a, v, 1, 0.5); assert.ok(v.life < life);
});
test('a host opened up by Host jump ripens more slowly than a preferred one', () => {
  const g = bare([VIR]), p = g.players[0]; p.up[UP[VIR].hostjump] = 1; p.targets = S.targetsOf(VIR, 0, p.up);
  const gn = g.spawnWild(BACT, 0, 0, 0), gp = g.spawnWild(BACT, 0, 0, 1);
  assert.ok(g.canInfect(0, gn) && g.canInfect(0, gp)); assert.ok(g.latentTime(gp, 0) > 1.5 * g.latentTime(gn, 0));
});
/* A lineage with n extra units around its led one. */
function grown(g, i, n) { const l = g.players[i].lead; for (let k = 0; k < n; k++) { const c = g.addCell(l.kind, i, l.x + 20 * Math.cos(k), l.y + 20 * Math.sin(k), 2); c.age = 99; } g.recount(); return l; }

test('a biofilm needs relatives, earns, shelters, and breaks under rival presence', () => {
  const g = bare([BACT, EUK]), p = g.players[0];
  assert.equal(g.settle(0), false);
  const l = grown(g, 0, 6); l.x = 300; l.y = 0; mine(g, 0).forEach((c, k) => { c.x = 300 + k; c.y = 0; });
  assert.equal(g.settle(0), true); assert.equal(mine(g, 0).filter(c => c.film).length, S.CFG.film.settlers[BACT]); assert.ok(!l.film);
  const f = g.films[0], a = mine(g, 0).find(c => c.film), hp = a.hp;
  g.hurt(a, 1, -1); const inside = hp - a.hp; a.hp = hp; a.x += 400; g.hurt(a, 1, -1); assert.ok(inside < 0.7 * (hp - a.hp)); a.x -= 400;
  const score = p.score; g.filmStep(1); assert.ok(p.score > score);
  const foe = grown(g, 1, 5), nt = g.players[1].nt; mine(g, 1).forEach(c => { c.x = f.x; c.y = f.y; });
  for (let i = 0; i < 20 && g.films.length; i++) g.filmStep(1);
  assert.equal(g.films.length, 0); assert.equal(g.players[1].nt, nt + S.CFG.film.loot); assert.ok(foe && !mine(g, 0).some(c => c.film));
});
test('settlers stay behind when the led unit leaves', () => {
  const g = bare([BACT]); const l = grown(g, 0, 6); g.settle(0); const f = g.films[0];
  g.setInput(0, l.x > 0 ? -1 : 1, 0); run(g, 6);
  assert.ok(Math.hypot(l.x - f.x, l.y - f.y) > 250);
  mine(g, 0).filter(c => c.film).forEach(c => assert.ok(Math.hypot(c.x - f.x, c.y - f.y) < f.r + 80));
});
test('signature abilities: toxin burst, cyst, and rest, each with a cooldown', () => {
  const g = bare([BACT]), l = mine(g, 0)[0], near = g.spawnWild(BACT, l.x + 40, l.y, 0), far = g.spawnWild(BACT, l.x + 400, l.y, 0), h = [near.hp, far.hp];
  assert.equal(g.signature(0), true); assert.ok(near.hp < h[0]); assert.equal(far.hp, h[1]); assert.equal(g.signature(0), false);
  const e = bare([EUK, VIR], [2, 2]), c = mine(e, 0)[0], v = mine(e, 1)[0], hp = c.hp;
  e.signature(0); e.hurt(c, 20, -1); assert.equal(c.hp, hp); assert.equal(e.canInfect(1, c), false);
  run(e, S.CFG.cyst.secs + 0.2); assert.ok(v && e.canInfect(1, c));
  const burst = rest => { const q = bare([VIR]), w = q.spawnWild(BACT, 0, 0, 0); w.inf = { owner: 0, t: 0 }; q.recount(); if (rest) { assert.equal(q.signature(0), true); run(q, S.CFG.nap.secs); } w.inf.t = 99; const n = q.players[0].stats.births; q.lyse(w); return q.players[0].stats.births - n; };
  assert.ok(burst(true) >= 1.3 * burst(false));
});
test('rivals cannot see a virus that rests in its host', () => {
  const g = bare([VIR, BACT]), w = g.spawnWild(BACT, g.players[1].cx + 20, g.players[1].cy, 0), view = { w: 500, h: 500 };
  w.inf = { owner: 0, t: 1 }; g.recount();
  const seen = i => P.decode(P.encode(g, i, 1, view, [])).cells.find(c => c.id === w.id);
  assert.equal(seen(1).infected, true); g.signature(0); assert.equal(seen(1).infected, false); assert.equal(seen(1).by, -1); assert.equal(seen(0).resting, true);
});
test('adaptive immunity grows with attacks by one rival, and only against that rival', () => {
  const g = bare([BACT, BACT, BACT]), c = mine(g, 0)[0], loss = by => { c.hp = 5; g.hurt(c, 1, by); return 5 - c.hp; };
  const before = loss(1); for (let i = 0; i < 40; i++) g.learn(0, 1, 1);
  assert.equal(g.memoryLevel(0, 1), 3); assert.ok(loss(1) < 0.6 * before); assert.equal(loss(2), before);
});
test('three mutations of one path lead to one final form, after a delay', () => {
  for (const kind of [BACT, EUK, VIR]) S.PATHS[kind].forEach((path, k) => {
    assert.ok(path.genes.every(id => UP[kind][id] !== undefined)); assert.ok(path.text && path.minus);
    const g = bare([kind], [k]), p = g.players[0];
    p.up.fill(0); path.genes.slice(0, 2).forEach(id => g.mutate(p, UP[kind][id], 1)); assert.equal(p.next, 0);
    g.mutate(p, UP[kind][path.genes[2]], 1); assert.equal(p.next, k + 1); assert.equal(p.form, 0);
    const mod = Object.assign({}, p.mod); p.evolve = 0.01; g.step(DT); assert.equal(p.form, k + 1); assert.notDeepEqual(p.mod, mod);
  });
});
test('symbiosis: partners cannot fight, both gain at the end, and a parasite steals', () => {
  const pair = () => { const g = bare([EUK, BACT]), [a, b] = [mine(g, 0)[0], mine(g, 1)[0]]; b.x = a.x + 100; b.y = a.y; g.recount(); assert.equal(g.pact(0), true); assert.equal(g.pactState(g.players[1]).mode, 3); assert.equal(g.pact(1), true); return [g, a, b]; };
  let [g, a, b] = pair();
  for (let i = 0; i < 60; i++) g.contact(a, b, 1, 0.1); assert.equal(b.dead, false);
  g.step(DT); assert.equal(g.pact(0), false);                    // too soon to betray
  g.players.forEach(p => { p.pactT = S.CFG.pact.secs - 0.01; }); g.step(DT); assert.ok(g.players.every(p => p.nt >= S.CFG.pact.prize && p.ally < 0));
  [g, a, b] = pair(); g.players[1].nt = 50; g.players.forEach(p => { p.pactT = 20; });
  assert.equal(g.pact(0, 3), false); assert.equal(g.pact(0, 5), true);
  assert.equal(g.players[0].nt, 20); assert.equal(g.players[1].nt, 30); assert.ok(g.players[0].parasite > 0); assert.equal(g.memoryLevel(1, 0), 2); assert.equal(g.friends(0, 1), false);
});
test('snapshots carry biofilms, cooldowns, pacts, forms and immunity', () => {
  const g = bare([BACT, EUK]), p = g.players[0]; const l = grown(g, 0, 6); g.settle(0); mine(g, 1)[0].x = l.x + 100; mine(g, 1)[0].y = l.y; mine(g, 1)[0].cyst = 2; g.recount();
  g.learn(0, 1, 6); g.players[1].next = 2; g.players[1].evolve = 30;
  const s = P.decode(P.encode(g, 0, 1, { w: 600, h: 600 }, []));
  assert.equal(s.films.length, 1); assert.equal(s.films[0].owner, 0); assert.equal(s.film.mode, 2); assert.equal(s.sig.mode, 1); assert.equal(s.pact.mode, 1); assert.equal(s.pact.who, 1);
  assert.equal(s.players[1].mine, 1); assert.equal(s.players[1].form, 2); assert.equal(s.players[1].formed, false); assert.equal(s.players[1].evolve, 30);
  assert.equal(s.cells.find(c => c.owner === 1).cyst, true); assert.equal(s.cells.filter(c => c.settled).length, 4); assert.ok(p);
});
