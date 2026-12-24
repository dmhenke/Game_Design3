/* Petri: the match simulation.
 * Pure logic with no DOM or network access, so it runs in the browser (on the host's phone) and in Node (tests). */
(function (root) {
  'use strict';

  const BACT = 0, EUK = 1, VIR = 2, WILD = -1;

  const CFG = {
    dishR: 1150,
    maxPlayers: 8,
    food: { max: 300, perSec: 20 },
    wild: { bact: 64, bactPerSec: 3.2, bactMax: 110, euk: 6, eukPerSec: 0.2 },
    shrinkFrom: 0.7,     // fraction of the match after which the agar starts drying out
    shrinkTo: 0.42,      // final wet radius as a fraction of the dish
    respawn: 3,
    points: { bact: 4.5, euk: 5.1, vir: 0.1, infect: 0.72, engulf: 0.5, killBact: 1, killEuk: 6 },
    cap: [26, 8, 30],
    speed: [165, 122, 150],
    fissionCost: 3,
    mitosisCost: 10,
    mateCost: 6,
    mateCd: 16,
    conjCd: 12,
    conjRange: 190,
    mateRange: 150,
    virionLife: 15,
    latent: [5, 7],      // seconds to a full burst in a bacterium / eukaryote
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
      { id: 'biofilm', name: 'Biofilm', text: 'Take 22% less damage, resist drying' },
      { id: 'pilus', name: 'Sex pilus', text: 'Conjugate sooner, recruit 2 more' },
      { id: 'quorum', name: 'Quorum sensing', text: 'Colony can hold 6 more cells' },
    ],
    [
      { id: 'pseudopods', name: 'Pseudopods', text: 'Crawl 12% faster' },
      { id: 'mitochondria', name: 'Mitochondria', text: '20% more energy from food' },
      { id: 'lysosomes', name: 'Lysosomes', text: 'Engulf 25% faster, heal as you eat' },
      { id: 'pellicle', name: 'Pellicle', text: '14 more health per cell' },
      { id: 'chemotaxis', name: 'Feeding current', text: 'Pull food in from farther away' },
      { id: 'rnai', name: 'RNA interference', text: '28% chance to silence a virus' },
      { id: 'meiosis', name: 'Meiosis', text: 'Mate sooner, stronger offspring' },
      { id: 'cyclin', name: 'Fast cell cycle', text: 'Divide on 12% less energy' },
    ],
    [
      { id: 'burst', name: 'Bigger burst', text: '20% more virions per host' },
      { id: 'capsid', name: 'Tough capsid', text: 'Virions last 35% longer' },
      { id: 'fibers', name: 'Tail fibers', text: 'Reach hosts from farther, drift faster' },
      { id: 'hostjump', name: 'Host jump', text: 'Infect eukaryotes too' },
      { id: 'prophage', name: 'Prophage', text: '30% chance a host divides, both infected' },
      { id: 'anticrispr', name: 'Anti-defense', text: 'Host immunity 35% weaker' },
      { id: 'replicase', name: 'Fast replicase', text: 'Hosts ripen 16% sooner' },
    ],
  ];
  const UP = UPGRADES.map(list => Object.fromEntries(list.map((u, i) => [u.id, i])));

  const EV = { FISSION: 0, MITOSIS: 1, MATE: 2, INFECT: 3, LYSIS: 4, ENGULF: 5, DEATH: 6, CONJ: 7, RESIST: 8, SPAWN: 9 };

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
      this.events = [];
      this.nextId = 1;
      this.wetR = CFG.dishR;
      this.foodAcc = 0; this.bactAcc = 0; this.eukAcc = 0;
      this.players = [];
      opts.players.forEach(p => this.addPlayer(p));
      for (let i = 0; i < CFG.food.max; i++) this.spawnFood();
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
        score: 0, level: 0, next: 6, prev: 0, pending: 0, offer: null,
        respawn: 0, actCd: 0, count: 0, hosts: 0, cx: 0, cy: 0,
        stats: { births: 0, best: 0, engulfed: 0, infected: 0, matings: 0 },
        brain: null,
      };
    }
    /* A person takes over a slot mid-match with the organism they chose. */
    replacePlayer(idx, p) {
      this.cells = this.cells.filter(c => c.owner !== idx);
      for (const c of this.cells) if (c.inf && c.inf.owner === idx) c.inf = null;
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
    randPos(maxR) {
      const a = this.rand() * Math.PI * 2, r = Math.sqrt(this.rand()) * maxR;
      return [Math.cos(a) * r, Math.sin(a) * r];
    }
    spawnFood(x, y) {
      if (x === undefined) [x, y] = this.randPos(this.wetR - 20);
      this.food.push({ id: this.id(), x, y });
    }
    spawnWild(kind, x, y) {
      if (x === undefined) [x, y] = this.randPos(this.wetR - 50);
      return this.addCell(kind, WILD, x, y, kind === EUK ? 3 + this.rand() * 6 : 0);
    }
    maxHp(c) {
      if (c.kind === BACT) return 5;
      if (c.kind === EUK) return 32 + c.e + 14 * this.lv(c.owner, EUK, 'pellicle');
      return 1;
    }
    addCell(kind, owner, x, y, e) {
      const c = {
        id: this.id(), kind, owner, x, y, vx: 0, vy: 0, e: e || 0, r: 9, hp: 1,
        cd: 0, inf: null, immune: 0, life: 0, shield: 0, wa: this.rand() * 6.28, dead: false,
      };
      if (kind === BACT) c.r = 11;
      if (kind === EUK) c.r = eukR(c.e);
      if (kind === VIR) c.life = CFG.virionLife * (1 + 0.35 * this.lv(owner, VIR, 'capsid'));
      c.hp = this.maxHp(c);
      this.cells.push(c);
      return c;
    }
    spawnFounder(p) {
      const n = this.players.length, a = (p.idx / Math.max(1, n)) * Math.PI * 2 + 0.6;
      let x = Math.cos(a) * this.wetR * 0.62, y = Math.sin(a) * this.wetR * 0.62;
      if (this.t > 0) [x, y] = this.randPos(this.wetR * 0.7);
      const c = this.addCell(p.org, p.idx, x, y, p.org === EUK ? 3 : 0);
      c.shield = 4;
      if (p.org === VIR) c.life = 45;
      for (let i = 0; i < 5; i++) {
        const b = this.rand() * 6.28, d = 130 + this.rand() * 130;
        if (i < 3) this.spawnWild(BACT, x + Math.cos(b) * d, y + Math.sin(b) * d);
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
    pick(idx, slot) {
      const p = this.players[idx];
      if (!p || !p.offer || p.offer[slot] === undefined) return false;
      p.up[p.offer[slot]]++;
      p.offer = null; p.pending--;
      this.refreshOffer(p);
      return true;
    }
    refreshOffer(p) {
      if (p.offer || p.pending <= 0) return;
      const open = UPGRADES[p.org].map((_, i) => i).filter(i => p.up[i] < CFG.upgradeMax);
      if (!open.length) { p.pending = 0; return; }
      const out = [];
      // A virus always sees Host jump until it has it: without it, half the dish is closed to it.
      if (p.org === VIR && !p.up[UP[VIR].hostjump]) { out.push(UP[VIR].hostjump); open.splice(open.indexOf(out[0]), 1); }
      while (out.length < 3 && open.length) out.push(open.splice(Math.floor(this.rand() * open.length), 1)[0]);
      p.offer = out;
    }
    award(idx, pts) {
      if (idx < 0) return;
      const p = this.players[idx];
      p.score += pts;
      while (p.score >= p.next) {
        p.level++; p.pending++;
        p.prev = p.next;
        p.next += 10 + 7 * p.level;
      }
      this.refreshOffer(p);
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
        b.owner = p.idx; b.e = 0; p.count++; did = true;
        this.emit(EV.CONJ, b.x, b.y, p.idx);
        this.award(p.idx, 1);
      }
      for (const r of rivals) {
        const genes = this.players[r].up.map((v, i) => i).filter(i => this.players[r].up[i] > p.up[i]);
        if (!genes.length) continue;
        p.up[genes[Math.floor(this.rand() * genes.length)]]++; did = true;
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
        p.pending++; this.refreshOffer(p);   // recombination: a new trait on top of the offspring
        if (b.owner >= 0) { const q = this.players[b.owner]; q.pending++; this.refreshOffer(q); }
        return true;
      }
      let best = null;
      for (const c of this.cells) if (!c.dead && c.owner === p.idx && c.kind === EUK && (!best || c.e > best.e)) best = c;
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
      const base = host.kind === BACT ? 0.28 * this.lv(host.owner, BACT, 'crispr') : 0.28 * this.lv(host.owner, EUK, 'rnai');
      return base * (1 - 0.35 * this.lv(virusOwner, VIR, 'anticrispr'));
    }
    canInfect(owner, host) {
      if (host.inf || host.shield > 0 || host.immune > 0) return false;
      return host.kind === BACT || (host.kind === EUK && this.lv(owner, VIR, 'hostjump') > 0);
    }
    infect(v, host) {
      v.dead = true;
      if (this.rand() < this.resist(host, v.owner)) { this.emit(EV.RESIST, host.x, host.y, host.owner); return; }
      host.inf = { owner: v.owner, t: 0 };
      const p = this.players[v.owner];
      p.stats.infected++;
      this.award(v.owner, CFG.points.infect);
      this.emit(EV.INFECT, host.x, host.y, v.owner);
      if (host.kind === BACT && this.rand() < 0.3 * p.up[UP[VIR].prophage]) {
        const twin = this.addCell(BACT, host.owner, host.x + 14, host.y + 8, 0);
        twin.inf = { owner: v.owner, t: 0 };
      }
    }
    lyse(host) {
      const o = host.inf.owner, p = this.players[o];
      const f = Math.min(1, host.inf.t / this.latentTime(host, o));
      let size = CFG.burst[host.kind] * (1 + 0.2 * p.up[UP[VIR].burst]);
      if (host.kind === EUK) size *= 0.8 + 0.2 * p.up[UP[VIR].hostjump];
      // Virions accumulate roughly linearly after the eclipse period, so waiting pays.
      const n = Math.max(1, Math.round(size * f));
      host.inf = null;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * 6.28 + this.rand(), s = 160 + this.rand() * 170;
        const v = this.birth(p, VIR, host.x + Math.cos(a) * 8, host.y + Math.sin(a) * 8, 0);
        if (v) { v.vx = Math.cos(a) * s; v.vy = Math.sin(a) * s; }
      }
      this.emit(EV.LYSIS, host.x, host.y, o);
      if (host.kind === BACT) this.kill(host, o, true);
      else { host.immune = CFG.immunity; this.hurt(host, CFG.lysisDamage, o); }
    }

    /* ---------- damage ---------- */
    hurt(c, dmg, by) {
      if (c.dead || c.shield > 0) return;
      if (c.kind === BACT) dmg *= 1 - 0.22 * this.lv(c.owner, BACT, 'biofilm');
      c.hp -= dmg;
      if (c.hp <= 0) this.kill(c, by, false);
    }
    kill(c, by, lysed) {
      if (c.dead) return;
      c.dead = true;
      if (c.kind === VIR) return;
      this.emit(EV.DEATH, c.x, c.y, c.owner);
      if (by >= 0 && by !== c.owner && !lysed) this.award(by, c.kind === BACT ? CFG.points.killBact : CFG.points.killEuk);
      const n = c.kind === BACT ? 1 : 5;
      if (this.food.length < CFG.food.max + 60) {
        for (let i = 0; i < n; i++) this.spawnFood(c.x + (this.rand() - 0.5) * c.r * 2, c.y + (this.rand() - 0.5) * c.r * 2);
      }
    }
    feedEuk(c, amt) {
      c.e = Math.min(26, c.e + amt * (1 + 0.2 * this.lv(c.owner, EUK, 'mitochondria')));
      const lyso = this.lv(c.owner, EUK, 'lysosomes');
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
    toxicity(o) { return o < 0 ? 0 : 1.5 * (1 + 0.8 * this.lv(o, BACT, 'toxin')); }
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
        const ta = this.toxicity(a.owner), tb = this.toxicity(b.owner);
        if (ta) this.hurt(b, ta * dt, a.owner);
        if (tb) this.hurt(a, tb * dt, b.owner);
        return;
      }
      if (a.kind === BACT) {                                       // b is a eukaryote
        const tox = this.toxicity(a.owner);
        if (tox) this.hurt(b, tox * dt, a.owner);
        if (b.dead || b.cd > 0 || a.shield > 0) return;
        b.cd = (b.owner < 0 ? 2.2 : CFG.engulfCd) * (1 - 0.25 * this.lv(b.owner, EUK, 'lysosomes'));
        if (this.rand() < 0.28 * this.lv(a.owner, BACT, 'capsule')) { this.emit(EV.RESIST, a.x, a.y, a.owner); return; }
        a.dead = true;
        this.feedEuk(b, CFG.prey);
        this.emit(EV.ENGULF, a.x, a.y, b.owner);
        if (b.owner >= 0) { this.players[b.owner].stats.engulfed++; this.award(b.owner, CFG.points.engulf); }
        return;
      }
      // Two eukaryotes: the clearly larger one bites; otherwise they jostle.
      this.push(a, b, d, 0.3);
      const big = a.r > b.r ? a : b, small = big === a ? b : a;
      if (big.owner < 0 || big.r < small.r * 1.2 || big.cd > 0) return;
      big.cd = 0.8 * (1 - 0.25 * this.lv(big.owner, EUK, 'lysosomes'));
      this.hurt(small, 11, big.owner);
      this.feedEuk(big, small.dead ? 4 : 0.8);
      this.emit(EV.ENGULF, small.x, small.y, big.owner);
    }

    /* ---------- main step ---------- */
    recount() {
      for (const p of this.players) { p.count = 0; p.hosts = 0; p.sx = 0; p.sy = 0; p.hx = 0; p.hy = 0; }
      for (const c of this.cells) {
        if (c.dead) continue;
        if (c.owner >= 0) { const p = this.players[c.owner]; p.count++; p.sx += c.x; p.sy += c.y; }
        if (c.inf) { const p = this.players[c.inf.owner]; p.hosts++; p.hx += c.x; p.hy += c.y; }
      }
      for (const p of this.players) {
        if (p.count) { p.cx = p.sx / p.count; p.cy = p.sy / p.count; }
        else if (p.hosts) { p.cx = p.hx / p.hosts; p.cy = p.hy / p.hosts; }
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
      let speed = CFG.speed[c.kind], dx = 0, dy = 0, driver = c.owner;
      if (c.owner < 0) speed *= 0.3;
      if (c.owner < 0 && c.inf) { driver = c.inf.owner; speed *= 1.7; }   // an infected wild cell is hijacked
      if (c.kind === BACT) speed *= 1 + 0.14 * this.lv(c.owner, BACT, 'flagella');
      if (c.kind === EUK) speed *= (1 + 0.12 * this.lv(c.owner, EUK, 'pseudopods')) * (1.15 - c.e * 0.012);
      if (c.kind === VIR) speed *= 1 + 0.08 * this.lv(c.owner, VIR, 'fibers');
      if (driver >= 0) {
        const p = this.players[driver];
        dx = p.ix; dy = p.iy;
        const gx = p.cx - c.x, gy = p.cy - c.y, g = Math.hypot(gx, gy);
        const spread = 24 + (c.kind === EUK ? 34 : 13) * Math.sqrt(p.count);
        if (g > spread && c.owner >= 0) {
          const k = Math.min(1.1, (g - spread) / 130);
          dx += (gx / g) * k; dy += (gy / g) * k;
        }
      }
      c.wa += (this.rand() - 0.5) * 5 * dt;
      const w = driver < 0 ? 1 : 0.12;
      dx += Math.cos(c.wa) * w; dy += Math.sin(c.wa) * w;
      const m = Math.hypot(dx, dy);
      if (m > 1) { dx /= m; dy /= m; }
      const k = Math.min(1, (c.kind === VIR ? 3.2 : 6) * dt);
      c.vx += (dx * speed - c.vx) * k; c.vy += (dy * speed - c.vy) * k;
      c.x += c.vx * dt; c.y += c.vy * dt;
      const d = Math.hypot(c.x, c.y), lim = CFG.dishR - c.r;
      if (d > lim) { c.x *= lim / d; c.y *= lim / d; c.wa = Math.atan2(-c.y, -c.x); }
      if (d > this.wetR - 30 && c.owner < 0) c.wa = Math.atan2(-c.y, -c.x);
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
      for (const c of this.cells) {
        if (c.dead || c.kind === VIR || c.owner < 0) continue;
        const pull = 45 * this.lv(c.owner, EUK, 'chemotaxis'), R = c.r + 7 + pull;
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
      if (c.x * c.x + c.y * c.y > this.wetR * this.wetR) {
        const dry = c.kind === EUK ? 7 : c.kind === BACT ? 1.6 * (1 - 0.25 * this.lv(c.owner, BACT, 'biofilm')) : 0;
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
        this.emit(EV.FISSION, c.x, c.y, c.owner);
      }
    }
    standings() {
      return this.players.map(p => ({ idx: p.idx, name: p.name, org: p.org, bot: p.bot, score: Math.round(p.score), level: p.level, stats: p.stats }))
        .sort((a, b) => b.score - a.score);
    }
  }

  const api = { Game, CFG, UPGRADES, UP, EV, BACT, EUK, VIR, WILD, rng };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PetriSim = api;
})(typeof self !== 'undefined' ? self : this);
