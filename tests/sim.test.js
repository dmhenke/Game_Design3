'use strict';
const test = require('node:test'), assert = require('node:assert');
const S = require('../js/sim.js'), Bots = require('../js/bots.js'), P = require('../js/protocol.js');
const { BACT, EUK, VIR, UP } = S, DT = 1 / 30;

/* A dish with nothing in it but one founder per listed organism, far apart. */
function bare(orgs, seed = 7) {
  const g = new S.Game({ seed, duration: 240, players: orgs.map((org, i) => ({ name: 'P' + i, org })) });
  g.food = []; g.cells = g.cells.filter(c => c.owner >= 0);
  g.replenish = () => {};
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
test('mating needs a eukaryote of another lineage, and gives an offspring plus a trait', () => {
  const g = bare([EUK]), c = mine(g, 0)[0];
  c.e = 7; assert.equal(g.actionState(0).mode, 0);
  g.spawnWild(EUK, c.x + 90, c.y);
  assert.equal(g.actionState(0).mode, 2);
  g.action(0);
  assert.equal(mine(g, 0).length, 2); assert.equal(g.players[0].stats.matings, 1); assert.equal(g.players[0].offer.length, 3);
});
test('a virion infects a bacterium, and waiting longer gives a bigger burst', () => {
  const burst = wait => {
    const g = bare([VIR]), v = mine(g, 0)[0], h = g.spawnWild(BACT, v.x + 5, v.y);
    run(g, 0.1); assert.ok(h.inf);
    run(g, wait); assert.equal(g.action(0), true);
    assert.ok(h.dead); return mine(g, 0).length;
  };
  assert.ok(burst(4.5) > burst(2));
});
test('a virus cannot infect a eukaryote before Host jump', () => {
  const g = bare([VIR]), v = mine(g, 0)[0], h = g.spawnWild(EUK, v.x, v.y);
  assert.equal(g.canInfect(0, h), false);
  g.players[0].up[UP[VIR].hostjump] = 1;
  assert.equal(g.canInfect(0, h), true);
});
test('virions decay without a host, and the lineage then restarts with one', () => {
  const g = bare([VIR]);
  mine(g, 0)[0].life = 0.5; run(g, 1);
  assert.equal(mine(g, 0).length, 0);
  run(g, 3); assert.equal(mine(g, 0).length, 1);
});
test('picks are checked: only offered upgrades, never past level 3', () => {
  const g = bare([BACT]);
  assert.equal(g.pick(0, 0), false);
  g.award(0, 6); assert.equal(g.pick(0, 9), false); assert.equal(g.pick(0, -1), false); assert.equal(g.pick(0, 0), true);
  for (let i = 0; i < 60; i++) { g.award(0, g.players[0].next); g.pick(0, 0); }
  assert.ok(g.players[0].up.every(v => v <= 3));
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
