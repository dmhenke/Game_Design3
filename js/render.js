/* Canvas drawing: the dish, the cells, and effects. */
(function (root) {
  'use strict';
  const S = root.PetriSim, { BACT, EUK, VIR, EV, UP, CFG, STRAINS, TYPES, FEATURE } = S;
  const INK = '#1c2b33', TAU = Math.PI * 2;
  const COLORS = ['#e0304a', '#1f6fd1', '#1d9a55', '#f07c00', '#8433c9', '#00a3a8', '#d6409f', '#7a5230'];
  // Wild colors by type. Gram-negatives are pinkish and Gram-positives violet, as after a Gram stain.
  const WILD = [['#c98f8f', '#9a8bb8', '#8580ad', '#c4a06a'], ['#a9a08c', '#b39a86', '#8fb26a', '#86a9a6']];
  const BASES = [['A', '#1d9a55'], ['C', '#1f6fd1'], ['G', '#1c2b33'], ['T', '#e0304a']];
  const color = o => o < 0 ? WILD[0][0] : COLORS[o % COLORS.length];

  function shade(hex, k) {        // k > 0 lightens, k < 0 darkens
    const n = parseInt(hex.slice(1), 16), t = k > 0 ? 255 : 0, a = Math.abs(k);
    const f = v => Math.round(v + (t - v) * a);
    return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
  }
  const lite = {}, dark = {};
  const L = c => lite[c] || (lite[c] = shade(c, 0.45)), D = c => dark[c] || (dark[c] = shade(c, -0.4));

  /* One bacterium, at the origin, pointing along +x. */
  function bacterium(g, r, col, up, t, seed, type) {
    if (type === 1) { cocci(g, r, col, up, t, seed); return; }
    const len = r * (type === 2 ? 1.25 : 0.95), w = r * (type === 2 ? 0.55 : 0.68), tails = (type === 3 ? 0 : 1) + Math.floor(up[UP[BACT].flagella]);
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
    if (type === 2) { g.fillStyle = 'rgba(255,255,255,.8)'; g.beginPath(); g.ellipse(len * 0.5, 0, w * 0.42, w * 0.55, 0, 0, TAU); g.fill(); }   // endospore
    if (type === 3) { g.fillStyle = '#ffe14d'; for (const x of [-0.5, 0.1, 0.55]) { g.beginPath(); g.arc(x * len, w * 0.15, w * 0.24, 0, TAU); g.fill(); } }   // sulfur granules
  }
  /* Staphylococci: a small bunch of spheres. */
  function cocci(g, r, col, up, t, seed) {
    const at = [[0.5, 0], [-0.25, 0.48], [-0.25, -0.48]], q = r * 0.56;
    if (up[UP[BACT].capsule]) { g.fillStyle = 'rgba(255,255,255,.75)'; g.beginPath(); g.arc(0, 0, r * 1.15 + 2 * up[UP[BACT].capsule], 0, TAU); g.fill(); }
    g.strokeStyle = D(col); g.lineWidth = 2; g.lineCap = 'round';
    for (let k = 0; k < Math.floor(up[UP[BACT].flagella]); k++) {
      g.beginPath(); g.moveTo(-r * 0.7, (k - 1) * r * 0.4);
      for (let s = 1; s <= 4; s++) g.lineTo(-r * 0.7 - s * r * 0.3, (k - 1) * r * 0.4 + Math.sin(t * 14 + seed + s * 1.4 + k) * r * 0.2);
      g.stroke();
    }
    if (up[UP[BACT].toxin]) { g.beginPath(); for (let k = 0; k < 8; k++) { const a = k / 8 * TAU; g.moveTo(Math.cos(a) * r * 0.8, Math.sin(a) * r * 0.8); g.lineTo(Math.cos(a) * r * 1.35, Math.sin(a) * r * 1.35); } g.stroke(); }
    for (const [x, y] of at) {
      g.fillStyle = col; g.beginPath(); g.arc(x * r, y * r, q, 0, TAU); g.fill(); g.stroke();
      g.fillStyle = L(col); g.beginPath(); g.arc(x * r - q * 0.25, y * r - q * 0.3, q * 0.28, 0, TAU); g.fill();
    }
  }
  /* A dormant spore: a thick coat around a resting core. */
  function spore(g, r, col) {
    g.fillStyle = D(col); g.beginPath(); g.ellipse(0, 0, r * 0.95, r * 0.75, 0, 0, TAU); g.fill();
    g.fillStyle = '#fff'; g.beginPath(); g.ellipse(0, 0, r * 0.7, r * 0.5, 0, 0, TAU); g.fill();
    g.fillStyle = col; g.beginPath(); g.ellipse(0, 0, r * 0.42, r * 0.28, 0, 0, TAU); g.fill();
  }

  function eukaryote(g, r, col, up, t, seed, type, e) {
    const n = 16, pts = [], wob = type === 0 ? 1.5 : 0.35;
    for (let k = 0; k < n; k++) {
      const a = k / n * TAU;
      const q = r * (1 + 0.055 * wob * Math.sin(a * 3 + t * 1.7 + seed) + (0.04 + 0.025 * up[UP[EUK].pseudopods]) * Math.sin(a * 5 - t * 2.3 + seed * 2));
      // Ciliates are slippers and diatoms are boats; amoebas and green algae are round.
      const sx = type === 1 ? 1.22 : type === 3 ? 1.3 : 1, sy = type === 1 ? 0.78 : type === 3 ? 0.72 * Math.pow(Math.abs(Math.sin(a)), 0.25) + 0.02 : 1;
      pts.push([Math.cos(a) * q * sx, Math.sin(a) * q * sy]);
    }
    if (type === 2) {                                                       // the two flagella of a green alga
      g.strokeStyle = D(col); g.lineWidth = 2; g.lineCap = 'round';
      for (const q of [-1, 1]) { g.beginPath(); g.moveTo(r * 0.95, q * 3); for (let s = 1; s <= 6; s++) g.lineTo(r * (0.95 + s * 0.11), q * (3 + s * 2.4) + Math.sin(t * 9 + s) * 3); g.stroke(); }
    }
    if (up[UP[EUK].chemotaxis] || type === 1) {
      g.strokeStyle = D(col); g.lineWidth = 1.4; g.beginPath();
      for (let k = 0; k < 30; k++) {
        const a = k / 30 * TAU, b = a + Math.sin(t * 9 + k * 0.9) * 0.14, q = 1 + (5 + 2 * up[UP[EUK].chemotaxis]) / r;
        const sx = type === 1 ? 1.22 : 1, sy = type === 1 ? 0.78 : 1;
        g.moveTo(Math.cos(a) * r * sx, Math.sin(a) * r * sy); g.lineTo(Math.cos(b) * r * q * sx, Math.sin(b) * r * q * sy);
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
    if (type >= 2) {                                                        // chloroplasts
      g.fillStyle = type === 2 ? '#4f9e3a' : '#a8892c';
      for (const [x, y, a] of type === 2 ? [[-0.45, 0.35, 0.8], [-0.45, -0.35, -0.8]] : [[0.62, 0, 0], [-0.72, 0, 0]]) { g.beginPath(); g.ellipse(x * r, y * r, r * 0.3, r * 0.17, a, 0, TAU); g.fill(); }
    }
    g.fillStyle = 'rgba(255,255,255,.5)';                                 // food vacuoles
    const vac = 2 + Math.round((e || 0) * 4);
    for (let k = 0; k < vac; k++) { const a = seed + k * 2.4; g.beginPath(); g.arc(Math.cos(a) * r * 0.62, Math.sin(a) * r * (type % 2 ? 0.4 : 0.62), r * 0.12, 0, TAU); g.fill(); }
    g.strokeStyle = D(col); g.lineWidth = 2;
    for (let k = 0; k < 1 + up[UP[EUK].mitochondria]; k++) {               // mitochondria
      const a = seed * 1.7 + 1 + k * 1.6;
      g.beginPath(); g.ellipse(Math.cos(a) * r * 0.58, Math.sin(a) * r * (type % 2 ? 0.36 : 0.58), r * 0.17, r * 0.09, a + 1, 0, TAU); g.fillStyle = '#ffb36b'; g.fill(); g.stroke();
    }
    g.fillStyle = col; g.beginPath(); g.arc(-r * 0.08, r * 0.04, r * 0.34, 0, TAU); g.fill(); g.stroke();
    g.fillStyle = D(col); g.beginPath(); g.arc(-r * 0.02, -r * 0.02, r * 0.13, 0, TAU); g.fill();
    if (type === 3) shell(g, r);
  }

  /* Phages have a head and a tail (short for T4, long and thin for Staph phage); the algal virus is a bare icosahedron;
   * the giant virus is large, with a coat of fibers. Host jump adds a second ring of attachment proteins. */
  function virion(g, r, col, up, t, seed, type) {
    const R = type === 3 ? r * 1.35 : r, tail = type === 0 ? 0.95 : type === 1 ? 1.6 : 0, head = tail ? 0.62 : 0.78, x0 = tail ? r * 0.45 : 0;
    g.strokeStyle = D(col); g.lineCap = 'round'; g.lineWidth = type === 1 ? 1.4 : 2;
    if (tail) {
      g.beginPath(); g.moveTo(0, 0); g.lineTo(-r * tail, type === 1 ? Math.sin(t * 5 + seed) * r * 0.2 : 0);
      const legs = (type === 0 ? 0.85 : 0.35) + 0.15 * up[UP[VIR].fibers];
      for (const q of [-1, 1]) for (const b of type === 0 ? [0.4, 0.9] : [0.6]) { g.moveTo(-r * tail * 0.95, 0); g.lineTo(-r * tail * 0.8, q * r * b * legs); g.lineTo(-r * (tail + 0.35), q * r * (b + 0.12) * legs); }
      g.stroke();
    }
    if (type === 3 || up[UP[VIR].hostjump] || (!tail && up[UP[VIR].fibers])) {
      const n = type === 3 ? 22 : 9, len = head + 0.28 + 0.08 * up[UP[VIR].fibers] + (up[UP[VIR].hostjump] ? 0.1 : 0);
      g.lineWidth = 1.2; g.beginPath();
      for (let k = 0; k < n; k++) { const a = k / n * TAU + Math.sin(t * 2 + seed) * 0.1; g.moveTo(x0 + Math.cos(a) * R * head * 0.8, Math.sin(a) * R * head * 0.8); g.lineTo(x0 + Math.cos(a) * R * len, Math.sin(a) * R * len); }
      g.stroke();
    }
    g.beginPath();
    for (let k = 0; k < 6; k++) { const a = k / 6 * TAU; g.lineTo(x0 + Math.cos(a) * R * head, Math.sin(a) * R * head * 0.95); }
    g.closePath(); g.fillStyle = col; g.fill(); g.lineWidth = 1.6 + 0.8 * up[UP[VIR].capsid]; g.stroke();
    g.strokeStyle = L(col); g.lineWidth = R * 0.13; g.beginPath();
    for (let k = 0; k <= 5; k++) g.lineTo(x0 + (k / 5 - 0.5) * R * head, Math.sin(k * 1.9) * R * 0.18);
    g.stroke();
  }
  /* The silica shell of a diatom, drawn over the cell. */
  function shell(g, r) {
    g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(-r * 1.1, 0); g.lineTo(r * 1.1, 0);
    for (let k = -4; k <= 4; k++) { const h = r * 0.56 * Math.sqrt(1 - (k / 5.4) ** 2); g.moveTo(k * r * 0.24, -h); g.lineTo(k * r * 0.24, h); }
    g.stroke();
  }
  const NONE = new Array(12).fill(0);
  function organism(g, kind, type, r, col, up, t, seed, e) {
    (kind === BACT ? bacterium : kind === EUK ? eukaryote : virion)(g, r, col, up || NONE, t, seed || 0, type, e);
  }

  /* The leader's crown, centered at x, y; r is half its width. */
  function tiara(g, x, y, r) {
    g.beginPath(); g.moveTo(x - r, y + r * 0.7);
    for (const [px, py] of [[-1, -0.5], [-0.45, 0.05], [0, -0.85], [0.45, 0.05], [1, -0.5], [1, 0.7]]) g.lineTo(x + px * r, y + py * r);
    g.closePath(); g.lineJoin = 'round';
    g.strokeStyle = '#fff'; g.lineWidth = r * 0.5; g.stroke(); g.strokeStyle = INK; g.lineWidth = r * 0.24; g.stroke();
    g.fillStyle = '#ffc21a'; g.fill();
  }

  /* The whole dish at a glance. Three states, as in strategy games: never visited (dark), visited (dim, terrain only),
   * and in view of the led unit (bright, rivals shown). Blooms, the crown and the mission target show through the fog. */
  class MiniMap {
    constructor(canvas) { this.c = canvas; this.g = canvas.getContext('2d'); this.fog = document.createElement('canvas'); this.fog.width = this.fog.height = 192; this.reset(); }
    reset() {
      const f = this.fog.getContext('2d');
      f.globalCompositeOperation = 'source-over'; f.fillStyle = '#23454d'; f.fillRect(0, 0, 192, 192);
      f.globalCompositeOperation = 'destination-out';
    }
    draw(s, now) {
      const size = this.c.clientWidth;
      if (!size) return;
      const d = Math.min(2, root.devicePixelRatio || 1), g = this.g, R = CFG.dishR, k = size / 2 / (R + 40), V = CFG.vision;
      if (this.c.width !== Math.round(size * d)) this.c.width = this.c.height = Math.round(size * d);
      const own = s.cells.filter(c => c.owner === s.me || c.by === s.me), led = !s.dead;
      const f = this.fog.getContext('2d'), fk = 96 / R;
      const lift = (x, y, r) => {
        const q = f.createRadialGradient(96 + x * fk, 96 + y * fk, r * fk * 0.75, 96 + x * fk, 96 + y * fk, r * fk);
        q.addColorStop(0, '#000'); q.addColorStop(1, 'rgba(0,0,0,0)'); f.fillStyle = q; f.beginPath(); f.arc(96 + x * fk, 96 + y * fk, r * fk, 0, TAU); f.fill();
      };
      for (const c of own) if (c.id !== s.lead) lift(c.x, c.y, V.kin);
      if (led) lift(s.cx, s.cy, V.lead);

      g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, size, size);
      g.translate(size / 2, size / 2); g.scale(k, k);
      const disk = (x, y, r, col) => { g.fillStyle = col; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); };
      const spot = (x, y, r, col) => { disk(x, y, r + 14, '#fff'); disk(x, y, r, col); };
      disk(0, 0, R + 40, '#fffdf4');
      g.save(); g.beginPath(); g.arc(0, 0, R, 0, TAU); g.clip();
      g.fillStyle = '#b98a4b'; g.fillRect(-R, -R, 2 * R, 2 * R);
      disk(0, 0, s.wetR, '#f4dc95');
      for (const q of s.features) disk(q.x, q.y, q.r, ['#f0643c', '#ffffff', '#2f8fd8', '#9fb0b8', '#4a72e6'][q.type]);
      g.drawImage(this.fog, -R, -R, 2 * R, 2 * R);
      g.fillStyle = 'rgba(28,43,51,.34)'; g.beginPath(); g.rect(-R, -R, 2 * R, 2 * R);     // visited, but not in view now
      if (led) g.arc(s.cx, s.cy, V.lead, 0, TAU, true);
      g.fill('evenodd');
      if (s.wetR < R - 1) { g.strokeStyle = '#ff5a72'; g.lineWidth = 26; g.beginPath(); g.arc(0, 0, s.wetR, 0, TAU); g.stroke(); }
      if (s.bloom) {
        disk(s.bloom.x, s.bloom.y, CFG.bloom.r, '#7fc24a'); g.strokeStyle = s.bloom.holder >= 0 ? color(s.bloom.holder) : '#fff'; g.lineWidth = 34; g.stroke();
      }
      g.restore();
      for (const c of s.cells) {
        if (c.hidden || c.owner === s.me || c.by === s.me || !led || Math.hypot(c.x - s.cx, c.y - s.cy) > V.lead) continue;
        if (c.owner >= 0) disk(c.x, c.y, c.kind === EUK ? 46 : 30, color(c.owner));
        else if (c.lvl >= 3) disk(c.x, c.y, c.kind === EUK ? 36 : 22, INK);
      }
      for (const q of s.films) { g.strokeStyle = color(q.owner); g.lineWidth = 34; g.beginPath(); g.arc(q.x, q.y, q.r, 0, TAU); if (q.owner === s.me || (led && Math.hypot(q.x - s.cx, q.y - s.cy) < V.lead)) g.stroke(); }
      for (const c of own) disk(c.x, c.y, c.kind === EUK ? 46 : 30, color(s.me));
      const m = s.mission;
      if (m && (m.x || m.y)) { g.strokeStyle = '#fff'; g.lineWidth = 60; g.beginPath(); g.arc(m.x, m.y, 85, 0, TAU); g.stroke(); g.strokeStyle = '#1d9a55'; g.lineWidth = 34; g.stroke(); }
      if (s.crown && s.crown.idx !== s.me) { spot(s.crown.x, s.crown.y, 48, color(s.crown.idx)); tiara(g, s.crown.x, s.crown.y - 150, 105); }
      if (led) spot(s.cx, s.cy, 62 + (Math.sin(now * 4) > 0 ? 8 : 0), color(s.me));
    }
  }

  class View {
    constructor(canvas) {
      this.c = canvas; this.g = canvas.getContext('2d');
      this.span = 950; this.x = 0; this.y = 0; this.first = true;
      this.angles = new Map(); this.fx = []; this.shake = 0;
      this.calm = root.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
      this.quality = 1; this.resize();
    }
    /* quality: 1 is full sharpness; a slow phone gets less, in steps. */
    resize() {
      const w = this.c.clientWidth || innerWidth, h = this.c.clientHeight || innerHeight, d = Math.min(2, root.devicePixelRatio || 1) * this.quality;
      this.w = w; this.h = h; this.d = d;
      this.oy = h > w ? h * (h < 620 ? 0.09 : 0.055) : 0;                                      // in portrait, the display on top is taller than the buttons below
      this.c.width = Math.round(w * d); this.c.height = Math.round(h * d);
    }
    reset() { this.first = true; this.org = undefined; this.angles.clear(); this.fx.length = 0; }
    scale() { return Math.sqrt(this.w * this.h) / this.span; }
    half() { const k = this.scale(); return { w: this.w / 2 / k, h: (this.h / 2 + this.oy) / k }; }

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
      else if (e.k === EV.LEAD) ring(60, 0.7, '#ffffff');
      else if (e.k === EV.MISSION && mine) { ring(130, 1, '#ffffff'); add(16, { col: '#1d9a55', r: 5 }); }
      else if (e.k === EV.DIGEST) { ring(30, 0.4, '#1d9a55'); add(3, { r: 2.5, col: '#1d9a55' }); }
      else if (e.k === EV.SPORE) ring(30, 0.6, '#ffffff');
      else if (e.k === EV.RAID) { ring(80, 0.6, '#ffc21a'); if (mine) add(12, { col: '#ffc21a', r: 5 }); }
      else if (e.k === EV.LEVEL) ring(44, 0.7, '#1c2b33');
      else if (e.k === EV.BLOOM) ring(CFG.bloom.r, 1.2, '#1d9a55');
      else if (e.k === EV.CROWN) ring(100, 1, '#ffc21a');
      else if (e.k === EV.BURST) { for (const q of [1, 0.75, 0.5]) ring(CFG.colicin.r * q, 0.6, q < 1 ? '#ffffff' : col); add(18, { r: 5, s: 220 }); if (mine && !this.calm) this.shake = 4; }
      else if (e.k === EV.CYST) ring(CFG.cyst.r, 0.6, '#ffffff');
      else if (e.k === EV.NAP) ring(44, 0.7, '#ffffff');
      else if (e.k === EV.FILM) ring(CFG.film.r, 0.8);
      else if (e.k === EV.BROKEN) { ring(CFG.film.r, 0.6, '#1c2b33'); add(12, { r: 5 }); }
      else if (e.k === EV.FORM) { ring(190, 1.2, '#ffc21a'); ring(120, 0.9); add(24, { col: '#ffc21a', r: 6, s: 190 }); }
      else if (e.k === EV.PACT) { ring(90, 0.9, '#1d9a55'); ring(60, 0.7, '#ffffff'); }
      else if (e.k === EV.BETRAY) { ring(120, 0.9, '#e0304a'); add(14, { col: '#e0304a', r: 5 }); }
      else if (e.k === EV.ADAPT && mine) ring(80, 0.8, '#1f6fd1');
      else if (e.k > EV.PAY && e.k < EV.ADAPT && mine) this.fx.push({ text: '+' + (e.k - EV.PAY), x: e.x, y: e.y - 14, t: 0, life: 1 });
      else if (e.k === EV.COIN && mine) ring(16, 0.3, '#ffffff');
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
      const mine = b.players[me], want = 840 + Math.min(240, 8 * (mine.count + mine.hosts));
      this.span += (want - this.span) * (1 - Math.exp(-1.5 * dt));
      this.shake *= Math.exp(-9 * dt);
      const s = this.scale(), hw = this.w / 2 / s, hh = (this.h / 2 + this.oy) / s;

      g.setTransform(this.d, 0, 0, this.d, 0, 0);
      g.fillStyle = '#14333b'; g.fillRect(0, 0, this.w, this.h);
      const sh = this.shake > 0.3 ? this.shake : 0;
      g.translate(this.w / 2 + (Math.random() - 0.5) * sh, this.h / 2 + this.oy + (Math.random() - 0.5) * sh);
      g.scale(s, s); g.translate(-this.x, -this.y);
      this.dish(g, a.wetR + (b.wetR - a.wetR) * k, hw, hh);

      this.films(g, b.films, names, now);
      if (b.bloom) this.bloom(g, b.bloom, names, now);
      this.features(g, b.features, now, hw, hh);
      if (b.mission) this.goal(g, b.mission, now);

      g.fillStyle = '#d98a00'; g.beginPath();
      for (const p of b.food) { g.moveTo(p.x + 4.5, p.y); g.arc(p.x, p.y, 4.5, 0, TAU); }
      g.fill();
      g.fillStyle = 'rgba(255,255,255,.75)'; g.beginPath();
      for (const p of b.food) { g.moveTo(p.x + 0.4, p.y - 1.4); g.arc(p.x - 1.2, p.y - 1.4, 1.5, 0, TAU); }
      g.fill();

      for (const p of b.nts) {                                              // nucleotides, in sequencing colors
        const col = BASES[p.id % 4], y = p.y + Math.sin(now * 2 + p.id) * 2;
        g.fillStyle = '#fff'; g.beginPath(); g.arc(p.x, y, 11, 0, TAU); g.fill();
        g.strokeStyle = col[1]; g.lineWidth = 3; g.stroke();
        g.fillStyle = col[1]; g.font = '800 14px "Shantell Sans", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(col[0], p.x, y + 1);
      }
      g.textBaseline = 'alphabetic';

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
      for (const { c, x, y } of list) if (c.owner === me || c.by === me) { g.beginPath(); g.arc(x, y, c.r + (c.kind === EUK ? 7 : 5), 0, TAU); g.fill(); }
      this.targets(g, list, b, me);
      for (const { c, x, y, ang } of list) this.cell(g, c, x, y, ang, b, now);
      const lead = list.find(q => q.c.id === b.lead);
      if (lead) this.crown(g, lead, me, now);
      this.effects(g, dt);
      this.strains(g, list);
      if (b.mission) this.pointer(g, b.mission, hw, hh);
      this.labels(g, list, b, names, me);
    }

    /* What a cell means to this player: 1 preferred target, 0.5 possible but slow, -1 and -0.5 the same the other way around, 0 neither. */
    relation(c, snap, me) {
      if (c.owner >= 0 && snap.players[me].ally === c.owner) return 0;
      if (c.owner === me || c.kind === VIR && this.org === VIR) return 0;
      const mine = snap.players[me], line = c.owner >= 0 ? snap.players[c.owner] : STRAINS[c.kind][c.strain];
      if (c.kind !== VIR && (S.targetsOf(this.org, mine.type, mine.up) & (1 << TYPES[c.kind][line.type].cls)) && !(this.org === VIR && c.infected)) return this.org !== VIR || TYPES[VIR][mine.type].targets.includes(TYPES[c.kind][line.type].cls) ? 1 : 0.5;
      if (this.org === EUK && c.kind === BACT) return 0.5;
      if (this.org === VIR || (c.owner < 0 && c.kind === EUK && !TYPES[EUK][line.type].hunts) || (c.owner < 0 && c.kind === BACT)) return 0;
      if (S.targetsOf(c.kind, line.type, line.up) & (1 << TYPES[this.org][mine.type].cls)) return -1;
      return c.owner >= 0 && c.kind === EUK && this.org === BACT ? -0.5 : 0;
    }
    targets(g, list, snap, me) {
      const lead = list.find(q => q.c.id === snap.lead);
      if (lead) this.org = lead.c.owner === me ? lead.c.kind : VIR;
      if (this.org === undefined) return;
      for (const q of list) {
        q.rel = this.relation(q.c, snap, me);
        if (!q.rel || Math.hypot(q.x - this.x, q.y - this.y) > 380) continue;
        g.strokeStyle = q.rel > 0 ? 'rgba(255,255,255,.95)' : 'rgba(224,48,74,.8)'; g.lineWidth = Math.abs(q.rel) < 1 ? 1.5 : 3; g.setLineDash(q.rel > 0 ? [] : [5, 5]);
        g.beginPath(); g.arc(q.x, q.y, q.c.r * (q.c.kind === EUK ? 1.2 : 1.35) + 5, 0, TAU); g.stroke();
      }
      g.setLineDash([]);
    }
    /* Marks the one unit the player steers. */
    crown(g, q, me, now) {
      const r = q.c.r + 9, col = color(me);
      g.strokeStyle = '#fff'; g.lineWidth = 7; g.beginPath(); g.arc(q.x, q.y, r, 0, TAU); g.stroke();
      g.strokeStyle = col; g.lineWidth = 3.5; g.stroke();
      const y = q.y - r - 9 + (this.calm ? 0 : Math.sin(now * 4) * 2);
      g.fillStyle = col; g.strokeStyle = '#fff'; g.lineWidth = 3; g.lineJoin = 'round';
      g.beginPath(); g.moveTo(q.x, y + 5); g.lineTo(q.x - 9, y - 9); g.lineTo(q.x + 9, y - 9); g.closePath(); g.stroke(); g.fill();
    }
    features(g, list, now, hw, hh) {
      for (const f of list) {
        if (Math.abs(f.x - this.x) > hw + f.r + 120 || Math.abs(f.y - this.y) > hh + f.r + 120) continue;
        g.save(); g.translate(f.x, f.y);
        let name = '';
        if (f.type === FEATURE.ACID || f.type === FEATURE.BASE) {
          const acid = f.type === FEATURE.ACID;                               // litmus colors: red for acid, blue for base
          name = acid ? 'Acid spill' : 'Base spill';
          for (const [k, col] of acid ? [[1, 'rgba(240,90,60,.4)'], [0.86, 'rgba(250,110,70,.75)']] : [[1, 'rgba(70,110,230,.35)'], [0.86, 'rgba(95,135,240,.7)']]) {
            g.fillStyle = col; g.beginPath();
            for (let i = 0; i <= 40; i++) { const a = i / 40 * TAU, q = f.r * k * (1 + 0.035 * Math.sin(a * 5 + f.x) + 0.02 * Math.sin(a * 3 + now)); g.lineTo(Math.cos(a) * q, Math.sin(a) * q); }
            g.fill();
          }
          g.fillStyle = 'rgba(255,255,255,.7)';
          for (let i = 0; i < 9; i++) { const q = (now * 0.35 + i * 0.37) % 1, a = i * 2.4; g.beginPath(); g.arc(Math.cos(a) * f.r * 0.65, Math.sin(a) * f.r * 0.65, 9 * Math.sin(q * 3.14), 0, TAU); g.fill(); }
        } else {
          const [n, base, halo, hr] = { 1: ['Sugar crystal', '#fff3f6', 'rgba(255,180,90,.28)', 85], 2: ['Copper crystal', '#2f8fd8', 'rgba(47,143,216,.26)', 34], 3: ['Salt crystal', '#d5dde2', 'rgba(255,255,255,.4)', 85] }[f.type];
          name = n;
          g.fillStyle = halo; g.beginPath(); g.arc(0, 0, f.r + hr, 0, TAU); g.fill();
          const sides = f.type === FEATURE.SALT ? 4 : f.type === FEATURE.COPPER ? 6 : 5, pts = [];
          for (let i = 0; i < sides; i++) { const a = i / sides * TAU + 0.5; pts.push([Math.cos(a) * f.r * 1.12, Math.sin(a) * f.r * 1.12]); }
          pts.forEach((p, i) => {                                             // facets
            const q = pts[(i + 1) % sides];
            g.fillStyle = shade(base, -0.05 - 0.09 * ((i * 2) % sides)); g.beginPath(); g.moveTo(-f.r * 0.1, -f.r * 0.15); g.lineTo(p[0], p[1]); g.lineTo(q[0], q[1]); g.closePath(); g.fill();
          });
          g.strokeStyle = shade(base, -0.5); g.lineWidth = 3; g.lineJoin = 'round'; g.beginPath(); pts.forEach(p => g.lineTo(p[0], p[1])); g.closePath(); g.stroke();
        }
        g.restore();
        this.tag(g, name, f.x, f.y + f.r + 26, INK, 16);
      }
    }
    tag(g, text, x, y, col, size) {
      g.font = `700 ${size}px "Shantell Sans", sans-serif`; g.textAlign = 'center'; g.lineJoin = 'round';
      g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 4; g.strokeText(text, x, y);
      g.fillStyle = col; g.fillText(text, x, y);
    }
    /* Biofilms: a slimy patch in the owner's color, with an arc that shows how much of it is left. */
    films(g, list, names, now) {
      for (const f of list) {
        const col = color(f.owner);
        g.globalAlpha = 0.3; g.fillStyle = col; g.beginPath();
        for (let i = 0; i <= 36; i++) { const a = i / 36 * TAU, q = f.r * (1 + 0.05 * Math.sin(a * 7 + f.x) + 0.02 * Math.sin(a * 4 + now)); g.lineTo(f.x + Math.cos(a) * q, f.y + Math.sin(a) * q); }
        g.fill();
        g.globalAlpha = 0.4; g.fillStyle = '#fff'; g.beginPath();
        for (let i = 0; i < 8; i++) { const a = i * 2.4 + f.x, q = f.r * (0.3 + 0.08 * i); g.moveTo(f.x + Math.cos(a) * q + 7, f.y + Math.sin(a) * q); g.arc(f.x + Math.cos(a) * q, f.y + Math.sin(a) * q, 7, 0, TAU); }
        g.fill(); g.globalAlpha = 1;
        g.strokeStyle = '#fff'; g.lineWidth = 9; g.beginPath(); g.arc(f.x, f.y, f.r, -Math.PI / 2, -Math.PI / 2 + TAU * f.hp); g.stroke();
        g.strokeStyle = D(col); g.lineWidth = 5; g.stroke();
      }
    }
    /* The contested nutrient bloom, ringed in the color of the lineage that holds it. */
    bloom(g, m, names, now) {
      const r = CFG.bloom.r, col = m.holder >= 0 ? color(m.holder) : '#ffffff';
      g.fillStyle = 'rgba(120,190,70,.42)'; g.beginPath(); g.arc(m.x, m.y, r, 0, TAU); g.fill();
      g.strokeStyle = '#fff'; g.lineWidth = 12; g.stroke();
      g.strokeStyle = col; g.lineWidth = 7; g.beginPath(); g.arc(m.x, m.y, r, -Math.PI / 2, -Math.PI / 2 + TAU * Math.min(1, m.left / CFG.bloom.secs)); g.stroke();
      this.tag(g, 'Nutrient bloom', m.x, m.y - r - 26, INK, 17);
      this.tag(g, m.holder >= 0 ? 'Held by ' + (names[m.holder] || '') : 'Open', m.x, m.y - r - 9, m.holder >= 0 ? D(col) : INK, 14);
    }
    goal(g, m, now) {
      if (S.MISSIONS[m.type] !== 'race') return;
      g.fillStyle = 'rgba(255,255,255,.55)'; g.beginPath(); g.arc(m.x, m.y, 55, 0, TAU); g.fill();
      for (let i = 0; i < 16; i++) {                                          // a checkered finish ring
        g.strokeStyle = i % 2 ? '#fff' : INK; g.lineWidth = 10; g.beginPath(); g.arc(m.x, m.y, 55, i / 16 * TAU + now * 0.2, (i + 1) / 16 * TAU + now * 0.2); g.stroke();
      }
      this.tag(g, m.touched ? 'Finish' : 'Finish, through the spill', m.x, m.y + 5, INK, 17);
    }
    /* Arrow at the edge of the screen toward a mission target that is out of view. */
    pointer(g, m, hw, hh) {
      if (!m.x && !m.y) return;
      const dx = m.x - this.x, dy = m.y - this.y;
      if (Math.abs(dx) < hw - 30 && Math.abs(dy) < hh - 30) return;
      const k = Math.min((hw * 0.72) / Math.abs(dx || 1), (hh * 0.62) / Math.abs(dy || 1));
      g.save(); g.translate(this.x + dx * k, this.y + dy * k); g.rotate(Math.atan2(dy, dx));
      g.fillStyle = '#1d9a55'; g.strokeStyle = '#fff'; g.lineWidth = 5; g.lineJoin = 'round';
      g.beginPath(); g.moveTo(26, 0); g.lineTo(-14, -19); g.lineTo(-5, 0); g.lineTo(-14, 19); g.closePath(); g.stroke(); g.fill();
      g.restore();
    }
    /* Names the defended wild strains close to the player, so it is clear why an attack fails. */
    strains(g, list) {
      for (const { c, x, y } of list) {
        if (c.owner >= 0 || c.kind === VIR) continue;
        if (c.mob) { g.strokeStyle = '#1d9a55'; g.lineWidth = 3.5; g.setLineDash([9, 6]); g.beginPath(); g.arc(x, y, c.r + 9, 0, TAU); g.stroke(); g.setLineDash([]); }
        const q = STRAINS[c.kind][c.strain];
        if (Math.hypot(x - this.x, y - this.y) < 170) this.tag(g, `Level ${c.lvl} ${TYPES[c.kind][q.type].name}${q.name ? ', ' + q.name : ''}`, x, y - c.r - 10, INK, 12);
        // One pip for each level above the first.
        g.fillStyle = INK; g.strokeStyle = '#fff'; g.lineWidth = 1.5;
        for (let k = 1; k < c.lvl; k++) { g.beginPath(); g.arc(x + (k - c.lvl / 2) * 9, y + c.r + 10, 3.2, 0, TAU); g.stroke(); g.fill(); }
      }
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
      const line = c.owner >= 0 ? snap.players[c.owner] : STRAINS[c.kind][c.strain];
      const col = c.owner >= 0 ? color(c.owner) : WILD[c.kind === EUK ? 1 : 0][line.type];
      g.save(); g.translate(x, y);
      if (c.kind !== EUK || line.type) g.rotate(ang);
      if (c.kind === VIR && c.ex < 0.25) g.globalAlpha = 0.35 + c.ex * 2.6;
      if (c.hidden) g.globalAlpha = 0.13 + 0.05 * Math.sin(now * 3 + c.id);      // hidden from this player: only a shimmer
      if (c.dormant) spore(g, c.r, col);
      else organism(g, c.kind, line.type, c.r, c.hidden ? '#8a8f8a' : col, line.up, now, c.id % 100, c.kind === EUK && !c.infected ? c.ex : 0);
      g.restore();
      if (c.infected) {                                                     // progeny filling the host, and a ripeness arc
        const vc = color(c.by), n = 1 + Math.floor(c.ex * (c.kind === EUK ? 9 : 4));
        g.fillStyle = vc; g.strokeStyle = '#fff'; g.lineWidth = 1;
        for (let k = 0; k < n; k++) { const a = c.id + k * 2.4, q = c.r * 0.6 * Math.sqrt(k / n); g.beginPath(); g.arc(x + Math.cos(a) * q, y + Math.sin(a) * q, 3.6, 0, TAU); g.fill(); g.stroke(); }
        g.strokeStyle = vc; g.lineWidth = 4; g.beginPath(); g.arc(x, y, c.r + 9, -Math.PI / 2, -Math.PI / 2 + TAU * c.ex); g.stroke();
      }
      if (c.owner >= 0 && line.formed && !c.hidden) {                                    // a final form wears a golden halo
        g.strokeStyle = '#ffc21a'; g.lineWidth = c.kind === EUK ? 4 : 2.5; g.beginPath(); g.arc(x, y, c.r + (c.kind === EUK ? 8 : 5), 0, TAU); g.stroke();
      }
      if (c.cyst) {                                                         // the thick wall of a cyst
        g.strokeStyle = D(col); g.lineWidth = 9; g.beginPath(); g.arc(x, y, c.r + 5, 0, TAU); g.stroke();
        g.strokeStyle = '#fff'; g.lineWidth = 4; g.stroke();
      }
      if (c.resting) this.tag(g, 'zz', x + c.r + 4, y - c.r - 2, INK, 15);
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
        if (p.text) this.tag(g, p.text, p.x, p.y - 34 * q, '#14683a', 22);
        else if (p.ring) { g.strokeStyle = p.col; g.lineWidth = 5 * (1 - q) + 1; g.beginPath(); g.arc(p.x, p.y, p.ring * (0.3 + 0.7 * Math.sqrt(q)), 0, TAU); g.stroke(); }
        else { const d = p.s * p.t * (1 - q * 0.4); g.fillStyle = p.col; g.beginPath(); g.arc(p.x + Math.cos(p.a) * d, p.y + Math.sin(p.a) * d, p.r * (1 - q * 0.5), 0, TAU); g.fill(); }
      }
      g.globalAlpha = 1;
    }
    labels(g, list, snap, names, me) {
      const sum = {};
      for (const { c, x, y } of list) if (c.owner >= 0 && c.owner !== me && !c.hidden) {
        const q = sum[c.owner] || (sum[c.owner] = { x: 0, top: 1e9, n: 0 });
        q.x += x; q.n++; snap.players[c.owner].kind = c.kind; q.top = Math.min(q.top, y - c.r);
      }
      g.font = '700 17px "Shantell Sans", sans-serif'; g.textAlign = 'center'; g.lineWidth = 4; g.lineJoin = 'round';
      for (const o in sum) {
        const q = sum[o], line = snap.players[o], n = (names[o] || '') + (line.ally === me ? ' (partner)' : line.parasite ? ' (parasite)' : '');
        g.strokeStyle = 'rgba(255,255,255,.85)'; g.strokeText(n, q.x / q.n, q.top - 14);
        g.fillStyle = D(color(+o)); g.fillText(n, q.x / q.n, q.top - 14);
        if (snap.crown && snap.crown.idx === +o) tiara(g, q.x / q.n, q.top - (line.form ? 54 : 38), 13);
        if (line.form) this.tag(g, line.formed ? S.PATHS[line.kind][line.form - 1].name : `Evolving, ${line.evolve} s`, q.x / q.n, q.top - 32, '#8a5a00', 13);
      }
    }
  }
  root.PetriRender = { View, MiniMap, tiara, organism, color, COLORS, INK };
})(self);
