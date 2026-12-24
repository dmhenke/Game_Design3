/* Petri: the match simulation.
 * Pure logic with no DOM or network access, so it runs in the browser (on the host's phone) and in Node (tests). */
(function (root) {
  'use strict';

  const BACT = 0, EUK = 1, VIR = 2, WILD = -1;

  const CFG = {
    dishR: 1150,
    maxPlayers: 8,
    food: { max: 260, perSec: 15 },
    wild: { bact: 56, bactPerSec: 2.4, bactMax: 90, euk: 24, eukPerSec: 1.3 },
    nt: { max: 40, perSec: 0.9 },          // free nucleotides drifting in the dish
    price: [20, 35, 55],                   // nucleotides for level 1, 2, 3 of an upgrade
    mission: { gap: 16, reward: { race: 40, mob: 35, craft: 25, gather: 15 }, secs: { race: 50, mob: 75, craft: 75, gather: 60 } },
    acid: [1.0, 5, 3],                     // harm per second: bacterium and eukaryote health, extra virion decay
    brineSlow: 0.5,
    shrinkFrom: 0.7,     // fraction of the match after which the agar starts drying out
    shrinkTo: 0.42,      // final wet radius as a fraction of the dish
    respawn: 3,
    points: { bact: 3.75, euk: 5.25, vir: 0.1, infect: 0.9, engulf: 0.5, killBact: 1, killEuk: 6 },
    cap: [26, 8, 30],
    speed: [118, 90, 108],
    fissionCost: 3,
    mitosisCost: 10,
    mateCost: 6,
    mateCd: 20,
    conjCd: 12,
    conjRange: 190,
    mateRange: 150,
    virionLife: 20,
    latent: [6, 7],      // seconds to a full burst in a bacterium / eukaryote
    burst: [7, 14],      // full burst size in a bacterium / eukaryote
    lysisDamage: 26,     // damage a burst does to a eukaryotic host
    immunity: 9,         // seconds a surviving eukaryote cannot be reinfected
    prey: 1.1,           // energy a eukaryote gains per engulfed bacterium
    dispersal: 0.5,      // share of the points for offspring born past the colony cap
    engulfCd: 1.2,
    eukFood: 0.4,        // free nutrients feed a grazer poorly; bacteria are its real meal
    upgradeMax: 3,
  };

  /* Upgrades. The order within each organism is part of the network format (two bits per upgrade). */
  const UPGRADES = [
    [
      { id: 'flagella', name: 'Flagella', text: 'Swim 14% faster' },
      { id: 'metabolism', name: 'Lean metabolism', text: 'Divide on 14% less food' },
      { id: 'capsule', name: 'Capsule', text: '28% chance to slip out of being engulfed' },
      { id: 'toxin', name: 'Exotoxin', text: 'Contact damage up 80%' },
      { id: 'crispr', name: 'CRISPR', text: '28% chance to shred viral DNA' },
      { id: 'biofilm', name: 'Biofilm', text: '22% less damage, also from acid and drying' },
      { id: 'pilus', name: 'Sex pilus', text: 'Conjugate sooner, recruit 2 more' },
      { id: 'quorum', name: 'Quorum sensing', text: 'Colony can hold 6 more cells' },
    ],
    [
      { id: 'pseudopods', name: 'Pseudopods', text: 'Crawl 12% faster' },
      { id: 'mitochondria', name: 'Mitochondria', text: '20% more energy from food' },
      { id: 'lysosomes', name: 'Lysosomes', text: 'Engulf 25% faster, heal as you eat' },
      { id: 'pellicle', name: 'Pellicle', text: '14 more health, 20% less acid damage' },
      { id: 'chemotaxis', name: 'Feeding current', text: 'Pull food in from farther away' },
      { id: 'rnai', name: 'RNA interference', text: '28% chance to silence a virus' },
      { id: 'meiosis', name: 'Meiosis', text: 'Mate sooner, stronger offspring' },
      { id: 'cyclin', name: 'Fast cell cycle', text: 'Divide on 12% less energy' },
    ],
    [
      { id: 'burst', name: 'Bigger burst', text: '20% more virions per host' },
      { id: 'capsid', name: 'Tough capsid', text: 'Virions last 35% longer, resist acid' },
      { id: 'fibers', name: 'Spike protein', text: 'Attach from farther away, drift faster' },
      { id: 'hostjump', name: 'Host jump', text: 'Infect bacteria too, with bigger bursts each level' },
      { id: 'prophage', name: 'Prophage', text: '30% chance a host divides, both infected' },
      { id: 'anticrispr', name: 'Anti-defense', text: 'Host immunity 35% weaker' },
      { id: 'replicase', name: 'Fast replicase', text: 'Hosts ripen 16% sooner' },
    ],
  ];
  /* Wild strains. `genes` are the same mutations players buy, so a strain defends itself the same way a player would. */
  const STRAINS = [
    [
      { name: 'Drifter', w: 50, genes: {} },
      { name: 'Capsule', w: 16, genes: { capsule: 2 } },
      { name: 'CRISPR', w: 14, genes: { crispr: 2 } },
      { name: 'Toxin', w: 12, genes: { toxin: 1 } },
      { name: 'Spore', w: 8, genes: { biofilm: 2 }, hp: 12 },
    ],
    [
      { name: 'Alga', w: 48, genes: {} },
      { name: 'Amoeba', w: 20, genes: { lysosomes: 1 }, hunts: true },
      { name: 'Diatom', w: 18, genes: { pellicle: 3 } },
      { name: 'Ciliate', w: 14, genes: { rnai: 2, pseudopods: 3 }, hunts: true },
    ],
  ];
  const FEATURE = { ACID: 0, SUGAR: 1, COPPER: 2, SALT: 3 };
  const MISSIONS = ['race', 'mob', 'craft', 'gather'];

  const UP = UPGRADES.map(list => Object.fromEntries(list.map((u, i) => [u.id, i])));

  STRAINS.forEach((list, k) => list.forEach(q => {
    q.up = new Array(8).fill(0);
    for (const g in q.genes) q.up[UP[k][g]] = q.genes[g];
  }));

  const EV = { FISSION: 0, MITOSIS: 1, MATE: 2, INFECT: 3, LYSIS: 4, ENGULF: 5, DEATH: 6, CONJ: 7, RESIST: 8, SPAWN: 9, LEAD: 10, MISSION: 11, COIN: 12 };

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
      return {
        idx, name: p.name, org: p.org, bot: !!p.bot,
        ix: 0, iy: 0, up: new Array(8).fill(0),
        score: 0, nt: 0, lead: null, mission: null, missionIn: 8, lastMission: -1,
        respawn: 0, actCd: 0, count: 0, hosts: 0, cx: 0, cy: 0,   // cx, cy: the unit this player leads
        stats: { births: 0, best: 0, engulfed: 0, infected: 0, matings: 0, missions: 0 },
        brain: null,
      };
    }
    /* A person takes over a slot mid-match with the organism they chose. */
    replacePlayer(idx, p) {
      this.cells = this.cells.filter(c => c.owner !== idx);
      for (const c of this.cells) { if (c.inf && c.inf.owner === idx) c.inf = null; if (c.mob === idx) c.mob = -1; }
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
    /* Level of a gene in one cell: its lineage's for players, its strain's for wild cells. */
    gene(c, name) {
      const i = UP[c.kind][name];
      if (i === undefined) return 0;
      return c.owner >= 0 ? this.players[c.owner].up[i] : c.kind === VIR ? 0 : STRAINS[c.kind][c.strain].up[i];
    }

    /* ---------- the dish: one or two acid spills and three crystals, far apart ---------- */
    founderSpot(i, n) { const a = (i / Math.max(1, n)) * Math.PI * 2 + 0.6; return [Math.cos(a) * CFG.dishR * 0.62, Math.sin(a) * CFG.dishR * 0.62]; }
    placeFeatures() {
      const n = this.players.length, starts = this.players.map((_, i) => this.founderSpot(i, n));
      const want = [[FEATURE.ACID, 125], [FEATURE.SUGAR, 48], [FEATURE.COPPER, 52], [FEATURE.SALT, 56]];
      if (this.rand() < 0.5) want.push([FEATURE.ACID, 105]);
      for (const [type, r] of want) {
        for (let t = 0; t < 200; t++) {
          const [x, y] = this.randPos(CFG.dishR * 0.74);
          if (starts.some(q => Math.hypot(q[0] - x, q[1] - y) < r + 130)) continue;
          if (this.features.some(f => Math.hypot(f.x - x, f.y - y) < 400)) continue;
          this.features.push({ type, x, y, r });
          break;
        }
      }
    }
    inAcid(x, y) { return this.features.some(f => f.type === FEATURE.ACID && (f.x - x) ** 2 + (f.y - y) ** 2 < f.r * f.r); }
    /* Crystals are solid; each also changes the agar around it. */
    environment(c, dt) {
      for (const f of this.features) {
        const dx = c.x - f.x, dy = c.y - f.y, d = Math.hypot(dx, dy) || 1;
        if (f.type === FEATURE.ACID) {
          if (d >= f.r) continue;
          if (c.kind === VIR) c.life -= CFG.acid[VIR] * (1 - 0.25 * this.gene(c, 'capsid')) * dt;
          else this.hurt(c, CFG.acid[c.kind] * (c.kind === EUK ? 1 - 0.2 * this.gene(c, 'pellicle') : 1) * dt, -1);
          continue;
        }
        if (d < f.r + c.r) { c.x = f.x + dx / d * (f.r + c.r); c.y = f.y + dy / d * (f.r + c.r); if (c.owner < 0) c.wa = Math.atan2(dy, dx); }
        // Copper ions kill bacteria and inactivate virions on contact; eukaryotes buffer them far better.
        if (f.type === FEATURE.COPPER && d < f.r + c.r + 26) {
          if (c.kind === VIR) c.life -= 5 * dt; else this.hurt(c, (c.kind === BACT ? 1.8 : 1) * dt, -1);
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
        const list = STRAINS[kind], k = 0.6 + this.t / this.duration;
        let roll = this.rand() * list.reduce((n, q, i) => n + q.w * (i ? k : 1), 0);
        strain = 0;
        while (strain < list.length - 1 && (roll -= list[strain].w * (strain ? k : 1)) > 0) strain++;
      }
      c.strain = strain; c.hp = this.maxHp(c);
      return c;
    }
    maxHp(c) {
      if (c.kind === BACT) return c.owner < 0 && STRAINS[BACT][c.strain].hp || 5;
      if (c.kind === EUK) return 32 + c.e + 14 * this.gene(c, 'pellicle');
      return 1;
    }
    addCell(kind, owner, x, y, e) {
      const c = {
        id: this.id(), kind, owner, x, y, vx: 0, vy: 0, e: e || 0, r: 9, hp: 1,
        cd: 0, inf: null, immune: 0, strain: 0, mob: -1, seek: null, seekIn: this.rand() * 0.6, life: 0, shield: 0, wa: this.rand() * 6.28, dead: false,
      };
      if (kind === BACT) c.r = 11;
      if (kind === EUK) c.r = eukR(c.e);
      if (kind === VIR) c.life = CFG.virionLife * (1 + 0.35 * this.lv(owner, VIR, 'capsid'));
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
      c.shield = 4;
      p.lead = c;
      if (p.org === VIR) c.life = 60;
      for (let i = 0; i < 5; i++) {
        const b = this.rand() * 6.28, d = 130 + this.rand() * 130;
        if (i < 3) this.spawnWild(p.org === VIR ? EUK : BACT, x + Math.cos(b) * d, y + Math.sin(b) * d, 0);
        this.spawnFood(x + Math.cos(b + 1) * d, y + Math.sin(b + 1) * d);
      }
      p.cx = x; p.cy = y;
      this.emit(EV.SPAWN, x, y, p.idx);
    }

    /* ---------- player commands ---------- */
    setInput(idx, x, y) {
      const p = this.players[idx];
      if (!p || !isFinite(x) || !isFinite(y)) return;
      const m = Math.hypot(x, y);
      p.ix = m > 1 ? x / m : x; p.iy = m > 1 ? y / m : y;
    }
    price(idx, u) {
      const p = this.players[idx];
      return Number.isInteger(u) && UPGRADES[p.org][u] && p.up[u] < CFG.upgradeMax ? CFG.price[p.up[u]] : Infinity;
    }
    buy(idx, u) {
      const p = this.players[idx];
      if (!p || this.over || !(this.price(idx, u) <= p.nt)) return false;
      p.nt -= this.price(idx, u);
      p.up[u]++;
      return true;
    }
    /* A gene gained without buying it, through mating or conjugation. */
    gainGene(p, from) {
      const open = UPGRADES[p.org].map((_, i) => i).filter(i => p.up[i] < CFG.upgradeMax && (!from || from[i] > p.up[i]));
      if (!open.length) return false;
      p.up[open[Math.floor(this.rand() * open.length)]]++;
      return true;
    }
    award(idx, pts) { if (idx >= 0) this.players[idx].score += pts; }

    /* ---------- missions: one at a time per player, paid in nucleotides ---------- */
    newMission(p) {
      const l = p.lead;
      let type, m = null;
      for (let t = 0; t < 8 && !m; t++) {
        do type = Math.floor(this.rand() * 4); while (type === p.lastMission);
        const name = MISSIONS[type];
        m = { type, n: 0, goal: 1, left: CFG.mission.secs[name], reward: CFG.mission.reward[name], x: 0, y: 0, touched: false };
        if (name === 'race') {
          const acid = this.features.filter(f => f.type === FEATURE.ACID && Math.hypot(f.x, f.y) + f.r < this.wetR)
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
          const kind = p.org === VIR && !p.up[UP[VIR].hostjump] ? EUK : BACT, size = kind === EUK ? 5 : 9;
          m.goal = kind === EUK ? 3 : 6; m.x = x; m.y = y;
          for (let i = 0; i < size; i++) {
            const a = i / size * 6.28, c = this.spawnWild(kind, x + Math.cos(a) * 55, y + Math.sin(a) * 55, kind === BACT && i % 3 === 0 ? 3 : 0);
            c.mob = p.idx;
          }
        } else m.goal = name === 'gather' ? 10 : [6, 8, 4][p.org];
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
        if (this.inAcid(l.x, l.y)) m.touched = true;
        if (m.touched && Math.hypot(l.x - m.x, l.y - m.y) < 55 + l.r) m.n = 1;
      } else if (name === 'mob') {
        let n = 0, x = 0, y = 0;
        for (const c of this.cells) if (c.mob === p.idx && !c.dead) { n++; x += c.x; y += c.y; }
        if (n) { m.x = x / n; m.y = y / n; }
        if (n < m.goal - m.n) m.left = 0;                       // others got there first
      }
      const won = m.n >= m.goal;
      if (!won && m.left > 0) return;
      if (won) { p.nt += m.reward; p.stats.missions++; this.emit(EV.MISSION, p.cx, p.cy, p.idx); }
      for (const c of this.cells) if (c.mob === p.idx) c.mob = -1;
      p.mission = null; p.missionIn = CFG.mission.gap;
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
    fissionCost(o) { return CFG.fissionCost * (1 - 0.14 * this.lv(o, BACT, 'metabolism')); }
    mitosisCost(o) { return CFG.mitosisCost * (1 - 0.12 * this.lv(o, EUK, 'cyclin')); }
    latentTime(host, o) {
      return CFG.latent[host.kind] * (1 - 0.16 * this.lv(o, VIR, 'replicase'));
    }

    findMates(p) {
      let best = null, bd = 1e9;
      for (const a of this.cells) {
        if (a.dead || a.owner !== p.idx || a.kind !== EUK || a.e < CFG.mateCost) continue;
        for (const b of this.cells) {
          if (b.dead || b.kind !== EUK || b.owner === p.idx) continue;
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
        if (b.dead || b.kind !== BACT || b.owner === p.idx || b.inf) continue;
        if (mine.some(a => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 < CFG.conjRange ** 2)) out.push(b);
      }
      return out;
    }
    /* What the action button would do right now. mode: 0 nothing, 1 main action, 2 mate. */
    actionState(idx) {
      const p = this.players[idx];
      if (p.org === BACT) {
        const cd = CFG.conjCd * (1 - 0.22 * p.up[UP[BACT].pilus]);
        return { mode: p.actCd <= 0 && this.findRecruits(p).length ? 1 : 0, frac: Math.max(0, 1 - p.actCd / cd) };
      }
      if (p.org === EUK) {
        let e = 0;
        for (const c of this.cells) if (c.owner === idx && c.kind === EUK) e = Math.max(e, c.e);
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
        b.owner = p.idx; b.strain = 0; b.mob = -1; b.hp = 5; b.e = 0; p.count++; did = true;
        this.emit(EV.CONJ, b.x, b.y, p.idx);
        this.award(p.idx, 1);
      }
      for (const r of rivals) {
        if (!this.gainGene(p, this.players[r].up)) continue;
        did = true;
        this.emit(EV.CONJ, p.cx, p.cy, p.idx);
        break;
      }
      if (did) p.actCd = CFG.conjCd * (1 - 0.22 * p.up[UP[BACT].pilus]);
      return did;
    }
    divideOrMate(p) {
      const pair = p.actCd <= 0 ? this.findMates(p) : null;
      if (pair) {
        const [a, b] = pair;
        a.e -= CFG.mateCost / 2; a.hp = Math.min(a.hp, this.maxHp(a));
        p.actCd = CFG.mateCd * (1 - 0.22 * p.up[UP[EUK].meiosis]);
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
      for (const c of this.cells) if (!c.dead && c.owner === p.idx && c.kind === EUK && (!best || c.e > best.e)) best = c;
      if (p.lead && p.lead.kind === EUK && p.lead.e >= this.mitosisCost(p.idx)) best = p.lead;
      const need = this.mitosisCost(p.idx);
      if (!best || best.e < need) return false;
      const e = (best.e - need * 0.5) / 2;
      best.e = e; best.r = eukR(e); best.hp = Math.min(best.hp, this.maxHp(best));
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
        return this.addCell(kind, WILD, x, y, e);
      }
      p.count++;
      p.stats.best = Math.max(p.stats.best, p.count);
      return this.addCell(kind, p.idx, x, y, e);
    }

    /* ---------- infection ---------- */
    resist(host, virusOwner) {
      const base = 0.28 * this.gene(host, host.kind === BACT ? 'crispr' : 'rnai');
      return base * (1 - 0.35 * this.lv(virusOwner, VIR, 'anticrispr'));
    }
    canInfect(owner, host) {
      if (host.inf || host.shield > 0 || host.immune > 0) return false;
      return host.kind === EUK || (host.kind === BACT && this.lv(owner, VIR, 'hostjump') > 0);
    }
    infect(v, host) {
      v.dead = true;
      if (this.rand() < this.resist(host, v.owner)) { this.emit(EV.RESIST, host.x, host.y, host.owner); return; }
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
      let size = CFG.burst[host.kind] * (1 + 0.2 * p.up[UP[VIR].burst]);
      size *= 1 + 0.12 * Math.max(0, p.up[UP[VIR].hostjump] - 1);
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
      else { host.immune = CFG.immunity; this.hurt(host, CFG.lysisDamage, o); }
    }

    /* ---------- damage ---------- */
    hurt(c, dmg, by) {
      if (c.dead || c.shield > 0) return;
      if (c.kind === BACT) dmg *= 1 - 0.22 * this.gene(c, 'biofilm');
      c.hp -= dmg;
      if (c.hp <= 0) this.kill(c, by, false);
    }
    kill(c, by, lysed) {
      if (c.dead) return;
      c.dead = true;
      if (c.kind === VIR) return;
      this.emit(EV.DEATH, c.x, c.y, c.owner);
      this.credit(by, c);
      this.spillDna(c);
      if (by >= 0 && by !== c.owner && !lysed) this.award(by, c.kind === BACT ? CFG.points.killBact : CFG.points.killEuk);
      const n = c.kind === BACT ? 1 : 5;
      if (this.food.length < CFG.food.max + 60) {
        for (let i = 0; i < n; i++) this.spawnFood(c.x + (this.rand() - 0.5) * c.r * 2, c.y + (this.rand() - 0.5) * c.r * 2);
      }
    }
    /* Dead cells release their DNA: nucleotides anyone can pick up. */
    spillDna(c) {
      const n = c.kind === EUK ? 1 + (this.rand() < 0.5) : this.rand() < 0.25 ? 1 : 0;
      for (let i = 0; i < n; i++) this.spawnNt(c.x + (this.rand() - 0.5) * 50, c.y + (this.rand() - 0.5) * 50);
    }
    feedEuk(c, amt) {
      c.e = Math.min(26, c.e + amt * (1 + 0.2 * this.gene(c, 'mitochondria')));
      const lyso = this.gene(c, 'lysosomes');
      c.hp = Math.min(this.maxHp(c), c.hp + amt * (0.7 + lyso));
      c.r = eukR(c.e);
    }

    /* ---------- contact between two cells ---------- */
    push(a, b, d, k) {
      const o = (a.r + b.r - d) * k, nx = d > 0.01 ? (b.x - a.x) / d : 1, ny = d > 0.01 ? (b.y - a.y) / d : 0;
      const ma = b.r * b.r / (a.r * a.r + b.r * b.r);
      a.x -= nx * o * ma; a.y -= ny * o * ma;
      b.x += nx * o * (1 - ma); b.y += ny * o * (1 - ma);
    }
    toxicity(c) { const t = this.gene(c, 'toxin'); return c.owner < 0 ? 0.9 * t : 1.5 * (1 + 0.8 * t); }
    contact(a, b, d, dt) {
      if (a.kind > b.kind) { const t = a; a = b; b = t; }
      const same = a.owner === b.owner;
      if (b.kind === VIR) {
        if (a.kind === VIR) { if (same) this.push(a, b, d, 0.2); return; }
        if (this.canInfect(b.owner, a)) { this.infect(b, a); return; }
        if (a.kind === EUK && a.cd <= 0 && a.owner !== WILD) {     // protists graze on loose virions
          b.dead = true; a.cd = 0.45; this.feedEuk(a, 0.3);
        }
        return;
      }
      if (same) { this.push(a, b, d, 0.4); return; }
      if (a.kind === BACT && b.kind === BACT) {
        this.push(a, b, d, 0.3);
        const ta = this.toxicity(a), tb = this.toxicity(b);
        if (ta) this.hurt(b, ta * dt, a.owner);
        if (tb) this.hurt(a, tb * dt, b.owner);
        return;
      }
      if (a.kind === BACT) {                                       // b is a eukaryote
        const tox = this.toxicity(a);
        if (tox) this.hurt(b, tox * dt, a.owner);
        if (b.dead || b.cd > 0 || a.shield > 0) return;
        if (b.owner < 0 && !STRAINS[EUK][b.strain].hunts) { this.push(a, b, d, 0.3); return; }   // algae and diatoms live on light
        b.cd = (b.owner < 0 ? 3 : CFG.engulfCd) * (1 - 0.25 * this.gene(b, 'lysosomes'));
        if (this.rand() < 0.28 * this.gene(a, 'capsule')) { this.emit(EV.RESIST, a.x, a.y, a.owner); return; }
        a.dead = true;
        this.credit(b.owner, a);
        this.feedEuk(b, CFG.prey);
        this.emit(EV.ENGULF, a.x, a.y, b.owner);
        if (b.owner >= 0) { this.players[b.owner].stats.engulfed++; this.progress(b.owner, 'craft'); if (this.rand() < 0.15) this.spawnNt(a.x, a.y); this.award(b.owner, CFG.points.engulf); }
        return;
      }
      // Two eukaryotes: the clearly larger one bites; otherwise they jostle.
      this.push(a, b, d, 0.3);
      const big = a.r > b.r ? a : b, small = big === a ? b : a;
      if (big.owner < 0 || big.r < small.r * 1.2 || big.cd > 0) return;
      big.cd = 0.8 * (1 - 0.25 * this.gene(big, 'lysosomes'));
      this.hurt(small, 11, big.owner);
      this.feedEuk(big, small.dead ? 4 : 0.8);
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
      }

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
      let speed = CFG.speed[c.kind], dx = 0, dy = 0, wander = 1;
      const master = c.owner >= 0 ? c.owner : c.inf ? c.inf.owner : -1;
      const p = master >= 0 ? this.players[master] : null, led = p && p.lead === c;
      if (c.owner < 0) speed *= led ? 0.95 : 0.35;               // an infected wild cell can be hijacked
      if (c.kind === BACT) speed *= 1 + 0.14 * this.gene(c, 'flagella');
      if (c.kind === EUK) speed *= (1 + 0.12 * this.gene(c, 'pseudopods')) * (1.15 - c.e * 0.012);
      if (c.kind === VIR) speed *= 1 + 0.08 * this.gene(c, 'fibers');
      if (this.inBrine(c)) speed *= CFG.brineSlow;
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
    forage(c) {
      let best = null, bd = 120 * 120;
      const look = o => { const d = (o.x - c.x) ** 2 + (o.y - c.y) ** 2; if (d < bd) { bd = d; best = o; } };
      if (c.kind === BACT) this.food.forEach(look);
      else if (c.kind === EUK) for (const o of this.cells) { if (!o.dead && o.kind === BACT && o.owner !== c.owner) look(o); }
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
                if (c.kind === BACT) { c.e += 1; c.hp = Math.min(5, c.hp + 1); } else this.feedEuk(c, CFG.eukFood);
              } else if (d < R) { f.x += dx / d * 130 * dt; f.y += dy / d * 130 * dt; }
            }
          }
        }
      }
      this.food = this.food.filter(f => !f.gone);
    }
    lifeCycle(c, dt) {
      this.environment(c, dt);
      if (c.dead) return;
      if (c.x * c.x + c.y * c.y > this.wetR * this.wetR) {
        const dry = c.kind === EUK ? 7 : c.kind === BACT ? 1.6 * (1 - 0.25 * this.gene(c, 'biofilm')) : 0;
        if (dry) this.hurt(c, dry * dt, -1); else c.life -= 3 * dt;
        if (c.dead) return;
      }
      if (c.kind === VIR) { c.life -= dt; if (c.life <= 0) c.dead = true; return; }
      if (c.inf) {
        c.inf.t += dt;
        if (c.inf.t >= this.latentTime(c, c.inf.owner)) { this.lyse(c); if (c.dead) return; }
      }
      c.hp = Math.min(this.maxHp(c), c.hp + dt * (c.kind === BACT ? 0.25 : 0.8));
      if (c.kind === BACT && c.owner >= 0 && !c.inf && c.e >= this.fissionCost(c.owner)) {
        c.e = 0;
        const s = c.vx * c.vx + c.vy * c.vy > 1 ? Math.atan2(c.vy, c.vx) : c.wa;
        this.birth(this.players[c.owner], BACT, c.x + Math.cos(s) * 12, c.y + Math.sin(s) * 12, 0);
        this.progress(c.owner, 'craft');
        this.emit(EV.FISSION, c.x, c.y, c.owner);
      }
    }
    standings() {
      return this.players.map(p => ({ idx: p.idx, name: p.name, org: p.org, bot: p.bot, score: Math.round(p.score), genes: p.up.reduce((a, b) => a + b, 0), stats: p.stats }))
        .sort((a, b) => b.score - a.score);
    }
  }

  const api = { Game, CFG, UPGRADES, STRAINS, FEATURE, MISSIONS, UP, EV, BACT, EUK, VIR, WILD, rng };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PetriSim = api;
})(typeof self !== 'undefined' ? self : this);
