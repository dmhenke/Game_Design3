/* Binary snapshots, host to player. Compact enough for phones: about 12 bytes per cell in view. */
(function (root) {
  'use strict';
  const VERSION = 5, HEAD = 80, PLAYER = 14, FILM = 7;

  /* Everything player `me` needs to draw one frame. view = {w, h}: half-size of the visible area in world units. */
  function encode(g, me, seq, view, events) {
    const p = g.players[me], vw = view.w + 60, vh = view.h + 60;
    const seen = o => Math.abs(o.x - p.cx) < vw && Math.abs(o.y - p.cy) < vh;
    const cells = g.cells.filter(c => c.owner === me || (c.inf && c.inf.owner === me) || seen(c));
    const features = g.features.filter(f => (p.known && p.known.has(f)) || (Math.abs(f.x - p.cx) < vw + f.r + 90 && Math.abs(f.y - p.cy) < vh + f.r + 90));   // the rest stays in the fog
    const films = g.films.filter(f => f.owner === me || (Math.abs(f.x - p.cx) < vw + f.r && Math.abs(f.y - p.cy) < vh + f.r));
    const food = g.food.filter(seen);
    const nts = g.nts.filter(seen), m = p.mission;
    const evs = events.filter(seen).slice(0, 255);
    const buf = new ArrayBuffer(HEAD + g.players.length * PLAYER + features.length * 6 + films.length * FILM + cells.length * 12 + (food.length + nts.length) * 6 + evs.length * 6);
    const d = new DataView(buf);
    let i = 0;
    const u8 = v => { d.setUint8(i, Math.max(0, Math.min(255, Math.round(v)))); i += 1; };
    const u16 = v => { d.setUint16(i, Math.max(0, Math.min(65535, Math.round(v)))); i += 2; };
    const i16 = v => { d.setInt16(i, Math.round(v)); i += 2; };
    const a = g.actionState(me);
    u8(VERSION); d.setUint32(i, seq); i += 4; d.setFloat32(i, g.t); i += 4;
    u16(g.duration); u16(g.wetR); u8(g.players.length); u8(me);
    u16(p.nt); u16(g.price(p)); u8(p.rare < 0 ? 255 : p.rare);
    for (let k = 0; k < 3; k++) u8(p.offer && p.offer[k] !== undefined ? p.offer[k] : 255);
    u16(p.lead ? p.lead.id : 0);
    u8(m ? m.type + 1 : 0); u8(m ? m.n : 0); u8(m ? m.goal : 0); u8(m ? Math.ceil(m.left) : 0); u8(m ? m.reward : 0); u8(m && m.touched ? 1 : 0);
    i16(m ? m.x : 0); i16(m ? m.y : 0);
    u8(a.mode); u8(a.frac * 255);
    u8(!p.count && !p.hosts ? 1 + (3 - p.respawn) * 50 : 0);
    i16(p.cx); i16(p.cy);
    u16(cells.length); u16(food.length); u8(nts.length); u8(evs.length); u8(features.length);
    const b = g.bloom, k = g.crown >= 0 ? g.players[g.crown] : null;
    i16(b ? b.x : 0); i16(b ? b.y : 0); u8(b ? Math.max(1, Math.ceil(b.left)) : 0); u8(b ? b.holder + 1 : 0);
    u8(g.crown + 1); i16(k ? k.cx : 0); i16(k ? k.cy : 0); u8(m ? m.rival + 1 : 0);
    const sig = g.signatureState(p), fs = g.filmState(p), pact = g.pactState(p);
    u8(sig.mode); u8(sig.frac * 255); u8(fs.mode); u8(fs.frac * 255); u8(pact.mode); u8(pact.who + 1); u8(Math.ceil(pact.left)); u8(films.length);
    i = HEAD;
    for (const q of g.players) {
      u16(q.score); u8(q.count); u8(q.hosts); u8(q.type);
      // Mutation levels in half steps, four bits each.
      for (let k = 0; k < 12; k += 2) u8(Math.round((q.up[k] || 0) * 2) | (Math.round((q.up[k + 1] || 0) * 2) << 4));
      // Final form, or the one in the making; parasite; what each side's immunity has learned about the other.
      u8((q.form || q.next) | (q.form ? 4 : 0) | (q.parasite > 0 ? 8 : 0) | (g.memoryLevel(me, q.idx) << 4) | (g.memoryLevel(q.idx, me) << 6));
      u8(q.next && !q.form ? Math.ceil(q.evolve) : 0); u8(q.ally + 1);
    }
    for (const f of features) { u8(f.type); u8(f.r); i16(f.x); i16(f.y); }
    for (const f of films) { u8(f.owner); u8(255 * f.hp / f.max); u8(f.r); i16(f.x); i16(f.y); }
    for (const c of cells) {
      const rests = c.inf && c.inf.nap > 0, secret = rests && c.inf.owner !== me;       // rivals cannot see a virus that rests in its host
      u16(c.id);
      u8(c.kind | (c.inf && !secret ? 4 : 0) | (c.shield > 0 ? 8 : 0) | (c.immune > 0 ? 16 : 0) | (c.mob === me ? 32 : 0) | (g.hiddenFrom(p, c) ? 64 : 0) | (c.dormant > 0 ? 128 : 0));
      u8((c.owner + 1) | ((c.inf && !secret ? c.inf.owner + 1 : 0) << 4));
      i16(c.x); i16(c.y); u8(c.r * 5); u8(255 * c.hp / g.maxHp(c));
      u8(255 * (c.inf && !secret ? c.inf.t / g.latentTime(c, c.inf.owner) : c.kind === 2 ? Math.min(1, c.life / 20) : Math.min(1, c.e / 26)));
      u8(c.strain | (rests && !secret ? 8 : 0) | (c.owner < 0 ? c.lvl << 4 : (c.cyst > 0 ? 16 : 0) | (c.film ? 32 : 0)));
    }
    for (const f of food) { u16(f.id); i16(f.x); i16(f.y); }
    for (const f of nts) { u16(f.id); i16(f.x); i16(f.y); }
    for (const e of evs) { u8(e.k); u8(e.o + 1); i16(e.x); i16(e.y); }
    return buf;
  }

  function decode(buf) {
    const d = new DataView(buf);
    let i = 0;
    const u8 = () => d.getUint8(i++);
    const u16 = () => { const v = d.getUint16(i); i += 2; return v; };
    const i16 = () => { const v = d.getInt16(i); i += 2; return v; };
    if (u8() !== VERSION) return null;
    const s = { seq: d.getUint32(i), t: d.getFloat32(i + 4) };
    i += 8;
    s.duration = u16(); s.wetR = u16();
    const n = u8();
    s.me = u8(); s.nt = u16(); s.price = u16();
    const rare = u8();
    s.rare = rare === 255 ? -1 : rare;
    s.offer = [u8(), u8(), u8()].filter(v => v !== 255);
    s.lead = u16();
    const type = u8();
    s.mission = { type: type - 1, n: u8(), goal: u8(), left: u8(), reward: u8(), touched: u8() > 0, x: i16(), y: i16() };
    if (!type) s.mission = null;
    s.mode = u8(); s.frac = u8() / 255;
    const rs = u8();
    s.respawn = rs ? (rs - 1) / 50 : 0; s.dead = rs > 0;
    s.cx = i16(); s.cy = i16();
    const nc = u16(), nf = u16(), nn = u8(), ne = u8(), nx = u8();
    s.bloom = { x: i16(), y: i16(), left: u8(), holder: u8() - 1 };
    if (!s.bloom.left) s.bloom = null;
    s.crown = { idx: u8() - 1, x: i16(), y: i16() };
    if (s.crown.idx < 0) s.crown = null;
    const rival = u8() - 1;
    if (s.mission) s.mission.rival = rival;
    s.sig = { mode: u8(), frac: u8() / 255 }; s.film = { mode: u8(), frac: u8() / 255 };
    s.pact = { mode: u8(), who: u8() - 1, left: u8() };
    const nm = u8();
    s.films = [];
    i = HEAD;
    s.players = []; s.cells = []; s.food = []; s.nts = []; s.events = []; s.features = [];
    for (let k = 0; k < n; k++) {
      const q = { score: u16(), count: u8(), hosts: u8(), type: u8(), up: [] };
      for (let j = 0; j < 6; j++) { const b = u8(); q.up.push((b & 15) / 2, (b >> 4) / 2); }
      const b = u8();
      Object.assign(q, { form: b & 3, formed: !!(b & 4), parasite: !!(b & 8), mine: (b >> 4) & 3, theirs: b >> 6, evolve: u8(), ally: u8() - 1 });
      s.players.push(q);
    }
    for (let k = 0; k < nx; k++) s.features.push({ type: u8(), r: u8(), x: i16(), y: i16() });
    for (let k = 0; k < nm; k++) s.films.push({ owner: u8(), hp: u8() / 255, r: u8(), x: i16(), y: i16() });
    for (let k = 0; k < nc; k++) {
      const id = u16(), f = u8(), o = u8();
      s.cells.push({
        id, kind: f & 3, infected: !!(f & 4), shield: !!(f & 8), immune: !!(f & 16), mob: !!(f & 32), hidden: !!(f & 64), dormant: !!(f & 128),
        owner: (o & 15) - 1, by: (o >> 4) - 1, x: i16(), y: i16(), r: u8() / 5, hp: u8() / 255, ex: u8() / 255, strain: u8(),
      });
      const c = s.cells[k];
      const hi = c.strain >> 4;
      c.resting = !!(c.strain & 8); c.strain &= 7; c.lvl = c.owner < 0 ? hi : 1; c.cyst = c.owner >= 0 && !!(hi & 1); c.settled = c.owner >= 0 && !!(hi & 2);
    }
    for (let k = 0; k < nf; k++) s.food.push({ id: u16(), x: i16(), y: i16() });
    for (let k = 0; k < nn; k++) s.nts.push({ id: u16(), x: i16(), y: i16() });
    for (let k = 0; k < ne; k++) s.events.push({ k: u8(), o: u8() - 1, x: i16(), y: i16() });
    return s;
  }
  const api = { encode, decode, VERSION };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.PetriProtocol = api;
})(typeof self !== 'undefined' ? self : this);
