/* Plays computer-only matches and reports how often each organism wins, with 95% Wilson intervals,
 * and how each starting type scores relative to the average player of the same match.
 * Usage: node tools/balance.js [matches] [minutes] [first seed] */
'use strict';
const S = require('../js/sim.js'), B = require('../js/bots.js');
const N = +process.argv[2] || 60, MIN = +process.argv[3] || 8, SEED = +process.argv[4] || 1000;
const NAMES = ['Prokaryote', 'Eukaryote', 'Virus'], zero = () => [0, 0, 0];
const wins = zero(), sum = zero(), picks = zero(), done = zero(), peak = zero(), raids = zero();
const types = S.TYPES.map(l => l.map(() => []));
let seats = 0;
function wilson(k, n) {
  const z = 1.959964, p = k / n, d = 1 + z * z / n, c = (p + z * z / (2 * n)) / d;
  const h = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d;
  return [Math.max(0, c - h), c + h];
}
const t0 = Date.now();
for (let m = 0; m < N; m++) {
  // Six seats, two of each organism, rotated so that no organism owns a starting position.
  const players = Array.from({ length: 6 }, (_, i) => ({ name: 'B' + i, org: (i + m) % 3, type: (m + (i > 2 ? 1 + (m >> 2) % 3 : 0) + (i + m) % 3) % 4, bot: true }));
  const g = new S.Game({ seed: SEED + m, duration: MIN * 60, players });
  while (!g.over) { B.step(g, 1 / 30); g.step(1 / 30); g.events.length = 0; }
  const st = g.standings(), mean = st.reduce((a, p) => a + p.score, 0) / st.length;
  wins[st[0].org]++;
  for (const p of st) {
    sum[p.org] += p.score; picks[p.org] += p.genes; done[p.org] += p.stats.missions; peak[p.org] += p.stats.best; raids[p.org] += p.stats.raids;
    types[p.org][p.type].push(p.score / mean);
  }
  seats += 2;
}
console.log(`${N} matches of ${MIN} min, 6 computer players, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
NAMES.forEach((n, i) => {
  const [a, b] = wilson(wins[i], N);
  console.log(`${n.padEnd(11)} wins ${wins[i]} (${(100 * wins[i] / N).toFixed(0)}%, 95% CI ${(100 * a).toFixed(0)}-${(100 * b).toFixed(0)}%)  mean score ${(sum[i] / seats).toFixed(0)}  mutations ${(picks[i] / seats).toFixed(1)}  missions ${(done[i] / seats).toFixed(1)}  raids ${(raids[i] / seats).toFixed(1)}  peak size ${(peak[i] / seats).toFixed(1)}`);
  console.log('  ' + types[i].map((v, k) => {
    const mu = v.reduce((x, y) => x + y, 0) / v.length, se = Math.sqrt(v.reduce((x, y) => x + (y - mu) ** 2, 0) / Math.max(1, v.length - 1) / v.length);
    return `${S.TYPES[i][k].name} ${mu.toFixed(2)} ±${(1.96 * se).toFixed(2)}`;
  }).join(', '));
});
