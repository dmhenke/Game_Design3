/* Plays computer-only matches and reports how often each organism wins, with 95% Wilson intervals.
 * Usage: node tools/balance.js [matches] [minutes] [first seed] */
'use strict';
const S = require('../js/sim.js'), B = require('../js/bots.js');
const N = +process.argv[2] || 60, MIN = +process.argv[3] || 6, SEED = +process.argv[4] || 1000;
const NAMES = ['Prokaryote', 'Eukaryote', 'Virus'];
const wins = [0, 0, 0], sum = [0, 0, 0], done = [0, 0, 0], lv = [0, 0, 0], peak = [0, 0, 0];
let seats = 0;
function wilson(k, n) {
  const z = 1.959964, p = k / n, d = 1 + z * z / n, c = (p + z * z / (2 * n)) / d;
  const h = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d;
  return [c - h, c + h];
}
const t0 = Date.now();
for (let m = 0; m < N; m++) {
  // Six seats, two of each organism, rotated so that no organism owns a starting position.
  const players = Array.from({ length: 6 }, (_, i) => ({ name: 'B' + i, org: (i + m) % 3, bot: true }));
  const g = new S.Game({ seed: SEED + m, duration: MIN * 60, players });
  while (!g.over) { B.step(g, 1 / 30); g.step(1 / 30); g.events.length = 0; }
  const st = g.standings();
  wins[st[0].org]++;
  for (const p of st) { sum[p.org] += p.score; lv[p.org] += p.genes; done[p.org] += p.stats.missions; peak[p.org] += p.stats.best; }
  seats += 2;
}
console.log(`${N} matches of ${MIN} min, 6 computer players, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
NAMES.forEach((n, i) => {
  const [a, b] = wilson(wins[i], N);
  console.log(`${n.padEnd(11)} wins ${(100 * wins[i] / N).toFixed(0)}% (95% CI ${(100 * a).toFixed(0)}-${(100 * b).toFixed(0)}%)  mean score ${(sum[i] / seats).toFixed(0)}  upgrades ${(lv[i] / seats).toFixed(1)}  missions ${(done[i] / seats).toFixed(1)}  peak size ${(peak[i] / seats).toFixed(1)}`);
});
