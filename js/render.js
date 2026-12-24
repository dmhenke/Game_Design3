/* Canvas drawing: the dish, the cells, and effects. */
(function (root) {
  'use strict';
  const S = root.PetriSim, { BACT, EUK, VIR, EV, UP, CFG } = S;
  const INK = '#1c2b33', TAU = Math.PI * 2;
  const COLORS = ['#e0304a', '#1f6fd1', '#1d9a55', '#f07c00', '#8433c9', '#00a3a8', '#d6409f', '#7a5230'];
  const WILD = ['#b8a27a', '#a9b08c'];
  const color = o => o < 0 ? WILD[0] : COLORS[o % COLORS.length];

  function shade(hex, k) {        // k > 0 lightens, k < 0 darkens
    const n = parseInt(hex.slice(1), 16), t = k > 0 ? 255 : 0, a = Math.abs(k);
    const f = v => Math.round(v + (t - v) * a);
    return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
  }
  const lite = {}, dark = {};
  const L = c => lite[c] || (lite[c] = shade(c, 0.45)), D = c => dark[c] || (dark[c] = shade(c, -0.4));

  /* One bacterium, at the origin, pointing along +x. */
  function bacterium(g, r, col, up, t, seed) {
    const len = r * 0.95, w = r * 0.68, tails = 1 + up[UP[BACT].flagella];
    g.strokeStyle = D(col); g.lineWidth = 1.6; g.lineCap = 'round';
    for (let k = 0; k < tails; k++) {
      const y0 = (k - (tails - 1) / 2) * w * 0.7;
      g.beginPath(); g.moveTo(-len - w * 0.6, y0);
      for (let s = 1; s <= 5; s++) g.lineTo(-len - w * 0.6 - s * r * 0.3, y0 + Math.sin(t * 14 + seed + s * 1.4 + k) * r * 0.24);
      g.stroke();
    }
    if (up[UP[BACT].capsule]) {
      g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = w * 2 + 5 + 3 * up[UP[BACT].capsule];
      g.beginPath(); g.moveTo(-len * 0.6, 0); g.lineTo(len * 0.6, 0); g.stroke();
    }
    if (up[UP[BACT].toxin]) {
      g.strokeStyle = D(col); g.lineWidth = 2; g.beginPath();
      for (let k = -1; k <= 1; k++) for (const q of [-1, 1]) { g.moveTo(k * len * 0.55, q * w * 0.8); g.lineTo(k * len * 0.55, q * (w + 3 + 2 * up[UP[BACT].toxin])); }
      g.stroke();
    }
    g.strokeStyle = D(col); g.lineWidth = w * 2; g.beginPath(); g.moveTo(-len * 0.6, 0); g.lineTo(len * 0.6, 0); g.stroke();
    g.strokeStyle = col; g.lineWidth = w * 2 - 3.5; g.stroke();
    g.strokeStyle = L(col); g.lineWidth = w * 0.5; g.beginPath(); g.moveTo(-len * 0.5, -w * 0.35); g.lineTo(len * 0.35, -w * 0.35); g.stroke();
    g.strokeStyle = D(col); g.lineWidth = 1.5; g.beginPath();           // nucleoid: no nucleus, just coiled DNA
    for (let k = 0; k <= 8; k++) { const x = -len * 0.55 + k * len * 0.14, y = w * 0.2 + Math.sin(k * 2.1) * w * 0.24; k ? g.lineTo(x, y) : g.moveTo(x, y); }
    g.stroke();
  }

  function eukaryote(g, r, col, up, t, seed, e) {
    const n = 16, pts = [];
    for (let k = 0; k < n; k++) {
      const a = k / n * TAU;
      const q = r * (1 + 0.055 * Math.sin(a * 3 + t * 1.7 + seed) + (0.04 + 0.025 * up[UP[EUK].pseudopods]) * Math.sin(a * 5 - t * 2.3 + seed * 2));
      pts.push([Math.cos(a) * q, Math.sin(a) * q]);
    }
    if (up[UP[EUK].chemotaxis]) {
      g.strokeStyle = D(col); g.lineWidth = 1.4; g.beginPath();
      for (let k = 0; k < 30; k++) {
        const a = k / 30 * TAU, b = a + Math.sin(t * 9 + k * 0.9) * 0.14, q = r + 5 + 2 * up[UP[EUK].chemotaxis];
        g.moveTo(Math.cos(a) * r, Math.sin(a) * r); g.lineTo(Math.cos(b) * q, Math.sin(b) * q);
      }
      g.stroke();
    }
    g.beginPath();
    for (let k = 0; k <= n; k++) {
      const a = pts[k % n], b = pts[(k + 1) % n], mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
      k ? g.quadraticCurveTo(a[0], a[1], mx, my) : g.moveTo(mx, my);
    }
    g.fillStyle = L(col); g.fill();
    g.strokeStyle = col; g.lineWidth = 4 + 2 * up[UP[EUK].pellicle]; g.stroke();
    g.fillStyle = 'rgba(255,255,255,.5)';                                 // food vacuoles
    const vac = 2 + Math.round((e || 0) * 4);
    for (let k = 0; k < vac; k++) { const a = seed + k * 2.4; g.beginPath(); g.arc(Math.cos(a) * r * 0.62, Math.sin(a) * r * 0.62, r * 0.12, 0, TAU); g.fill(); }
    g.strokeStyle = D(col); g.lineWidth = 2;
    for (let k = 0; k < 1 + up[UP[EUK].mitochondria]; k++) {               // mitochondria
      const a = seed * 1.7 + 1 + k * 1.6;
      g.beginPath(); g.ellipse(Math.cos(a) * r * 0.58, Math.sin(a) * r * 0.58, r * 0.17, r * 0.09, a + 1, 0, TAU); g.fillStyle = '#ffb36b'; g.fill(); g.stroke();
    }
    g.fillStyle = col; g.beginPath(); g.arc(-r * 0.08, r * 0.04, r * 0.34, 0, TAU); g.fill(); g.stroke();
    g.fillStyle = D(col); g.beginPath(); g.arc(-r * 0.02, -r * 0.02, r * 0.13, 0, TAU); g.fill();
  }

  /* A tailed phage; r is about 9. */
  function virion(g, r, col, up, t, seed) {
    g.strokeStyle = D(col); g.lineWidth = 1.7; g.lineCap = 'round';
    g.beginPath(); g.moveTo(-r * 0.1, 0); g.lineTo(-r * 0.95, 0);
    const legs = 0.75 + 0.18 * up[UP[VIR].fibers];
    for (const q of [-1, 1]) for (const b of [0.35, 0.8]) {
      const w = Math.sin(t * 6 + seed + b * 5) * 0.08;
      g.moveTo(-r * 0.9, 0); g.lineTo(-r * (0.75 + w), q * r * b * legs); g.lineTo(-r * (1.35 + w), q * r * (b + 0.12) * legs);
    }
    g.stroke();
    g.beginPath();
    for (let k = 0; k < 6; k++) { const a = k / 6 * TAU, x = r * 0.4 + Math.cos(a) * r * 0.66, y = Math.sin(a) * r * 0.6; k ? g.lineTo(x, y) : g.moveTo(x, y); }
    g.closePath(); g.fillStyle = col; g.fill(); g.lineWidth = 1.6 + 0.8 * up[UP[VIR].capsid]; g.stroke();
    g.fillStyle = L(col); g.beginPath(); g.arc(r * 0.5, -r * 0.14, r * 0.2, 0, TAU); g.fill();
  }
  const NONE = [0, 0, 0, 0, 0, 0, 0, 0];
  function organism(g, kind, r, col, up, t, seed, e) {
    (kind === BACT ? bacterium : kind === EUK ? eukaryote : virion)(g, r, col, up || NONE, t, seed || 0, e);
  }

  class View {
    constructor(canvas) {
      this.c = canvas; this.g = canvas.getContext('2d');
      this.span = 950; this.x = 0; this.y = 0; this.first = true;
      this.angles = new Map(); this.fx = []; this.shake = 0;
      this.calm = root.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
      this.resize();
    }
    resize() {
      const w = this.c.clientWidth || innerWidth, h = this.c.clientHeight || innerHeight, d = Math.min(2, root.devicePixelRatio || 1);
      this.w = w; this.h = h; this.d = d;
      this.c.width = Math.round(w * d); this.c.height = Math.round(h * d);
    }
    reset() { this.first = true; this.angles.clear(); this.fx.length = 0; }
    scale() { return Math.sqrt(this.w * this.h) / this.span; }
    half() { const k = this.scale(); return { w: this.w / 2 / k, h: this.h / 2 / k }; }

    effect(e, mine) {
      const col = color(e.o), add = (n, o) => { for (let i = 0; i < n && this.fx.length < 320; i++) this.fx.push(Object.assign({ x: e.x, y: e.y, a: Math.random() * TAU, s: 40 + Math.random() * 130, t: 0, life: 0.5 + Math.random() * 0.3, r: 3, col }, o)); };
      const ring = (r, life, c) => this.fx.push({ ring: r, x: e.x, y: e.y, t: 0, life, col: c || col });
      if (e.k === EV.LYSIS) { add(12, { r: 4 }); ring(70, 0.5); if (mine && !this.calm) this.shake = 5; }
      else if (e.k === EV.DEATH) add(7);
      else if (e.k === EV.ENGULF) add(3, { r: 2.5 });
      else if (e.k === EV.FISSION) ring(26, 0.35, '#ffffff');
      else if (e.k === EV.MITOSIS) ring(64, 0.5, '#ffffff');
      else if (e.k === EV.MATE) { ring(90, 0.8, '#ff5fa2'); add(10, { col: '#ff5fa2' }); }
      else if (e.k === EV.CONJ) ring(46, 0.6);
      else if (e.k === EV.RESIST) ring(24, 0.4, '#ffffff');
      else if (e.k === EV.SPAWN) ring(110, 0.9);
      else if (e.k === EV.INFECT) ring(20, 0.3);
    }

    /* a, b: snapshots around the drawn moment, k: position between them. */
    draw(a, b, k, dt, now, names) {
      const g = this.g, me = b.me;
      const old = this.ids && this.idsOf === a ? this.ids : new Map(a.cells.map(c => [c.id, c]));
      this.ids = old; this.idsOf = a;
      const cx = a.cx + (b.cx - a.cx) * k, cy = a.cy + (b.cy - a.cy) * k;
      const jump = Math.hypot(cx - this.x, cy - this.y) > 700;
      const f = this.first || jump ? 1 : 1 - Math.exp(-7 * dt);
      this.x += (cx - this.x) * f; this.y += (cy - this.y) * f; this.first = false;
      const mine = b.players[me], want = 900 + Math.min(320, 11 * (mine.count + mine.hosts * 2)) + (this.zoomOut || 0);
      this.span += (want - this.span) * (1 - Math.exp(-1.5 * dt));
      this.shake *= Math.exp(-9 * dt);
      const s = this.scale(), hw = this.w / 2 / s, hh = this.h / 2 / s;

      g.setTransform(this.d, 0, 0, this.d, 0, 0);
      g.fillStyle = '#14333b'; g.fillRect(0, 0, this.w, this.h);
      const sh = this.shake > 0.3 ? this.shake : 0;
      g.translate(this.w / 2 + (Math.random() - 0.5) * sh, this.h / 2 + (Math.random() - 0.5) * sh);
      g.scale(s, s); g.translate(-this.x, -this.y);
      this.dish(g, a.wetR + (b.wetR - a.wetR) * k, hw, hh);

      g.fillStyle = '#d98a00'; g.beginPath();
      for (const p of b.food) { g.moveTo(p.x + 4.5, p.y); g.arc(p.x, p.y, 4.5, 0, TAU); }
      g.fill();
      g.fillStyle = 'rgba(255,255,255,.75)'; g.beginPath();
      for (const p of b.food) { g.moveTo(p.x + 0.4, p.y - 1.4); g.arc(p.x - 1.2, p.y - 1.4, 1.5, 0, TAU); }
      g.fill();

      const list = [];
      for (const c of b.cells) {
        const o = old.get(c.id);
        let x = c.x, y = c.y;
        if (o && Math.abs(o.x - c.x) + Math.abs(o.y - c.y) < 250) { x = o.x + (c.x - o.x) * k; y = o.y + (c.y - o.y) * k; }
        if (Math.abs(x - this.x) > hw + 60 || Math.abs(y - this.y) > hh + 60) continue;
        let ang = this.angles.get(c.id);
        if (ang === undefined) { ang = (c.id * 2.399) % TAU; }
        if (o) {
          const dx = c.x - o.x, dy = c.y - o.y;
          if (dx * dx + dy * dy > 4) { const d = Math.atan2(Math.sin(Math.atan2(dy, dx) - ang), Math.cos(Math.atan2(dy, dx) - ang)); ang += d * Math.min(1, 9 * dt); }
        }
        this.angles.set(c.id, ang);
        list.push({ c, x, y, ang });
      }
      if (this.angles.size > 3000) this.angles.clear();
      list.sort((p, q) => (q.c.kind === EUK) - (p.c.kind === EUK) || q.c.r - p.c.r);
      // Soft white ground under the player's own cells, so they are easy to follow.
      g.fillStyle = 'rgba(255,255,255,.62)';
      for (const { c, x, y } of list) if (c.owner === me || c.by === me) { g.beginPath(); g.arc(x, y, c.r + (c.kind === EUK ? 9 : 8), 0, TAU); g.fill(); }
      for (const { c, x, y, ang } of list) this.cell(g, c, x, y, ang, b, now);
      this.effects(g, dt);
      this.labels(g, list, b, names, me);
    }

    dish(g, wet, hw, hh) {
      const R = CFG.dishR;
      g.fillStyle = '#0d242a'; g.beginPath(); g.arc(14, 22, R + 46, 0, TAU); g.fill();
      g.fillStyle = '#cfe4e2'; g.beginPath(); g.arc(0, 0, R + 34, 0, TAU); g.fill();
      g.strokeStyle = '#ffffff'; g.lineWidth = 7; g.beginPath(); g.arc(0, 0, R + 27, 3.4, 5.1); g.stroke();
      g.strokeStyle = '#8fb3b1'; g.lineWidth = 4; g.beginPath(); g.arc(0, 0, R + 12, 0, TAU); g.stroke();
      g.fillStyle = wet < R - 1 ? '#b98a4b' : '#f4dc95'; g.beginPath(); g.arc(0, 0, R, 0, TAU); g.fill();
      if (wet < R - 1) {
        g.save(); g.beginPath(); g.arc(0, 0, R, 0, TAU); g.clip();
        g.strokeStyle = '#8d6430'; g.lineWidth = 4; g.beginPath();           // cracks in dried agar
        for (let i = 0; i < 44; i++) {
          const a = i / 44 * TAU; let r = R;
          g.moveTo(Math.cos(a) * r, Math.sin(a) * r);
          for (let j = 1; j < 9 && r > wet; j++) { r -= 95; const q = a + Math.sin(i * 7.3 + j * 2.9) * 0.055; g.lineTo(Math.cos(q) * r, Math.sin(q) * r); }
        }
        g.stroke(); g.restore();
        g.fillStyle = '#f4dc95'; g.beginPath(); g.arc(0, 0, wet, 0, TAU); g.fill();
        g.strokeStyle = '#e0304a'; g.lineWidth = 6; g.setLineDash([26, 18]); g.stroke(); g.setLineDash([]);
      }
      // Counting grid, as printed on colony counters: it also makes movement visible.
      g.save(); g.beginPath(); g.arc(0, 0, wet, 0, TAU); g.clip();
      g.strokeStyle = 'rgba(160,110,20,.2)'; g.lineWidth = 2; g.beginPath();
      const G = 200;
      for (let x = Math.ceil((this.x - hw) / G) * G; x < this.x + hw; x += G) { g.moveTo(x, this.y - hh); g.lineTo(x, this.y + hh); }
      for (let y = Math.ceil((this.y - hh) / G) * G; y < this.y + hh; y += G) { g.moveTo(this.x - hw, y); g.lineTo(this.x + hw, y); }
      g.stroke(); g.restore();
    }

    cell(g, c, x, y, ang, snap, now) {
      const up = c.owner >= 0 ? snap.players[c.owner].up : NONE;
      const col = c.owner >= 0 ? color(c.owner) : WILD[c.kind === EUK ? 1 : 0];
      g.save(); g.translate(x, y);
      if (c.kind !== EUK) g.rotate(ang);
      if (c.kind === VIR && c.ex < 0.25) g.globalAlpha = 0.35 + c.ex * 2.6;
      organism(g, c.kind, c.r, col, up, now, c.id % 100, c.kind === EUK && !c.infected ? c.ex : 0);
      g.restore();
      if (c.infected) {                                                     // progeny filling the host, and a ripeness arc
        const vc = color(c.by), n = 1 + Math.floor(c.ex * (c.kind === EUK ? 9 : 4));
        g.fillStyle = vc; g.strokeStyle = '#fff'; g.lineWidth = 1;
        for (let k = 0; k < n; k++) { const a = c.id + k * 2.4, q = c.r * 0.6 * Math.sqrt(k / n); g.beginPath(); g.arc(x + Math.cos(a) * q, y + Math.sin(a) * q, 3.6, 0, TAU); g.fill(); g.stroke(); }
        g.strokeStyle = vc; g.lineWidth = 4; g.beginPath(); g.arc(x, y, c.r + 9, -Math.PI / 2, -Math.PI / 2 + TAU * c.ex); g.stroke();
      }
      if (c.shield) { g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineWidth = 3; g.setLineDash([7, 6]); g.beginPath(); g.arc(x, y, c.r + 15, now, now + TAU); g.stroke(); g.setLineDash([]); }
      if (c.kind === EUK && c.hp < 0.97) {
        g.fillStyle = 'rgba(28,43,51,.35)'; g.fillRect(x - 20, y + c.r + 9, 40, 6);
        g.fillStyle = c.hp < 0.35 ? '#e0304a' : '#1d9a55'; g.fillRect(x - 20, y + c.r + 9, 40 * c.hp, 6);
      }
    }
    effects(g, dt) {
      this.fx = this.fx.filter(p => (p.t += dt) < p.life);
      for (const p of this.fx) {
        const q = p.t / p.life;
        g.globalAlpha = 1 - q;
        if (p.ring) { g.strokeStyle = p.col; g.lineWidth = 5 * (1 - q) + 1; g.beginPath(); g.arc(p.x, p.y, p.ring * (0.3 + 0.7 * Math.sqrt(q)), 0, TAU); g.stroke(); }
        else { const d = p.s * p.t * (1 - q * 0.4); g.fillStyle = p.col; g.beginPath(); g.arc(p.x + Math.cos(p.a) * d, p.y + Math.sin(p.a) * d, p.r * (1 - q * 0.5), 0, TAU); g.fill(); }
      }
      g.globalAlpha = 1;
    }
    labels(g, list, snap, names, me) {
      const sum = {};
      for (const { c, x, y } of list) if (c.owner >= 0 && c.owner !== me) {
        const q = sum[c.owner] || (sum[c.owner] = { x: 0, top: 1e9, n: 0 });
        q.x += x; q.n++; q.top = Math.min(q.top, y - c.r);
      }
      g.font = '700 17px "Shantell Sans", sans-serif'; g.textAlign = 'center'; g.lineWidth = 4; g.lineJoin = 'round';
      for (const o in sum) {
        const q = sum[o], n = names[o] || '';
        g.strokeStyle = 'rgba(255,255,255,.85)'; g.strokeText(n, q.x / q.n, q.top - 14);
        g.fillStyle = D(color(+o)); g.fillText(n, q.x / q.n, q.top - 14);
      }
    }
  }
  root.PetriRender = { View, organism, color, COLORS, INK };
})(self);
