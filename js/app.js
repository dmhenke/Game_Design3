/* Screens, controls, and match sessions (solo, host, guest). */
(function () {
  'use strict';
  const S = self.PetriSim, Bots = self.PetriBots, Proto = self.PetriProtocol, Net = self.PetriNet, Render = self.PetriRender, Sound = self.PetriAudio;
  const { BACT, EUK, VIR, EV, UPGRADES, MISSIONS } = S;
  const $ = id => document.getElementById(id);
  const TICK = 1 / 30, SEATS = 6;
  const ORG = [
    { name: 'Bacterium', kind: 'Prokaryote', text: 'Fast and fragile. Soak up nutrients and divide by binary fission, on its own. Conjugate to recruit wild bacteria and pick up their genes.' },
    { name: 'Amoeba', kind: 'Eukaryote', text: 'Big and slow. Engulf bacteria, then divide by mitosis. Or mate with another eukaryote, and take over one of its mutations.' },
    { name: 'Virus', kind: 'Virus', text: 'Cannot eat or divide. Infect a eukaryote before you decay, then burst it: waiting releases more copies. Bacteria need the Host jump mutation.' },
  ];
  const BOT_NAMES = ['Agar', 'Biofilm Bob', 'Lysa', 'Plasmo', 'Cilia', 'Vacuole', 'Mito', 'Phage Fay'];
  const store = {
    get(k, d) { try { return localStorage.getItem('petri.' + k) || d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('petri.' + k, v); } catch (e) { /* storage may be blocked */ } },
  };
  const cleanName = s => String(s || '').replace(/[\u0000-\u001f\u200b-\u200f\u202a-\u202e]/g, '').trim().slice(0, 12) || 'Player';
  const cleanOrg = o => (o === 1 || o === 2 ? o : 0);

  const view = new Render.View($('dish'));
  let org = cleanOrg(+store.get('org', '1')), session = null, attract = null;
  const input = { x: 0, y: 0 };

  /* ================= match feed: snapshots in, smooth frames out ================= */
  const feed = {
    snaps: [], names: [], offset: null, delay: 0.05, lastAt: 0,
    reset(delay) { this.snaps = []; this.offset = null; this.delay = delay; this.lastAt = performance.now(); view.reset(); hud.reset(); },
    push(buf) {
      const s = Proto.decode(buf);
      if (!s) return;
      const now = performance.now() / 1000, off = now - s.t;
      this.lastAt = performance.now();
      s.events.forEach(e => hud.event(e, s));
      const last = this.snaps[this.snaps.length - 1];
      if (last && s.seq <= last.seq) return;                      // arrived late; a newer one is already here
      this.offset = this.offset === null || Math.abs(off - this.offset) > 0.6 ? off : this.offset + (off - this.offset) * (off < this.offset ? 0.3 : 0.03);
      this.snaps.push(s);
      if (this.snaps.length > 12) this.snaps.shift();
      hud.update(s);
    },
    draw(dt, now) {
      const n = this.snaps.length;
      if (!n) return false;
      const t = now - this.offset - this.delay;
      let i = n - 1;
      while (i > 0 && this.snaps[i - 1].t > t) i--;
      const b = this.snaps[i], a = this.snaps[Math.max(0, i - 1)];
      const k = b.t > a.t ? Math.max(0, Math.min(1, (t - a.t) / (b.t - a.t))) : 1;
      view.draw(a, b, k, dt, now, this.names);
      return true;
    },
  };

  /* ================= sessions ================= */
  /* Runs the match. Solo play is the same thing with no guests. */
  class HostSession {
    constructor(minutes, online) {
      this.minutes = minutes; this.online = online; this.code = ''; this.game = null; this.state = 'lobby';
      this.members = [{ me: true, name: cleanName($('name').value), org, slot: 0 }];
      this.seq = 0; this.timer = null; this.net = null; this.paused = false;
      if (online) {
        this.net = Net.host({
          open: code => { this.code = code; this.lobby(); },
          error: text => { leave(); note('homeNote', text); },
          join: link => this.join(link),
        });
      }
    }
    join(link) {
      const m = { link, name: 'Player', org: 0, slot: -1, ready: false, view: { w: 700, h: 700 }, inSeq: -1, heard: performance.now(), events: [] };
      return {
        message: o => this.receive(m, o),
        close: () => {
          const i = this.members.indexOf(m);
          if (i < 0) return;
          this.members.splice(i, 1);
          if (this.game && m.slot >= 0) this.game.players[m.slot].bot = true;     // a computer player takes over
          this.lobby();
        },
      };
    }
    receive(m, o) {
      m.heard = performance.now();
      const g = this.game, p = g && m.slot >= 0 ? g.players[m.slot] : null;
      if (o.t === 'hello' && !m.ready) {
        if (o.v !== Proto.VERSION) { m.link.send({ t: 'refused', text: 'This match runs a different version of Petri. Reload the page on both phones.' }); return; }
        if (this.members.length >= S.CFG.maxPlayers) { m.link.send({ t: 'refused', text: 'This match is full.' }); return; }
        m.ready = true; m.name = cleanName(o.name); m.org = cleanOrg(o.org);
        this.members.push(m);
        if (this.state === 'play') this.seatLate(m);
        this.lobby();
      } else if (!m.ready) return;
      else if (o.t === 'org') { m.org = cleanOrg(o.org); this.lobby(); }
      else if (o.t === 'in' && p) {
        if (!(o.n > m.inSeq)) return;
        m.inSeq = o.n; p.bot = false;
        g.setInput(m.slot, +o.x || 0, +o.y || 0);
        m.view = { w: Math.max(200, Math.min(1500, +o.w || 700)), h: Math.max(200, Math.min(1500, +o.h || 700)) };
      } else if (o.t === 'act' && p) g.action(m.slot);
      else if (o.t === 'buy' && p) g.buy(m.slot, o.u);
    }
    /* Joining mid-match: take over a computer player's seat with a fresh cell. */
    seatLate(m) {
      const taken = new Set(this.members.map(x => x.slot));
      const free = this.game.players.find(p => p.bot && !taken.has(p.idx));
      if (!free) return;
      this.game.replacePlayer(free.idx, { name: m.name, org: m.org });
      m.slot = free.idx; m.inSeq = -1;
      feed.names[m.slot] = m.name;
      this.members.forEach(x => x.link && x.slot >= 0 && x.link.send({ t: 'names', names: feed.names }));
      m.link.send({ t: 'start', names: feed.names });
    }
    lobby() {
      const list = this.members.map(m => ({ name: m.name, org: m.org }));
      this.members.forEach((m, i) => m.link && m.link.send({ t: 'lobby', n: ++this.seq, list, you: i, minutes: this.minutes, playing: this.state === 'play' }));
      if (this.state === 'lobby' && this.online) showLobby({ code: this.code, list, you: 0, host: true, minutes: this.minutes });
    }
    setOrg(o) { this.members[0].org = o; this.lobby(); }
    start() {
      const players = this.members.map((m, i) => { m.slot = i; m.inSeq = -1; m.events = []; return { name: m.name, org: m.org }; });
      const count = [0, 0, 0];
      players.forEach(p => count[p.org]++);
      for (let i = players.length; i < SEATS; i++) {                 // fill up with computer players, evening out the organisms
        const o = count.indexOf(Math.min(...count));
        count[o]++; players.push({ name: BOT_NAMES[i], org: o, bot: true });
      }
      this.game = new S.Game({ seed: (Math.random() * 2 ** 32) >>> 0, duration: this.minutes * 60, players });
      this.state = 'play'; this.acc = 0; this.ticks = 0; this.last = performance.now(); this.paused = false;
      feed.names = players.map(p => p.name);
      this.members.forEach(m => m.link && m.link.send({ t: 'start', names: feed.names }));
      startPlaying(0.045);
      clearInterval(this.timer);
      this.timer = setInterval(() => this.tick(), 1000 / 30);
    }
    tick() {
      const now = performance.now(), g = this.game;
      let lag = (now - this.last) / 1000;
      this.last = now;
      if (this.paused || (!this.online && document.hidden)) return;
      this.acc = Math.min(1.5, this.acc + lag);                       // background tabs tick once a second; catch up
      if (this.acc < TICK * 0.9) return;
      g.setInput(0, input.x, input.y);
      while (this.acc >= TICK * 0.9 && !g.over) { this.acc -= TICK; Bots.step(g, TICK); g.step(TICK); }
      const events = g.events.splice(0);
      feed.push(Proto.encode(g, 0, ++this.seq, view.half(), events));
      const send = ++this.ticks % 2 === 0;
      for (const m of this.members) {
        if (!m.link || m.slot < 0) continue;
        if (now - m.heard > 6000) g.players[m.slot].bot = true;       // phone went quiet; it takes back control when it returns
        m.events = m.events.concat(events).slice(-120);
        if (send || g.over) { m.link.sendBinary(Proto.encode(g, m.slot, this.seq, m.view, m.events)); m.events = []; }
      }
      if (g.over) this.finish();
    }
    /* Shows a purchase right away while solo play is paused. */
    refresh() { if (this.game) feed.push(Proto.encode(this.game, 0, ++this.seq, view.half(), [])); }
    finish() {
      clearInterval(this.timer);
      this.state = 'lobby';
      const st = this.game.standings();
      this.members.forEach(m => m.link && m.slot >= 0 && m.link.send({ t: 'end', st, you: m.slot }));
      showEnd(st, 0, true);
      this.game = null;
      this.members.forEach(m => { m.slot = -1; });
      this.lobby();                                                    // tells guests the match is no longer running
    }
    act() { if (this.game) this.game.action(0); }
    buy(u) { if (this.game) this.game.buy(0, u); }
    again() { if (this.online) { this.lobby(); show('lobby'); } else this.start(); }
    close() { clearInterval(this.timer); if (this.net) this.net.close(); }
  }

  class GuestSession {
    constructor(code) {
      this.code = code; this.link = null; this.n = 0; this.lobbySeq = -1; this.playing = false; this.ended = false;
      this.net = Net.join(code, {
        open: link => { this.link = link; link.send({ t: 'hello', v: Proto.VERSION, name: cleanName($('name').value), org }); },
        message: o => this.receive(o),
        binary: buf => { if (this.playing) feed.push(buf); },
        close: () => { leave(); note('homeNote', 'The host left, so the match ended.'); },
        error: text => { leave(); note('homeNote', text); },
      });
    }
    receive(o) {
      if (o.t === 'refused') { leave(); note('homeNote', String(o.text)); }
      else if (o.t === 'lobby' && o.n > this.lobbySeq) {
        this.lobbySeq = o.n;
        this.info = { code: this.code, list: o.list, you: o.you, host: false, minutes: o.minutes, playing: o.playing };
        if (!this.playing && !this.ended) showLobby(this.info);
      } else if (o.t === 'start') {
        feed.names = o.names; this.playing = true; this.ended = false; this.n = 0;
        startPlaying(0.13);
        clearInterval(this.timer);
        this.timer = setInterval(() => this.tick(), 1000 / 15);
      } else if (o.t === 'names') feed.names = o.names;
      else if (o.t === 'end') { clearInterval(this.timer); this.playing = false; this.ended = true; showEnd(o.st, o.you, false); }
    }
    tick() {
      const h = view.half(), r = v => Math.round(v * 100) / 100;
      this.link.send({ t: 'in', n: ++this.n, x: r(input.x), y: r(input.y), w: Math.round(h.w), h: Math.round(h.h) });
      const quiet = performance.now() - feed.lastAt;
      if (quiet > 20000) { leave(); note('homeNote', 'Lost the connection to the host.'); }
      else if (quiet > 2500) hud.tip('Waiting for the host\'s phone…', 1);
    }
    setOrg(o) { if (this.link) this.link.send({ t: 'org', org: o }); }
    act() { this.link.send({ t: 'act' }); }
    buy(u) { this.link.send({ t: 'buy', u }); }
    again() { this.ended = false; if (this.info) showLobby(this.info); }
    close() { clearInterval(this.timer); this.net.close(); }
  }

  /* ================= screens ================= */
  function show(name) {
    for (const id of ['home', 'lobby', 'hud', 'end']) $(id).hidden = id !== name;
    document.body.dataset.screen = name;
    if (name === 'home' || name === 'lobby') startAttract(); else attract = null;
    if (name !== 'hud') { input.x = input.y = 0; keys.clear(); }
  }
  function note(id, text) { $(id).textContent = text || ''; }
  function leave() {
    if (session) { const s = session; session = null; s.close(); }
    unlockScreen(); show('home');
  }
  function startPlaying(delay) { note('homeNote', ''); feed.reset(delay); show('hud'); lockScreen(); Sound.play('start'); }

  function orgPicker(box, onPick) {
    box.textContent = '';
    ORG.forEach((o, i) => {
      const b = document.createElement('button'), c = document.createElement('canvas'), s = document.createElement('span');
      b.type = 'button'; b.className = 'org'; b.setAttribute('role', 'radio'); b.dataset.org = i;
      c.width = 200; c.height = 160;
      const g = c.getContext('2d');
      g.translate(100, 80); if (i !== EUK) g.rotate(-0.5);
      Render.organism(g, i, i === EUK ? 58 : i === BACT ? 36 : 44, Render.COLORS[[1, 2, 0][i]], [i === BACT ? 1 : 0, i === VIR ? 0 : 1, 0, 0, 0, 0, 0, 0], 0.4, 2, 0.3);
      s.textContent = o.kind;
      b.append(c, s);
      b.onclick = () => { org = i; store.set('org', i); syncOrg(); onPick && onPick(i); };
      box.append(b);
    });
  }
  function syncOrg() {
    document.querySelectorAll('.org').forEach(b => b.setAttribute('aria-checked', +b.dataset.org === org));
    $('orgText').textContent = ORG[org].text;
  }
  const dot = i => { const d = document.createElement('span'); d.className = 'dot'; d.style.background = Render.color(i); return d; };
  const span = (t, cls) => { const e = document.createElement('span'); e.textContent = t; if (cls) e.className = cls; return e; };

  function showLobby(o) {
    if (document.body.dataset.screen === 'hud' || document.body.dataset.screen === 'end') return;
    $('lobbyCode').textContent = o.code || '····';
    $('share').disabled = !o.code;
    $('lobbyList').replaceChildren(...o.list.map((m, i) => {
      const li = document.createElement('li');
      li.append(dot(i), span(cleanName(m.name) + (i === o.you ? ' (you)' : '')), span(ORG[cleanOrg(m.org)].kind));
      return li;
    }));
    $('start').hidden = !o.host; $('start').disabled = !o.code;
    note('lobbyNote', o.host ? '' : o.playing ? 'A match is running. You join the next one.' : 'Waiting for the host to start.');
    show('lobby');
  }
  function showEnd(st, you, host) {
    hud.shop(false);
    const rank = st.findIndex(p => p.idx === you), me = st[rank], s = me.stats;
    unlockScreen();
    $('endTitle').textContent = rank === 0 ? 'You rule the dish' : `${rank + 1}${['st', 'nd', 'rd'][rank] || 'th'} of ${st.length}`;
    $('endText').textContent = me.org === BACT ? `${s.births} divisions, and a colony of ${Math.max(1, s.best)} at its peak.`
      : me.org === EUK ? `${s.engulfed} cells engulfed, ${s.births} offspring, ${s.matings} by mating.`
        : `${s.infected} hosts infected, ${s.births.toLocaleString('en-US')} virions released.`;
    $('endList').replaceChildren(...st.map(p => {
      const li = document.createElement('li');
      if (p.idx === you) li.className = 'me';
      li.append(dot(p.idx), span(cleanName(p.name)), span(`${ORG[p.org].kind}, ${p.score}`));
      return li;
    }));
    $('again').textContent = session && (session.online || !host) ? 'Back to lobby' : 'Play again';
    show('end'); Sound.play('end');
  }

  /* The dish behind the menus: a match between computer players. */
  function startAttract() {
    if (attract) return;
    const names = BOT_NAMES.slice(0, 6);
    attract = { g: new S.Game({ seed: (Math.random() * 1e9) | 0, duration: 600, players: names.map((name, i) => ({ name, org: (i + 1) % 3, bot: true })) }), acc: 0, seq: 0, a: null, b: null };
    view.reset();
  }
  function drawAttract(dt, now) {
    const A = attract;
    A.acc += Math.min(0.1, dt);
    while (A.acc >= TICK || !A.b) {
      A.acc -= TICK; Bots.step(A.g, TICK); A.g.step(TICK); A.a = A.b;
      A.b = Proto.decode(Proto.encode(A.g, 0, ++A.seq, view.half(), A.g.events.splice(0)));
      A.a = A.a || A.b;
      if (A.g.over) { attract = null; startAttract(); return; }
    }
    view.draw(A.a, A.b, Math.max(0, Math.min(1, A.acc / TICK)), dt, now, []);
  }

  /* ================= in-match display ================= */
  const hud = {
    tipUntil: 0, wasDead: false, seen: {}, up: null, bought: {}, shopKey: '', last: null, missionType: -1,
    reset() { this.seen = {}; this.up = null; this.bought = {}; this.last = null; this.missionType = -1; this.shop(false); $('mission').hidden = true; this.wasDead = false; this.tipUntil = 0; $('tip').textContent = ''; this.boardAt = 0; },
    tip(text, secs) { $('tip').textContent = text; this.tipUntil = performance.now() + (secs || 5) * 1000; },
    once(key, text, secs) { if (!this.seen[key]) { this.seen[key] = 1; this.tip(text, secs); return true; } return false; },
    event(e, s) {
      const mine = e.o === s.me, near = Math.abs(e.x - s.cx) < 420 && Math.abs(e.y - s.cy) < 420;
      view.effect(e, mine);
      if (!mine && !near) return;
      const name = ['fission', 'mitosis', 'mate', 'infect', 'lysis', 'engulf', '', 'conj', '', '', '', 'mission', 'coin'][e.k];
      if (mine && e.k === EV.LEAD) this.once('lead', 'Your unit died. You now lead its closest relative.', 4);
      if (mine && e.k === EV.MISSION) this.tip('Mission complete', 2.5);
      if (name && (mine || e.k === EV.LYSIS)) Sound.play(name);
    },
    update(s) {
      const me = s.players[s.me], org = myOrg(s), left = Math.max(0, Math.ceil(s.duration - s.t));
      $('time').textContent = Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0');
      const drying = s.wetR < S.CFG.dishR - 1;
      $('phase').textContent = drying ? 'Agar is drying' : '';
      $('clock').className = left <= 30 ? 'late' : '';
      $('evo').textContent = org === VIR ? `${me.count} virions, ${me.hosts} hosts` : `${me.count} ${me.count === 1 ? 'cell' : 'cells'}`;
      this.last = s;
      this.action(s, org); this.money(s, org); this.mission(s, org); this.genes(s, org); this.tips(s, org, me, drying);
      if (performance.now() - (this.boardAt || 0) > 400) { this.boardAt = performance.now(); this.board(s); }
    },
    board(s) {
      const order = s.players.map((p, i) => ({ i, score: p.score })).sort((a, b) => b.score - a.score);
      const top = order.slice(0, 4);
      if (!top.some(p => p.i === s.me)) top[3] = order.find(p => p.i === s.me);
      $('board').replaceChildren(...top.map(p => {
        const li = document.createElement('li');
        if (p.i === s.me) li.className = 'me';
        li.append(dot(p.i), span(feed.names[p.i] || '', 'n'), span(p.score, 's'));
        return li;
      }));
    },
    action(s, org) {
      const label = org === BACT ? 'Conjugate' : org === VIR ? 'Burst' : s.mode === 2 ? 'Mate' : 'Divide';
      if ($('actText').textContent !== label) $('actText').textContent = label;
      $('act').className = s.mode === 2 ? 'ready mate' : s.mode ? 'ready' : '';
      $('actRing').style.strokeDasharray = `${Math.round(s.frac * 100)} 100`;
    },
    prices(s, org) { return UPGRADES[org].map((_, u) => { const l = s.players[s.me].up[u]; return l < S.CFG.upgradeMax ? S.CFG.price[l] : Infinity; }); },
    money(s, org) {
      const can = this.prices(s, org).some(p => p <= s.nt);
      $('nt').textContent = s.nt;
      $('shopOpen').className = can ? 'can' : '';
      if (can) this.once('shop', 'You can afford a mutation. Tap the green button.', 4);
      if (!$('shop').hidden) this.fillShop(s, org);
    },
    /* Solo play waits while the shop is open; a shared match goes on. */
    shop(open) {
      $('shop').hidden = !open; this.shopKey = '';
      if (session && session.members && !session.online) session.paused = open;
      if (open && this.last) this.fillShop(this.last, myOrg(this.last));
    },
    fillShop(s, org) {
      const have = s.players[s.me].up, key = org + ':' + have + ':' + s.nt;
      if (key === this.shopKey) return;
      this.shopKey = key;
      $('shopNt').textContent = s.nt + ' nucleotides';
      const price = this.prices(s, org), box = $('cards');
      if (box.children.length !== price.length || box.dataset.org !== String(org)) {     // build once, then only update, so taps are never lost
        box.dataset.org = org;
        box.replaceChildren(...UPGRADES[org].map((def, u) => {
          const b = document.createElement('button'), h = document.createElement('b'), bar = document.createElement('i');
          h.textContent = def.name;
          for (let k = 0; k < S.CFG.upgradeMax; k++) bar.append(document.createElement('u'));
          b.append(h, document.createElement('em'), span(def.text), bar);
          b.onclick = () => choose(u);
          return b;
        }));
      }
      [...box.children].forEach((b, u) => {
        b.disabled = !(price[u] <= s.nt);
        b.querySelector('em').textContent = price[u] === Infinity ? 'Max' : price[u];
        b.querySelectorAll('u').forEach((q, k) => { q.className = k < have[u] ? 'on' : ''; });
      });
    },
    mission(s, org) {
      const m = s.mission;
      $('mission').hidden = !m;
      if (!m) { this.missionType = -1; return; }
      const name = MISSIONS[m.type];
      const mobKind = s.players[s.me].up[S.UP[VIR].hostjump] ? 'bacteria' : 'algae';
      $('missionText').textContent = name === 'race' ? (m.touched ? 'Now reach the finish' : 'Race through the acid to the finish')
        : name === 'mob' ? (org === VIR ? `Infect ${m.goal} of the marked ${mobKind}` : `Clear ${m.goal} of the marked bacteria`)
          : name === 'gather' ? `Collect ${m.goal} nucleotides` : [`Divide ${m.goal} times`, `Engulf ${m.goal} bacteria`, `Burst ${m.goal} hosts`][org];
      $('missionInfo').textContent = `${m.goal > 1 ? m.n + ' of ' + m.goal + ', ' : ''}${m.left} s left, reward ${m.reward}`;
      $('missionBar').style.width = Math.round(100 * Math.min(1, m.n / m.goal)) + '%';
    },
    /* Announces mutations gained by mating or conjugation. */
    genes(s, org) {
      const up = s.players[s.me].up;
      if (this.up) up.forEach((v, u) => {
        if (v <= this.up[u] || !UPGRADES[org][u]) return;
        if (this.bought[u] > 0) this.bought[u]--; else this.tip('New gene from your partner: ' + UPGRADES[org][u].name, 3);
      });
      this.up = up;
    },
    tips(s, org, me, drying) {
      if (s.dead) { this.tip(`Your lineage died out. New cell in ${Math.ceil(s.respawn)}`, 0.5); if (!this.wasDead) Sound.play('dead'); this.wasDead = true; return; }
      this.wasDead = false;
      if (performance.now() < this.tipUntil) return;
      if ($('tip').textContent) $('tip').textContent = '';
      const near = s.features.find(f => Math.hypot(f.x - s.cx, f.y - s.cy) < f.r + 190);
      if (near && this.once('f' + near.type, ['Acid burns everything that crosses it. Swim fast, or go around.', 'Sugar crystal: it keeps shedding nutrients.', 'Copper crystal: deadly to bacteria and viruses that touch it.', 'Salt crystal: the brine around it slows you down.'][near.type], 4)) return;
      if (drying && this.once('dry', 'The agar is drying out. Stay inside the red line.', 5)) return;
      if (this.once('move', matchMedia('(pointer:coarse)').matches ? 'You lead the marked cell. Drag anywhere to swim, and your relatives follow.' : 'You lead the marked cell. Use the arrow keys or drag; press Space for the round button.', 5)) return;
      if (org === BACT) {
        if (this.once('b1', 'Swim over the amber nutrients. Three of them, and you divide.', 5)) return;
        if (s.mode === 1 && this.once('b2', 'Wild bacteria nearby: conjugate to share your plasmid and recruit them', 5)) return;
      } else if (org === EUK) {
        if (this.once('e1', 'Engulf bacteria to store energy. Gray and tan ones are wild.', 5)) return;
        if (s.mode === 1 && this.once('e2', 'Enough energy: press Divide for mitosis', 5)) return;
        if (s.mode === 2 && this.once('e3', 'Another eukaryote is close: press Mate for an offspring, and maybe one of its mutations', 5)) return;
      } else {
        if (this.once('v1', 'Touch an alga or amoeba to infect it. Outside a host, you decay.', 5)) return;
        if (me.hosts && this.once('v2', 'Copies are building up. Burst now, or wait for more.', 5)) return;
      }
    },
  };
  /* The organism follows from the player's own cells, and is remembered while the player has none. */
  let lastOrg = 0;
  function myOrg(s) {
    if (s.players[s.me].hosts) return (lastOrg = VIR);
    const c = s.cells.find(q => q.owner === s.me);
    return (lastOrg = c ? c.kind : lastOrg);
  }
  function choose(u) {
    const s = hud.last;
    if (!session || !s || !(hud.prices(s, myOrg(s))[u] <= s.nt)) return;
    hud.bought[u] = (hud.bought[u] || 0) + 1;
    session.buy(u); Sound.play('pick');
    if (session.members && !session.online) session.refresh();
  }
  function act() { if (session && session.act) session.act(); if (navigator.vibrate) navigator.vibrate(12); }

  /* ================= controls ================= */
  const keys = new Set();
  let stickId = null, sx = 0, sy = 0;
  const canvas = $('dish');
  canvas.addEventListener('pointerdown', e => {
    if (document.body.dataset.screen !== 'hud' || stickId !== null) return;
    if (!$('shop').hidden) { hud.shop(false); return; }
    stickId = e.pointerId; sx = e.clientX; sy = e.clientY;
    try { canvas.setPointerCapture(stickId); } catch (err) { /* pointer already gone */ }
    $('stick').hidden = false; $('stick').style.left = sx + 'px'; $('stick').style.top = sy + 'px';
    moveStick(e);
  });
  function moveStick(e) {
    if (e.pointerId !== stickId) return;
    let dx = e.clientX - sx, dy = e.clientY - sy;
    const m = Math.hypot(dx, dy), R = 50;
    if (m > R) {                                                   // the stick follows a thumb that slides past its edge
      sx += dx * (1 - R / m); sy += dy * (1 - R / m); dx *= R / m; dy *= R / m;
      $('stick').style.left = sx + 'px'; $('stick').style.top = sy + 'px';
    }
    $('stick').firstElementChild.style.transform = `translate(${dx}px,${dy}px)`;
    input.x = m < 6 ? 0 : dx / R; input.y = m < 6 ? 0 : dy / R;
  }
  function endStick(e) { if (e.pointerId !== stickId) return; stickId = null; $('stick').hidden = true; input.x = input.y = 0; }
  canvas.addEventListener('pointermove', moveStick);
  canvas.addEventListener('pointerup', endStick);
  canvas.addEventListener('pointercancel', endStick);
  $('act').addEventListener('pointerdown', e => { e.preventDefault(); act(); });
  document.addEventListener('contextmenu', e => { if (document.body.dataset.screen === 'hud') e.preventDefault(); });

  const DIRS = { ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1], ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0] };
  function steerKeys() {
    let x = 0, y = 0;
    keys.forEach(k => { x += DIRS[k][0]; y += DIRS[k][1]; });
    const m = Math.hypot(x, y) || 1;
    input.x = x / m; input.y = y / m;
  }
  addEventListener('keydown', e => {
    if (document.body.dataset.screen !== 'hud' || e.metaKey || e.ctrlKey) return;
    if (DIRS[e.code]) { keys.add(e.code); steerKeys(); e.preventDefault(); }
    else if (e.code === 'Space') { if (!e.repeat) act(); e.preventDefault(); }
    else if (e.code === 'KeyE') hud.shop($('shop').hidden);
    else if (/^Digit[1-8]$/.test(e.code) && !$('shop').hidden) { const b = $('cards').children[+e.code[5] - 1]; if (b) b.click(); }
  });
  addEventListener('keyup', e => { if (keys.delete(e.code)) steerKeys(); });
  addEventListener('blur', () => { if (keys.size) { keys.clear(); steerKeys(); } });

  /* ================= buttons ================= */
  $('solo').onclick = () => { session = new HostSession(+$('minutes').value, false); session.start(); };
  $('host').onclick = () => { note('homeNote', ''); session = new HostSession(+$('minutes').value, true); session.lobby(); };
  $('joinForm').onsubmit = e => {
    e.preventDefault();
    const code = Net.cleanCode($('code').value);
    if (code.length !== 4) { note('homeNote', 'Enter the four letters shown on the host\'s phone.'); return; }
    $('code').blur(); note('homeNote', '');
    session = new GuestSession(code);
    showLobby({ code, list: [], you: -1, host: false });
    note('lobbyNote', 'Connecting…');
  };
  $('start').onclick = () => session.start();
  $('leaveLobby').onclick = leave;
  $('endHome').onclick = leave;
  $('again').onclick = () => { document.body.dataset.screen = ''; if (session) session.again(); else leave(); };
  $('shopOpen').onclick = () => hud.shop($('shop').hidden);
  $('shopClose').onclick = () => hud.shop(false);
  // Two taps to leave, so a stray thumb does not end the match.
  let leaveArmed = 0;
  $('menu').onclick = () => {
    if (performance.now() - leaveArmed < 3000) { leaveArmed = 0; leave(); } else { leaveArmed = performance.now(); hud.tip('Tap ✕ again to leave the match', 3); }
  };
  $('share').onclick = async () => {
    const url = location.href.split('#')[0] + '#' + session.code;
    try {
      if (navigator.share) await navigator.share({ title: 'Petri', text: 'Join my Petri dish. Code: ' + session.code, url });
      else { await navigator.clipboard.writeText(url); $('share').textContent = 'Link copied'; setTimeout(() => { $('share').textContent = 'Share invitation link'; }, 2000); }
    } catch (e) { if (e.name !== 'AbortError') note('lobbyNote', 'Could not share. Read out the code instead: ' + session.code); }
  };
  const ICON = on => `<svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9z"/>${on ? '<path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/>' : '<path d="M17 9l5 6M22 9l-5 6"/>'}</svg>`;
  $('mute').innerHTML = ICON(!Sound.muted);
  $('mute').onclick = () => { $('mute').innerHTML = ICON(!Sound.toggle()); };
  addEventListener('pointerdown', Sound.unlock, true);
  addEventListener('keydown', Sound.unlock, true);

  let wake = null;
  function lockScreen() { if (navigator.wakeLock) navigator.wakeLock.request('screen').then(w => { wake = w; }).catch(() => {}); }
  function unlockScreen() { if (wake) wake.release().catch(() => {}); wake = null; }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && document.body.dataset.screen === 'hud') lockScreen(); });

  /* ================= start-up ================= */
  addEventListener('resize', () => view.resize());
  $('name').value = store.get('name', '');
  $('name').onchange = () => store.set('name', $('name').value);
  orgPicker($('orgs'));
  orgPicker($('lobbyOrgs'), o => session && session.setOrg(o));
  syncOrg();
  if (!Net.available()) {
    $('multi').hidden = true;
    if (self.PETRI_SOLO) { $('homeNote').style.color = 'var(--soft)'; note('homeNote', 'This preview is solo, against computer players.'); }
  }
  const invited = Net.cleanCode(location.hash.slice(1));
  if (invited.length === 4 && Net.available()) { $('code').value = invited; note('homeNote', 'You are invited to match ' + invited + '. Choose your organism, then press Join.'); }
  show('home');

  let last = performance.now();
  (function frame(now) {
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;
    if (attract) drawAttract(dt, performance.now() / 1000);
    else if (document.body.dataset.screen === 'hud' || document.body.dataset.screen === 'end') feed.draw(dt, performance.now() / 1000);
    requestAnimationFrame(frame);
  })(last);
})();
