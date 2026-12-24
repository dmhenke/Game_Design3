/* Petri: the match simulation.
 * Pure logic with no DOM or network access, so it runs in the browser (on the host's phone) and in Node (tests). */
(function (root) {
  'use strict';

  const BACT = 0, EUK = 1, VIR = 2, WILD = -1;

  const CFG = {
    dishR: 1150,
    maxPlayers: 8,
    food: { max: 260, perSec: 11 },
    wild: { bact: 56, bactPerSec: 2.4, bactMax: 90, euk: 24, eukPerSec: 1.3 },
    nt: { max: 40, perSec: 0.9 },          // free nucleotides drifting in the dish
    price: { first: 18, step: 5 },         // each mutation costs a little more than the last
    rareAt: 2.5,                           // hoard this many times the price, and a stronger random mutation joins the choice
    rareLevel: 1.5,
    mission: { gap: 16, reward: { race: 40, mob: 35, craft: 25, gather: 15, rival: 50 }, secs: { race: 65, mob: 100, craft: 100, gather: 80, rival: 110 } },
    ph: [1.3, 6.5, 12],                     // acid or base harm per second: bacterium and eukaryote health, extra virion decay
    mature: [6, 12, 0.8],                   // seconds from birth until a unit can reproduce (or a virion can infect)
    copper: [1.8, 1, 13],                  // the same, next to the copper crystal
    dry: [1.6, 7, 12],                     // the same, on dried agar
    raid: { of: [2.5, 7, 0.4], lead: 6, by: [3.8, 0.72, 0.43], loot: [0.12, 0.5, 0], steal: 0.25, bounty: 2 },   // points for destroying a rival's unit, by its kind and scaled by the attacker's; chance to steal a nucleotide; share of savings lost with a led unit; multiplier against the leader
    // Battles. pay: nucleotides per unit of the victim's radius and difficulty, scaled by the attacker's kind. difficulty: added per level above 1 and per mutation.
    // hold: seconds to engulf an equal. wound: health lost to struggling prey, and to a bitten eukaryote. toxinCost: energy or health per second of poisoning.
    // slow: how much longer everything takes against a target that is possible, but not preferred.
    battle: { pay: 0.05, by: [1.6, 1, 0.5], level: 0.3, gene: 0.1, hold: 0.3, wound: [1.3, 3], toxinCost: 0.12, slow: 3, slowInfect: 1.6 },
    vision: { lead: 420, kin: 200 },       // how far a led unit and its relatives lift the fog of war
    crownFrom: 45,                         // seconds before the first bounty is set
    bloom: { first: 50, gap: 55, secs: 45, r: 165, points: 1.1, nt: 0.45 },  // contested nutrient bloom; points and nucleotides per second for its holder
    presence: [1.4, 3.5, 0.85],              // weight of one unit when lineages contest a bloom
    level: { max: 5, gain: 3.2, meal: 0.35, hp: 0.22, harm: 0.18, speed: 0.06, size: 0.05, resist: 0.05 },   // wild cells: levels gained over a match and per meal, and what each level adds
    brineSlow: [0.5, 0.55, 0.35],          // speed left in brine
    shrinkFrom: 0.7,     // fraction of the match after which the agar starts drying out
    shrinkTo: 0.42,      // final wet radius as a fraction of the dish
    respawn: 3,
    points: { bact: 6.2, euk: 6.2, vir: 0.076, infect: 0.62, engulf: 0.5, killBact: 1, killEuk: 6 },
    cap: [26, 8, 30],
    speed: [82, 56, 108],          // starting types keep this order: every virus, then every bacterium, then every eukaryote
    fissionCost: 3,
    mitosisCost: 10,
    mateCost: 6,
    mateCd: 26,
    conjCd: 16,
    conjRange: 190,
    mateRange: 150,
    virionLife: 26,
    latent: [3.9, 4.5],      // seconds to a full burst in a bacterium / eukaryote
    burst: [7, 14],      // full burst size in a bacterium / eukaryote
    lysisDamage: 26,     // damage a burst does to a eukaryotic host
    immunity: 12,         // seconds a surviving eukaryote cannot be reinfected
    prey: 1.1,           // energy a eukaryote gains per engulfed bacterium
    dispersal: 0.5,      // share of the points for offspring born past the colony cap
    engulfCd: 1.5,
    eukFood: 0.4,        // free nutrients feed a grazer poorly; bacteria are its real meal
    upgradeMax: 3,
  };

  /* Cell classes decide who can recognize, eat, poison or infect whom. */
  const CLASSES = ['Gram-negative bacteria', 'Gram-positive bacteria', 'algae', 'protozoa'];
  const GN = 0, GP = 1, ALGA = 2, PROTO = 3;

  /* Starting types. cls: its own class. targets: classes it can poison (bacteria), engulf or bite (eukaryotes), or infect (viruses).
   * Everything else it only bumps into. mods multiply the stats below; genes are mutations it is born with. */
  const TYPES = [
    [
      { name: 'E. coli', cls: GN, targets: [GN], mods: { speed: 1.12 }, plus: 'The fastest bacterium. Its colicins poison Gram-negative rivals.', minus: 'Thin wall: no special defense.' },
      { name: 'Staph', cls: GP, targets: [PROTO], mods: { hurt: 0.8, speed: 0.92, cost: 0.95 }, plus: 'Thick wall. Its toxins hurt amoebas and ciliates.', minus: 'Cannot swim well.' },
      { name: 'Bacillus', cls: GP, targets: [GP], spore: true, mods: { cost: 1.08 }, plus: 'Turns into a tough spore once instead of dying. Its antibiotics hit Gram-positives.', minus: 'Needs more food to divide.' },
      { name: 'Acidophile', cls: GN, targets: [ALGA], genes: { acid: 3 }, mods: { base: 1.3 }, plus: 'At home in acid. Harms algae.', minus: 'Base harms it 30% more.' },
    ],
    [
      { name: 'Amoeba', cls: PROTO, targets: [GN, GP, ALGA], hunts: true, mods: { speed: 0.95 }, plus: 'Engulfs all bacteria, and bites smaller algae.', minus: 'Slow, and target of giant viruses and Staph.' },
      { name: 'Ciliate', cls: PROTO, targets: [GN, GP], hunts: true, mods: { speed: 1.15, hp: 0.8 }, plus: 'The fastest eukaryote. Hunts all bacteria.', minus: 'Low health.' },
      { name: 'Green alga', cls: ALGA, targets: [GN], light: 0.145, mods: { speed: 0.85 }, plus: 'Makes energy from light. Engulfs Gram-negative bacteria.', minus: 'Slow, and amoebas bite it.' },
      { name: 'Diatom', cls: ALGA, targets: [GP], light: 0.08, mods: { speed: 0.8, hurt: 0.7 }, plus: 'Glass shell, energy from light. Engulfs Gram-positive bacteria.', minus: 'The slowest unit.' },
    ],
    [
      { name: 'T4 phage', cls: -1, targets: [GN], jump: [GP, PROTO, ALGA], mods: { latent: 0.9 }, plus: 'Infects Gram-negative bacteria, and bursts them quickly.', minus: 'Gram-negatives can spot and digest it.' },
      { name: 'Staph phage', cls: -1, targets: [GP], jump: [GN, PROTO, ALGA], genes: { prophage: 1 }, mods: {}, plus: 'Infects Gram-positive bacteria. An infected host may divide first.', minus: 'Gram-positives can spot and digest it.' },
      { name: 'Algal virus', cls: -1, targets: [ALGA], jump: [PROTO, GN, GP], mods: { life: 1.08 }, plus: 'Infects algae and diatoms. Survives long outside.', minus: 'Algae can spot and digest it.' },
      { name: 'Giant virus', cls: -1, targets: [PROTO], jump: [ALGA, GP, GN], mods: { life: 1.35, speed: 0.9, latent: 1.05 }, plus: 'Infects amoebas and ciliates. Lasts longest outside.', minus: 'The slowest virus, and its hosts are hunters that can digest it.' },
    ],
  ];

  /* Mutations. Each has a benefit (applied by name in the rules) and a cost: `cost` multiplies the lineage's stats once per level.
   * Stats: speed, hp, hurt (damage taken), cost (energy to divide), gain (energy from food), latent, burst, life, acid, base, spot (chance to be digested).
   * The order within each organism is part of the network format. */
  const UPGRADES = [
    [
      { id: 'flagella', name: 'Flagella', text: 'Swim 14% faster', minus: 'Divide on 6% more food', cost: { cost: 1.06 } },
      { id: 'metabolism', name: 'Lean metabolism', text: 'Divide on 14% less food', minus: '8% less health', cost: { hp: 0.92 } },
      { id: 'capsule', name: 'Capsule', text: '28% chance to slip out of being engulfed', minus: 'Swim 6% slower', cost: { speed: 0.94 } },
      { id: 'toxin', name: 'Exotoxin', text: '80% more damage to your target classes', minus: 'Divide on 6% more food', cost: { cost: 1.06 } },
      { id: 'crispr', name: 'CRISPR', text: '28% better chance to shred a virus that attaches', minus: '6% less health (it can cut your own DNA)', cost: { hp: 0.94 } },
      { id: 'biofilm', name: 'Biofilm', text: '22% less damage of every kind', minus: 'Swim 9% slower', cost: { speed: 0.91 } },
      { id: 'pilus', name: 'Sex pilus', text: 'Conjugate sooner, recruit 2 more', minus: 'Phages grip it: 25% worse at stopping viruses', cost: { immune: 0.75 } },
      { id: 'quorum', name: 'Quorum sensing', text: 'Colony can hold 6 more cells', minus: 'Take 6% more damage', cost: { hurt: 1.06 } },
      { id: 'acid', name: 'Proton pumps', text: 'Resist acid: 45%, 80%, then fully', minus: 'Divide on 5% more food', cost: { cost: 1.05 } },
      { id: 'base', name: 'Antiporters', text: 'Resist base: 45%, 80%, then fully', minus: 'Swim 5% slower', cost: { speed: 0.95 } },
    ],
    [
      { id: 'pseudopods', name: 'Cytoskeleton', text: 'Move 12% faster', minus: 'Take 7% more damage', cost: { hurt: 1.07 } },
      { id: 'mitochondria', name: 'Mitochondria', text: '20% more energy from food and light', minus: '7% less health (oxidative stress)', cost: { hp: 0.93 } },
      { id: 'lysosomes', name: 'Lysosomes', text: 'Engulf 25% faster, heal as you eat', minus: 'Divide on 6% more energy', cost: { cost: 1.06 } },
      { id: 'pellicle', name: 'Pellicle', text: '14 more health per cell', minus: 'Move 7% slower', cost: { speed: 0.93 } },
      { id: 'chemotaxis', name: 'Feeding current', text: 'Pull food in from farther away', minus: 'Move 5% slower', cost: { speed: 0.95 } },
      { id: 'rnai', name: 'RNA interference', text: '28% better chance to silence a virus that attaches', minus: '6% less energy from food', cost: { gain: 0.94 } },
      { id: 'meiosis', name: 'Meiosis', text: 'Mate sooner, stronger offspring', minus: 'Mitosis needs 6% more energy', cost: { cost: 1.06 } },
      { id: 'cyclin', name: 'Fast cell cycle', text: 'Divide on 12% less energy', minus: '9% less health', cost: { hp: 0.91 } },
      { id: 'acid', name: 'Proton pumps', text: 'Resist acid: 45%, 80%, then fully', minus: '5% less energy from food', cost: { gain: 0.95 } },
      { id: 'base', name: 'Antiporters', text: 'Resist base: 45%, 80%, then fully', minus: 'Move 5% slower', cost: { speed: 0.95 } },
      { id: 'receptors', name: 'Pattern receptors', text: 'See hidden viruses, 30% chance to digest one on touch', minus: 'Divide on 5% more energy', cost: { cost: 1.05 } },
    ],
    [
      { id: 'burst', name: 'Bigger burst', text: '20% more virions per host', minus: 'Hosts ripen 7% later', cost: { latent: 1.07 } },
      { id: 'capsid', name: 'Tough capsid', text: 'Virions last 35% longer', minus: 'Drift 7% slower', cost: { speed: 0.93 } },
      { id: 'fibers', name: 'Attachment proteins', text: 'Attach from farther away', minus: 'Virions last 8% less', cost: { life: 0.92 } },
      { id: 'hostjump', name: 'Host jump', text: 'Infect one more class of cells', minus: '10% fewer virions, and that class can now spot you', cost: { burst: 0.9 } },
      { id: 'prophage', name: 'Prophage', text: '30% chance a host divides, both infected', minus: 'Hosts ripen 8% later', cost: { latent: 1.08 } },
      { id: 'anticrispr', name: 'Stealth coat', text: 'Hosts digest you 35% less often', minus: '7% fewer virions', cost: { burst: 0.93 } },
      { id: 'replicase', name: 'Fast replicase', text: 'Hosts ripen 16% sooner', minus: '8% fewer virions (copying errors)', cost: { burst: 0.92 } },
      { id: 'acid', name: 'Acid-stable coat', text: 'Resist acid: 45%, 80%, then fully', minus: 'Virions last 5% less', cost: { life: 0.95 } },
      { id: 'base', name: 'Base-stable coat', text: 'Resist base: 45%, 80%, then fully', minus: 'Drift 5% slower', cost: { speed: 0.95 } },
    ],
  ];
  /* Wild strains: the four plain types first, then mutants that defend themselves the way a player would. */
  const STRAINS = [
    [
      { type: 0, w: 20 }, { type: 1, w: 18 }, { type: 2, w: 14 }, { type: 3, w: 10 },
      { name: 'CRISPR', type: 0, w: 8, genes: { crispr: 2 } },
      { name: 'Capsule', type: 1, w: 8, genes: { capsule: 2 } },
      { name: 'Toxin', type: 1, w: 7, genes: { toxin: 1 } },
      { name: 'Biofilm', type: 2, w: 6, genes: { biofilm: 2 } },
    ],
    [
      { type: 0, w: 16 }, { type: 1, w: 14 }, { type: 2, w: 22 }, { type: 3, w: 16 },
      { name: 'RNAi', type: 1, w: 8, genes: { rnai: 2 } },
      { name: 'Sentinel', type: 0, w: 7, genes: { receptors: 2 } },
      { name: 'Armored', type: 3, w: 7, genes: { pellicle: 2 } },
    ],
  ];
  const FEATURE = { ACID: 0, SUGAR: 1, COPPER: 2, SALT: 3, BASE: 4 };
  const MISSIONS = ['race', 'mob', 'craft', 'gather', 'rival'];

  const UP = UPGRADES.map(list => Object.fromEntries(list.map((u, i) => [u.id, i])));

  const SLOTS = 11;
  /* Fills in a lineage's mutation levels and its combined stats. taken: how often each mutation's cost applies. */
  function profile(p, kind, type, genes) {
    p.type = type; p.def = TYPES[kind][type];
    p.up = new Array(SLOTS).fill(0); p.taken = new Array(SLOTS).fill(0);
    for (const g in p.def.genes) p.up[UP[kind][g]] = p.def.genes[g];
    for (const g in genes) { p.up[UP[kind][g]] = genes[g]; p.taken[UP[kind][g]] = genes[g]; }
    restat(p, kind);
    return p;
  }
  function restat(p, kind) {
    const m = { speed: 1, hp: 1, hurt: 1, cost: 1, gain: 1, latent: 1, burst: 1, life: 1, acid: 1, base: 1, immune: 1 };
    for (const k in p.def.mods) m[k] *= p.def.mods[k];
    UPGRADES[kind].forEach((u, i) => { for (const k in u.cost) m[k] *= Math.pow(u.cost[k], p.taken[i]); });
    p.mod = m;
    p.targets = targetsOf(kind, p.type, p.up);
  }
  /* Bit mask of the classes a lineage can attack or infect. */
  function targetsOf(kind, type, up) {
    const d = TYPES[kind][type];
    let list = d.targets;
    if (kind === VIR) list = list.concat(d.jump.slice(0, Math.ceil(up[UP[VIR].hostjump])));
    return list.reduce((m, c) => m | (1 << c), 0);
  }
  STRAINS.forEach((list, k) => list.forEach(q => profile(q, k, q.type, q.genes)));

  const EV = { FISSION: 0, MITOSIS: 1, MATE: 2, INFECT: 3, LYSIS: 4, ENGULF: 5, DEATH: 6, CONJ: 7, RESIST: 8, SPAWN: 9, LEAD: 10, MISSION: 11, COIN: 12, DIGEST: 13, SPORE: 14, RAID: 15, ROBBED: 16, LEVEL: 17, BLOOM: 18, CROWN: 19,
    PAY: 20 };                             // 20 + n: a battle paid n nucleotides, 1 to 9

  function rng(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const eukR = e => 20 + 5 * Math.sqrt(Math.max(0, e));

  class Game {
    constructor(opts) {
      this.duration = opts.duration || 240;
      this.rand = rng(opts.seed === undefined ? 1 : opts.seed);
      this.t = 0;
      this.over = false;
      this.cells = [];
      this.food = [];
      this.nts = [];
      this.features = [];
      this.events = [];
      this.nextId = 1;
      this.wetR = CFG.dishR;
      this.crown = -1; this.bloom = null; this.bloomIn = CFG.bloom.first;
      this.foodAcc = 0; this.ntAcc = 0; this.sugarAcc = 0; this.bactAcc = 0; this.eukAcc = 0;
      this.players = [];
      opts.players.forEach(p => this.addPlayer(p));
      this.placeFeatures();
      for (let i = 0; i < CFG.food.max; i++) this.spawnFood();
      for (let i = 0; i < 25; i++) this.spawnNt();
      for (let i = 0; i < CFG.wild.bact; i++) this.spawnWild(BACT);
      for (let i = 0; i < CFG.wild.euk; i++) this.spawnWild(EUK);
      this.players.forEach(p => this.spawnFounder(p));
      this.recount();
    }

    /* ---------- set-up ---------- */
    addPlayer(p) {
      this.players.push(this.freshPlayer(this.players.length, p));
    }
    freshPlayer(idx, p) {
      const type = TYPES[p.org][p.type] ? p.type : 0;
      return profile({
        idx, name: p.name, org: p.org, bot: !!p.bot,
        ix: 0, iy: 0, offer: null, rare: -1, picks: 0,
        score: 0, nt: 0, lead: null, mission: null, missionIn: 8, lastMission: -1,
        respawn: 0, actCd: 0, count: 0, hosts: 0, cx: 0, cy: 0,   // cx, cy: the unit this player leads
        stats: { births: 0, best: 0, engulfed: 0, infected: 0, matings: 0, missions: 0, raids: 0 },
        brain: null,
      }, p.org, type);
    }
    /* A person takes over a slot mid-match with the organism they chose. */
    replacePlayer(idx, p) {
      this.cells = this.cells.filter(c => c.owner !== idx);
      for (const c of this.cells) { if (c.inf && c.inf.owner === idx) c.inf = null; if (c.mob === idx) c.mob = -1; }
      for (const q of this.players) if (q.mission && q.mission.rival === idx) q.mission = null;
      if (this.crown === idx) this.crown = -1;
      this.players[idx] = this.freshPlayer(idx, p);
      this.spawnFounder(this.players[idx]);
      this.recount();
    }
    id() { this.nextId = this.nextId >= 65000 ? 1 : this.nextId + 1; return this.nextId; }
    emit(k, x, y, owner) { if (this.events.length < 250) this.events.push({ k, x, y, o: owner }); }
    lv(owner, org, name) {
      if (owner < 0) return 0;
      const p = this.players[owner];
      return p.org === org ? p.up[UP[org][name]] : 0;
    }
    /* The lineage of a cell: its player, or its wild strain. Both have type, up (mutation levels), mod (stats) and targets. */
    line(c) { return c.owner >= 0 ? this.players[c.owner] : STRAINS[c.kind][c.strain]; }
    gene(c, name) { const i = UP[c.kind][name]; return i === undefined ? 0 : this.line(c).up[i]; }
    mod(c, stat) { return this.line(c).mod[stat]; }
    /* Can cell a attack (poison, engulf, infect) the class that b belongs to? */
    /* How hard a unit is to beat: its level and its mutations. */
    difficulty(c) { return 1 + CFG.battle.level * (c.lvl - 1) + CFG.battle.gene * this.line(c).up.reduce((a, v) => a + v, 0); }
    /* Winning a battle pays nucleotides by the loser's size and difficulty. Fractions are carried over. */
    payFor(by, c, share) {
      if (by < 0 || by === c.owner) return;
      const p = this.players[by];
      p.due = (p.due || 0) + CFG.battle.pay * CFG.battle.by[p.org] * c.r * this.difficulty(c) * (share || 1);
      const n = Math.floor(p.due);
      if (!n) return;
      p.due -= n; p.nt += n; this.progress(by, 'gather', n);
      this.emit(EV.PAY + Math.min(9, n), c.x, c.y, by);
    }
    /* `eater` holds `prey`. True once it has held on long enough; letting go starts over. */
    held(eater, prey, dt) {
      if (prey.holder !== eater.id || this.t - prey.heldAt > 0.4) { prey.holder = eater.id; prey.grip = 0; }
      prey.heldAt = this.t; prey.grip += dt;
      return prey.grip >= CFG.battle.hold * this.difficulty(prey) * (this.isTarget(eater, prey) ? 1 : CFG.battle.slow);
    }
    isTarget(a, b) { return b.kind !== VIR && (this.line(a).targets & (1 << this.line(b).def.cls)) !== 0; }
    adult(c) { return c.age >= CFG.mature[c.kind]; }

    /* ---------- the dish: one acid spill, one base spill, and three crystals, far apart ---------- */
    founderSpot(i, n) { const a = (i / Math.max(1, n)) * Math.PI * 2 + 0.6; return [Math.cos(a) * CFG.dishR * 0.62, Math.sin(a) * CFG.dishR * 0.62]; }
    placeFeatures() {
      const n = this.players.length, starts = this.players.map((_, i) => this.founderSpot(i, n));
      const want = [[FEATURE.ACID, 120], [FEATURE.BASE, 115], [FEATURE.SUGAR, 48], [FEATURE.COPPER, 52], [FEATURE.SALT, 56]];
      for (const [type, r] of want) {
        for (let t = 0; t < 400; t++) {
          const [x, y] = this.randPos(CFG.dishR * 0.8);
          if (starts.some(q => Math.hypot(q[0] - x, q[1] - y) < r + 130)) continue;
          if (this.features.some(f => Math.hypot(f.x - x, f.y - y) < 380)) continue;
          this.features.push({ type, x, y, r });
          break;
        }
      }
    }
    /* Fraction of the harm from an acid or base spill that gets through a cell's resistance. */
    exposure(c, type) {
      const name = type === FEATURE.ACID ? 'acid' : 'base', l = this.gene(c, name);
      return this.mod(c, name) * Math.max(0, l < 1 ? 1 - 0.45 * l : l < 2 ? 0.55 - 0.35 * (l - 1) : 0.2 - 0.2 * (l - 2));
    }
    inSpill(x, y) { return this.features.some(f => (f.type === FEATURE.ACID || f.type === FEATURE.BASE) && (f.x - x) ** 2 + (f.y - y) ** 2 < f.r * f.r); }
    /* Crystals are solid; each also changes the agar around it. */
    environment(c, dt) {
      for (const f of this.features) {
        const dx = c.x - f.x, dy = c.y - f.y, d = Math.hypot(dx, dy) || 1;
        if (f.type === FEATURE.ACID || f.type === FEATURE.BASE) {
          if (d >= f.r) continue;
          const k = CFG.ph[c.kind] * this.exposure(c, f.type) * dt;
          if (c.kind === VIR) c.life -= k; else if (k) this.hurt(c, k, -1);
          continue;
        }
        if (d < f.r + c.r) { c.x = f.x + dx / d * (f.r + c.r); c.y = f.y + dy / d * (f.r + c.r); if (c.owner < 0) c.wa = Math.atan2(dy, dx); }
        // Copper ions kill bacteria and inactivate virions on contact; eukaryotes buffer them far better.
        if (f.type === FEATURE.COPPER && d < f.r + c.r + 26) {
          if (c.kind === VIR) c.life -= CFG.copper[VIR] * dt; else this.hurt(c, CFG.copper[c.kind] * dt, -1);
        }
      }
    }
    inBrine(c) { return this.features.some(f => f.type === FEATURE.SALT && (f.x - c.x) ** 2 + (f.y - c.y) ** 2 < (f.r + 85) ** 2); }

    randPos(maxR) {
      const a = this.rand() * Math.PI * 2, r = Math.sqrt(this.rand()) * maxR;
      return [Math.cos(a) * r, Math.sin(a) * r];
    }
    spawnFood(x, y) {
      if (x === undefined) [x, y] = this.randPos(this.wetR - 20);
      this.food.push({ id: this.id(), x, y });
    }
    spawnNt(x, y) {
      if (x === undefined) [x, y] = this.randPos(this.wetR - 20);
      if (this.nts.length < 140) this.nts.push({ id: this.id(), x, y });
    }
    spawnWild(kind, x, y, strain) {
      if (x === undefined) [x, y] = this.randPos(this.wetR - 50);
      const c = this.addCell(kind, WILD, x, y, kind === EUK ? 1 + this.rand() * 4 : 0);
      if (strain === undefined) {
        // Mutant strains become more common as the match goes on.
        const list = STRAINS[kind], k = 0.6 + this.t / this.duration, plain = TYPES[kind].length;
        let roll = this.rand() * list.reduce((n, q, i) => n + q.w * (i >= plain ? k : 1), 0);
        strain = 0;
        while (strain < list.length - 1 && (roll -= list[strain].w * (strain >= plain ? k : 1)) > 0) strain++;
      }
      // Wild cells evolve too: later arrivals start at a higher level.
      c.lvl = 1; c.xp = 1 + CFG.level.gain * (this.t / this.duration) * (0.5 + 0.5 * this.rand());
      c.strain = strain; this.levelUp(c, true); c.age = 99; c.hp = this.maxHp(c); this.resize(c);
      return c;
    }
    maxHp(c) {
      if (c.kind === VIR) return 1;
      return (c.kind === BACT ? 5 : 32 + c.e + 14 * this.gene(c, 'pellicle')) * this.mod(c, 'hp') * (1 + CFG.level.hp * (c.lvl - 1));
    }
    /* Daughter cells are born small and grow into adults. */
    resize(c) {
      const k = Math.min(1, c.age / CFG.mature[c.kind]);
      c.r = c.kind === BACT ? 11 * (0.72 + 0.28 * k) : c.kind === EUK ? eukR(c.e) * (0.78 + 0.22 * k) : 9;
      c.r *= 1 + CFG.level.size * (c.lvl - 1);
    }
    /* Wild cells gain levels with time and with every meal. From level 3, a plain one may turn into a mutant strain of its type. */
    levelUp(c, quiet) {
      const to = Math.min(CFG.level.max, Math.floor(c.xp));
      while (c.lvl < to) {
        c.lvl++;
        const mutants = STRAINS[c.kind].map((q, i) => i).filter(i => STRAINS[c.kind][i].type === STRAINS[c.kind][c.strain].type && STRAINS[c.kind][i].name);
        if (c.lvl === 3 && !STRAINS[c.kind][c.strain].name && mutants.length && this.rand() < 0.6) c.strain = mutants[Math.floor(this.rand() * mutants.length)];
        if (!quiet) { c.hp = this.maxHp(c); this.resize(c); this.emit(EV.LEVEL, c.x, c.y, WILD); }
      }
    }
    addCell(kind, owner, x, y, e) {
      const c = {
        id: this.id(), kind, owner, x, y, vx: 0, vy: 0, e: e || 0, r: 9, hp: 1,
        cd: 0, lvl: 1, xp: 1, age: 0, dormant: 0, spored: false, inf: null, immune: 0, strain: 0, mob: -1, seek: null, seekIn: this.rand() * 0.6, life: 0, shield: 0, wa: this.rand() * 6.28, dead: false,
      };
      if (kind === VIR) c.life = CFG.virionLife * (1 + 0.35 * this.gene(c, 'capsid')) * this.mod(c, 'life');
      this.resize(c);
      c.hp = this.maxHp(c);
      this.cells.push(c);
      return c;
    }
    spawnFounder(p) {
      let [x, y] = this.founderSpot(p.idx, this.players.length);
      if (this.t > 0) {
        for (let t = 0; t < 40; t++) {
          [x, y] = this.randPos(this.wetR * 0.7);
          if (!this.features.some(f => Math.hypot(f.x - x, f.y - y) < f.r + 110)) break;
        }
      }
      const c = this.addCell(p.org, p.idx, x, y, p.org === EUK ? 3 : 0);
      c.shield = 4; c.age = 99; this.resize(c);
      p.lead = c;
      if (p.org === VIR) c.life = 75;
      for (let i = 0; i < 5; i++) {
        const b = this.rand() * 6.28, d = 130 + this.rand() * 130;
        if (i < 3) { const [k, s] = this.preyOf(p); this.spawnWild(k, x + Math.cos(b) * d, y + Math.sin(b) * d, s); }
        this.spawnFood(x + Math.cos(b + 1) * d, y + Math.sin(b + 1) * d);
      }
      p.cx = x; p.cy = y;
      this.emit(EV.SPAWN, x, y, p.idx);
    }

    /* A plain wild strain [kind, strain] that this player can attack or infect. */
    preyOf(p) {
      const all = [];
      TYPES.slice(0, 2).forEach((list, k) => list.forEach((q, i) => { if (p.targets & (1 << q.cls) && !(p.org === EUK && k === EUK)) all.push([k, i]); }));
      return all[Math.floor(this.rand() * all.length)];
    }

    /* ---------- player commands ---------- */
    setInput(idx, x, y) {
      const p = this.players[idx];
      if (!p || !isFinite(x) || !isFinite(y)) return;
      const m = Math.hypot(x, y);
      p.ix = m > 1 ? x / m : x; p.iy = m > 1 ? y / m : y;
    }
    /* ---------- mutations ---------- */
    price(p) { return CFG.price.first + CFG.price.step * p.picks; }
    canTake(p, u) { return u >= 0 && u < UPGRADES[p.org].length && p.taken[u] < CFG.upgradeMax && p.up[u] < 3; }
    /* With enough nucleotides, three mutations are drawn. Hoarding far more adds a stronger, random fourth. */
    draw(p) {
      if (p.offer && p.offer.some(u => !this.canTake(p, u))) { p.offer = null; p.rare = -1; }
      if (p.rare >= 0 && !this.canTake(p, p.rare)) p.rare = -1;
      const open = () => UPGRADES[p.org].map((_, i) => i).filter(i => this.canTake(p, i) && !(p.offer && p.offer.includes(i)));
      if (!p.offer && p.nt >= this.price(p)) {
        const pool = open(), out = [];
        while (out.length < 3 && pool.length) out.push(pool.splice(Math.floor(this.rand() * pool.length), 1)[0]);
        if (out.length) p.offer = out;
      }
      if (p.offer && p.rare < 0 && p.nt >= CFG.rareAt * this.price(p)) {
        const pool = open();
        if (pool.length) p.rare = pool[Math.floor(this.rand() * pool.length)];
      }
    }
    mutate(p, u, level) { p.up[u] += level; p.taken[u]++; restat(p, p.org); }
    /* Take one of the offered mutations. */
    buy(idx, u) {
      const p = this.players[idx];
      if (!p || this.over || !p.offer || !Number.isInteger(u) || p.nt < this.price(p)) return false;
      const rare = u === p.rare;
      if ((!rare && !p.offer.includes(u)) || !this.canTake(p, u)) return false;
      p.nt -= this.price(p); p.picks++;
      this.mutate(p, u, rare ? CFG.rareLevel : 1);
      p.offer = null; p.rare = -1;
      this.draw(p);
      return true;
    }
    /* A gene gained without buying it, through mating or conjugation. It brings its cost along. */
    gainGene(p, from) {
      const open = UPGRADES[p.org].map((_, i) => i).filter(i => this.canTake(p, i) && Math.floor(from[i]) > p.up[i]);
      if (!open.length) return false;
      this.mutate(p, open[Math.floor(this.rand() * open.length)], 1);
      return true;
    }
    award(idx, pts) { if (idx >= 0) this.players[idx].score += pts; }

    /* ---------- missions: one at a time per player, paid in nucleotides ---------- */
    newMission(p) {
      const l = p.lead;
      let type, m = null;
      for (let t = 0; t < 8 && !m; t++) {
        do type = Math.min(4, Math.floor(this.rand() * 6)); while (type === p.lastMission);
        const name = MISSIONS[type];
        m = { type, n: 0, goal: 1, left: CFG.mission.secs[name], reward: CFG.mission.reward[name], x: 0, y: 0, touched: false, rival: -1 };
        if (name === 'rival') {                                   // take down units of a rival this lineage can attack
          const foes = this.players.filter(q => q !== p && q.org !== VIR && (p.targets & (1 << q.def.cls)));
          if (!foes.length) { m = null; continue; }
          m.rival = foes[Math.floor(this.rand() * foes.length)].idx;
          m.goal = (this.players[m.rival].org === EUK ? 2 : 4) - (p.org === BACT ? 1 : 0);   // bacteria kill slowly
        } else if (name === 'race') {
          const acid = this.features.filter(f => (f.type === FEATURE.ACID || f.type === FEATURE.BASE) && Math.hypot(f.x, f.y) + f.r < this.wetR)
            .sort((a, b) => Math.hypot(a.x - l.x, a.y - l.y) - Math.hypot(b.x - l.x, b.y - l.y))[0];
          if (!acid) { m = null; continue; }
          const d = Math.hypot(acid.x - l.x, acid.y - l.y) || 1, k = (acid.r + 80) / d;
          m.x = acid.x + (acid.x - l.x) * k; m.y = acid.y + (acid.y - l.y) * k;
          if (Math.hypot(m.x, m.y) > this.wetR - 50 || this.features.some(f => f !== acid && Math.hypot(f.x - m.x, f.y - m.y) < f.r + 70)) m = null;
        } else if (name === 'mob') {
          let x, y;
          for (let q = 0; q < 30; q++) {
            const a = this.rand() * 6.28;
            x = l.x + Math.cos(a) * 430; y = l.y + Math.sin(a) * 430;
            if (Math.hypot(x, y) < this.wetR - 120 && !this.features.some(f => Math.hypot(f.x - x, f.y - y) < f.r + 130)) break;
            x = undefined;
          }
          if (x === undefined) { m = null; continue; }
          const [kind, strain] = this.preyOf(p), size = kind === EUK ? 5 : 9;
          m.goal = p.org === BACT ? (kind === EUK ? 1 : 3) : kind === EUK ? 3 : 5; m.cls = TYPES[kind][strain].cls; m.x = x; m.y = y;
          for (let i = 0; i < size; i++) {
            const a = i / size * 6.28, c = this.spawnWild(kind, x + Math.cos(a) * 55, y + Math.sin(a) * 55, strain);
            c.mob = p.idx; c.xp = c.lvl = Math.min(c.lvl, 2); c.strain = strain; this.resize(c); c.hp = this.maxHp(c);
          }
        } else m.goal = name === 'gather' ? 10 : [5, 6, 3][p.org];
      }
      p.mission = m; p.missionIn = 1;
      if (m) p.lastMission = m.type;
    }
    progress(idx, name, by) {
      const m = idx >= 0 && this.players[idx].mission;
      if (m && MISSIONS[m.type] === name) m.n += by || 1;
    }
    /* A player's lineage killed, engulfed or infected this cell. */
    credit(idx, c) { if (idx >= 0 && c.mob === idx) { c.mob = -1; this.progress(idx, 'mob'); } }
    runMission(p, dt) {
      const m = p.mission;
      if (!m) {
        if ((p.missionIn -= dt) <= 0 && p.lead && this.duration - this.t > 25) this.newMission(p);
        return;
      }
      m.left -= dt;
      const name = MISSIONS[m.type], l = p.lead;
      if (name === 'race' && l) {
        if (this.inSpill(l.x, l.y)) m.touched = true;
        if (m.touched && Math.hypot(l.x - m.x, l.y - m.y) < 55 + l.r) m.n = 1;
      } else if (name === 'mob') {
        let n = 0, x = 0, y = 0;
        for (const c of this.cells) if (c.mob === p.idx && !c.dead) { n++; x += c.x; y += c.y; }
        if (n) { m.x = x / n; m.y = y / n; }
        if (n < m.goal - m.n) m.left = 0;                       // others got there first
      }
      if (name === 'rival') { const q = this.players[m.rival]; m.x = q.cx; m.y = q.cy; }
      const won = m.n >= m.goal;
      if (!won && m.left > 0) return;
      if (won) { p.nt += m.reward; p.stats.missions++; this.emit(EV.MISSION, p.cx, p.cy, p.idx); }
      for (const c of this.cells) if (c.mob === p.idx) c.mob = -1;
      p.mission = null; p.missionIn = CFG.mission.gap;
    }

    /* ---------- competition between players ---------- */
    /* Lineage `by` destroyed a rival's unit: points, stolen nucleotides, and a bounty if that rival is in the lead. */
    raid(by, c) {
      if (by < 0 || c.owner < 0 || by === c.owner) return;
      const p = this.players[by], q = this.players[c.owner], led = q.lead === c, k = c.owner === this.crown ? CFG.raid.bounty : 1;
      this.award(by, (CFG.raid.of[c.kind] + (led ? CFG.raid.lead : 0)) * CFG.raid.by[p.org] * k);
      const loot = Math.min(q.nt, led ? Math.max(3, Math.round(q.nt * CFG.raid.steal)) : this.rand() < CFG.raid.loot[c.kind] ? 1 : 0);
      q.nt -= loot; p.nt += loot;
      if (c.kind !== VIR) p.stats.raids++;
      if (p.mission && p.mission.rival === c.owner && c.kind !== VIR) this.progress(by, 'rival');
      if (led && loot > 0) { this.emit(EV.RAID, c.x, c.y, by); this.emit(EV.ROBBED, c.x, c.y, c.owner); }
    }
    /* Fog of war: a player learns about a spill or crystal only when its own units come near it. */
    look() {
      for (const p of this.players) p.known = p.known || new Set();
      for (const c of this.cells) {
        const o = c.inf ? c.inf.owner : c.owner;
        if (c.dead || o < 0) continue;
        const p = this.players[o], v = c === p.lead ? CFG.vision.lead : CFG.vision.kin;
        for (const f of this.features) if (!p.known.has(f) && Math.hypot(f.x - c.x, f.y - c.y) < v + f.r) p.known.add(f);
      }
    }
    /* The player in front wears a crown: everyone can see where it is, and raiding it pays double. */
    crownStep() {
      if (this.t < CFG.crownFrom || this.players.length < 2) return;
      let best = this.crown;
      for (const p of this.players) if (best < 0 || p.score > this.players[best].score + 3) best = p.idx;   // a small margin keeps it from flickering
      if (best === this.crown || this.players[best].score <= 0) return;
      this.crown = best;
      this.emit(EV.CROWN, this.players[best].cx, this.players[best].cy, best);
    }
    /* A nutrient bloom opens at a place about equally far from everyone. The lineage with the most units inside earns from it. */
    bloomStep(dt) {
      const B = CFG.bloom;
      if (!this.bloom) {
        if ((this.bloomIn -= dt) > 0 || this.duration - this.t < 20) return;
        let best = null, bs = Infinity;
        for (let i = 0; i < 30; i++) {
          const [x, y] = this.randPos(this.wetR * 0.72);
          if (this.features.some(f => Math.hypot(f.x - x, f.y - y) < f.r + B.r + 30)) continue;
          const d = this.players.map(p => Math.hypot(p.cx - x, p.cy - y)), spread = Math.max(...d) - Math.min(...d);
          if (spread < bs) { bs = spread; best = [x, y]; }
        }
        if (!best) { this.bloomIn = 5; return; }
        this.bloom = { x: best[0], y: best[1], r: B.r, left: B.secs, holder: -1, acc: 0, food: 0 };
        this.emit(EV.BLOOM, best[0], best[1], WILD);
        return;
      }
      const b = this.bloom, sum = this.players.map(() => 0);
      b.left -= dt;
      if (b.left <= 0 || Math.hypot(b.x, b.y) > this.wetR) { this.bloom = null; this.bloomIn = B.gap; return; }
      b.food += 5 * dt;
      while (b.food >= 1) { b.food--; const a = this.rand() * 6.28, d = Math.sqrt(this.rand()) * b.r; this.spawnFood(b.x + Math.cos(a) * d, b.y + Math.sin(a) * d); }
      for (const c of this.cells) {
        if (c.dead || (c.x - b.x) ** 2 + (c.y - b.y) ** 2 > b.r * b.r) continue;
        if (c.owner >= 0) sum[c.owner] += CFG.presence[c.kind];
        if (c.inf) sum[c.inf.owner] += 2;
      }
      const top = Math.max(...sum), tied = sum.filter(v => v === top).length > 1;
      b.holder = top > 0 && !tied ? sum.indexOf(top) : -1;
      if (b.holder < 0) return;
      this.award(b.holder, B.points * dt);
      b.acc += B.nt * dt;
      if (b.acc >= 1) { b.acc--; this.players[b.holder].nt++; }
    }

    /* ---------- the unit a player leads ---------- */
    /* When it dies, the closest relative takes over; a virus without virions leads from inside a host. */
    succession(p) {
      const l = p.lead;
      if (l && !l.dead && (l.owner === p.idx || (l.inf && l.inf.owner === p.idx))) return;
      const near = ok => {
        let best = null, bd = Infinity;
        for (const c of this.cells) {
          if (c.dead || !ok(c)) continue;
          const d = (c.x - p.cx) ** 2 + (c.y - p.cy) ** 2;
          if (d < bd) { bd = d; best = c; }
        }
        return best;
      };
      p.lead = near(c => c.owner === p.idx) || near(c => c.inf && c.inf.owner === p.idx);
      if (l && p.lead) { p.lead.shield = Math.max(p.lead.shield, 1.2); this.emit(EV.LEAD, p.lead.x, p.lead.y, p.idx); }
    }

    capOf(p) { return CFG.cap[p.org] + (p.org === BACT ? 6 * p.up[UP[BACT].quorum] : 0); }
    fissionCost(o) { return CFG.fissionCost * Math.pow(0.86, this.lv(o, BACT, 'metabolism')) * this.players[o].mod.cost; }
    mitosisCost(o) { return CFG.mitosisCost * Math.pow(0.88, this.lv(o, EUK, 'cyclin')) * this.players[o].mod.cost; }
    latentTime(host, o) {
      return CFG.latent[host.kind] * Math.pow(0.84, this.lv(o, VIR, 'replicase')) * this.players[o].mod.latent
        * (this.players[o].def.targets.includes(this.line(host).def.cls) ? 1 : CFG.battle.slowInfect);   // a host opened up by Host jump suits the virus less
    }

    findMates(p) {
      let best = null, bd = 1e9;
      for (const a of this.cells) {
        if (a.dead || a.owner !== p.idx || a.kind !== EUK || a.e < CFG.mateCost || !this.adult(a)) continue;
        for (const b of this.cells) {
          if (b.dead || b.kind !== EUK || b.owner === p.idx || !this.adult(b)) continue;
          const d = Math.hypot(a.x - b.x, a.y - b.y) - a.r - b.r;
          if (d < CFG.mateRange && d < bd) { bd = d; best = [a, b]; }
        }
      }
      return best;
    }
    findRecruits(p) {
      const mine = this.cells.filter(c => c.owner === p.idx && c.kind === BACT && !c.dead), out = [];
      if (!mine.length) return out;
      for (const b of this.cells) {
        if (b.dead || b.kind !== BACT || b.owner === p.idx || b.inf || b.dormant > 0) continue;
        if (mine.some(a => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 < CFG.conjRange ** 2)) out.push(b);
      }
      return out;
    }
    /* What the action button would do right now. mode: 0 nothing, 1 main action, 2 mate. */
    actionState(idx) {
      const p = this.players[idx];
      if (p.org === BACT) {
        const cd = CFG.conjCd * Math.pow(0.78, p.up[UP[BACT].pilus]);
        return { mode: p.actCd <= 0 && this.findRecruits(p).length ? 1 : 0, frac: Math.max(0, 1 - p.actCd / cd) };
      }
      if (p.org === EUK) {
        let e = 0;
        for (const c of this.cells) if (c.owner === idx && c.kind === EUK && this.adult(c)) e = Math.max(e, c.e);
        const need = this.mitosisCost(idx);
        if (p.actCd <= 0 && this.findMates(p)) return { mode: 2, frac: 1 };
        return { mode: e >= need ? 1 : 0, frac: Math.min(1, e / need) };
      }
      let f = 0;
      for (const c of this.cells) if (c.inf && c.inf.owner === idx) f = Math.max(f, c.inf.t / this.latentTime(c, idx));
      return { mode: f >= 0.3 ? 1 : 0, frac: Math.min(1, f) };
    }
    action(idx) {
      const p = this.players[idx];
      if (!p || this.over) return false;
      if (p.org === BACT) return this.conjugate(p);
      if (p.org === EUK) return this.divideOrMate(p);
      let any = false;
      for (const c of this.cells.slice()) {
        if (!c.dead && c.inf && c.inf.owner === idx && c.inf.t >= 0.3 * this.latentTime(c, idx)) { this.lyse(c); any = true; }
      }
      return any;
    }
    /* Conjugation: wild bacteria take up the player's plasmid and join; a rival colony gives up a copy of a gene. */
    conjugate(p) {
      if (p.actCd > 0) return false;
      const near = this.findRecruits(p);
      if (!near.length) return false;
      let room = Math.min(3 + 2 * p.up[UP[BACT].pilus], this.capOf(p) - p.count);
      const rivals = new Set();
      let did = false;
      for (const b of near) {
        if (b.owner >= 0) { rivals.add(b.owner); continue; }
        if (room-- <= 0) continue;
        // Plasmids travel both ways: a recruit from a mutant strain may pass on its gene.
        const genes = STRAINS[BACT][b.strain].up;
        if (genes.some(v => v) && this.rand() < 0.4) this.gainGene(p, genes);
        this.credit(p.idx, b);
        b.owner = p.idx; b.strain = 0; b.mob = -1; b.lvl = b.xp = 1; this.resize(b); b.hp = this.maxHp(b); b.e = 0; b.spored = false; p.count++; did = true;
        this.emit(EV.CONJ, b.x, b.y, p.idx);
        this.award(p.idx, 1);
      }
      for (const r of rivals) {
        if (!this.gainGene(p, this.players[r].up)) continue;
        did = true;
        this.emit(EV.CONJ, p.cx, p.cy, p.idx);
        break;
      }
      if (did) p.actCd = CFG.conjCd * Math.pow(0.78, p.up[UP[BACT].pilus]);
      return did;
    }
    divideOrMate(p) {
      const pair = p.actCd <= 0 ? this.findMates(p) : null;
      if (pair) {
        const [a, b] = pair;
        a.e -= CFG.mateCost / 2; a.hp = Math.min(a.hp, this.maxHp(a));
        p.actCd = CFG.mateCd * Math.pow(0.78, p.up[UP[EUK].meiosis]);
        p.stats.matings++;
        const x = (a.x + b.x) / 2, y = (a.y + b.y) / 2;
        this.birth(p, EUK, x, y, 3 + 2 * p.up[UP[EUK].meiosis]);
        this.emit(EV.MATE, x, y, p.idx);
        // Recombination: each lineage can take over a mutation that its partner has and it lacks.
        const theirs = b.owner >= 0 ? this.players[b.owner].up : STRAINS[EUK][b.strain].up, own = p.up.slice();
        this.gainGene(p, theirs);
        if (b.owner >= 0) this.gainGene(this.players[b.owner], own);
        return true;
      }
      let best = null;
      for (const c of this.cells) if (!c.dead && c.owner === p.idx && c.kind === EUK && this.adult(c) && (!best || c.e > best.e)) best = c;
      if (p.lead && p.lead.kind === EUK && this.adult(p.lead) && p.lead.e >= this.mitosisCost(p.idx)) best = p.lead;
      const need = this.mitosisCost(p.idx);
      if (!best || best.e < need) return false;
      const e = (best.e - need * 0.5) / 2;
      best.e = e; this.resize(best); best.hp = Math.min(best.hp, this.maxHp(best));
      const a = this.rand() * 6.28;
      this.birth(p, EUK, best.x + Math.cos(a) * best.r, best.y + Math.sin(a) * best.r, e);
      this.emit(EV.MITOSIS, best.x, best.y, p.idx);
      return true;
    }
    /* New unit for a lineage. Past the colony cap it still scores, but drifts off as a wild cell. */
    birth(p, kind, x, y, e) {
      const full = p.count >= this.capOf(p);
      p.stats.births++;
      this.award(p.idx, [CFG.points.bact, CFG.points.euk, CFG.points.vir][kind] * (full ? CFG.dispersal : 1));
      if (full) {
        const wild = this.cells.reduce((n, c) => n + (c.owner < 0 && c.kind === kind ? 1 : 0), 0);
        if (kind === VIR || wild >= (kind === BACT ? CFG.wild.bactMax : 10)) return null;
        const c = this.addCell(kind, WILD, x, y, e);
        c.strain = p.type;                                       // it stays the same type
        return c;
      }
      p.count++;
      p.stats.best = Math.max(p.stats.best, p.count);
      return this.addCell(kind, p.idx, x, y, e);
    }

    /* ---------- infection ---------- */
    /* Only cells of a virus's host class can recognize it; they may digest it before its genome gets in. */
    resist(host, virusOwner) {
      const base = 0.1 + 0.28 * this.gene(host, host.kind === BACT ? 'crispr' : 'rnai') * this.mod(host, 'immune');
      return Math.min(0.85, base + CFG.level.resist * (host.lvl - 1)) * Math.pow(0.65, this.lv(virusOwner, VIR, 'anticrispr'));
    }
    canInfect(owner, host) {
      if (host.inf || host.shield > 0 || host.immune > 0 || host.dormant > 0) return false;
      return (this.players[owner].targets & (1 << this.line(host).def.cls)) !== 0;
    }
    /* Hidden: a virus is obscured from every cell outside its host classes, unless that lineage has Pattern receptors. */
    hiddenFrom(p, v) {
      return v.kind === VIR && v.owner !== p.idx && p.org !== VIR && !(this.line(v).targets & (1 << p.def.cls)) && !(p.org === EUK && p.up[UP[EUK].receptors] > 0);
    }
    digest(host, v) {
      v.dead = true;
      this.raid(host.owner, v); this.payFor(host.owner, v);
      if (host.kind === EUK) this.feedEuk(host, 0.8); else host.e += 0.4;
      this.emit(EV.DIGEST, host.x, host.y, host.owner);
    }
    infect(v, host) {
      if (this.rand() < this.resist(host, v.owner)) { this.digest(host, v); return; }
      v.dead = true;
      host.inf = { owner: v.owner, t: 0 };
      const p = this.players[v.owner];
      if (p.lead === v) p.lead = host;                          // now leading from inside the host
      this.credit(v.owner, host);
      p.stats.infected++;
      this.award(v.owner, CFG.points.infect);
      this.emit(EV.INFECT, host.x, host.y, v.owner);
      if (host.owner < 0 && this.rand() < 0.3 * p.up[UP[VIR].prophage]) {
        const twin = this.addCell(host.kind, WILD, host.x + 14, host.y + 8, host.kind === EUK ? 1 : 0);
        twin.strain = host.strain;
        twin.inf = { owner: v.owner, t: 0 };
      }
    }
    lyse(host) {
      const o = host.inf.owner, p = this.players[o];
      const f = Math.min(1, host.inf.t / this.latentTime(host, o));
      const size = CFG.burst[host.kind] * (1 + 0.2 * p.up[UP[VIR].burst]) * p.mod.burst * (1 + 0.1 * (host.lvl - 1));
      // Virions accumulate roughly linearly after the eclipse period, so waiting pays.
      const n = Math.max(1, Math.round(size * f));
      const led = p.lead === host;
      host.inf = null;
      this.progress(o, 'craft');
      for (let i = 0; i < n; i++) {
        const a = (i / n) * 6.28 + this.rand(), s = 160 + this.rand() * 170;
        const v = this.birth(p, VIR, host.x + Math.cos(a) * 8, host.y + Math.sin(a) * 8, 0);
        if (v) { v.vx = Math.cos(a) * s; v.vy = Math.sin(a) * s; if (led && p.lead === host) p.lead = v; }
      }
      this.emit(EV.LYSIS, host.x, host.y, o);
      if (host.kind === BACT || host.owner < 0) this.kill(host, o, true);
      else { this.payFor(o, host, 0.5); host.immune = CFG.immunity; this.hurt(host, CFG.lysisDamage, o); }
    }

    /* ---------- damage ---------- */
    hurt(c, dmg, by) {
      if (c.dead || c.shield > 0) return;
      if (c.kind === BACT) dmg *= Math.pow(0.78, this.gene(c, 'biofilm'));
      if (c.dormant > 0) return;
      c.hp -= dmg * this.mod(c, 'hurt');
      if (c.hp <= 0 && this.line(c).def.spore && !c.spored) {   // sporulation: once per cell, dormancy instead of death
        c.spored = true; c.dormant = 6; c.hp = this.maxHp(c) * 0.5; c.inf = null;
        this.emit(EV.SPORE, c.x, c.y, c.owner);
        return;
      }
      if (c.hp <= 0) this.kill(c, by, false);
    }
    kill(c, by, lysed) {
      if (c.dead) return;
      c.dead = true;
      if (c.kind === VIR) return;
      this.emit(EV.DEATH, c.x, c.y, c.owner);
      this.credit(by, c);
      if (by >= 0 && by !== c.owner) this.payFor(by, c); else this.spillDna(c);      // the winner takes the DNA; otherwise anyone can
      if (by >= 0 && by !== c.owner && !lysed) this.award(by, (c.kind === BACT ? CFG.points.killBact : CFG.points.killEuk) + 0.5 * (c.lvl - 1));
      this.raid(by, c);
      const n = c.kind === BACT ? 1 : 5;
      if (this.food.length < CFG.food.max + 60) {
        for (let i = 0; i < n; i++) this.spawnFood(c.x + (this.rand() - 0.5) * c.r * 2, c.y + (this.rand() - 0.5) * c.r * 2);
      }
    }
    /* Dead cells release their DNA: nucleotides anyone can pick up. */
    spillDna(c) {
      const n = (c.kind === EUK ? 1 + (this.rand() < 0.5) : this.rand() < 0.25 ? 1 : 0) + Math.floor((c.lvl - 1) * 0.6);   // higher levels carry more
      for (let i = 0; i < n; i++) this.spawnNt(c.x + (this.rand() - 0.5) * 50, c.y + (this.rand() - 0.5) * 50);
    }
    feedEuk(c, amt) {
      c.e = Math.min(26, c.e + amt * (1 + 0.2 * this.gene(c, 'mitochondria')) * this.mod(c, 'gain'));
      const lyso = this.gene(c, 'lysosomes');
      c.hp = Math.min(this.maxHp(c), c.hp + amt * (0.7 + lyso));
      this.resize(c);
    }

    /* ---------- contact between two cells ---------- */
    push(a, b, d, k) {
      const o = (a.r + b.r - d) * k, nx = d > 0.01 ? (b.x - a.x) / d : 1, ny = d > 0.01 ? (b.y - a.y) / d : 0;
      const ma = b.r * b.r / (a.r * a.r + b.r * b.r);
      a.x -= nx * o * ma; a.y -= ny * o * ma;
      b.x += nx * o * (1 - ma); b.y += ny * o * (1 - ma);
    }
    toxicity(c) { const t = this.gene(c, 'toxin'); return (c.owner < 0 ? 0.8 * t * (1 + CFG.level.harm * (c.lvl - 1)) : 1.2 * (1 + 0.8 * t)) * (this.adult(c) ? 1 : 0.5); }
    /* Poison works fully on target classes, and barely on others. */
    poison(a, b, dt) {
      const t = this.toxicity(a);
      if (!t || a.dormant > 0 || b.shield > 0) return;
      if (a.owner >= 0) { if (a.e > 0) a.e = Math.max(0, a.e - CFG.battle.toxinCost * dt); else a.hp = Math.max(0.5, a.hp - CFG.battle.toxinCost * dt); }   // making toxin costs energy, then health
      this.hurt(b, t * (this.isTarget(a, b) ? 1 : 0.2) * dt, a.owner);
    }
    /* Prey fights back. A struggle hurts, but never kills the winner. */
    wound(c, dmg) { c.hp = Math.max(Math.min(c.hp, 3), c.hp - dmg); }
    contact(a, b, d, dt) {
      if (a.kind > b.kind) { const t = a; a = b; b = t; }
      const same = a.owner === b.owner;
      if (b.kind === VIR) {
        if (a.kind === VIR) { if (same) this.push(a, b, d, 0.2); return; }
        if (this.canInfect(b.owner, a)) { if (this.adult(b)) this.infect(b, a); return; }
        if (a.owner === b.owner || a.inf || a.immune > 0) return;
        if (this.line(b).targets & (1 << this.line(a).def.cls)) return;
        // Not a host: they collide. The virus scratches the cell, which can hit back only if its receptors give the virus away.
        this.push(a, b, d, 0.5);
        this.hurt(a, (a.kind === BACT ? 0.35 : 1.1) * dt, b.owner);
        b.life -= dt;                                              // scraping along the wrong cell wears the capsid out
        if (!a.dead && b.cd <= 0) {
          b.cd = 0.8;
          if (this.rand() < 0.3 * this.gene(a, 'receptors')) this.digest(a, b);
        }
        return;
      }
      if (same) { this.push(a, b, d, 0.4); return; }
      if (a.kind === BACT && b.kind === BACT) {
        this.push(a, b, d, 0.3);
        this.poison(a, b, dt);
        if (!a.dead && !b.dead) this.poison(b, a, dt);
        return;
      }
      if (a.kind === BACT) {                                       // b is a eukaryote
        this.poison(a, b, dt);
        if (b.dead) return;
        if (a.dormant > 0 || (b.owner < 0 && !(this.line(b).def.hunts && this.isTarget(b, a)))) { this.push(a, b, d, 0.3); return; }   // not its food
        if (b.cd > 0 || a.shield > 0) return;
        if (!this.held(b, a, dt)) { a.vx *= 0.9; a.vy *= 0.9; return; }
        const fit = this.isTarget(b, a) ? 1 : CFG.battle.slow;
        b.cd = (b.owner < 0 ? 3 : CFG.engulfCd) * Math.sqrt(fit) * Math.pow(0.75, this.gene(b, 'lysosomes')) / (1 + CFG.level.harm * (b.lvl - 1));
        if (this.rand() < 0.28 * this.gene(a, 'capsule')) { this.emit(EV.RESIST, a.x, a.y, a.owner); return; }
        a.dead = true;
        this.raid(b.owner, a);
        if (b.owner < 0) { b.xp += CFG.level.meal; this.levelUp(b); }
        this.credit(b.owner, a);
        this.payFor(b.owner, a);
        this.feedEuk(b, CFG.prey);
        if (b.owner >= 0) this.wound(b, CFG.battle.wound[0] * this.difficulty(a));
        this.emit(EV.ENGULF, a.x, a.y, b.owner);
        if (b.owner >= 0) { this.players[b.owner].stats.engulfed++; this.progress(b.owner, 'craft'); this.award(b.owner, CFG.points.engulf); }
        return;
      }
      // Two eukaryotes: the clearly larger one bites; otherwise they jostle.
      this.push(a, b, d, 0.3);
      const big = a.r > b.r ? a : b, small = big === a ? b : a;
      if ((big.owner < 0 && !(this.line(big).def.hunts && big.lvl >= 3)) || big.r < small.r * 1.15 || big.cd > 0 || (big.owner < 0 && !this.isTarget(big, small))) return;
      big.cd = 1.1 * (this.isTarget(big, small) ? 1 : CFG.battle.slow) * Math.pow(0.75, this.gene(big, 'lysosomes'));
      this.hurt(small, big.owner < 0 ? 8 * (1 + CFG.level.harm * (big.lvl - 1)) : 11, big.owner);
      this.feedEuk(big, small.dead ? 4 : 0.8);
      if (big.owner >= 0) this.wound(big, CFG.battle.wound[1] * this.difficulty(small));
      this.emit(EV.ENGULF, small.x, small.y, big.owner);
    }

    /* ---------- main step ---------- */
    recount() {
      for (const p of this.players) { p.count = 0; p.hosts = 0; }
      for (const c of this.cells) {
        if (c.dead) continue;
        if (c.owner >= 0) this.players[c.owner].count++;
        if (c.inf) this.players[c.inf.owner].hosts++;
      }
      for (const p of this.players) {
        this.succession(p);
        if (p.lead) { p.cx = p.lead.x; p.cy = p.lead.y; }
      }
    }
    step(dt) {
      if (this.over) return;
      this.t += dt;
      const prog = this.t / this.duration;
      if (prog > CFG.shrinkFrom) {
        const k = Math.min(1, (prog - CFG.shrinkFrom) / (0.95 - CFG.shrinkFrom));
        this.wetR = CFG.dishR * (1 - (1 - CFG.shrinkTo) * k);
      }
      this.replenish(dt);
      this.recount();

      for (const p of this.players) {
        if (p.actCd > 0) p.actCd -= dt;
        if (!p.count && !p.hosts) {
          p.respawn += dt;
          if (p.respawn >= CFG.respawn) { p.respawn = 0; this.spawnFounder(p); p.count = 1; }
        } else p.respawn = 0;
        this.runMission(p, dt);
        this.draw(p);
      }

      this.crownStep();
      if ((this.lookIn = (this.lookIn || 0) - dt) <= 0) { this.lookIn = 0.3; this.look(); }
      this.bloomStep(dt);

      const live = this.cells;
      for (let i = 0, n = live.length; i < n; i++) if (!live[i].dead) this.moveCell(live[i], dt);
      this.collide(dt);
      this.eat(dt);
      for (let i = 0, n = live.length; i < n; i++) if (!live[i].dead) this.lifeCycle(live[i], dt);

      this.cells = this.cells.filter(c => !c.dead);
      this.recount();
      if (this.t >= this.duration) this.over = true;
    }
    replenish(dt) {
      const wet = (this.wetR / CFG.dishR) ** 2;
      this.food = this.food.filter(f => !f.gone && f.x * f.x + f.y * f.y < this.wetR * this.wetR);
      this.foodAcc += CFG.food.perSec * dt * Math.max(0.45, wet);
      while (this.foodAcc >= 1) { this.foodAcc--; if (this.food.length < CFG.food.max * Math.max(0.35, wet)) this.spawnFood(); }
      this.nts = this.nts.filter(f => !f.gone && f.x * f.x + f.y * f.y < this.wetR * this.wetR);
      this.ntAcc += CFG.nt.perSec * dt;
      if (this.ntAcc >= 1) { this.ntAcc--; if (this.nts.length < CFG.nt.max) this.spawnNt(); }
      this.sugarAcc += 2.2 * dt;
      if (this.sugarAcc >= 1) {                                  // the sugar crystal keeps dissolving into food
        this.sugarAcc--;
        const f = this.features.find(q => q.type === FEATURE.SUGAR);
        if (f && this.food.filter(q => Math.hypot(q.x - f.x, q.y - f.y) < f.r + 90).length < 16) {
          const a = this.rand() * 6.28, d = f.r + 14 + this.rand() * 60;
          this.spawnFood(f.x + Math.cos(a) * d, f.y + Math.sin(a) * d);
        }
      }
      let b = 0, e = 0;
      for (const c of this.cells) if (c.owner < 0) { if (c.kind === BACT) b++; else e++; }
      this.bactAcc += CFG.wild.bactPerSec * dt;
      if (this.bactAcc >= 1) { this.bactAcc--; if (b < CFG.wild.bact * Math.max(0.4, wet)) this.spawnWild(BACT); }
      this.eukAcc += CFG.wild.eukPerSec * dt;
      if (this.eukAcc >= 1) { this.eukAcc--; if (e < CFG.wild.euk) this.spawnWild(EUK); }
    }
    moveCell(c, dt) {
      if (c.cd > 0) c.cd -= dt;
      if (c.shield > 0) c.shield -= dt;
      if (c.immune > 0) c.immune -= dt;
      let speed = CFG.speed[c.kind] * this.mod(c, 'speed'), dx = 0, dy = 0, wander = 1;
      const master = c.owner >= 0 ? c.owner : c.inf ? c.inf.owner : -1;
      const p = master >= 0 ? this.players[master] : null, led = p && p.lead === c;
      if (c.dormant > 0) { c.dormant -= dt; speed = 0; }
      let hunting = false;
      if (c.owner < 0 && c.kind === EUK && c.lvl >= 2 && !c.inf && this.line(c).def.hunts) {   // experienced hunters chase player cells
        if ((c.seekIn -= dt) <= 0) { c.seekIn = 0.8 + this.rand() * 0.4; c.seek = c.cd > 0 ? null : this.forage(c, 90 + 35 * c.lvl); }
        hunting = c.seek && !c.seek.dead;
      }
      if (c.owner < 0) speed *= (led ? 0.95 : hunting ? 0.8 : 0.35) * (1 + CFG.level.speed * (c.lvl - 1));   // an infected wild cell can be hijacked
      if (c.kind === BACT) speed *= 1 + 0.14 * this.gene(c, 'flagella');
      if (c.kind === EUK) speed *= (1 + 0.12 * this.gene(c, 'pseudopods')) * (1.15 - c.e * 0.012);
      if (this.inBrine(c)) speed *= CFG.brineSlow[c.kind];
      if (led) { dx = p.ix; dy = p.iy; wander = 0.1; }
      else if (c.owner >= 0) {                                   // relatives: follow loosely, and forage on the way
        wander = 0.35;
        const loose = 40 + (c.kind === EUK ? 40 : 17) * Math.sqrt(p.count);
        const gx = p.cx + Math.cos(c.wa) * loose * 0.6 - c.x, gy = p.cy + Math.sin(c.wa) * loose * 0.6 - c.y, g = Math.hypot(gx, gy) || 1;
        const pull = Math.max(0, Math.min(1.15, (g - loose * 0.5) / 160));
        dx = gx / g * pull; dy = gy / g * pull;
        if ((c.seekIn -= dt) <= 0) { c.seekIn = 0.5 + this.rand() * 0.3; c.seek = g < loose + 160 ? this.forage(c) : null; }
        if (c.seek && !c.seek.dead && !c.seek.gone) {
          const sx = c.seek.x - c.x, sy = c.seek.y - c.y, q = Math.hypot(sx, sy) || 1;
          dx += sx / q * 0.7; dy += sy / q * 0.7;
        }
      }
      if (hunting) { const q = Math.hypot(c.seek.x - c.x, c.seek.y - c.y) || 1; dx = (c.seek.x - c.x) / q; dy = (c.seek.y - c.y) / q; wander = 0.3; }
      c.wa += (this.rand() - 0.5) * 5 * dt;
      dx += Math.cos(c.wa) * wander; dy += Math.sin(c.wa) * wander;
      const m = Math.hypot(dx, dy);
      if (m > 1) { dx /= m; dy /= m; }
      const k = Math.min(1, (c.kind === VIR ? 3.2 : 6) * dt);
      c.vx += (dx * speed - c.vx) * k; c.vy += (dy * speed - c.vy) * k;
      c.x += c.vx * dt; c.y += c.vy * dt;
      const d = Math.hypot(c.x, c.y), lim = CFG.dishR - c.r;
      if (d > lim) { c.x *= lim / d; c.y *= lim / d; c.wa = Math.atan2(-c.y, -c.x); }
      if (d > this.wetR - 30 && c.owner < 0) c.wa = Math.atan2(-c.y, -c.x);
    }
    /* What a following relative would go for nearby: food, prey or a host. */
    forage(c, range) {
      let best = null, bd = (range || 120) ** 2;
      const look = o => { const d = (o.x - c.x) ** 2 + (o.y - c.y) ** 2; if (d < bd) { bd = d; best = o; } };
      if (c.kind === BACT) this.food.forEach(look);
      else if (c.kind === EUK) for (const o of this.cells) { if (!o.dead && o.kind === BACT && o.owner !== c.owner && this.isTarget(c, o)) look(o); }
      else for (const o of this.cells) { if (!o.dead && o.kind !== VIR && this.canInfect(c.owner, o)) look(o); }
      return best;
    }
    collide(dt) {
      const S = 100, grid = new Map(), cells = this.cells;
      for (let i = 0; i < cells.length; i++) {
        const c = cells[i];
        if (c.dead) continue;
        const k = (Math.floor(c.x / S) + 50) * 1000 + Math.floor(c.y / S) + 50;
        const g = grid.get(k);
        if (g) g.push(i); else grid.set(k, [i]);
      }
      const reach = this.players.map(p => p.org === VIR ? 6 + 7 * p.up[UP[VIR].fibers] : 0);
      for (const [k, list] of grid) {
        for (const nk of [k, k + 1, k + 999, k + 1000, k + 1001]) {   // each neighboring pair once
          const other = grid.get(nk);
          if (!other) continue;
          for (let i = 0; i < list.length; i++) {
            const a = cells[list[i]];
            for (let j = nk === k ? i + 1 : 0; j < other.length; j++) {
              if (a.dead) break;
              const b = cells[other[j]];
              if (b.dead) continue;
              let R = a.r + b.r;
              if (a.kind !== b.kind) R += a.kind === VIR ? reach[a.owner] : b.kind === VIR ? reach[b.owner] : 0;
              const dx = a.x - b.x, dy = a.y - b.y, d2 = dx * dx + dy * dy;
              if (d2 < R * R) this.contact(a, b, Math.sqrt(d2), dt);
            }
          }
        }
      }
    }
    eat(dt) {
      const S = 80, grid = new Map();
      for (const f of this.food) {
        const k = (Math.floor(f.x / S) + 50) * 1000 + Math.floor(f.y / S) + 50;
        const g = grid.get(k);
        if (g) g.push(f); else grid.set(k, [f]);
      }
      for (const f of this.nts) {
        for (const c of this.cells) {
          if (c.dead || (c.owner < 0 && !c.inf) || (c.x - f.x) ** 2 + (c.y - f.y) ** 2 > (c.r + 13) ** 2) continue;
          const o = c.owner >= 0 ? c.owner : c.inf.owner;
          f.gone = true; this.players[o].nt++; this.progress(o, 'gather'); this.emit(EV.COIN, f.x, f.y, o);
          break;
        }
      }
      for (const c of this.cells) {
        if (c.dead || c.kind === VIR || c.owner < 0) continue;
        const pull = 45 * this.gene(c, 'chemotaxis'), R = c.r + 7 + pull;
        for (let gx = Math.floor((c.x - R) / S); gx <= Math.floor((c.x + R) / S); gx++) {
          for (let gy = Math.floor((c.y - R) / S); gy <= Math.floor((c.y + R) / S); gy++) {
            for (const f of grid.get((gx + 50) * 1000 + gy + 50) || []) {
              if (f.gone) continue;
              const dx = c.x - f.x, dy = c.y - f.y, d = Math.hypot(dx, dy);
              if (d < c.r + 7) {
                f.gone = true;
                if (c.kind === BACT) { c.e += 1; c.hp = Math.min(this.maxHp(c), c.hp + 1); } else this.feedEuk(c, CFG.eukFood);
              } else if (d < R) { f.x += dx / d * 130 * dt; f.y += dy / d * 130 * dt; }
            }
          }
        }
      }
      this.food = this.food.filter(f => !f.gone);
    }
    lifeCycle(c, dt) {
      if (c.owner < 0 && c.lvl < CFG.level.max) { c.xp += CFG.level.gain / this.duration * dt; if (c.xp >= c.lvl + 1) this.levelUp(c); }
      if (c.age < 20) { c.age += dt; this.resize(c); }
      this.environment(c, dt);
      if (c.dead) return;
      if (c.x * c.x + c.y * c.y > this.wetR * this.wetR) {
        if (c.kind === VIR) c.life -= CFG.dry[VIR] * dt; else this.hurt(c, CFG.dry[c.kind] * dt, -1);
        if (c.dead) return;
      }
      if (c.kind === VIR) { c.life -= dt; if (c.life <= 0) c.dead = true; return; }
      if (c.inf) {
        c.inf.t += dt;
        if (c.inf.t >= this.latentTime(c, c.inf.owner)) { this.lyse(c); if (c.dead) return; }
      }
      if (c.owner >= 0 && this.line(c).def.light) this.feedEuk(c, this.line(c).def.light * dt);   // photosynthesis
      c.hp = Math.min(this.maxHp(c), c.hp + dt * (c.kind === BACT ? 0.25 : 0.8));
      if (c.kind === BACT && c.owner >= 0 && !c.inf && c.dormant <= 0 && this.adult(c) && c.e >= this.fissionCost(c.owner)) {
        c.e = 0;
        const s = c.vx * c.vx + c.vy * c.vy > 1 ? Math.atan2(c.vy, c.vx) : c.wa;
        this.birth(this.players[c.owner], BACT, c.x + Math.cos(s) * 12, c.y + Math.sin(s) * 12, 0);
        this.progress(c.owner, 'craft');
        this.emit(EV.FISSION, c.x, c.y, c.owner);
      }
    }
    standings() {
      return this.players.map(p => ({ idx: p.idx, name: p.name, org: p.org, type: p.type, bot: p.bot, score: Math.round(p.score), genes: p.picks, stats: p.stats }))
        .sort((a, b) => b.score - a.score);
    }
  }

  const api = { Game, CFG, UPGRADES, STRAINS, TYPES, CLASSES, SLOTS, targetsOf, FEATURE, MISSIONS, UP, EV, BACT, EUK, VIR, WILD, rng };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PetriSim = api;
})(typeof self !== 'undefined' ? self : this);
