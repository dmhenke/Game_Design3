/* Small synthesized sound effects; no audio files. */
(function (root) {
  'use strict';
  let ctx = null, muted = false, last = {};
  try { muted = localStorage.getItem('petri.muted') === '1'; } catch (e) { /* storage may be blocked */ }
  function unlock() {
    const A = root.AudioContext || root.webkitAudioContext;
    if (!A) return;
    if (!ctx) ctx = new A();
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  }
  function blip(from, to, len, vol, type) {
    if (!ctx || muted || ctx.state !== 'running') return;
    const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime;
    o.type = type || 'sine';
    o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + len);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + len);
    o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + len);
  }
  const SOUNDS = {
    fission: () => blip(420, 760, 0.1, 0.07), mitosis: () => blip(200, 520, 0.28, 0.14), mate: () => { blip(330, 660, 0.3, 0.12); blip(495, 990, 0.4, 0.08); },
    infect: () => blip(900, 300, 0.09, 0.05, 'square'), lysis: () => blip(260, 50, 0.3, 0.16, 'triangle'), engulf: () => blip(170, 90, 0.13, 0.13),
    conj: () => blip(520, 880, 0.2, 0.09), pick: () => { blip(520, 780, 0.12, 0.1); blip(780, 1170, 0.22, 0.07); }, digest: () => blip(220, 440, 0.12, 0.08), coin: () => blip(990, 1480, 0.08, 0.05), mission: () => { blip(523, 784, 0.18, 0.1); blip(784, 1046, 0.35, 0.09); },
    dead: () => blip(300, 60, 0.6, 0.14, 'sawtooth'), start: () => blip(300, 900, 0.4, 0.1), end: () => { blip(523, 523, 0.5, 0.1); blip(784, 784, 0.7, 0.08); },
  };
  function play(name) {
    const now = performance.now();
    if (now - (last[name] || 0) < 70) return;
    last[name] = now; SOUNDS[name]();
  }
  root.PetriAudio = {
    unlock, play, get muted() { return muted; },
    toggle() { muted = !muted; try { localStorage.setItem('petri.muted', muted ? '1' : '0'); } catch (e) { /* ignore */ } return muted; },
  };
})(self);
