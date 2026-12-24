'use strict';
const test = require('node:test'), assert = require('node:assert');
const S = require('../js/sim.js'), Bots = require('../js/bots.js'), P = require('../js/protocol.js');
const { BACT, EUK, VIR, UP } = S, DT = 1 / 30;

/* A dish with nothing in it but one founder per listed organism, far apart. */
function bare(orgs, seed = 7) {
  const g = new S.Game({ seed, duration: 240, players: orgs.map((org, i) => ({ name: 'P' + i, org })) });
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
test('a bacterium divides by itself after enough nutrients', () => {
  const g = bare([BACT]), c = mine(g, 0)[0];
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
  b.x = a.x + 80; b.y = a.y; g.players[1].up[UP[BACT].toxin] = 1;
  g.action(0);
  assert.equal(g.players[0].up[UP[BACT].toxin], 1);
  assert.equal(g.players[1].up[UP[BACT].toxin], 1);
});
test('a eukaryote engulfs a bacterium and divides only with enough energy', () => {
  const g = bare([EUK]), c = mine(g, 0)[0], before = c.e;
  g.spawnWild(BACT, c.x + 5, c.y); run(g, 0.1);
  assert.ok(c.e > before); assert.equal(g.cells.length, 1);
  assert.equal(g.action(0), false);
  c.e = 12; assert.equal(g.action(0), true);
  assert.equal(mine(g, 0).length, 2);
});
test('mating needs a eukaryote of another lineage, and can pass on its mutation', () => {
  const g = bare([EUK]), c = mine(g, 0)[0];
  c.e = 7; assert.equal(g.actionState(0).mode, 0);
  g.spawnWild(EUK, c.x + 90, c.y, 3);                    // a ciliate: RNAi and pseudopods
  assert.equal(g.actionState(0).mode, 2);
  g.action(0);
  assert.equal(mine(g, 0).length, 2); assert.equal(g.players[0].stats.matings, 1);
  assert.equal(g.players[0].up[UP[EUK].rnai] + g.players[0].up[UP[EUK].pseudopods], 1);
});
test('waiting longer gives a bigger burst', () => {
  const burst = wait => {
    const g = bare([VIR]), v = mine(g, 0)[0], h = g.spawnWild(EUK, v.x + 5, v.y, 0);
    run(g, 0.1); assert.ok(h.inf);
    run(g, wait); assert.equal(g.action(0), true);
    assert.ok(h.dead); return mine(g, 0).length;
  };
  assert.ok(burst(6) > burst(2.5));
});
test('a virus infects only eukaryotes until Host jump', () => {
  const g = bare([VIR]), v = mine(g, 0)[0], b = g.spawnWild(BACT, v.x, v.y, 0), e = g.spawnWild(EUK, v.x, v.y, 0);
  assert.equal(g.canInfect(0, e), true); assert.equal(g.canInfect(0, b), false);
  g.players[0].up[UP[VIR].hostjump] = 1;
  assert.equal(g.canInfect(0, b), true);
});
test('wild strains defend themselves with their own mutations', () => {
  const g = bare([VIR, EUK]);
  assert.ok(g.resist(g.spawnWild(BACT, 0, 0, 2), 0) > 0.5); assert.equal(g.resist(g.spawnWild(BACT, 0, 0, 0), 0), 0);
  assert.ok(g.resist(g.spawnWild(EUK, 0, 0, 3), 0) > 0.5);
  g.players[0].up[UP[VIR].anticrispr] = 3;
  assert.ok(g.resist(g.spawnWild(BACT, 0, 0, 2), 0) < 0.01);
  assert.ok(g.maxHp(g.spawnWild(BACT, 0, 0, 4)) > g.maxHp(g.spawnWild(BACT, 0, 0, 0)));
});
test('the player steers one unit, and relatives follow it', () => {
  const g = bare([BACT]), lead = g.players[0].lead;
  const kin = [40, 60, 80].map(d => g.addCell(BACT, 0, lead.x - d, lead.y, 0));
  const x0 = lead.x, spread = () => Math.max(...kin.map(k => Math.hypot(k.x - lead.x, k.y - lead.y)));
  g.setInput(0, -Math.sign(x0), 0); run(g, 5);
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
  const g = bare([VIR]), v = mine(g, 0)[0], h = g.spawnWild(EUK, v.x + 5, v.y, 0);
  run(g, 0.1); assert.equal(g.players[0].lead, h);
  run(g, 4); g.action(0);
  assert.equal(g.players[0].lead.kind, VIR); assert.equal(g.players[0].lead.owner, 0);
});
test('acid harms, crystals block, copper kills bacteria', () => {
  const g = bare([BACT]), c = mine(g, 0)[0];
  g.features = [{ type: S.FEATURE.ACID, x: c.x, y: c.y, r: 120 }];
  run(g, 1); assert.ok(c.hp < 4.5);
  g.features = [{ type: S.FEATURE.SALT, x: c.x + 5, y: c.y, r: 50 }];
  g.step(DT); assert.ok(Math.hypot(c.x - g.features[0].x, c.y - g.features[0].y) >= 50 + c.r - 0.01);
  g.features[0].type = S.FEATURE.COPPER; c.hp = 5; c.vx = c.vy = 0; g.moveCell = () => {}; run(g, 4);
  assert.equal(c.dead, true);
});
test('dishes have one or two acid spills and three crystals, far apart', () => {
  for (let seed = 1; seed < 40; seed++) {
    const g = new S.Game({ seed, duration: 240, players: Array.from({ length: 8 }, () => ({ name: 'x', org: 0 })) }), f = g.features;
    const acid = f.filter(q => q.type === S.FEATURE.ACID).length;
    assert.ok(acid >= 1 && acid <= 2 && f.length >= 3 && f.length <= 5, `seed ${seed}: ${f.length}`);
    f.forEach((a, i) => f.slice(i + 1).forEach(b => assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= 400)));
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
  g.step(DT); assert.equal(p.nt, S.CFG.mission.reward.mob);
});
test('virions decay without a host, and the lineage then restarts with one', () => {
  const g = bare([VIR]);
  mine(g, 0)[0].life = 0.5; run(g, 1);
  assert.equal(mine(g, 0).length, 0);
  run(g, 3); assert.equal(mine(g, 0).length, 1);
});
test('purchases are checked: price, funds, and level 3 at most', () => {
  const g = bare([BACT]), p = g.players[0];
  assert.equal(g.buy(0, 0), false);
  p.nt = S.CFG.price[0]; assert.equal(g.buy(0, 0), true); assert.equal(p.nt, 0);
  p.nt = 999; for (const bad of [-1, 8, 1.5, '0', undefined, NaN]) assert.equal(g.buy(0, bad), false);
  assert.equal(g.buy(0, 0), true); assert.equal(g.buy(0, 0), true); assert.equal(g.buy(0, 0), false);
});
test('bad input from a guest is ignored', () => {
  const g = bare([BACT]);
  g.setInput(0, NaN, 1); g.setInput(9, 1, 1); g.setInput(0, 50, 0);
  assert.equal(g.players[0].ix, 1);
});
test('snapshots survive encoding, and stay small', () => {
  const g = new S.Game({ seed: 3, duration: 240, players: Array.from({ length: 8 }, (_, i) => ({ name: 'B', org: i % 3, bot: true })) });
  let max = 0;
  for (let i = 0; i < 1800; i++) {
    Bots.step(g, DT); g.step(DT);
    if (i % 60 === 0) {
      const b = P.encode(g, 7, i, { w: 700, h: 700 }, g.events.splice(0)), s = P.decode(b);
      max = Math.max(max, b.byteLength);
      assert.equal(s.seq, i); assert.equal(s.me, 7); assert.equal(s.players.length, 8);
      assert.deepEqual(s.players.map(p => p.up), g.players.map(p => p.up));
      assert.equal(s.features.length, g.features.length); assert.equal(s.nt, g.players[7].nt); assert.equal(!!s.mission, !!g.players[7].mission);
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
